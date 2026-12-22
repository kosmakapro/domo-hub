import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  verifierMaison, etatInitial, lireCommande, commandesDe, appliquer, avancer, creerSimulation, CommandeInvalide, libelle,
  franchit, enMinutes, automatismesDeclenches, historiqueSimule, demandeHistorique, dansPlage, creerVie, dessinCamera,
  meteoSimulee,
} from '../interface/modele.js';
import { depuisHA, versHA, historiqueDepuisHA, amontCamera, previsionsDepuisHA } from '../serveur/homeassistant.js';

const maison = JSON.parse(readFileSync(new URL('../maison.exemple.json', import.meta.url)));

test('la maison d’exemple est valide, ambiances comprises', () => {
  assert.doesNotThrow(() => verifierMaison(maison));
});

test('une configuration incohérente est refusée au démarrage', () => {
  const double = { ...maison, appareils: [...maison.appareils, maison.appareils[0]] };
  assert.throws(() => verifierMaison(double), /double/);
  const piece = { ...maison, appareils: [{ id: 'x', type: 'lampe', piece: 'grenier' }] };
  assert.throws(() => verifierMaison(piece), /pièce inconnue/);
  const amb = { ...maison, ambiances: [{ id: 'a', commandes: [{ appareil: 'fantome', allume: true }] }] };
  assert.throws(() => verifierMaison(amb), /fantome/);
});

test('les commandes sont validées, bornées et arrondies au pas', () => {
  assert.throws(() => lireCommande(maison, { appareil: 'inconnu', allume: true }), CommandeInvalide);
  assert.throws(() => lireCommande(maison, { appareil: 'tv', intensite: 50 }), CommandeInvalide);
  assert.throws(() => lireCommande(maison, { appareil: 'tv', allume: 'oui' }), CommandeInvalide);
  assert.throws(() => lireCommande(maison, { appareil: 'volet-salon', position: '50' }), CommandeInvalide);
  assert.throws(() => lireCommande(maison, { appareil: 'tv' }), CommandeInvalide);
  assert.equal(lireCommande(maison, { appareil: 'volet-salon', position: 250 }).modif.position, 100);
  assert.equal(lireCommande(maison, { appareil: 'chauffage-salon', consigne: 21.3 }).modif.consigne, 21.5);
  assert.equal(lireCommande(maison, { appareil: 'chauffage-salon', consigne: -5 }).modif.consigne, 7);
  assert.deepEqual(lireCommande(maison, { appareil: 'lampe-salon', intensite: 30 }).modif, { intensite: 30, allume: true });
});

test('une ambiance par type vise tous les appareils de ce type', () => {
  const nuit = commandesDe(maison, { ambiance: 'nuit' });
  const lampes = maison.appareils.filter((a) => a.type === 'lampe').length;
  assert.equal(nuit.filter((c) => c.appareil.type === 'lampe').length, lampes);
  const etat = appliquer(etatInitial(maison), nuit);
  assert.ok(maison.appareils.filter((a) => a.type === 'volet').every((a) => etat[a.id].position === 0));
  assert.equal(etat.porte.verrouille, true);
});

test('« Départ » ne coupe pas l’imprimante 3D en cours', () => {
  const etat = appliquer(etatInitial(maison), commandesDe(maison, { ambiance: 'depart' }));
  assert.equal(etat.imprimante.allume, true);
  assert.equal(etat.tv.allume, false);
});

test('une prise consomme sa puissance déclarée seulement allumée', () => {
  let etat = etatInitial(maison);
  assert.equal(etat.cafe.puissance, 0);
  etat = appliquer(etat, commandesDe(maison, { appareil: 'cafe', allume: true }));
  assert.equal(etat.cafe.puissance, 1200);
});

test('la simulation rejoint la consigne sans la dépasser', () => {
  let etat = appliquer(etatInitial(maison), commandesDe(maison, { appareil: 'chauffage-salon', consigne: 20 }));
  for (let i = 0; i < 60; i++) etat = avancer(maison, etat, 1);
  assert.equal(etat['chauffage-salon'].temperature, 20);
  assert.equal(avancer(maison, etat, 1), etat, 'une maison stable rend le même objet (rien à republier)');
});

