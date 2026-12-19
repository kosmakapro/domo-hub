// Point d'extension du serveur : les routes du hub passent d'abord, l'extension reçoit le reste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SERVEUR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'serveur', 'index.js');

async function demarrer(env) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const p = spawn(process.execPath, [SERVEUR], { env: { ...process.env, HA_URL: '', HA_TOKEN: '', PORT: String(port), ...env } });
  let erreurs = '';
  p.stderr.on('data', (d) => { erreurs += d; });
  await new Promise((ok, ko) => {
    p.stdout.on('data', (d) => { if (String(d).includes('[hub]')) ok(); });
    p.on('exit', (code) => ko(new Error(`serveur arrêté (${code})`)));
  });
  const lire = async (chemin, options) => { const r = await fetch(`http://127.0.0.1:${port}${chemin}`, { ...options, headers: { 'Content-Type': 'application/json', ...options?.headers } }); return { code: r.status, texte: await r.text(), entetes: r.headers }; };
  return { lire, base: `http://127.0.0.1:${port}`, erreurs: () => erreurs, arreter: () => p.kill() };
}

test('avec une extension : ses fichiers, puis tout ce que le hub ne connaît pas', async () => {
  const dossier = mkdtempSync(path.join(tmpdir(), 'hub-ext-'));
  mkdirSync(path.join(dossier, 'interface'));
  writeFileSync(path.join(dossier, 'interface', 'tablette.js'), 'export const panneaux = () => [];');
  writeFileSync(path.join(dossier, 'serveur.js'), "export function requete(req, res) { res.end('relais ' + req.url); return true; }");
  const s = await demarrer({ EXTENSION: dossier });
  try {
    assert.equal(JSON.parse((await s.lire('/api/maison')).texte).extension, true);
    assert.equal((await s.lire('/extension/tablette.js')).texte, 'export const panneaux = () => [];');
    assert.match((await s.lire('/tablette.js')).texte, /monterTablette/, 'les fichiers du hub passent avant l’extension');
    assert.equal((await s.lire('/api/printers?x=1')).texte, 'relais /api/printers?x=1');
    assert.equal((await s.lire('/app.js')).texte, 'relais /app.js');
  } finally { s.arreter(); }
});

test('sans extension : rien n’est relayé', async () => {
  const s = await demarrer({ EXTENSION: '' });
  try {
    assert.equal(JSON.parse((await s.lire('/api/maison')).texte).extension, false);
    assert.equal((await s.lire('/api/printers')).code, 404);
    assert.equal((await s.lire('/app.js')).code, 404);
  } finally { s.arreter(); }
});

test('historique en simulation : une courbe par mesure, et rien pour le reste', async () => {
  const s = await demarrer({ EXTENSION: '' });
  try {
    const r = await s.lire('/api/historique?appareil=compteur-energie&heures=24');
    assert.equal(r.code, 200);
    const { points } = JSON.parse(r.texte);
    assert.ok(points.length > 100 && points.length <= 200);
    assert.ok(points.every(([t, v]) => Number.isInteger(t) && Number.isFinite(v)));
    assert.equal((await s.lire('/api/historique?appareil=compteur-energie&heures=169')).code, 400);
    assert.equal((await s.lire('/api/historique?appareil=lampe-salon&heures=24')).code, 400);
    assert.equal((await s.lire('/api/historique')).code, 400);
    const commande = { method: 'POST', body: JSON.stringify({ appareil: 'temperature-salon', valeur: 25 }) };
    assert.equal((await s.lire('/api/action', commande)).code, 400, 'une mesure ne se commande pas');
  } finally { s.arreter(); }
});

test('commandes : un autre site ne peut pas en poster (texte ou formulaire refusés, aucune autorisation CORS)', async () => {
  const s = await demarrer({});
  try {
    const commande = { method: 'POST', body: JSON.stringify({ appareil: 'tv', allume: false }) };
    assert.equal((await s.lire('/api/action', commande)).code, 200);
    for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
      assert.equal((await s.lire('/api/action', { ...commande, headers: { 'Content-Type': type } })).code, 400, type);
    }
    const accord = await s.lire('/api/action', { method: 'OPTIONS', headers: { Origin: 'https://ailleurs.example', 'Access-Control-Request-Method': 'POST' } });
    assert.equal(accord.entetes.get('access-control-allow-origin'), null);
  } finally { s.arreter(); }
});

