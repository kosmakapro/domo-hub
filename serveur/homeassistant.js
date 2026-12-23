// Source « Home Assistant » : même interface que creerSimulation() (modele.js).
// HA reste la source de vérité des appareils : le hub ne garde qu'une copie de leur état,
// relue toutes les quelques secondes, et ne conclut jamais d'un acquittement qu'une commande a pris.
import { commandesDe, creerVie, reagir, minuteReelle, demandeHistorique, CommandeInvalide, libelle, enHeure } from '../interface/modele.js';

const DELAI_LECTURE = 8000;
const DELAI_ACTION = 12000;

// État HA → état du hub. Une entité absente ou « unavailable » se lit comme indisponible,
// jamais comme éteinte : un zéro ne doit pas passer pour une mesure.
export function depuisHA(a, s) {
  // Une caméra se juge à son image, pas à son état HA (qui porte en plus un access_token à ne pas
  // recopier vers la tablette) ; une caméra go2rtc n'a même pas d'entité.
  if (a.type === 'camera') return {};
  if (!s || s.state === 'unavailable' || s.state === 'unknown') return { indisponible: true };
  const at = s.attributes || {};
  switch (a.type) {
    case 'lampe': return { allume: s.state === 'on', intensite: at.brightness != null ? Math.max(1, Math.round(at.brightness / 2.55)) : undefined };
    case 'volet': return { position: at.current_position != null ? at.current_position : s.state === 'closed' ? 0 : 100 };
    case 'chauffage': return { consigne: at.temperature, temperature: at.current_temperature };
    case 'prise': return { allume: s.state === 'on', puissance: typeof at.current_power_w === 'number' ? at.current_power_w : undefined };
    case 'serrure': return { verrouille: s.state === 'locked' };
    // Armement, temporisation ou alarme déclenchée : aucun des trois modes, aucun bouton allumé.
    case 'alarme': return { mode: ALARME_HA[s.state] || null };
    case 'media': return { lecture: s.state === 'playing', volume: at.volume_level != null ? Math.round(at.volume_level * 100) : undefined, titre: at.media_title, artiste: at.media_artist };
    case 'aspirateur': return { nettoie: s.state === 'cleaning' };
    case 'capteur': return { actif: s.state === 'on' };
    case 'mesure': return { valeur: nombreHA(s.state, at.unit_of_measurement) };
    // Les prévisions ne sont plus un attribut depuis HA 2024.3 : lues à part (weather.get_forecasts),
    // l'attribut ne sert qu'aux versions d'avant.
    // shortcut: vent en km/h ou m/s seulement, températures dans l'unité de HA ; convertir mph et °F si un client en a.
    case 'meteo': return {
      condition: s.state,
      temperature: at.temperature,
      humidite: at.humidity,
      vent: typeof at.wind_speed === 'number' ? Math.round(at.wind_speed * (at.wind_speed_unit === 'm/s' ? 3.6 : 1)) : undefined,
      previsions: Array.isArray(at.forecast) ? previsionsDepuisHA(at.forecast) : undefined,
    };
    default: return { indisponible: true };
  }
}

// Prévisions quotidiennes de HA → { jour (0 = dimanche), condition, min, max, pluie }, cinq jours à
// partir de demain : aujourd'hui est déjà dit par la météo du moment.
export function previsionsDepuisHA(liste, maintenant = Date.now()) {
  const auj = new Date(maintenant).toDateString();
  return (Array.isArray(liste) ? liste : [])
    .map((f) => ({ d: new Date(f.datetime), f }))
    .filter(({ d }) => !Number.isNaN(d.getTime()) && d.getTime() > maintenant - 86400000 && d.toDateString() !== auj)
    .slice(0, 5)
    .map(({ d, f }) => ({ jour: d.getDay(), condition: f.condition, max: f.temperature, min: f.templow, pluie: f.precipitation }));
}

// Valeur d'un capteur HA dans l'unité du hub (UNITES de modele.js). Piège déjà vécu : un compteur
// Hoymiles ou un Shelly rend des Wh, qui s'afficheraient mille fois trop grands en kWh.
const FACTEURS = { Wh: 0.001, MWh: 1000, kW: 1000 };
export function nombreHA(texte, unite) {
  const v = Number(texte);
  if (texte == null || texte === '' || !Number.isFinite(v)) return null;
  return FACTEURS[unite] ? Math.round(v * FACTEURS[unite] * 1000) / 1000 : v;
}