test('la simulation publie aux abonnés et s’arrête sans eux', async () => {
  const sim = creerSimulation(maison);
  const recus = [];
  const stop = sim.ecouter((e) => recus.push(e));
  await sim.agir({ appareil: 'tv', allume: true });
  stop();
  assert.equal(recus.at(-1).tv.allume, true);
  await assert.rejects(sim.agir({ appareil: 'tv', allume: 1 }), CommandeInvalide);
});

test('noms multilingues avec repli sur le français', () => {
  assert.equal(libelle({ fr: 'Salon', en: 'Living room' }, 'en'), 'Living room');
  assert.equal(libelle({ fr: 'Salon' }, 'de'), 'Salon');
  assert.equal(libelle('Garage', 'es'), 'Garage');
});

test('Home Assistant : une entité muette se lit indisponible, jamais éteinte', () => {
  const lampe = { type: 'lampe', entite: 'light.x' };
  assert.deepEqual(depuisHA(lampe, undefined), { indisponible: true });
  assert.deepEqual(depuisHA(lampe, { state: 'unavailable' }), { indisponible: true });
  assert.deepEqual(depuisHA(lampe, { state: 'on', attributes: { brightness: 128 } }), { allume: true, intensite: 50 });
  assert.equal(depuisHA({ type: 'serrure' }, { state: 'locked' }).verrouille, true);
});

test('Home Assistant : chaque modification devient le bon appel de service', () => {
  assert.deepEqual(versHA({ type: 'lampe', entite: 'light.x' }, { allume: true, intensite: 40 }),
    [{ domaine: 'light', service: 'turn_on', donnees: { entity_id: 'light.x', brightness_pct: 40 } }]);
  assert.equal(versHA({ type: 'lampe', entite: 'light.x' }, { allume: false })[0].service, 'turn_off');
  assert.equal(versHA({ type: 'prise', entite: 'switch.y' }, { allume: true })[0].domaine, 'switch');
  assert.deepEqual(versHA({ type: 'volet', entite: 'cover.z' }, { position: 30 })[0].donnees, { entity_id: 'cover.z', position: 30 });
  assert.deepEqual(versHA({ type: 'volet', entite: 'cover.z' }, { position: 0 }), [{ domaine: 'cover', service: 'close_cover', donnees: { entity_id: 'cover.z' } }]);
  assert.equal(versHA({ type: 'volet', entite: 'cover.z' }, { position: 100 })[0].service, 'open_cover');
  assert.equal(versHA({ type: 'serrure', entite: 'lock.p' }, { verrouille: false })[0].service, 'unlock');
});

test('un choix n’accepte que ses valeurs, un capteur aucune commande', () => {
  assert.equal(lireCommande(maison, { appareil: 'alarme', mode: 'nuit' }).modif.mode, 'nuit');
  assert.throws(() => lireCommande(maison, { appareil: 'alarme', mode: 'fete' }), CommandeInvalide);
  assert.throws(() => lireCommande(maison, { appareil: 'fuite-sdb', actif: true }), CommandeInvalide);
  assert.equal(lireCommande(maison, { appareil: 'enceinte', volume: 140 }).modif.volume, 100);
});

test('une heure ne part qu’en avançant, minuit compris', () => {
  const h20 = enMinutes('20:00');
  assert.ok(franchit(h20 - 1, h20, h20));
  assert.ok(!franchit(h20, h20 + 5, h20), 'déjà passée');
  assert.ok(!franchit(h20 + 5, h20 - 5, h20), 'horloge reculée');
  assert.ok(franchit(1439, 1441, 0), 'minuit');
  assert.throws(() => enMinutes('25:00'));
});