test('historique par Home Assistant : jeton gardé par le hub, Wh convertis en kWh', async () => {
  const recues = [];
  const ha = http.createServer((req, res) => {
    recues.push({ url: req.url, auth: req.headers.authorization });
    res.setHeader('Content-Type', 'application/json');
    if (req.url === '/api/states') {
      return res.end(JSON.stringify([{ entity_id: 'sensor.compteur_energie_jour', state: '6420', attributes: { unit_of_measurement: 'Wh' } }]));
    }
    return res.end(JSON.stringify([[
      { entity_id: 'sensor.compteur_energie_jour', state: '1500', last_changed: new Date(Date.now() - 3600000).toISOString() },
      { state: '6420', last_changed: new Date().toISOString() },
    ]]));
  });
  await new Promise((ok) => ha.listen(0, '127.0.0.1', ok));
  const s = await demarrer({ EXTENSION: '', HA_URL: `http://127.0.0.1:${ha.address().port}`, HA_TOKEN: 'jeton-secret' });
  try {
    const { etat } = JSON.parse((await s.lire('/api/maison')).texte);
    assert.deepEqual(etat['compteur-energie'], { valeur: 6.42 });
    assert.deepEqual(etat['compteur-puissance'], { indisponible: true }, 'absente de HA : indisponible, pas 0 W');
    const r = await s.lire('/api/historique?appareil=compteur-energie&heures=6');
    assert.equal(r.code, 200);
    assert.ok(!r.texte.includes('jeton-secret'));
    assert.deepEqual(JSON.parse(r.texte).points.map((p) => p[1]).slice(0, 2), [1.5, 6.42]);
    const appel = recues.find((x) => x.url.startsWith('/api/history/period/'));
    assert.match(appel.url, /\?filter_entity_id=sensor\.compteur_energie_jour&minimal_response&no_attributes$/);
    assert.ok(Math.abs(Date.parse(decodeURIComponent(appel.url.split('/')[4].split('?')[0])) - (Date.now() - 6 * 3600000)) < 60000);
    assert.equal(appel.auth, 'Bearer jeton-secret');
  } finally { s.arreter(); ha.close(); }
});