// Réponse de /api/history/period (une liste par entité, minimal_response) → [[ms, valeur]], 200 points
// au plus. Les passages « unavailable » sont sautés plutôt que tracés à zéro. La courbe va jusqu'à
// `fin` : HA ne note que les changements, une valeur stable depuis des heures vaut encore maintenant.
export function historiqueDepuisHA(reponse, unite, fin = Date.now()) {
  const points = ((reponse || [])[0] || [])
    .map((s) => [Date.parse(s.last_changed || s.last_updated), nombreHA(s.state, unite)])
    .filter(([t, v]) => Number.isFinite(t) && v != null);
  if (points.length && points[points.length - 1][0] < fin) points.push([fin, points[points.length - 1][1]]);
  return reduire(points, 200);
}

// Moyenne de paquets de points consécutifs, datée du dernier point de chaque paquet.
export function reduire(points, max) {
  const k = Math.ceil(points.length / max);
  if (k <= 1) return points;
  const r = [];
  for (let i = 0; i < points.length; i += k) {
    const paquet = points.slice(i, i + k);
    r.push([paquet[paquet.length - 1][0], Math.round((paquet.reduce((s, p) => s + p[1], 0) / paquet.length) * 1000) / 1000]);
  }
  return r;
}
const ALARME_HA = { disarmed: 'arret', armed_away: 'absence', armed_night: 'nuit', armed_home: 'nuit' };
const ALARME_SERVICE = { arret: 'alarm_disarm', absence: 'alarm_arm_away', nuit: 'alarm_arm_night' };

// Modification validée → appels de service HA. Le domaine vient de l'entité : une prise
// déclarée en light.* ou input_boolean.* fonctionne aussi.
export function versHA(a, modif) {
  const domaine = a.entite.split('.')[0];
  const cible = { entity_id: a.entite };
  switch (a.type) {
    case 'lampe':
      if (modif.allume === false) return [{ domaine, service: 'turn_off', donnees: cible }];
      return [{ domaine, service: 'turn_on', donnees: domaine === 'light' && modif.intensite ? { ...cible, brightness_pct: modif.intensite } : cible }];
    case 'volet': {
      // Aux deux bouts, ouvrir/fermer : beaucoup de volets radio refusent set_cover_position.
      const bout = { 0: 'close_cover', 100: 'open_cover' }[modif.position];
      if (bout) return [{ domaine: 'cover', service: bout, donnees: cible }];
      return [{ domaine: 'cover', service: 'set_cover_position', donnees: { ...cible, position: modif.position } }];
    }
    case 'chauffage': return [{ domaine: 'climate', service: 'set_temperature', donnees: { ...cible, temperature: modif.consigne } }];
    case 'prise': return [{ domaine, service: modif.allume ? 'turn_on' : 'turn_off', donnees: cible }];
    case 'serrure': return [{ domaine: 'lock', service: modif.verrouille ? 'lock' : 'unlock', donnees: cible }];
    // shortcut: pas de code d'alarme transmis, ajouter `code` (lu dans l'environnement) si le panneau en exige un.
    case 'alarme': return [{ domaine: 'alarm_control_panel', service: ALARME_SERVICE[modif.mode], donnees: cible }];
    case 'media': return [
      'lecture' in modif && { domaine: 'media_player', service: modif.lecture ? 'media_play' : 'media_pause', donnees: cible },
      'volume' in modif && { domaine: 'media_player', service: 'volume_set', donnees: { ...cible, volume_level: modif.volume / 100 } },
    ].filter(Boolean);
    case 'aspirateur': return [{ domaine: 'vacuum', service: modif.nettoie ? 'start' : 'return_to_base', donnees: cible }];
    default: return [];
  }
}

// Adresse amont d'une caméra, image fixe ou direct MJPEG. Le jeton ne part que vers Home Assistant :
// go2rtc n'en a pas besoin, et il n'a pas à le connaître.
export function amontCamera(a, direct, { url, jeton }) {
  if (a.go2rtc) {
    const base = a.go2rtc.url.replace(/\/$/, '');
    return { url: `${base}/api/${direct ? 'stream.mjpeg' : 'frame.jpeg'}?src=${encodeURIComponent(a.go2rtc.source)}`, entetes: {} };
  }
  return { url: `${url.replace(/\/$/, '')}/api/${direct ? 'camera_proxy_stream' : 'camera_proxy'}/${a.entite}`, entetes: { Authorization: `Bearer ${jeton}` } };
}