test('un automatisme respecte sa condition et ignore un appareil qui revient de panne', () => {
  const e0 = etatInitial(maison);
  const bouge = { ...e0, 'mouvement-salon': { actif: true } };
  const ids = (avant, apres) => automatismesDeclenches(maison, avant, apres, 0, 0).map((a) => a.id);
  assert.deepEqual(ids(e0, bouge), [], 'alarme à l’arrêt : pas d’intrusion');
  const arme = { ...e0, alarme: { mode: 'absence' } };
  assert.deepEqual(ids(arme, { ...bouge, alarme: { mode: 'absence' } }), ['intrusion-mouvement']);
  assert.deepEqual(ids({ ...arme, 'mouvement-salon': { indisponible: true } }, { ...bouge, alarme: { mode: 'absence' } }), []);
});

test('simulation : alerte, journal, acquittement et pas de cascade', async () => {
  const sim = creerSimulation(maison, { minute: enMinutes('12:00') });
  await sim.agir({ ambiance: 'depart' });
  assert.equal(sim.lire().aspirateur.nettoie, true, 'Départ arme l’alarme, qui lance le ménage');
  sim.simuler('fuite-sdb', true);
  assert.equal(sim.lire()['lave-linge'].allume, false);
  const [alerte] = sim.vie().alertes;
  assert.match(libelle(alerte.nom), /Fuite/);
  assert.equal(sim.vie().journal[0].genre, 'alerte');
  await sim.agir({ acquitter: alerte.id });
  assert.equal(sim.vie().alertes.length, 0);
  await assert.rejects(sim.agir({ acquitter: alerte.id }), CommandeInvalide);
  // Un automatisme qui arme l'alarme ne relance pas « menage » : un seul niveau.
  const m = { ...maison, automatismes: [
    { id: 'a', quand: { appareil: 'fumee-cuisine', actif: true }, alors: [{ appareil: 'alarme', mode: 'absence' }] },
    { id: 'b', quand: { appareil: 'alarme', mode: 'absence' }, alors: [{ appareil: 'aspirateur', nettoie: true }] },
  ] };
  const s2 = creerSimulation(m, { minute: 0 });
  s2.simuler('fumee-cuisine', true);
  assert.equal(s2.lire().alarme.mode, 'absence');
  assert.equal(s2.lire().aspirateur.nettoie, false);
});

test('simulation : régler l’heure déclenche ce qui tombe entre-temps', () => {
  const sim = creerSimulation(maison, { minute: enMinutes('19:30') });
  sim.regler({ minute: enMinutes('20:05') });
  assert.equal(sim.lire()['volet-bureau'].position, 0);
  sim.regler({ minute: enMinutes('19:00') });
  assert.equal(sim.lire()['volet-bureau'].position, 0, 'reculer ne rouvre rien');
});

test('le robot finit son ménage et rentre seul', () => {
  let etat = appliquer(etatInitial(maison), commandesDe(maison, { appareil: 'aspirateur', nettoie: true }));
  for (let i = 0; i < 41; i++) etat = avancer(maison, etat, 1);
  assert.deepEqual(etat.aspirateur, { nettoie: false, progression: 0 });
});

test('Home Assistant : alarme, média, aspirateur et capteurs', () => {
  assert.equal(depuisHA({ type: 'alarme' }, { state: 'armed_away' }).mode, 'absence');
  assert.equal(depuisHA({ type: 'alarme' }, { state: 'triggered' }).mode, null);
  assert.deepEqual(depuisHA({ type: 'media' }, { state: 'playing', attributes: { volume_level: 0.42, media_title: 'Nocturne', media_artist: 'Chopin' } }),
    { lecture: true, volume: 42, titre: 'Nocturne', artiste: 'Chopin' });
  assert.equal(depuisHA({ type: 'capteur' }, { state: 'on' }).actif, true);
  assert.equal(versHA({ type: 'alarme', entite: 'alarm_control_panel.m' }, { mode: 'nuit' })[0].service, 'alarm_arm_night');
  assert.deepEqual(versHA({ type: 'media', entite: 'media_player.s' }, { lecture: false, volume: 20 }).map((x) => x.service), ['media_pause', 'volume_set']);
  assert.equal(versHA({ type: 'media', entite: 'media_player.s' }, { volume: 20 })[0].donnees.volume_level, 0.2);
  assert.equal(versHA({ type: 'aspirateur', entite: 'vacuum.r' }, { nettoie: false })[0].service, 'return_to_base');
});

