// Pannes : un appareil, un certificat ou une extension en défaut ne doit pas emporter le reste de la maison.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifierMaison, commandesDe, CommandeInvalide } from '../interface/modele.js';
import { creerHomeAssistant } from '../serveur/homeassistant.js';

const SERVEUR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'serveur', 'index.js');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const attendre = async (condition, ms = 3000) => {
  for (const fin = Date.now() + ms; !condition() && Date.now() < fin;) await pause(10);
};

// Faux Home Assistant : `repondre(req, res)` rend true quand il s'est chargé de la réponse.
async function fauxHA(etats, repondre = () => false) {
  const appels = [];
  const ha = http.createServer((req, res) => {
    req.resume().on('end', () => {
      appels.push(req.url);
      if (repondre(req, res)) return;
      res.setHeader('Content-Type', 'application/json');
      res.end(req.url === '/api/states' ? JSON.stringify(liste(etats)) : '[]');
    });
  });
  await new Promise((ok) => ha.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${ha.address().port}`, appels, fermer: () => { ha.closeAllConnections(); ha.close(); } };
}
const liste = (etats) => Object.entries(etats).map(([entity_id, state]) => ({ entity_id, state, attributes: {} }));

const MAISON = {
  nom: 'Essai',
  pieces: [{ id: 'entree', nom: 'Entrée' }],
  appareils: [
    { id: 'lampe', type: 'lampe', piece: 'entree', nom: 'Lampe', entite: 'light.lampe' },
    { id: 'porte', type: 'serrure', piece: 'entree', nom: 'Porte', entite: 'lock.porte' },
    { id: 'alarme', type: 'alarme', piece: 'entree', nom: 'Alarme', entite: 'alarm_control_panel.maison' },
  ],
  ambiances: [{ id: 'depart', nom: 'Départ', commandes: [
    { appareil: 'lampe', allume: false }, { appareil: 'porte', verrouille: true }, { appareil: 'alarme', mode: 'absence' },
  ] }],
};
const ETATS = { 'light.lampe': 'off', 'lock.porte': 'locked', 'alarm_control_panel.maison': 'armed_away' };
const maison = () => verifierMaison(structuredClone(MAISON));

test('ambiance : un appareil en panne n’empêche ni de verrouiller ni d’armer, et il est nommé', async () => {
  const ha = await fauxHA(ETATS, (req, res) => req.url === '/api/services/light/turn_off' && !!res.writeHead(500).end());
  try {
    const source = await creerHomeAssistant(maison(), { url: ha.url, jeton: 'x', intervalle: 60000 });
    const r = await source.agir({ ambiance: 'depart' });
    assert.ok(ha.appels.includes('/api/services/lock/lock'), 'porte verrouillée');
    assert.ok(ha.appels.includes('/api/services/alarm_control_panel/alarm_arm_away'), 'alarme armée');
    assert.deepEqual(r.nonConfirmes, ['lampe']);
    await assert.rejects(source.agir({ appareil: 'lampe', allume: false }), /HTTP 500/, 'seule en cause : l’erreur reste une erreur');
  } finally { ha.fermer(); }
});

test('relecture en retard : elle n’écrase pas une plus récente', async () => {
  let lectures = 0;
  const ha = await fauxHA(ETATS, (req, res) => {
    if (req.url !== '/api/states') return false;
    lectures += 1;
    const n = lectures;
    // La 2e lecture part avant la commande et répond après la 3e, avec l'ancien état.
    setTimeout(() => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(liste({ ...ETATS, 'light.lampe': n >= 3 ? 'on' : 'off' })));
    }, n === 2 ? 400 : 0);
    return true;
  });
  try {
    const source = await creerHomeAssistant(maison(), { url: ha.url, jeton: 'x', intervalle: 300 });
    const vus = [];
    source.ecouter((e) => vus.push(e.lampe.allume));
    await attendre(() => lectures === 2);
    await source.agir({ appareil: 'lampe', allume: true });
    await pause(600);
    assert.deepEqual(vus, [true], 'la lampe ne se rallume pas puis s’éteint à l’écran');
  } finally { ha.fermer(); }
});

test('prévisions refusées au démarrage de Home Assistant : redemandées avant 30 min', async (t) => {
  let pret = false;
  const ha = await fauxHA({ ...ETATS, 'weather.maison': 'sunny' }, (req, res) => /get_forecasts/.test(req.url) && !pret && !!res.writeHead(400).end());
  const m = structuredClone(MAISON);
  m.appareils.push({ id: 'meteo', type: 'meteo', piece: 'entree', nom: 'Météo', entite: 'weather.maison' });
  const demandes = () => ha.appels.filter((u) => /get_forecasts/.test(u)).length;
  try {
    await creerHomeAssistant(verifierMaison(m), { url: ha.url, jeton: 'x', intervalle: 50 });
    await attendre(() => demandes() === 1);
    await pause(200);
    assert.equal(demandes(), 1, 'pas à chaque relecture');
    pret = true;
    const vraie = Date.now;
    t.mock.method(Date, 'now', () => vraie() + 6 * 60000);
    const fin = vraie() + 2000;
    while (demandes() < 2 && vraie() < fin) await pause(20);
    assert.equal(demandes(), 2);
  } finally { ha.fermer(); }
});

test('commande portant un nom hérité d’Object : refusée, pas une panne', () => {
  for (const cle of ['constructor', 'toString', '__proto__']) {
    assert.throws(() => commandesDe(maison(), JSON.parse(`{"appareil":"lampe","${cle}":1}`)), CommandeInvalide, cle);
  }
});

function lancer(env) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const p = spawn(process.execPath, [SERVEUR], { env: { ...process.env, HA_URL: '', HA_TOKEN: '', EXTENSION: '', PORT: String(port), ...env } });
  const s = { port, sortie: '', code: null, arreter: () => p.kill() };
  for (const flux of [p.stdout, p.stderr]) flux.on('data', (d) => { s.sortie += d; });
  p.on('exit', (code) => { s.code = code; });
  return s;
}

test('https : un certificat abîmé laisse le hub en http', async () => {
  const dossier = mkdtempSync(path.join(tmpdir(), 'hub-tls-'));
  const abime = path.join(dossier, 'abime.pem');
  writeFileSync(abime, 'renouvellement coupé en route');
  const s = lancer({ HTTPS_PORT: '1', HTTPS_CERT: abime, HTTPS_CLE: abime });
  try {
    await attendre(() => /https désactivé/.test(s.sortie) || s.code !== null, 5000);
    assert.equal(s.code, null, 'le hub tourne toujours');
    assert.equal((await fetch(`http://127.0.0.1:${s.port}/api/maison`)).status, 200);
  } finally { s.arreter(); }
});

