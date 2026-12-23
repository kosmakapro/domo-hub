// Serveur de Domo Hub : sert la tablette et relaie ses commandes. Aucune dépendance.
//   HA_URL et HA_TOKEN définis → maison réelle, par Home Assistant ;
//   sinon                       → maison simulée (essai, démonstration).
//   EXTENSION=<dossier>             → modules propres à une installation (voir README) ;
//   HTTPS_PORT + HTTPS_CERT/HTTPS_CLE → écoute aussi en https (micro, dictée), sur HTTPS_HOTE si donné ;
//   HOTES=<nom,nom>                 → noms de domaine acceptés en plus des adresses et des noms locaux.
// Pas d'authentification : le hub se place sur le réseau local, jamais directement sur internet.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { creerSimulation, verifierMaison, CommandeInvalide } from '../interface/modele.js';
import { creerHomeAssistant } from './homeassistant.js';

const ICI = path.dirname(fileURLToPath(import.meta.url));
const INTERFACE = path.join(ICI, '..', 'interface');
const PORT = Number(process.env.PORT) || 8088;
const FICHIER = process.env.MAISON
  || [path.join(ICI, '..', 'maison.json'), path.join(ICI, '..', 'maison.exemple.json')].find((f) => existsSync(f));

const maison = verifierMaison(JSON.parse(await readFile(FICHIER, 'utf8')));
const source = process.env.HA_URL && process.env.HA_TOKEN
  ? await creerHomeAssistant(maison, { url: process.env.HA_URL, jeton: process.env.HA_TOKEN })
  : creerSimulation(maison);

// L'extension sert ses fichiers sous /extension/ et reçoit tout ce que le hub ne connaît pas.
const EXTENSION = process.env.EXTENSION ? path.resolve(process.env.EXTENSION) : null;
const extension = EXTENSION ? await import(pathToFileURL(path.join(EXTENSION, 'serveur.js')).href) : null;
const EXT_INTERFACE = EXTENSION && path.join(EXTENSION, 'interface');
const extensionTablette = Boolean(EXT_INTERFACE && existsSync(path.join(EXT_INTERFACE, 'tablette.js')));

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

// La tablette n'a pas besoin des adresses go2rtc, qui peuvent porter des identifiants : elles restent ici.
const maisonPublique = { ...maison, appareils: maison.appareils.map(({ go2rtc, ...a }) => a) };

const json = (res, code, corps) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(corps));
};

// Un site malveillant peut faire pointer son propre nom vers le hub (« DNS rebinding ») : le navigateur le croit alors
// chez lui, et il commanderait la maison. Seuls passent les noms que personne ne peut acheter ; `.maison` se vend.
const HOTES = (process.env.HOTES || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const NOM_LOCAL = /^[^.]+$|\.(local|localhost|lan|home|home\.arpa|internal|fritz\.box|ts\.net)$/;
function hoteConnu(req) {
  const h = (req.headers.host || '').toLowerCase().replace(/:\d+$/, '').replace(/^\[|\]$/g, '').replace(/\.$/, '');
  return net.isIP(h) > 0 || NOM_LOCAL.test(h) || HOTES.includes(h);
}

function lireCorps(req, max = 8192) {
  // Un site ouvert dans un navigateur de la maison peut poster du texte ou un formulaire sans accord préalable, pas du
  // JSON : l'exiger l'empêche de piloter la maison (le hub ne répond à aucune demande CORS).
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return Promise.reject(new CommandeInvalide('Content-Type: application/json attendu'));
  return new Promise((resolve, reject) => {
    let corps = '';
    req.setEncoding('utf8');
    req.on('data', (bout) => {
      corps += bout;
      // La suite est lue et jetée : couper la connexion ici empêcherait la réponse 400 de partir.
      if (corps.length > max) { req.removeAllListeners('data').resume(); reject(new CommandeInvalide('requête trop longue')); }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(corps)); } catch { reject(new CommandeInvalide('JSON illisible')); }
    });
    req.on('error', reject);
  });
}