// --- Mesures (température, humidité, puissance, énergie)
const mesure = (id) => maison.appareils.find((a) => a.id === id);

test('mesure : un genre inconnu est refusé, et aucune commande n’est acceptée', () => {
  const genre = { ...maison, appareils: [{ id: 'x', type: 'mesure', genre: 'pression', piece: 'salon' }] };
  assert.throws(() => verifierMaison(genre), /genre de mesure inconnu/);
  assert.throws(() => lireCommande(maison, { appareil: 'temperature-salon', valeur: 30 }), CommandeInvalide);
  assert.throws(() => lireCommande(maison, { appareil: 'temperature-salon' }), CommandeInvalide);
  assert.throws(() => commandesDe(maison, { type: 'mesure', valeur: 0 }), CommandeInvalide);
});

test('mesure simulée : la température suit le chauffage, la puissance les prises', () => {
  let etat = etatInitial(maison);
  assert.equal(etat['temperature-salon'].valeur, etat['chauffage-salon'].temperature);
  assert.ok(etat['temperature-bureau'].valeur < etat['temperature-salon'].valeur, 'une pièce sans chauffage est plus fraîche');
  const avant = etat['compteur-puissance'].valeur;
  etat = appliquer(etat, commandesDe(maison, { appareil: 'cafe', allume: true }));
  etat = avancer(maison, etat, 1);
  assert.equal(etat['compteur-puissance'].valeur, avant + 1200);
  for (let i = 0; i < 20; i++) etat = avancer(maison, etat, 1);
  assert.equal(etat['temperature-salon'].valeur, 20, 'le salon a rejoint sa consigne');
  assert.ok(etat['humidite-sdb'].valeur >= 30 && etat['humidite-sdb'].valeur <= 80);
});

test('mesure simulée : l’énergie du jour croît avec la puissance et repart de zéro à minuit', () => {
  let etat = etatInitial(maison);
  const watts = etat['compteur-puissance'].valeur;
  const depart = etat['compteur-energie'].valeur;
  etat = avancer(maison, etat, 1, enMinutes('12:00'), enMinutes('13:00'));
  assert.equal(etat['compteur-energie'].valeur, Math.round((depart + watts / 1000) * 1000) / 1000);
  etat = avancer(maison, etat, 1, enMinutes('23:50'), 1440 + 10);
  assert.equal(etat['compteur-energie'].valeur, Math.round((watts * 10) / 60) / 1000, 'minuit passé : seules les 10 min du jour comptent');
});

test('simulation : la tablette voit les mesures bouger après une commande', async () => {
  const sim = creerSimulation(maison, { minute: enMinutes('12:00') });
  const avant = sim.lire()['compteur-puissance'].valeur;
  await sim.agir({ appareil: 'cafe', allume: true });
  assert.equal(sim.lire()['compteur-puissance'].valeur, avant + 1200);
  const points = await sim.historique('compteur-puissance', 24);
  assert.equal(points.at(-1)[1], avant + 1200, 'la courbe finit sur la valeur actuelle');
  await assert.rejects(sim.historique('tv', 24), CommandeInvalide);
});

test('historique simulé : déterministe, 200 points au plus, plausible', () => {
  const etat = etatInitial(maison);
  for (const id of ['temperature-salon', 'humidite-sdb', 'compteur-puissance', 'compteur-energie']) {
    for (const heures of [1, 24, 168]) {
      const p = historiqueSimule(maison, etat, mesure(id), enMinutes('19:40'), heures, 1e12);
      assert.deepEqual(p, historiqueSimule(maison, etat, mesure(id), enMinutes('19:40'), heures, 1e12));
      assert.ok(p.length > 5 && p.length <= 200, `${id} ${heures} h : ${p.length} points`);
      assert.equal(p.at(-1)[0], 1e12);
      assert.ok(p[0][0] >= 1e12 - heures * 3600000);
      assert.ok(p.every(([, v]) => Number.isFinite(v) && v >= 0), id);
    }
  }
});