// Ce qu'on peut vérifier aussitôt par relecture. Un volet ou une serrure mettent des secondes
// à bouger : leur position du moment ne prouve rien, on ne la compare pas.
const confirme = (modif, e) =>
  !e.indisponible && (!('allume' in modif) || e.allume === modif.allume) && (!('consigne' in modif) || e.consigne === modif.consigne);

export async function creerHomeAssistant(maison, { url, jeton, intervalle = 3000 }) {
  const base = url.replace(/\/$/, '');
  const appel = async (chemin, options, delai) => {
    const r = await fetch(`${base}${chemin}`, {
      ...options,
      headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(delai),
    });
    if (!r.ok) throw new Error(`Home Assistant : HTTP ${r.status} sur ${chemin}`);
    return r.json();
  };

  const sansEntite = maison.appareils.filter((a) => !a.entite && !a.go2rtc).map((a) => a.id);
  if (sansEntite.length) console.error(`[hub] sans « entite » dans la maison, donc toujours indisponibles : ${sansEntite.join(', ')}`);

  const indisponible = () => Object.fromEntries(maison.appareils.map((a) => [a.id, { indisponible: true }]));
  let etat = indisponible();
  let brut = new Map();
  let empreinte = '';
  let minute = minuteReelle();
  // Alertes sur le téléphone, par l'application compagnon de HA : un appel par service `notify.*`
  // de maison.json. Sans attendre la réponse : un téléphone injoignable ne retarde ni la tablette ni
  // les commandes de l'automatisme. Le tag fait remplacer, sur le téléphone, l'alerte précédente
  // du même automatisme.
  const services = (maison.notifications || {}).services || [];
  const notifier = (alerte, au) => {
    const corps = JSON.stringify({
      title: 'Domo Hub',
      message: `${libelle(au.nom, maison.langue)} · ${enHeure(alerte.minute)}`,
      data: { tag: au.id, push: { 'interruption-level': 'time-sensitive' } },
    });
    for (const s of services) {
      appel(`/api/services/notify/${s.slice('notify.'.length)}`, { method: 'POST', body: corps }, DELAI_ACTION)
        .catch((e) => console.error(`[hub] notification ${s} : ${e.message}`));
    }
  };
  const vie = creerVie(minuteReelle, notifier);
  // Prévisions météo : relues toutes les 30 min, sans faire attendre la relecture de l'état ; elles
  // s'y ajoutent à la suivante. Une panne garde les dernières reçues.
  const meteos = maison.appareils.filter((a) => a.type === 'meteo');
  const previsions = new Map();
  let previsionsLues = 0;
  function lirePrevisions() {
    previsionsLues = Date.now();
    for (const a of meteos) {
      appel('/api/services/weather/get_forecasts?return_response', { method: 'POST', body: JSON.stringify({ entity_id: a.entite, type: 'daily' }) }, DELAI_LECTURE)
        .then((r) => previsions.set(a.id, previsionsDepuisHA((((r && r.service_response) || r || {})[a.entite] || {}).forecast)))
        .catch((e) => {
          console.error(`[hub] prévisions ${a.entite} : ${e.message}`);
          previsionsLues = Date.now() - 25 * 60000; // nouvel essai dans 5 min
        });
    }
  }
  const abonnes = new Set();
  const publier = () => abonnes.forEach((f) => f(etat));

  // Un appareil qui refuse n'arrête pas les suivants : une ampoule débranchée ne doit pas empêcher
  // une ambiance de fermer la porte. Rend les appareils en échec ; lève si aucun n'a répondu.
  async function envoyer(commandes) {
    const echecs = [];
    let premiere;
    for (const { appareil, modif } of commandes) {
      try {
        for (const { domaine, service, donnees } of versHA(appareil, modif)) {
          await appel(`/api/services/${domaine}/${service}`, { method: 'POST', body: JSON.stringify(donnees) }, DELAI_ACTION);
        }
      } catch (e) {
        console.error(`[hub] ${appareil.id} : ${e.message}`);
        echecs.push(appareil.id);
        premiere = premiere || e;
      }
    }
    if (premiere && echecs.length === commandes.length) throw premiere;
    return echecs;
  }

  // Chaque relecture compare l'avant et l'après : c'est là que partent les automatismes du hub.
  // Leurs commandes vont à HA sans attendre ; la relecture suivante dira si elles ont pris.
  function remplacer(suivant) {
    const avant = etat;
    etat = suivant;
    const m = minuteReelle();
    const commandes = reagir(maison, vie, avant, etat, minute, m);
    minute = m;
    if (commandes.length) envoyer(commandes).catch((e) => console.error(`[hub] automatisme : ${e.message}`));
    const nouvelle = JSON.stringify([etat, vie.lire()]);
    if (nouvelle !== empreinte) { empreinte = nouvelle; publier(); }
  }

  // Les relectures se chevauchent (minuteur, commandes) : une réponse plus ancienne que la dernière
  // appliquée est ignorée, sinon l'état reviendrait en arrière et relancerait des automatismes.
  let departs = 0;
  let appliquee = 0;
  async function relire() {
    const rang = ++departs;
    let etats;
    try { etats = await appel('/api/states', {}, DELAI_LECTURE); } catch (e) { if (rang < appliquee) return etat; appliquee = rang; throw e; }
    if (rang < appliquee) return etat;
    appliquee = rang;
    const parEntite = new Map(etats.map((s) => [s.entity_id, s]));
    brut = parEntite;
    if (meteos.length && Date.now() - previsionsLues > 30 * 60000) lirePrevisions();
    remplacer(Object.fromEntries(maison.appareils.map((a) => {
      const e = depuisHA(a, parEntite.get(a.entite));
      if (a.type === 'meteo' && !e.indisponible && !e.previsions && previsions.has(a.id)) e.previsions = previsions.get(a.id);
      return [a.id, e];
    })));
    return etat;
  }

  // HA injoignable : tout passe « indisponible » plutôt que de figer les dernières valeurs.
  const sonder = () => relire().catch((e) => {
    console.error(`[hub] ${e.message}`);
    remplacer(indisponible());
  });
  await sonder();
  // Le serveur HTTP garde le processus en vie ; ce minuteur seul ne doit pas (tests).
  setInterval(sonder, intervalle).unref();

  return {
    maison,
    mode: 'homeassistant',
    lire: () => etat,
    vie: () => vie.lire(),
    async agir(action) {
      if (action && action.acquitter) {
        if (!vie.acquitter(action.acquitter)) throw new CommandeInvalide(`alerte inconnue : ${action.acquitter}`);
        publier();
        return { etat, nonConfirmes: [] };
      }
      const commandes = commandesDe(maison, action);
      if (action.ambiance) vie.noter('ambiance', (maison.ambiances.find((x) => x.id === action.ambiance) || {}).nom);
      const echecs = await envoyer(commandes);
      // Relecture : certaines intégrations rendent la main avant d'avoir changé l'état.
      let lu = await relire();
      let manquants = commandes.filter(({ appareil, modif }) => !confirme(modif, lu[appareil.id]));
      if (manquants.length) {
        await new Promise((r) => setTimeout(r, 1500));
        lu = await relire();
        manquants = commandes.filter(({ appareil, modif }) => !confirme(modif, lu[appareil.id]));
      }
      return { etat: lu, nonConfirmes: [...new Set([...echecs, ...manquants.map(({ appareil }) => appareil.id)])] };
    },
    ecouter(f) {
      abonnes.add(f);
      return () => abonnes.delete(f);
    },
    amontCamera: (a, direct) => amontCamera(a, direct, { url: base, jeton }),
    // L'historique est demandé par le hub, jamais par la tablette : le jeton ne quitte pas le serveur.
    // Sans attributs (réponse plus légère), l'unité vient de la dernière relecture de l'état.
    async historique(id, heures) {
      const { appareil, heures: h } = demandeHistorique(maison, id, heures);
      const debut = new Date(Date.now() - h * 3600000).toISOString();
      const reponse = await appel(`/api/history/period/${debut}?filter_entity_id=${encodeURIComponent(appareil.entite)}&minimal_response&no_attributes`, {}, DELAI_LECTURE);
      return historiqueDepuisHA(reponse, ((brut.get(appareil.entite) || {}).attributes || {}).unit_of_measurement);
    },
  };
}
