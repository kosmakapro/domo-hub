// Modèle de la maison : le seul endroit qui sait ce qu'un appareil accepte et ce que la maison
// fait d'elle-même. Sans dépendance et sans accès réseau : le serveur du hub s'en sert pour valider
// chaque commande et lancer les automatismes, et la démonstration de kutimo.fr y fait tourner la
// même maison, simulée dans le navigateur.

// Ce que chaque type d'appareil accepte en commande : 'bool', [min, max, pas] pour un nombre,
// ou une liste de mots pour un choix.
export const CHAMPS = {
  lampe: { allume: 'bool', intensite: [1, 100, 1] },
  volet: { position: [0, 100, 1] },
  chauffage: { consigne: [7, 30, 0.5] },
  prise: { allume: 'bool' },
  serrure: { verrouille: 'bool' },
  alarme: { mode: ['arret', 'absence', 'nuit'] },
  media: { lecture: 'bool', volume: [0, 100, 1] },
  aspirateur: { nettoie: 'bool' },
  // Lecture seule : seul l'appareil (ou la simulation) change l'état d'un capteur ou d'une mesure.
  capteur: {},
  mesure: {},
  // Une caméra se regarde, elle ne se commande pas : image fixe et direct passent par /api/camera.
  camera: {},
  // Météo (entité HA `weather.*`) : conditions du moment et prévisions, lues seulement.
  meteo: {},
};
export const GENRES_CAPTEUR = ['mouvement', 'ouverture', 'fuite', 'fumee'];
// Une mesure s'affiche toujours dans l'unité de son genre : Home Assistant convertit à la lecture.
// `energie` est l'énergie du jour (remise à zéro à minuit), pas l'index total du compteur.
export const UNITES = { temperature: '°C', humidite: '%', puissance: 'W', energie: 'kWh' };

// Erreur de la commande elle-même (appareil inconnu, valeur absurde) : le serveur répond 400,
// et rien n'a été envoyé aux appareils.
export class CommandeInvalide extends Error {}

// Un nom est soit une chaîne, soit un objet par langue ({ fr, en, es, de }).
export const libelle = (nom, langue = 'fr') =>
  (nom && typeof nom === 'object' ? nom[langue] || nom.fr || Object.values(nom)[0] : nom) || '';