// --- Alertes sur le téléphone, contre un faux Home Assistant qui note chaque appel de service.
const attendre = async (condition, ms = 3000) => {
  for (const fin = Date.now() + ms; !condition() && Date.now() < fin;) await new Promise((r) => setTimeout(r, 50));
};
async function fauxHA(etats) {
  const appels = [];
  const ha = http.createServer((req, res) => {
    let corps = '';
    req.on('data', (b) => { corps += b; });
    req.on('end', () => {
      appels.push({ url: req.url, corps: JSON.parse(corps || 'null') });
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/api/states') return res.end(JSON.stringify(Object.entries(etats).map(([entity_id, state]) => ({ entity_id, state, attributes: {} }))));
      // Un téléphone sur deux refuse : l'autre doit être prévenu quand même.
      res.statusCode = req.url.endsWith('/mobile_app_b') ? 500 : 200;
      return res.end('[]');
    });
  });
  await new Promise((ok) => ha.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${ha.address().port}`, appels, notifs: () => appels.filter((a) => a.url.startsWith('/api/services/notify/')), fermer: () => ha.close() };
}
function maisonNotifiee() {
  const maison = JSON.parse(readFileSync(path.join(path.dirname(SERVEUR), '..', 'maison.exemple.json'), 'utf8'));
  const fichier = path.join(mkdtempSync(path.join(tmpdir(), 'hub-notif-')), 'maison.json');
  writeFileSync(fichier, JSON.stringify({ ...maison, notifications: { services: ['notify.mobile_app_a', 'notify.mobile_app_b'] } }));
  return fichier;
}

test('nouvelle alerte : un appel par téléphone, puis rien tant qu’elle reste affichée ni à l’acquittement', async () => {
  const etats = { 'binary_sensor.sdb_fuite': 'off', 'switch.salon_tv': 'off', 'switch.sdb_lave_linge': 'on' };
  const ha = await fauxHA(etats);
  const s = await demarrer({ EXTENSION: '', MAISON: maisonNotifiee(), HA_URL: ha.url, HA_TOKEN: 'jeton' });
  // Une commande fait relire Home Assistant aussitôt, sans attendre la relecture des 3 s.
  const relire = () => s.lire('/api/action', { method: 'POST', body: JSON.stringify({ appareil: 'tv', allume: false }) });
  try {
    etats['binary_sensor.sdb_fuite'] = 'on';
    await relire();
    await attendre(() => ha.notifs().length >= 2);
    assert.deepEqual(ha.notifs().map((a) => a.url).sort(), ['/api/services/notify/mobile_app_a', '/api/services/notify/mobile_app_b']);
    const { corps } = ha.notifs()[0];
    assert.equal(corps.title, 'Domo Hub');
    assert.match(corps.message, /^Fuite d'eau : lave-linge coupé · \d\d:\d\d$/);
    assert.deepEqual(corps.data, { tag: 'fuite', push: { 'interruption-level': 'time-sensitive' } });
    assert.ok(ha.appels.some((a) => a.url === '/api/services/switch/turn_off' && a.corps.entity_id === 'switch.sdb_lave_linge'), 'l’échec d’un téléphone ne bloque pas l’automatisme');
    await attendre(() => /notification notify\.mobile_app_b : Home Assistant : HTTP 500/.test(s.erreurs()));
    assert.match(s.erreurs(), /\[hub\] notification notify\.mobile_app_b : Home Assistant : HTTP 500/);

    // La fuite retombe puis repart avant qu'on ait appuyé sur « Compris » : pas de second appel.
    etats['binary_sensor.sdb_fuite'] = 'off';
    await relire();
    etats['binary_sensor.sdb_fuite'] = 'on';
    await relire();
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(ha.notifs().length, 2);
    const { vie } = JSON.parse((await s.lire('/api/maison')).texte);
    assert.equal(vie.alertes.length, 1);

    assert.equal((await s.lire('/api/action', { method: 'POST', body: JSON.stringify({ acquitter: vie.alertes[0].id }) })).code, 200);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(ha.notifs().length, 2, 'acquitter n’envoie rien');

    etats['binary_sensor.sdb_fuite'] = 'off';
    await relire();
    etats['binary_sensor.sdb_fuite'] = 'on';
    await relire();
    await attendre(() => ha.notifs().length >= 4);
    assert.equal(ha.notifs().length, 4, 'acquittée, la fuite suivante prévient de nouveau');
  } finally { s.arreter(); ha.fermer(); }
});

test('simulation : aucune notification, même avec HA_URL et des services déclarés', async () => {
  const ha = await fauxHA({});
  // Sans jeton, le hub simule la maison : HA_URL seule ne doit rien faire partir.
  const s = await demarrer({ EXTENSION: '', MAISON: maisonNotifiee(), HA_URL: ha.url, HA_TOKEN: '' });
  try {
    const r = await s.lire('/api/simuler', { method: 'POST', body: JSON.stringify({ appareil: 'fuite-sdb', actif: true }) });
    assert.equal(JSON.parse(r.texte).vie.alertes.length, 1);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal(ha.appels.length, 0, 'pas même une lecture de Home Assistant');
  } finally { s.arreter(); ha.fermer(); }
});

// --- Caméras, contre de fausses caméras locales : aucune vraie image n'est lue.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
// Sert une image fixe, un flux MJPEG sans fin, ou du HTML (amont mal réglé) ; note chaque requête et
// chaque direct coupé. Joue aussi le Home Assistant du hub : /api/states rend une maison vide.
async function fausseCamera() {
  const recues = [];
  let coupes = 0;
  const srv = http.createServer((req, res) => {
    recues.push({ url: req.url, auth: req.headers.authorization });
    if (req.url === '/api/states') { res.setHeader('Content-Type', 'application/json'); return res.end('[]'); }
    if (req.url.includes('html')) { res.setHeader('Content-Type', 'text/html'); return res.end('<script>alert(1)</script>'); }
    if (!/stream/.test(req.url)) { res.setHeader('Content-Type', 'image/jpeg'); return res.end(JPEG); }
    res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=frame' });
    const image = () => res.write(Buffer.concat([Buffer.from(`--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ${JPEG.length}\r\n\r\n`), JPEG, Buffer.from('\r\n')]));
    image();
    const tic = setInterval(image, 100);
    res.on('close', () => { clearInterval(tic); coupes += 1; });
    return undefined;
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${srv.address().port}`, recues, coupes: () => coupes, fermer: () => { srv.closeAllConnections(); srv.close(); } };
}

// Lit le début d'un direct puis s'en va, comme une tablette qui ferme le direct.
async function premierMorceau(url) {
  const fin = new AbortController();
  const r = await fetch(url, { signal: fin.signal });
  const { value } = await r.body.getReader().read();
  fin.abort();
  return { code: r.status, type: r.headers.get('content-type'), cache: r.headers.get('cache-control'), morceau: Buffer.from(value).toString('latin1') };
}