// Caméras : image fixe ou direct relayés sans tampon. L'adresse amont vient de maison.json, jamais de
// la requête : un client ne peut pas faire appeler par le hub une adresse de son choix. Seuls une image
// ou un flux MJPEG passent, pour qu'un amont mal réglé ne fasse pas servir du HTML sous l'origine du hub.
const DELAI_CAMERA = 8000;
const TYPE_CAMERA = /^(image\/(jpeg|png|webp|gif)|multipart\/x-mixed-replace)\b/i;
function relayer(res, { url, entetes }) {
  const amont = (url.startsWith('https:') ? https : http).get(url, { headers: entetes }, (r) => {
    clearTimeout(delai);
    const type = r.headers['content-type'] || '';
    if (r.statusCode !== 200 || !TYPE_CAMERA.test(type)) {
      r.resume();
      console.error(`[hub] caméra : HTTP ${r.statusCode} ${type}`);
      return json(res, 502, { erreur: `caméra : HTTP ${r.statusCode}` });
    }
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    r.on('error', () => res.destroy());
    r.pipe(res);
  });
  // Délai jusqu'à la réponse seulement : un direct dure ensuite tant qu'on le regarde.
  const delai = setTimeout(() => amont.destroy(new Error(`pas de réponse en ${DELAI_CAMERA / 1000} s`)), DELAI_CAMERA);
  let parti = false;
  amont.on('error', (e) => {
    clearTimeout(delai);
    if (parti) return; // c'est nous qui avons coupé, rien d'anormal
    console.error(`[hub] caméra : ${e.message}`);
    if (res.headersSent) res.destroy(); else json(res, 502, { erreur: `caméra : ${e.message}` });
  });
  // Direct fermé ou tablette partie : l'amont est coupé, la caméra n'émet pas pour personne.
  res.on('close', () => { parti = true; clearTimeout(delai); amont.destroy(); });
}

// Rend false quand le fichier n'existe pas, pour laisser l'extension répondre à sa place.
async function fichier(req, res) {
  let demande;
  try { demande = decodeURIComponent(new URL(req.url, 'http://hub').pathname); } catch { res.writeHead(400).end(); return true; }
  const [dossier, relatif] = EXT_INTERFACE && demande.startsWith('/extension/')
    ? [EXT_INTERFACE, demande.slice('/extension'.length)]
    : [INTERFACE, demande === '/' ? 'index.html' : demande];
  const chemin = path.normalize(path.join(dossier, relatif));
  if (!chemin.startsWith(dossier + path.sep)) { res.writeHead(403).end(); return true; }
  let contenu;
  try { contenu = await readFile(chemin); } catch { return false; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(chemin)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  res.end(contenu);
  return true;
}

async function traiter(req, res) {
  if (!hoteConnu(req)) return json(res, 421, { erreur: 'nom de domaine inconnu du hub : l’ajouter à la variable HOTES (voir README)' });
  const route = req.url.split('?')[0];
  try {
    if (req.method === 'GET' && route === '/api/maison') return json(res, 200, { maison: maisonPublique, etat: source.lire(), vie: source.vie(), mode: source.mode, extension: extensionTablette });
    if (req.method === 'POST' && route === '/api/action') return json(res, 200, { ...(await source.agir(await lireCorps(req))), vie: source.vie() });
    // Avant le relais de l'extension : une installation ne doit pas pouvoir la masquer.
    if (req.method === 'GET' && route === '/api/historique') {
      const q = new URL(req.url, 'http://hub').searchParams;
      return json(res, 200, { points: await source.historique(q.get('appareil'), q.get('heures')) });
    }
    const cam = /^\/api\/camera\/([^/]+)\/(image|direct)$/.exec(route);
    if (req.method === 'GET' && cam) {
      // Comparé encodé : un identifiant mal encodé donne 404, pas une exception.
      const camera = maison.appareils.find((a) => a.type === 'camera' && encodeURIComponent(a.id) === cam[1]);
      if (!camera) return json(res, 404, { erreur: 'caméra inconnue' });
      if (source.amontCamera) return relayer(res, source.amontCamera(camera, cam[2] === 'direct'));
      // Simulation : une image dessinée, la même pour le direct.
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(source.imageCamera(camera.id, new URL(req.url, 'http://hub').searchParams.get('langue') || maison.langue));
    }
    // Maison simulée seulement : déclencher un capteur pour essayer les automatismes sans matériel.
    if (req.method === 'POST' && route === '/api/simuler' && source.simuler) {
      const { appareil, actif, duree } = await lireCorps(req);
      source.simuler(appareil, actif === true, Math.min(Number(duree) || 0, 600000));
      return json(res, 200, { etat: source.lire(), vie: source.vie() });
    }
    if (req.method === 'GET' && route === '/api/flux') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      const envoyer = (etat) => res.write(`data: ${JSON.stringify({ etat, vie: source.vie() })}\n\n`);
      envoyer(source.lire());
      const desabonner = source.ecouter(envoyer);
      // Commentaire régulier : empêche un proxy ou le Wi-Fi de couper un flux resté muet.
      const battement = setInterval(() => res.write(': ok\n\n'), 25000);
      req.on('close', () => { desabonner(); clearInterval(battement); });
      return undefined;
    }
    if (req.method === 'GET' && !route.startsWith('/api/') && await fichier(req, res)) return undefined;
    if (extension && extension.requete && await extension.requete(req, res)) return undefined;
    if (req.method === 'GET' && !route.startsWith('/api/')) return res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('introuvable');
    return json(res, 404, { erreur: 'route inconnue' });
  } catch (e) {
    if (e instanceof CommandeInvalide) return json(res, 400, { erreur: e.message });
    console.error(`[hub] ${req.method} ${route} : ${e.message}`);
    if (res.headersSent) return res.end();
    return json(res, 502, { erreur: e.message });
  }
}