// --- Heures. L'horloge compte les minutes depuis une origine fixe ; % 1440 donne l'heure du jour.
export const enMinutes = (texte) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(texte || '');
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) throw new Error(`heure invalide : ${texte}`);
  return Number(m[1]) * 60 + Number(m[2]);
};
export const enHeure = (minute) => {
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export const minuteReelle = () => {
  const d = new Date();
  return Math.floor(d.getTime() / 60000) - d.getTimezoneOffset();
};
// L'heure du jour `cible` a-t-elle été passée entre deux instants ? Un retour en arrière
// (horloge réglée plus tôt) ne déclenche rien.
export const franchit = (avant, apres, cible) =>
  apres > avant && Math.floor((apres - cible) / 1440) > Math.floor((avant - cible) / 1440);
// La minute tombe-t-elle dans la plage { de, a } (fin exclue) ? « 22:00 → 07:00 » passe minuit :
// elle couvre ce qui suit 22 h ou ce qui précède 7 h.
export function dansPlage(minute, { de, a }) {
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  const debut = enMinutes(de);
  const fin = enMinutes(a);
  return debut <= fin ? m >= debut && m < fin : m >= debut || m < fin;
}

// --- Conditions « { appareil, champ: valeur } » (valeur ou liste de valeurs admises)
const champDe = (cond) => Object.keys(cond).find((k) => k !== 'appareil');
const vaut = (etat, cond) => {
  const k = champDe(cond);
  const v = (etat[cond.appareil] || {})[k];
  return Array.isArray(cond[k]) ? cond[k].includes(v) : v === cond[k];
};

// Refuse une configuration incohérente au démarrage plutôt qu'au premier appui sur la tablette.
// Zone de confort des températures, en °C : 18–22 par défaut, modifiable par
// `confort` dans maison.json. On sort du vert dès qu'on quitte la zone : une chambre à 23 °C est déjà
// trop chaude pour dormir, la laisser verte la ferait passer pour bonne.
export const CONFORT = { min: 18, max: 22 };
export function zoneTemperature(t, confort = CONFORT) {
  if (typeof t !== 'number' || Number.isNaN(t)) return null;
  if (t < confort.min - 2) return 'froid';
  if (t < confort.min) return 'frais';
  if (t <= confort.max) return 'confort';
  if (t <= confort.max + 3) return 'chaud';
  return 'brulant';
}

export function verifierMaison(maison) {
  const pieces = new Set((maison.pieces || []).map((p) => p.id));
  if (!pieces.size) throw new Error('maison : aucune pièce déclarée');
  const ids = new Set();
  for (const a of maison.appareils || []) {
    if (!a.id || ids.has(a.id)) throw new Error(`maison : identifiant d'appareil absent ou en double (${a.id})`);
    ids.add(a.id);
    if (!CHAMPS[a.type]) throw new Error(`maison : type inconnu « ${a.type} » pour ${a.id}`);
    // La météo est celle du dehors : une pièce est facultative (elle y ajoute une tuile).
    if (!(a.type === 'meteo' && a.piece == null) && !pieces.has(a.piece)) throw new Error(`maison : pièce inconnue « ${a.piece} » pour ${a.id}`);
    if (a.type === 'capteur' && !GENRES_CAPTEUR.includes(a.genre)) throw new Error(`maison : genre de capteur inconnu « ${a.genre} » pour ${a.id}`);
    if (a.type === 'mesure' && !UNITES[a.genre]) throw new Error(`maison : genre de mesure inconnu « ${a.genre} » pour ${a.id}`);
    if (a.type === 'camera') verifierCamera(a);
  }
  const condition = (c, ou) => {
    if (!c || !ids.has(c.appareil) || !champDe(c)) throw new Error(`maison : ${ou} : condition invalide ${JSON.stringify(c)}`);
  };
  for (const amb of maison.ambiances || []) {
    try { commandesAmbiance(maison, amb.id); } catch (e) { throw new Error(`maison : ambiance ${amb.id} : ${e.message}`); }
  }
  for (const au of maison.automatismes || []) {
    const ou = `automatisme ${au.id}`;
    if (!au.quand) throw new Error(`maison : ${ou} : « quand » manquant`);
    if (au.quand.heure) enMinutes(au.quand.heure); else condition(au.quand, ou);
    [].concat(au.si || []).forEach((c) => condition(c, ou));
    try { (au.alors || []).forEach((x) => commandesDe(maison, x)); } catch (e) { throw new Error(`maison : ${ou} : ${e.message}`); }
  }
  // Le nom finit dans l'URL de l'appel à Home Assistant : rien d'autre qu'un identifiant de service.
  if (maison.notifications) {
    const services = maison.notifications.services;
    if (!Array.isArray(services) || !services.every((s) => /^notify\.[a-z0-9_]+$/.test(s))) {
      throw new Error(`maison : notifications.services attend une liste de « notify.xxx » (${JSON.stringify(services)})`);
    }
  }
  if (maison.confort) {
    const { min, max } = maison.confort;
    if (!(typeof min === 'number' && typeof max === 'number' && min < max)) {
      throw new Error(`maison : confort attend { "min": 18, "max": 22 } avec min < max (${JSON.stringify(maison.confort)})`);
    }
  }
  const nuit = (maison.tablette || {}).nuit;
  if (nuit) {
    try {
      if (enMinutes(nuit.de) === enMinutes(nuit.a)) throw new Error('plage vide');
    } catch (e) { throw new Error(`maison : tablette.nuit : ${e.message}`); }
  }
  return maison;
}

// Une caméra est connue de Home Assistant (`entite`) ou servie par go2rtc, l'un ou l'autre. Ces
// adresses sont les seules que le hub appellera pour elle : rien de la requête n'y entre.
function verifierCamera(a) {
  const ou = `maison : caméra ${a.id}`;
  if (!a.entite === !a.go2rtc) throw new Error(`${ou} : déclarer « entite » ou « go2rtc », l'un des deux`);
  // L'entité finit dans le chemin de l'appel à Home Assistant : rien d'autre qu'un identifiant.
  if (a.entite && !/^camera\.[a-z0-9_]+$/.test(a.entite)) throw new Error(`${ou} : « entite » attend « camera.xxx » (${a.entite})`);
  if (a.go2rtc) {
    let url = null;
    try { url = new URL(a.go2rtc.url); } catch { /* refusée juste en dessous */ }
    if (!url || !['http:', 'https:'].includes(url.protocol)) throw new Error(`${ou} : go2rtc.url attend une adresse http:// ou https:// (${a.go2rtc.url})`);
    if (typeof a.go2rtc.source !== 'string' || !a.go2rtc.source) throw new Error(`${ou} : go2rtc.source manquant`);
  }
}

const DEFAUTS = {
  lampe: { allume: false, intensite: 80 },
  volet: { position: 100 },
  chauffage: { consigne: 19, temperature: 19 },
  prise: { allume: false },
  serrure: { verrouille: true },
  alarme: { mode: 'arret' },
  media: { lecture: false, volume: 30 },
  aspirateur: { nettoie: false, progression: 0 },
  capteur: { actif: false },
  mesure: { valeur: 0 },
};

// Ce qui découle de l'état sans être commandé : consommation d'une prise (simulation),
// progression du ménage remise à zéro quand l'aspirateur s'arrête.
function deriver(a, e) {
  if (a.type === 'prise') return { ...e, puissance: e.allume ? a.puissance || 0 : 0 };
  if (a.type === 'aspirateur' && !e.nettoie) return { ...e, progression: 0 };
  return e;
}

// État de départ de la simulation ; `initial` dans la configuration le précise appareil par appareil.
export function etatInitial(maison, minute = minuteReelle()) {
  const etat = {};
  for (const a of maison.appareils) etat[a.id] = deriver(a, { ...(a.type === 'meteo' ? meteoSimulee(minute) : DEFAUTS[a.type]), ...a.initial });
  return mesurer(maison, etat);
}

// --- Mesures simulées : ce que des sondes liraient, déduit du reste de la maison.
// Ce qui consomme sans prise pilotée (box, frigo, veilles) : sans lui, la maison tomberait à 0 W.
const FOND_W = 150;
export const puissanceMaison = (maison, etat) =>
  maison.appareils.reduce((s, a) => s + (a.type === 'prise' && (etat[a.id] || {}).allume ? a.puissance || 0 : 0), FOND_W);
const moyenne = (l) => (l.length ? l.reduce((s, x) => s + x, 0) / l.length : null);
// Une pièce chauffée a la température de son chauffage ; une pièce sans chauffage est plus fraîche
// que la moyenne des autres.
function temperaturePiece(maison, etat, piece) {
  const t = (ici) => moyenne(maison.appareils.filter((x) => x.type === 'chauffage' && (!ici || x.piece === piece)).map((x) => etat[x.id].temperature));
  const ici = t(true);
  if (ici != null) return ici;
  const ailleurs = t(false);
  return ailleurs != null ? ailleurs - 1.5 : 19;
}
// L'air qui chauffe sèche : l'humidité relative baisse quand la température monte.
const humidite = (temperature) => Math.min(80, Math.max(30, Math.round(55 - (temperature - 19) * 4)));
function valeurSimulee(maison, etat, a) {
  if (a.genre === 'puissance') return puissanceMaison(maison, etat);
  const t = temperaturePiece(maison, etat, a.piece);
  return a.genre === 'humidite' ? humidite(t) : Math.round(t * 10) / 10;
}
// L'énergie s'accumule dans avancer() ; le reste se recalcule. Rend le même objet si rien n'a changé.
function mesurer(maison, etat) {
  let suivant = etat;
  for (const a of maison.appareils) {
    if (a.type !== 'mesure' || a.genre === 'energie') continue;
    const valeur = valeurSimulee(maison, etat, a);
    if (etat[a.id].valeur === valeur) continue;
    if (suivant === etat) suivant = { ...etat };
    suivant[a.id] = { ...etat[a.id], valeur };
  }
  return suivant;
}

// Simulation : un temps plausible, calculé et non tiré au sort, le même pour une même journée.
// Les conditions gardent les noms de Home Assistant (sunny, rainy…) : la tablette n'en connaît qu'une liste.
const CIELS = ['sunny', 'partlycloudy', 'cloudy', 'rainy', 'partlycloudy', 'sunny', 'cloudy', 'pouring', 'partlycloudy'];
function journee(jour) {
  const condition = CIELS[((jour % 9) + 9) % 9];
  const pluie = condition === 'pouring' ? 12 : condition === 'rainy' ? 4 : 0;
  const min = 4 + (((jour * 7) % 5) + 5) % 5;
  return { condition, min, max: min + 6 + ((((jour * 3) % 5) + 5) % 5) - (pluie ? 3 : 0), pluie };
}
// `jourSemaine` (0 = dimanche) : celui d'aujourd'hui, pour nommer les jours des prévisions.
export function meteoSimulee(minute, jourSemaine = new Date().getDay()) {
  const jour = Math.floor(minute / 1440);
  const auj = journee(jour);
  const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
  // Le plus chaud vers 15 h, le plus frais vers 3 h.
  const cycle = Math.cos((2 * Math.PI * (m - 900)) / 1440);
  const nuit = m < 450 || m >= 1200;
  return {
    condition: nuit && auj.condition === 'sunny' ? 'clear-night' : auj.condition,
    temperature: Math.round(((auj.min + auj.max) / 2 + ((auj.max - auj.min) / 2) * cycle) * 10) / 10,
    humidite: Math.round(65 + (auj.pluie ? 20 : 0) - 10 * cycle),
    vent: 6 + ((((jour * 5) % 15) + 15) % 15),
    previsions: [1, 2, 3, 4, 5].map((k) => ({ jour: (jourSemaine + k) % 7, ...journee(jour + k) })),
  };
}

// Commande reçue ({ appareil, ...champs }) → modification sûre, ou CommandeInvalide.
// Les nombres sont bornés et arrondis au pas : une valeur hors plage n'atteint jamais un appareil.
export function lireCommande(maison, commande) {
  if (!commande || typeof commande !== 'object') throw new CommandeInvalide('commande invalide');
  const appareil = maison.appareils.find((a) => a.id === commande.appareil);
  if (!appareil) throw new CommandeInvalide(`appareil inconnu : ${commande.appareil}`);
  const regles = CHAMPS[appareil.type];
  const modif = {};
  for (const [cle, valeur] of Object.entries(commande)) {
    if (cle === 'appareil') continue;
    const regle = Object.prototype.hasOwnProperty.call(regles, cle) ? regles[cle] : null;
    if (!regle) throw new CommandeInvalide(`« ${cle} » ne s'applique pas à ${appareil.id}`);
    if (regle === 'bool') {
      if (typeof valeur !== 'boolean') throw new CommandeInvalide(`« ${cle} » attend vrai ou faux`);
      modif[cle] = valeur;
    } else if (typeof regle[0] === 'string') {
      if (!regle.includes(valeur)) throw new CommandeInvalide(`« ${cle} » attend ${regle.join(', ')}`);
      modif[cle] = valeur;
    } else {
      if (typeof valeur !== 'number' || !Number.isFinite(valeur)) throw new CommandeInvalide(`« ${cle} » attend un nombre`);
      const [min, max, pas] = regle;
      modif[cle] = Math.min(max, Math.max(min, Math.round(valeur / pas) * pas));
    }
  }
  if (!Object.keys(modif).length) throw new CommandeInvalide(`commande vide pour ${appareil.id}`);
  // Régler l'intensité d'une lampe l'allume, comme un variateur.
  if (appareil.type === 'lampe' && 'intensite' in modif && !('allume' in modif)) modif.allume = true;
  return { appareil, modif };
}

// Une commande d'ambiance vise un appareil ({ appareil }) ou tout un type, éventuellement
// dans une pièce ({ type: 'lampe', piece: 'salon' }) : « toutes les lampes » sans les énumérer.
export function commandesAmbiance(maison, id) {
  const amb = (maison.ambiances || []).find((x) => x.id === id);
  if (!amb) throw new CommandeInvalide(`ambiance inconnue : ${id}`);
  return amb.commandes.flatMap((c) => cibler(maison, c));
}
function cibler(maison, { type, piece, ...reste }) {
  if (reste.appareil) return [lireCommande(maison, reste)];
  const cibles = maison.appareils.filter((a) => a.type === type && (!piece || a.piece === piece));
  if (!cibles.length) throw new CommandeInvalide(`aucun appareil de type ${type}${piece ? ` dans ${piece}` : ''}`);
  return cibles.map((a) => lireCommande(maison, { ...reste, appareil: a.id }));
}

// Action venue de l'interface ou d'un automatisme : { ambiance } ou une commande (appareil ou type).
export const commandesDe = (maison, action) =>
  (action && action.ambiance ? commandesAmbiance(maison, action.ambiance) : cibler(maison, action || {}));

export function appliquer(etat, commandes) {
  const suivant = { ...etat };
  for (const { appareil, modif } of commandes) suivant[appareil.id] = deriver(appareil, { ...suivant[appareil.id], ...modif });
  return suivant;
}

// Simulation seulement : chaque pièce rejoint sa consigne à 0,1 °C par seconde, assez vite pour
// qu'un visiteur de la démo voie la température bouger ; le ménage dure 40 s. L'énergie du jour
// suit l'horloge de la maison (minuteAvant → minuteApres), plus rapide en démo, et repart de zéro
// à minuit. Rend le même objet si rien n'a changé.
export function avancer(maison, etat, secondes, minuteAvant = 0, minuteApres = minuteAvant) {
  let suivant = etat;
  const ecrire = (id, e) => { if (suivant === etat) suivant = { ...etat }; suivant[id] = e; };
  for (const a of maison.appareils) {
    const e = etat[a.id];
    if (a.type === 'chauffage') {
      const ecart = e.consigne - e.temperature;
      if (Math.abs(ecart) < 0.05) continue;
      const pas = Math.sign(ecart) * Math.min(Math.abs(ecart), 0.1 * secondes);
      ecrire(a.id, { ...e, temperature: Math.round((e.temperature + pas) * 100) / 100 });
    } else if (a.type === 'aspirateur' && e.nettoie) {
      const progression = Math.min(100, e.progression + 2.5 * secondes);
      ecrire(a.id, progression >= 100 ? { nettoie: false, progression: 0 } : { ...e, progression });
    } else if (a.type === 'mesure' && a.genre === 'energie' && minuteApres > minuteAvant) {
      // Minuit passé : seules comptent les minutes du nouveau jour.
      const minuit = franchit(minuteAvant, minuteApres, 0);
      const minutes = minuit ? ((minuteApres % 1440) + 1440) % 1440 : minuteApres - minuteAvant;
      const kwh = (puissanceMaison(maison, etat) * minutes) / 60000;
      ecrire(a.id, { ...e, valeur: Math.round(((minuit ? 0 : e.valeur || 0) + kwh) * 1000) / 1000 });
    } else if (a.type === 'meteo') {
      const m = { ...e, ...meteoSimulee(minuteApres) };
      if (JSON.stringify(m) !== JSON.stringify(e)) ecrire(a.id, m);
    }
  }
  return mesurer(maison, suivant);
}

// Simulation : la courbe des `heures` passées, calculée et non tirée au sort, pour que deux
// demandes rendent la même courbe. Elle finit sur la valeur actuelle. `minute` est l'horloge de la
// maison (la démo a la sienne), `fin` l'instant réel qui lui correspond. 200 points au plus.
export function historiqueSimule(maison, etat, a, minute, heures, fin = Date.now()) {
  const valeur = (etat[a.id] || {}).valeur;
  if (typeof valeur !== 'number') return [];
  const pas = Math.max(5, Math.ceil((heures * 60) / 198));
  const graine = [...a.id].reduce((s, c) => s + c.charCodeAt(0), 0);
  // Ondulation propre à chaque appareil (−1 à 1), et cycle du jour : 1 vers 15 h, −1 vers 3 h.
  const onde = (m) => 0.6 * Math.sin(m / 47 + graine) + 0.4 * Math.sin(m / 13 + graine * 3);
  const jour = (m) => Math.cos((2 * Math.PI * (m - 900)) / 1440);
  // Consommation de la maison : creux la nuit, pointe vers 19 h 30. part(m) = part de l'énergie
  // d'une journée consommée de minuit à m (son intégrale, 0 à minuit, 1 le soir suivant).
  const w = (2 * Math.PI) / 1440;
  const conso = (m) => 1 + 0.5 * Math.cos(w * (m - 1170));
  const part = (m) => { const t = ((m % 1440) + 1440) % 1440; return (t + (0.5 * (Math.sin(w * (t - 1170)) + Math.sin(w * 1170))) / w) / 1440; };
  const aujourdhui = Math.floor(minute / 1440);
  const forme = {
    temperature: (m) => Math.round((valeur + 0.8 * (jour(m) - jour(minute)) + 0.15 * (onde(m) - onde(minute))) * 10) / 10,
    humidite: (m) => Math.min(95, Math.max(20, Math.round(valeur - 5 * (jour(m) - jour(minute)) + 2 * (onde(m) - onde(minute))))),
    puissance: (m) => Math.round((valeur * conso(m) * (1 + 0.15 * onde(m))) / (conso(minute) * (1 + 0.15 * onde(minute)))),
    // Aujourd'hui, la part déjà consommée de la valeur actuelle ; les jours d'avant, une journée entière
    // à la puissance du moment.
    energie: (m) => Math.round((Math.floor(m / 1440) === aujourdhui
      ? (part(minute) > 0 ? (valeur * part(m)) / part(minute) : valeur)
      : (puissanceMaison(maison, etat) * 24 * part(m)) / 1000) * 100) / 100,
  }[a.genre];
  const points = [];
  for (let m = Math.ceil((minute - heures * 60) / pas) * pas; m < minute; m += pas) points.push([fin - (minute - m) * 60000, forme(m)]);
  points.push([fin, valeur]);
  return points;
}

// Demande d'historique venue du réseau : une mesure existante, sur 1 à 168 heures (24 par défaut).
export function demandeHistorique(maison, id, heures) {
  const appareil = maison.appareils.find((a) => a.id === id && a.type === 'mesure');
  if (!appareil) throw new CommandeInvalide(`mesure inconnue : ${id}`);
  const h = heures == null || heures === '' ? 24 : Number(heures);
  if (!Number.isInteger(h) || h < 1 || h > 168) throw new CommandeInvalide('« heures » attend un entier de 1 à 168');
  return { appareil, heures: h };
}

// Simulation : l'image d'une caméra, dessinée et non filmée. Une pièce vue d'un angle du plafond, le
// nom de la caméra et l'heure de la maison : on voit l'image se renouveler sans aucune vraie caméra.
const echapper = (t) => String(t).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export function dessinCamera(a, minute, langue) {
  const nom = echapper(libelle(a.nom, langue));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360" width="640" height="360">
<defs><radialGradient id="l" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".22"/><stop offset="1" stop-color="#ffd9a0" stop-opacity="0"/></radialGradient>
<radialGradient id="v" r=".75"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/></radialGradient></defs>
<rect width="640" height="360" fill="#262636"/>
<path d="M0 0H640L520 46H120Z" fill="#1c1c29"/><path d="M0 0 120 46V250L0 360Z" fill="#2a2a3c"/><path d="M640 0 520 46V250L640 360Z" fill="#232334"/>
<rect x="120" y="46" width="400" height="204" fill="#33344a"/><path d="M0 360 120 250H520L640 360Z" fill="#3b3442"/>
<path d="M60 360 170 268H470L580 360" fill="none" stroke="#463e4d" stroke-width="2"/>
<rect x="300" y="78" width="140" height="104" rx="3" fill="#4d6a8c"/><path d="M370 78V182M300 130H440" stroke="#33344a" stroke-width="5"/>
<path d="M28 330V96L92 68V280Z" fill="#3d3348"/><circle cx="80" cy="190" r="3.5" fill="#9a8fa8"/>
<rect x="150" y="196" width="128" height="40" rx="8" fill="#4a4060"/><rect x="156" y="178" width="116" height="28" rx="8" fill="#55496d"/>
<ellipse cx="340" cy="300" rx="150" ry="30" fill="#4a3f4c"/><rect x="460" y="206" width="36" height="44" rx="3" fill="#2c2c3e"/>
<path d="M478 206V150" stroke="#6b6b80" stroke-width="2"/><path d="M462 150h32l-8-18h-16Z" fill="#d9c49a"/>
<rect width="640" height="360" fill="url(#l)"/><rect width="640" height="360" fill="url(#v)"/>
<rect x="16" y="14" width="${Math.max(80, nom.length * 11 + 40)}" height="34" rx="8" fill="#000" fill-opacity=".45"/>
<circle cx="34" cy="31" r="6" fill="#ff5a4a"><animate attributeName="opacity" values="1;.25;1" dur="1.6s" repeatCount="indefinite"/></circle>
<text x="48" y="37" fill="#f2f2f8" font-family="system-ui,-apple-system,sans-serif" font-size="17" font-weight="600">${nom}</text>
<rect x="528" y="314" width="96" height="32" rx="8" fill="#000" fill-opacity=".45"/>
<text x="576" y="337" fill="#f2f2f8" text-anchor="middle" font-family="ui-monospace,Menlo,monospace" font-size="19">${enHeure(minute)}</text>
</svg>`;
}

// Une pièce chauffe tant qu'elle est sous sa consigne (marge pour ne pas clignoter autour).
export const chauffe = (e) => !!e && !e.indisponible && e.temperature < e.consigne - 0.1;

// --- Automatismes : « quand » un capteur ou un appareil prend une valeur, ou à une heure ;
// « si » (facultatif) des conditions sur l'état ; « alors » des commandes ou une ambiance.
// Un automatisme ne relance pas les autres : pas de cascade, donc pas de boucle possible.
export function automatismesDeclenches(maison, avant, apres, minuteAvant, minuteApres) {
  return (maison.automatismes || []).filter(({ quand, si }) => {
    const part = quand.heure
      ? franchit(minuteAvant, minuteApres, enMinutes(quand.heure))
      // Un appareil qui revient d'une panne ne « change » pas : rien ne part à sa reconnexion.
      : !vaut(avant, quand) && vaut(apres, quand) && !(avant[quand.appareil] || {}).indisponible;
    return part && [].concat(si || []).every((c) => vaut(apres, c));
  });
}

// Journal des événements et alertes en cours, communs à la simulation et à Home Assistant.
// `surAlerte(alerte, automatisme)`, facultatif, est appelé à chaque nouvelle alerte : c'est par là
// que le serveur prévient les téléphones, sans que ce module touche au réseau.
export function creerVie(maintenant, surAlerte) {
  const journal = [];
  let alertes = [];
  let numero = 0;
  return {
    noter(genre, nom, appareil) {
      journal.unshift({ id: ++numero, minute: maintenant(), genre, nom, appareil });
      journal.length = Math.min(journal.length, 15);
    },
    // Un automatisme qui repart avant qu'on ait acquitté son alerte n'en ajoute pas une seconde
    // (le journal le note quand même) : ni bandeau en double, ni téléphone qui sonne en boucle.
    alerter(au) {
      if (alertes.some((x) => x.automatisme === au.id)) return;
      const alerte = { id: `${au.id}-${++numero}`, automatisme: au.id, nom: au.nom, minute: maintenant() };
      alertes.push(alerte);
      if (surAlerte) surAlerte(alerte, au);
    },
    acquitter(id) {
      const avant = alertes.length;
      alertes = alertes.filter((a) => a.id !== id);
      return alertes.length !== avant;
    },
    lire: () => ({ minute: maintenant(), journal: journal.slice(), alertes: alertes.slice() }),
  };
}

// Ce que la maison fait d'elle-même entre deux états : note les capteurs qui s'activent,
// lance les automatismes déclenchés et rend leurs commandes, à appliquer par la source.
export function reagir(maison, vie, avant, apres, minuteAvant, minuteApres) {
  for (const a of maison.appareils) {
    const av = avant[a.id] || {};
    if (a.type === 'capteur' && (apres[a.id] || {}).actif && !av.actif && !av.indisponible) vie.noter('capteur', a.nom, a.id);
  }
  return automatismesDeclenches(maison, avant, apres, minuteAvant, minuteApres).flatMap((au) => {
    vie.noter(au.alerte ? 'alerte' : 'automatisme', au.nom);
    if (au.alerte) vie.alerter(au);
    return (au.alors || []).flatMap((x) => commandesDe(maison, x));
  });
}

// Maison simulée, avec la même interface que la connexion au vrai hub (connexion.js) :
// { maison, lire(), vie(), agir(action), ecouter(fn), historique(id, heures), urlImage(id, langue),
// urlDirect(id, langue) }, plus simuler() et
// regler() pour la démo.
//   minute absente → l'horloge suit l'heure réelle et le temps s'écoule en permanence (serveur) ;
//   minute donnée  → horloge de démonstration, `vitesse` minutes par seconde, seulement si
//                    quelqu'un écoute.
export function creerSimulation(maison, { minute = null, vitesse = 1 } = {}) {
  verifierMaison(maison);
  let horloge = minute;
  let rythme = vitesse;
  const maintenant = () => (horloge == null ? minuteReelle() : horloge);
  const vie = creerVie(maintenant);
  let etat = etatInitial(maison, maintenant());
  const abonnes = new Set();
  const retours = new Map();
  let tic = null;
  const publier = () => abonnes.forEach((f) => f(etat));

  function changer(suivant, minuteAvant) {
    const commandes = reagir(maison, vie, etat, suivant, minuteAvant, maintenant());
    etat = mesurer(maison, commandes.length ? appliquer(suivant, commandes) : suivant);
    publier();
  }
  function avancerTemps() {
    const avant = maintenant();
    if (horloge != null) horloge += rythme;
    const suivant = avancer(maison, etat, 1, avant, maintenant());
    if (suivant !== etat || Math.floor(avant) !== Math.floor(maintenant())) changer(suivant, avant);
  }
  const demarrer = () => {
    if (tic) return;
    tic = setInterval(avancerTemps, 1000);
    if (horloge == null && tic.unref) tic.unref();
  };
  if (horloge == null) demarrer();

  const source = {
    maison,
    mode: 'simulation',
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
      changer(appliquer(etat, commandes), maintenant());
      return { etat, nonConfirmes: [] };
    },
    // Démo : déclenche un capteur, qui retombe seul au bout de `duree` ms si on la donne.
    simuler(id, actif, duree = 0) {
      const a = maison.appareils.find((x) => x.id === id && x.type === 'capteur');
      if (!a) throw new CommandeInvalide(`capteur inconnu : ${id}`);
      clearTimeout(retours.get(id));
      changer({ ...etat, [id]: { actif } }, maintenant());
      if (actif && duree) retours.set(id, setTimeout(() => source.simuler(id, false), duree));
    },
    // Démo : règle l'heure (minute du jour) et la vitesse de l'horloge.
    regler({ minute: m, vitesse: v } = {}) {
      if (v != null) rythme = v;
      if (m != null && horloge != null) {
        const avant = horloge;
        horloge = Math.floor(horloge / 1440) * 1440 + m;
        changer(etat, avant);
      } else publier();
    },
    horloge: () => ({ minute: maintenant(), vitesse: rythme }),
    async historique(id, heures) {
      const d = demandeHistorique(maison, id, heures);
      return historiqueSimule(maison, etat, d.appareil, maintenant(), d.heures);
    },
    // Caméras : une image dessinée à l'heure de la maison. Le serveur la sert telle quelle ; la démo,
    // sans serveur, la reçoit en adresse data:. Pas de vrai direct : le direct montre la même image.
    imageCamera(id, langue) {
      const a = maison.appareils.find((x) => x.id === id && x.type === 'camera');
      if (!a) throw new CommandeInvalide(`caméra inconnue : ${id}`);
      return dessinCamera(a, maintenant(), langue);
    },
    urlImage: (id, langue) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source.imageCamera(id, langue))}`,
    urlDirect: (id, langue) => source.urlImage(id, langue),
    ecouter(f) {
      abonnes.add(f);
      demarrer();
      return () => {
        abonnes.delete(f);
        if (!abonnes.size && horloge != null) { clearInterval(tic); tic = null; }
      };
    },
  };
  return source;
}