test('caméras : go2rtc et Home Assistant relayés tels quels, jeton seulement vers Home Assistant, amont coupé au départ du client', async () => {
  const go2rtc = await fausseCamera();
  const ha = await fausseCamera();
  const maison = JSON.parse(readFileSync(path.join(path.dirname(SERVEUR), '..', 'maison.exemple.json'), 'utf8'));
  maison.appareils.push(
    { id: 'camera-porte', type: 'camera', piece: 'salon', nom: 'Porte', go2rtc: { url: `${go2rtc.url}/`, source: 'porte d’entrée' } },
    { id: 'camera-piege', type: 'camera', piece: 'salon', nom: 'Piège', go2rtc: { url: go2rtc.url, source: 'html' } },
  );
  const fichier = path.join(mkdtempSync(path.join(tmpdir(), 'hub-cam-')), 'maison.json');
  writeFileSync(fichier, JSON.stringify(maison));
  const s = await demarrer({ EXTENSION: '', MAISON: fichier, HA_URL: ha.url, HA_TOKEN: 'jeton-secret' });
  try {
    for (const [id, faux, chemin] of [
      ['camera-porte', go2rtc, '/api/frame.jpeg?src=porte%20d%E2%80%99entr%C3%A9e'],
      ['camera-entree', ha, '/api/camera_proxy/camera.entree'],
    ]) {
      const r = await fetch(`${s.base}/api/camera/${id}/image?t=1`);
      assert.equal(r.status, 200, id);
      assert.equal(r.headers.get('content-type'), 'image/jpeg');
      assert.equal(r.headers.get('cache-control'), 'no-store');
      assert.deepEqual(Buffer.from(await r.arrayBuffer()), JPEG);
      assert.ok(faux.recues.some((x) => x.url === chemin), `${id} : ${chemin}`);
    }
    for (const [id, faux, chemin] of [
      ['camera-porte', go2rtc, '/api/stream.mjpeg?src=porte%20d%E2%80%99entr%C3%A9e'],
      ['camera-entree', ha, '/api/camera_proxy_stream/camera.entree'],
    ]) {
      const avant = faux.coupes();
      const d = await premierMorceau(`${s.base}/api/camera/${id}/direct`);
      assert.equal(d.code, 200);
      assert.equal(d.type, 'multipart/x-mixed-replace; boundary=frame');
      assert.equal(d.cache, 'no-store');
      assert.ok(d.morceau.startsWith('--frame'));
      assert.ok(faux.recues.some((x) => x.url === chemin), `${id} : ${chemin}`);
      await attendre(() => faux.coupes() > avant);
      assert.equal(faux.coupes(), avant + 1, `${id} : le direct amont est coupé quand le client part`);
    }
    assert.ok(go2rtc.recues.every((x) => x.auth === undefined), 'go2rtc ne reçoit jamais le jeton');
    assert.ok(ha.recues.every((x) => x.auth === 'Bearer jeton-secret'));

    assert.equal((await s.lire('/api/camera/camera-piege/image')).code, 502, 'un amont qui rend du HTML n’est pas relayé');
    assert.equal((await s.lire('/api/camera/inconnue/image')).code, 404);
    assert.equal((await s.lire('/api/camera/lampe-salon/direct')).code, 404, 'un appareil qui n’est pas une caméra');
    assert.equal((await s.lire('/api/camera/%E0%A4/image')).code, 404);
    const { maison: publique, etat } = JSON.parse((await s.lire('/api/maison')).texte);
    assert.ok(!JSON.stringify(publique).includes(go2rtc.url), 'les adresses go2rtc restent sur le serveur');
    assert.deepEqual(etat['camera-porte'], {});
    assert.equal((await s.lire('/api/action', { method: 'POST', body: JSON.stringify({ appareil: 'camera-entree', allume: true }) })).code, 400);
  } finally { s.arreter(); go2rtc.fermer(); ha.fermer(); }
});

test('caméra en simulation : une image SVG dessinée, aucun appel à l’extérieur', async () => {
  const s = await demarrer({ EXTENSION: '' });
  try {
    const r = await s.lire('/api/camera/camera-entree/image?langue=en&t=1');
    assert.equal(r.code, 200);
    assert.equal(r.entetes.get('content-type'), 'image/svg+xml; charset=utf-8');
    assert.equal(r.entetes.get('cache-control'), 'no-store');
    assert.match(r.texte, /^<svg[^>]*>[\s\S]*>Entrance<[\s\S]*>\d\d:\d\d<[\s\S]*<\/svg>$/);
    assert.match((await s.lire('/api/camera/camera-entree/image')).texte, />Entrée</);
    assert.equal((await s.lire('/api/camera/camera-entree/direct')).entetes.get('content-type'), 'image/svg+xml; charset=utf-8');
    assert.equal((await s.lire('/api/camera/porte/image')).code, 404);
  } finally { s.arreter(); }
});

test('la tablette s’installe : manifeste servi avec son type, icônes présentes', async () => {
  const s = await demarrer({ EXTENSION: '' });
  try {
    const m = await s.lire('/manifest.webmanifest');
    assert.equal(m.code, 200);
    assert.match(m.entetes.get('content-type'), /application\/manifest\+json/);
    const manifeste = JSON.parse(m.texte);
    assert.equal(manifeste.name, 'Domo Hub');
    assert.equal(manifeste.start_url, './');
    for (const icone of manifeste.icons) assert.equal((await s.lire(`/${icone.src}`)).code, 200, icone.src);
    assert.match((await s.lire('/')).texte, /rel="manifest" href="manifest.webmanifest"/);
  } finally { s.arreter(); }
});