test('extension dont le WebSocket plante : la connexion est coupée, le hub reste debout', async () => {
  for (const corps of ['throw new Error("cassé")', 'return Promise.reject(new Error("cassé"))']) {
    const dossier = mkdtempSync(path.join(tmpdir(), 'hub-ext-'));
    writeFileSync(path.join(dossier, 'package.json'), '{"type":"module"}');
    writeFileSync(path.join(dossier, 'serveur.js'), `export function upgrade() { ${corps}; }`);
    const s = lancer({ EXTENSION: dossier });
    try {
      await attendre(() => s.sortie.includes('[hub]'), 5000);
      const client = net.connect(s.port, '127.0.0.1', () => client.write('GET /ws HTTP/1.1\r\nHost: hub\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n'));
      let ferme = false;
      client.on('error', () => {}).on('close', () => { ferme = true; });
      await attendre(() => ferme);
      await pause(100);
      assert.equal(s.code, null, corps);
      assert.ok(ferme, 'connexion coupée');
      assert.equal((await fetch(`http://127.0.0.1:${s.port}/api/maison`)).status, 200);
      client.destroy();
    } finally { s.arreter(); }
  }
});

// fetch n'accepte pas de changer l'en-tête Host : on passe par http.
const demander = (port, options, corps) => new Promise((ok, ko) => {
  const r = http.request({ port, host: '127.0.0.1', ...options }, (rep) => {
    let texte = '';
    rep.on('data', (d) => { texte += d; }).on('end', () => ok({ code: rep.statusCode, texte }));
  });
  r.on('error', ko).end(corps);
});