test('une demande d’historique vise une mesure, sur 1 à 168 heures', () => {
  assert.equal(demandeHistorique(maison, 'humidite-sdb', '48').heures, 48);
  assert.equal(demandeHistorique(maison, 'humidite-sdb', null).heures, 24);
  for (const h of ['0', '169', '2.5', 'x']) assert.throws(() => demandeHistorique(maison, 'humidite-sdb', h), CommandeInvalide);
  assert.throws(() => demandeHistorique(maison, 'lampe-salon', '24'), CommandeInvalide);
});

test('Home Assistant : une mesure se lit dans l’unité du hub, Wh convertis en kWh', () => {
  const energie = { type: 'mesure', genre: 'energie' };
  assert.deepEqual(depuisHA(energie, { state: '6420', attributes: { unit_of_measurement: 'Wh' } }), { valeur: 6.42 });
  assert.deepEqual(depuisHA(energie, { state: '6.42', attributes: { unit_of_measurement: 'kWh' } }), { valeur: 6.42 });
  assert.deepEqual(depuisHA({ type: 'mesure', genre: 'puissance' }, { state: '1.2', attributes: { unit_of_measurement: 'kW' } }), { valeur: 1200 });
  assert.deepEqual(depuisHA({ type: 'mesure', genre: 'temperature' }, { state: '19.5', attributes: { unit_of_measurement: '°C' } }), { valeur: 19.5 });
  assert.deepEqual(depuisHA(energie, { state: 'unavailable' }), { indisponible: true });
  assert.deepEqual(depuisHA(energie, { state: 'unknown' }), { indisponible: true });
  assert.deepEqual(depuisHA(energie, { state: 'erreur' }), { valeur: null }, 'un texte n’est pas un zéro');
  assert.deepEqual(versHA({ type: 'mesure', entite: 'sensor.x' }, {}), []);
});

test('Home Assistant : historique converti, trous sautés, prolongé jusqu’à maintenant, réduit', () => {
  const reponse = [[
    { entity_id: 'sensor.e', state: '1000', last_changed: '2026-12-16T00:00:00+00:00' },
    { state: 'unavailable', last_changed: '2026-12-16T01:00:00+00:00' },
    { state: '2500', last_changed: '2026-12-16T02:00:00+00:00' },
  ]];
  const fin = Date.parse('2026-12-16T03:00:00Z');
  assert.deepEqual(historiqueDepuisHA(reponse, 'Wh', fin), [
    [Date.parse('2026-12-16T00:00:00Z'), 1], [Date.parse('2026-12-16T02:00:00Z'), 2.5], [fin, 2.5],
  ]);
  assert.deepEqual(historiqueDepuisHA([], 'W'), []);
  const beaucoup = [Array.from({ length: 1000 }, (_, i) => ({ state: String(i), last_changed: new Date(i * 1000).toISOString() }))];
  const reduit = historiqueDepuisHA(beaucoup, 'W', 999000);
  assert.ok(reduit.length <= 200);
  assert.equal(reduit.at(-1)[0], 999000);
});