// WebSocket : seule l'extension sait qu'en faire (le hub lui-même n'en ouvre aucun).
// Son erreur ferme cette connexion, jamais le hub.
async function upgrade(req, socket, tete) {
  socket.on('error', () => {});
  if (!hoteConnu(req) || !extension || !extension.upgrade) { socket.destroy(); return; }
  try { await extension.upgrade(req, socket, tete); } catch (e) {
    console.error(`[hub] extension, WebSocket : ${e.message}`);
    socket.destroy();
  }
}

const serveur = http.createServer(traiter).on('upgrade', upgrade);
serveur.listen(PORT, () => {
  console.log(`[hub] ${path.basename(FICHIER)} · ${maison.appareils.length} appareils · ${source.mode} · http://localhost:${PORT}${EXTENSION ? ` · extension ${EXTENSION}` : ''}`);
});

if (process.env.HTTPS_PORT) demarrerHttps();

// Le https ne doit jamais empêcher le hub de démarrer : sans certificat, on reste en http.
function demarrerHttps() {
  const lire = () => ({ cert: readFileSync(process.env.HTTPS_CERT), key: readFileSync(process.env.HTTPS_CLE) });
  let serveurTls;
  try { serveurTls = https.createServer(lire(), traiter).on('upgrade', upgrade); } catch (e) { console.error(`[hub] https désactivé : ${e.message}`); return; }
  // Certificat renouvelé sur le disque (Let's Encrypt, 90 jours) : repris sans redémarrage.
  setInterval(() => { try { serveurTls.setSecureContext(lire()); } catch {} }, 12 * 3600 * 1000).unref();
  const hote = process.env.HTTPS_HOTE || undefined;
  // Au démarrage de la machine, l'adresse réseau peut ne pas exister encore : on réessaie.
  const ecouter = () => serveurTls.listen(Number(process.env.HTTPS_PORT), hote);
  serveurTls.on('error', (e) => {
    console.error(`[hub] https ${hote || '*'}:${process.env.HTTPS_PORT} : ${e.code || e.message}, nouvel essai dans 15 s`);
    setTimeout(ecouter, 15000);
  });
  serveurTls.on('listening', () => console.log(`[hub] https://${hote || 'localhost'}:${process.env.HTTPS_PORT}`));
  ecouter();
}