test('nom d’hôte : le hub ne répond qu’aux adresses, aux noms locaux et à HOTES', async () => {
  const dossier = mkdtempSync(path.join(tmpdir(), 'hub-ext-'));
  writeFileSync(path.join(dossier, 'package.json'), '{"type":"module"}');
  writeFileSync(path.join(dossier, 'serveur.js'), 'export function upgrade(req, socket) { socket.end("HTTP/1.1 101 ok\\r\\n\\r\\n"); }');
  const s = lancer({ EXTENSION: dossier, HOTES: ' Hub.Exemple.fr, autre.exemple.fr' });
  const code = async (Host, path = '/api/maison') => (await demander(s.port, { path, headers: { Host } })).code;
  try {
    await attendre(() => s.sortie.includes('[hub]'), 5000);
    for (const h of ['127.0.0.1:8088', '192.168.1.20', '[::1]:8088', '[fe80::1]', 'localhost:8088', 'raspberrypi', 'pi.local', 'PI.LOCAL.:8088', 'hub.home.arpa', 'pi.reseau.ts.net:8443', 'hub.exemple.fr:8443']) assert.equal(await code(h), 200, h);
    for (const h of ['pirate.example', '192.168.1.20.pirate.example', 'local.pirate.example', 'pirate.maison', 'xlocal.fr', 'hub.exemple.fr.pirate.example', 'pirate.example:8088']) assert.equal(await code(h), 421, h);
    assert.equal(await code('pirate.example', '/'), 421, 'les pages aussi');
    const ws = (hote) => new Promise((ok) => {
      let recu = '';
      const c = net.connect(s.port, '127.0.0.1', () => c.write(`GET /ws HTTP/1.1\r\nHost: ${hote}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n`));
      c.on('data', (d) => { recu += d; }).on('error', () => {}).on('close', () => ok(recu));
    });
    assert.match(await ws('pi.local'), /101/);
    assert.equal(await ws('pirate.example'), '');
    assert.equal(await ws(''), '', 'sans nom');
  } finally { s.arreter(); }
});

test('requête trop longue : refusée avec sa réponse, le hub reste joignable', async () => {
  const s = lancer({});
  try {
    await attendre(() => s.sortie.includes('[hub]'), 5000);
    const r = await demander(s.port, { method: 'POST', path: '/api/action', headers: { 'Content-Type': 'application/json' } }, JSON.stringify({ appareil: 'x'.repeat(2e6) }));
    assert.equal(r.code, 400);
    assert.match(r.texte, /trop longue/);
    assert.equal((await fetch(`http://127.0.0.1:${s.port}/api/maison`)).status, 200);
  } finally { s.arreter(); }
});

test('appareil sans entité : nommé au démarrage, sans gêner les autres', async (t) => {
  const ha = await fauxHA(ETATS);
  const erreurs = t.mock.method(console, 'error', () => {});
  const m = structuredClone(MAISON);
  delete m.appareils[1].entite;
  try {
    const source = await creerHomeAssistant(verifierMaison(m), { url: ha.url, jeton: 'x', intervalle: 60000 });
    assert.match(erreurs.mock.calls[0].arguments[0], /toujours indisponibles : porte$/);
    assert.deepEqual([source.lire().porte.indisponible, source.lire().lampe.allume], [true, false]);
  } finally { ha.fermer(); }
});