test('notifications et mode nuit : configurations facultatives, vérifiées au démarrage', () => {
  assert.doesNotThrow(() => verifierMaison({ ...maison, notifications: { services: ['notify.mobile_app_iphone', 'notify.mobile_app_pixel'] } }));
  assert.doesNotThrow(() => verifierMaison({ ...maison, notifications: { services: [] } }));
  for (const services of [undefined, 'notify.mobile_app_x', ['mobile_app_x'], ['light.salon'], ['notify.'], ['notify.a/../../states'], [42]]) {
    assert.throws(() => verifierMaison({ ...maison, notifications: { services } }), /notifications\.services/, JSON.stringify(services));
  }
  assert.doesNotThrow(() => verifierMaison({ ...maison, tablette: { nuit: { de: '22:00', a: '07:00' } } }));
  assert.doesNotThrow(() => verifierMaison({ ...maison, tablette: {} }), 'mode nuit facultatif');
  assert.throws(() => verifierMaison({ ...maison, tablette: { nuit: { de: '22:00' } } }), /tablette\.nuit : heure invalide/);
  assert.throws(() => verifierMaison({ ...maison, tablette: { nuit: { de: '24:00', a: '07:00' } } }), /tablette\.nuit/);
  assert.throws(() => verifierMaison({ ...maison, tablette: { nuit: { de: '07:00', a: '07:00' } } }), /plage vide/);
});

test('plage de nuit : début compris, fin exclue, par-dessus minuit et sur plusieurs jours', () => {
  const nuit = { de: '22:30', a: '06:30' };
  const dedans = (h) => dansPlage(enMinutes(h), nuit);
  assert.ok(dedans('22:30') && dedans('23:59') && dedans('00:00') && dedans('06:29'));
  assert.ok(!dedans('06:30') && !dedans('12:00') && !dedans('22:29'));
  assert.ok(dansPlage(3 * 1440 + enMinutes('01:00'), nuit), 'l’horloge de la maison compte depuis une origine');
  assert.ok(dansPlage(-60, nuit), 'minute négative : 23 h la veille');
  const sieste = { de: '13:00', a: '15:00' };
  assert.ok(dansPlage(enMinutes('14:00'), sieste) && !dansPlage(enMinutes('15:00'), sieste) && !dansPlage(enMinutes('02:00'), sieste));
});

test('une alerte encore affichée n’est ni doublée ni signalée deux fois', () => {
  const signalees = [];
  const vie = creerVie(() => 600, (alerte, au) => signalees.push([alerte.id, au.id]));
  const fuite = maison.automatismes.find((a) => a.id === 'fuite');
  vie.alerter(fuite);
  vie.alerter(fuite);
  assert.equal(vie.lire().alertes.length, 1);
  assert.equal(signalees.length, 1);
  vie.alerter(maison.automatismes.find((a) => a.id === 'fumee'));
  assert.equal(signalees.length, 2, 'un autre automatisme alerte à son tour');
  assert.ok(vie.acquitter(signalees[0][0]));
  assert.equal(signalees.length, 2, 'acquitter ne signale rien');
  vie.alerter(fuite);
  assert.equal(signalees.length, 3, 'après acquittement, la même fuite se signale de nouveau');
});

// --- Caméras
const avecCamera = (camera) => ({ ...maison, appareils: [...maison.appareils, { id: 'cam', type: 'camera', piece: 'salon', nom: 'Cam', ...camera }] });

test('caméra : déclarée par Home Assistant ou par go2rtc, l’un ou l’autre, adresse en http(s)', () => {
  assert.doesNotThrow(() => verifierMaison(avecCamera({ entite: 'camera.jardin' })));
  assert.doesNotThrow(() => verifierMaison(avecCamera({ go2rtc: { url: 'http://127.0.0.1:1984', source: 'jardin' } })));
  assert.doesNotThrow(() => verifierMaison(avecCamera({ go2rtc: { url: 'https://nvr.local/', source: 'jardin' } })));
  assert.throws(() => verifierMaison(avecCamera({})), /l'un des deux/);
  assert.throws(() => verifierMaison(avecCamera({ entite: 'camera.jardin', go2rtc: { url: 'http://x', source: 'y' } })), /l'un des deux/);
  assert.throws(() => verifierMaison(avecCamera({ entite: 'camera.x/../../api/states' })), /camera\.xxx/);
  assert.throws(() => verifierMaison(avecCamera({ entite: 'light.salon' })), /camera\.xxx/);
  for (const url of ['ftp://nvr.local', 'file:///etc/passwd', 'javascript:alert(1)', '127.0.0.1:1984', '', undefined]) {
    assert.throws(() => verifierMaison(avecCamera({ go2rtc: { url, source: 'jardin' } })), /http:\/\/ ou https:\/\//, String(url));
  }
  assert.throws(() => verifierMaison(avecCamera({ go2rtc: { url: 'http://127.0.0.1:1984' } })), /source manquant/);
});

test('caméra : lecture seule, toute commande est refusée', () => {
  assert.throws(() => lireCommande(maison, { appareil: 'camera-entree', allume: true }), CommandeInvalide);
  assert.throws(() => lireCommande(maison, { appareil: 'camera-entree' }), CommandeInvalide);
  assert.throws(() => verifierMaison({ ...maison, ambiances: [{ id: 'a', commandes: [{ type: 'camera', allume: false }] }] }), /ne s'applique pas/);
});

test('caméra simulée : image SVG avec le nom échappé et l’heure de la maison', async () => {
  const svg = dessinCamera({ nom: { fr: 'Entrée <b>&', en: 'Door' } }, 14 * 60 + 32, 'fr');
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.ok(svg.includes('Entrée &#60;b&#62;&#38;') && !svg.includes('<b>'));
  assert.ok(svg.includes('>14:32<'));
  assert.ok(dessinCamera({ nom: { fr: 'Entrée', en: 'Door' } }, 0, 'en').includes('>Door<'));
  const sim = creerSimulation(maison, { minute: 8 * 60 + 5 });
  const url = sim.urlImage('camera-entree', 'en');
  assert.ok(url.startsWith('data:image/svg+xml;charset=utf-8,'));
  assert.ok(decodeURIComponent(url.split(',')[1]).includes('>Entrance<') && url.includes('08%3A05'));
  assert.throws(() => sim.urlImage('lampe-salon'), CommandeInvalide);
  assert.deepEqual(sim.lire()['camera-entree'], {});
});

test('caméra : adresse amont tirée de la configuration, jeton seulement vers Home Assistant', () => {
  const ha = { url: 'http://ha.local:8123/', jeton: 'secret' };
  assert.deepEqual(amontCamera({ entite: 'camera.entree' }, false, ha), { url: 'http://ha.local:8123/api/camera_proxy/camera.entree', entetes: { Authorization: 'Bearer secret' } });
  assert.equal(amontCamera({ entite: 'camera.entree' }, true, ha).url, 'http://ha.local:8123/api/camera_proxy_stream/camera.entree');
  const go2rtc = { go2rtc: { url: 'http://127.0.0.1:1984/', source: 'porte & jardin' } };
  assert.deepEqual(amontCamera(go2rtc, false, ha), { url: 'http://127.0.0.1:1984/api/frame.jpeg?src=porte%20%26%20jardin', entetes: {} });
  assert.equal(amontCamera(go2rtc, true, ha).url, 'http://127.0.0.1:1984/api/stream.mjpeg?src=porte%20%26%20jardin');
  // L'état HA d'une caméra porte un access_token : il ne doit jamais atteindre la tablette.
  assert.deepEqual(depuisHA({ type: 'camera', entite: 'camera.entree' }, { state: 'idle', attributes: { access_token: 'x' } }), {});
});

test('températures : la zone de confort donne la couleur', async () => {
  const { zoneTemperature, verifierMaison } = await import('../interface/modele.js');
  assert.deepEqual([15, 17, 18, 22, 22.5, 25, 25.5].map((t) => zoneTemperature(t)),
    ['froid', 'frais', 'confort', 'confort', 'chaud', 'chaud', 'brulant']);
  assert.equal(zoneTemperature(null), null);
  assert.equal(zoneTemperature(20, { min: 21, max: 24 }), 'frais');
  const base = { pieces: [{ id: 'p', nom: 'P' }], appareils: [] };
  assert.doesNotThrow(() => verifierMaison({ ...base, confort: { min: 19, max: 23 } }));
  assert.throws(() => verifierMaison({ ...base, confort: { min: 23, max: 19 } }), /confort/);
});

// --- Météo
test('météo : lecture seule, sans pièce obligatoire, mais une pièce déclarée doit exister', () => {
  assert.throws(() => lireCommande(maison, { appareil: 'meteo', temperature: 30 }), CommandeInvalide);
  const sans = { pieces: [{ id: 'a' }], appareils: [{ id: 'm', type: 'meteo', entite: 'weather.x' }] };
  assert.doesNotThrow(() => verifierMaison(sans));
  assert.throws(() => verifierMaison({ ...sans, appareils: [{ ...sans.appareils[0], piece: 'grenier' }] }), /pièce inconnue/);
});

test('météo simulée : même temps pour une même minute, plus chaud l’après-midi, cinq jours de prévisions', () => {
  const jour = 30 * 1440;
  const midi = meteoSimulee(jour + 900, 4);
  assert.deepEqual(meteoSimulee(jour + 900, 4), midi);
  assert.ok(midi.temperature > meteoSimulee(jour + 180, 4).temperature);
  assert.equal(midi.previsions.length, 5);
  assert.deepEqual(midi.previsions.map((p) => p.jour), [5, 6, 0, 1, 2]);
  for (const p of midi.previsions) assert.ok(p.min < p.max && typeof p.condition === 'string');
  // Le jour même : la température reste entre la mini et la maxi annoncées la veille.
  const veille = meteoSimulee(jour - 600, 3).previsions[0];
  for (let m = 0; m < 1440; m += 60) {
    const t = meteoSimulee(jour + m, 4).temperature;
    assert.ok(t >= veille.min - 0.05 && t <= veille.max + 0.05, `${t} hors de ${veille.min}–${veille.max}`);
  }
  // Pas de soleil la nuit.
  for (let j = 0; j < 9; j += 1) assert.notEqual(meteoSimulee(j * 1440 + 60).condition, 'sunny');
});

test('météo simulée : la maison d’exemple en a une, qui suit l’horloge de la démo', () => {
  const debut = etatInitial(maison, enMinutes('19:40'));
  assert.equal(typeof debut.meteo.temperature, 'number');
  const plusTard = avancer(maison, debut, 1, enMinutes('19:40'), enMinutes('19:40') + 600);
  assert.notDeepEqual(plusTard.meteo, debut.meteo);
  assert.deepEqual(plusTard.meteo, { ...meteoSimulee(enMinutes('19:40') + 600) });
});

test('Home Assistant : météo du moment, vent en km/h, prévisions à partir de demain', () => {
  const e = depuisHA({ type: 'meteo' }, { state: 'rainy', attributes: { temperature: 9.5, humidity: 88, wind_speed: 5, wind_speed_unit: 'm/s' } });
  assert.deepEqual(e, { condition: 'rainy', temperature: 9.5, humidite: 88, vent: 18, previsions: undefined });
  assert.deepEqual(depuisHA({ type: 'meteo' }, { state: 'unavailable' }), { indisponible: true });
  const maintenant = new Date(2026, 11, 17, 10).getTime();
  const jourJ = (d) => new Date(2026, 11, d, 12).toISOString();
  const liste = [17, 18, 19, 20, 21, 22, 23].map((d) => ({ datetime: jourJ(d), condition: 'cloudy', temperature: d - 10, templow: d - 15, precipitation: 0 }));
  const p = previsionsDepuisHA(liste, maintenant);
  assert.equal(p.length, 5);
  assert.deepEqual(p[0], { jour: new Date(2026, 11, 18).getDay(), condition: 'cloudy', max: 8, min: 3, pluie: 0 });
  assert.deepEqual(previsionsDepuisHA(undefined), []);
  // Ancien HA : les prévisions sont encore un attribut.
  const futur = [1, 2, 3, 4, 5, 6].map((k) => ({ datetime: new Date(Date.now() + k * 86400000).toISOString(), condition: 'sunny', temperature: 20, templow: 10 }));
  assert.equal(depuisHA({ type: 'meteo' }, { state: 'sunny', attributes: { forecast: futur } }).previsions.length, 5);
});
