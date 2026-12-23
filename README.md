# Domo Hub

**Domo Hub, par Kutimo** : la maison pilotée depuis une tablette. Lumières, volets, chauffage,
prises et serrure, rangés par pièce, avec des ambiances en une touche, des automatismes et des
alertes sur le téléphone. Domo Hub tourne chez vous, sur le réseau local : ni abonnement, ni
cloud, ni compte à créer. Il s'appuie sur Home Assistant, qui parle aux appareils.

Démonstration en ligne : <https://kutimo.fr/hub> (le même code, sur une maison simulée).

Logiciel libre sous licence MIT (© 2026 Kutimo, voir `LICENCE`) : vous pouvez l'utiliser, le
modifier et le redistribuer, y compris dans un usage commercial, en gardant la mention de licence.

Si vous préférez le faire installer : <https://kutimo.fr/installation-domotique>.

## Ce qu'il faut

- **Un serveur Home Assistant** déjà en service, avec les appareils de la maison
  (Home Assistant OS, conteneur ou Supervised, peu importe).
- **Une machine pour Domo Hub**, allumée en permanence sur le même réseau : un Raspberry Pi
  (3B+ ou plus récent), un mini-PC ou le serveur de Home Assistant lui-même s'il accepte un
  service Linux. Linux avec systemd, **Node.js 20 ou plus récent**. Aucune autre dépendance :
  pas de `npm install`, pas de base de données.
- **Une tablette** (ou un téléphone, un ordinateur) avec un navigateur récent : Safari 15+,
  Chrome ou Firefox.

## Installation

Les commandes supposent un compte `domo` et le dossier `/opt/domo-hub` ; adaptez-les.

1. Télécharger `domo-hub-1.2.3.tgz` depuis la
   [dernière version publiée](https://github.com/kosmakapro/domo-hub/releases/latest), la copier sur la machine, puis la décompresser :

   ```bash
   sudo useradd --system --no-create-home domo     # compte dédié, sans mot de passe
   sudo mkdir -p /opt/domo-hub
   sudo tar -xzf domo-hub-1.2.3.tgz -C /opt/domo-hub --strip-components=1
   sudo chown -R domo: /opt/domo-hub
   ```

2. Essayer sans rien brancher : `cd /opt/domo-hub && node serveur/index.js`, puis ouvrir
   `http://<adresse-de-la-machine>:8088` sur la tablette. Sans Home Assistant, Domo Hub simule la
   maison d'exemple. `Ctrl+C` pour arrêter.

3. Décrire la maison dans `maison.json` (section suivante), puis créer le jeton Home Assistant et
   le service systemd (plus bas).

## `maison.json`

```bash
cp /opt/domo-hub/maison.exemple.json /opt/domo-hub/maison.json
```

Puis le modifier : les pièces, les appareils avec leur `entity_id` dans Home Assistant, les
ambiances et les automatismes. Il n'y a rien à changer dans le code. Le format complet est décrit
dans « Référence de `maison.json` » plus bas. La configuration est vérifiée au démarrage : une
erreur (appareil inconnu dans une ambiance, type faux…) arrête le hub avec un message qui la
désigne, lisible par `journalctl -u domo-hub`.

`maison.json` n'est jamais écrasé par une mise à jour : il n'est pas dans l'archive.

## Jeton Home Assistant

1. Dans Home Assistant : cliquer sur son profil (en bas à gauche), onglet **Sécurité**, section
   **Jetons d'accès longue durée**, **Créer un jeton**, nom « Domo Hub ». Copier le jeton : il ne
   s'affiche qu'une fois.
2. Le ranger dans un fichier lisible par root seul, jamais dans `maison.json` :

   ```bash
   sudo install -m 600 /dev/null /etc/domo-hub.env
   sudo nano /etc/domo-hub.env
   ```

   ```ini
   HA_URL=http://homeassistant.local:8123
   HA_TOKEN=<le jeton>
   ```

Le jeton ne quitte jamais le serveur : la tablette ne le voit pas. Pour le révoquer, le supprimer
dans Home Assistant, au même endroit.

| Variable | Rôle | Défaut |
|---|---|---|
| `HA_URL`, `HA_TOKEN` | Home Assistant (jeton longue durée) | absents = simulation |
| `PORT` | port HTTP | `8088` |
| `MAISON` | fichier de configuration | `maison.json`, sinon `maison.exemple.json` |
| `HTTPS_PORT`, `HTTPS_CERT`, `HTTPS_CLE`, `HTTPS_HOTE` | écoute https en plus (voir « Extension ») | absents = http seul |
| `HOTES` | noms de domaine acceptés en plus, séparés par des virgules (`hub.exemple.fr`) | aucun |
| `EXTENSION` | dossier d'extension propre à une installation | aucune |

Le hub répond aux adresses IP et aux noms qui n'existent que chez vous (`localhost`, un nom sans point, `.local`, `.lan`,
`.home`, `.home.arpa`, `.internal`, `.fritz.box`, `.ts.net`). Tout autre nom est refusé (erreur 421), pour qu'un site malveillant
ne puisse pas se faire passer pour le hub. Si la tablette l'ouvre par votre propre nom de domaine, l'ajouter à `HOTES`.

## Service systemd

Le modèle `domo-hub.service` est dans l'archive :

```bash
sudo cp /opt/domo-hub/domo-hub.service /etc/systemd/system/
sudo nano /etc/systemd/system/domo-hub.service   # User= et WorkingDirectory= si besoin
sudo systemctl daemon-reload
sudo systemctl enable --now domo-hub
journalctl -u domo-hub -n 20                     # « [hub] maison.json · N appareils · homeassistant »
```

Node.js installé ailleurs que dans `/usr/bin/node` (nvm…) : corriger `ExecStart=` d'après `which node`.
Le service redémarre tout seul en cas d'arrêt. Ne jamais exposer le port 8088 sur internet : Domo
Hub n'a pas d'authentification et se place sur le réseau local. Pour un accès à distance, passer
par un VPN (Tailscale, WireGuard).

## Installer la tablette

Ouvrir `http://<adresse-de-la-machine>:8088` sur la tablette, puis :

- **iPad** : Safari, bouton Partager, **Sur l'écran d'accueil**. Domo Hub s'ouvre ensuite en plein
  écran, sans barre d'adresse. Pour une tablette murale : Réglages > Accessibilité > Accès guidé.
- **Android** : Chrome, menu ⋮, **Installer l'application** (ou « Ajouter à l'écran d'accueil »).

Donner une adresse fixe à la machine de Domo Hub (réservation DHCP sur la box) pour que le
raccourci de la tablette reste valable.

## Mise à jour

```bash
sudo systemctl stop domo-hub
sudo tar -xzf domo-hub-<version>.tgz -C /opt/domo-hub --strip-components=1
sudo chown -R domo: /opt/domo-hub
sudo systemctl start domo-hub
```

`maison.json` et `/etc/domo-hub.env` sont conservés. Lire `CHANGELOG.md` avant : une version
majeure (2.0.0…) peut demander de modifier `maison.json`. Recharger ensuite la page sur la tablette.

## Développement

```bash
npm test          # modèle, validation, serveur, correspondance Home Assistant
```

Aucune étape de construction : les fichiers de `interface/` sont servis tels quels.

## Référence de `maison.json`

- `pieces` : `{ id, nom }`.
- `appareils` : `{ id, piece, type, nom, entite }`. `entite` est l'`entity_id` dans Home Assistant.
  `puissance` (W) et `initial` ne servent qu'à la simulation.
- `ambiances` : `{ id, nom, commandes }`. Une commande vise un appareil
  (`{ "appareil": "tv", "allume": false }`) ou tout un type, éventuellement limité à une pièce
  (`{ "type": "lampe", "piece": "salon", "allume": false }`).
- `automatismes` : `{ id, nom, quand, si?, alors, alerte? }` (détail plus bas).
- `notifications` (facultatif) : alertes envoyées sur les téléphones (voir plus bas).
- `tablette` (facultatif) : `{ "nuit": { "de": "22:30", "a": "06:30" } }`, le mode nuit (voir plus bas).
- `langue` (facultatif, `fr` par défaut) : langue des notifications envoyées aux téléphones.
- Un `nom` est une chaîne, ou un objet par langue (`{ "fr": …, "en": …, "es": …, "de": … }`).

| Type | Commandes acceptées | Côté Home Assistant |
|---|---|---|
| `lampe` | `allume`, `intensite` (1–100) | `light.*` (ou `switch.*`, sans intensité) |
| `volet` | `position` (0 = fermé, 100 = ouvert) | `cover.set_cover_position` |
| `chauffage` | `consigne` (7–30 °C, pas de 0,5) | `climate.set_temperature` |
| `prise` | `allume` | `switch.*`, `light.*`, `input_boolean.*`… |
| `serrure` | `verrouille` | `lock.lock` / `lock.unlock` |
| `alarme` | `mode` : `arret`, `absence`, `nuit` | `alarm_control_panel.alarm_disarm` / `alarm_arm_away` / `alarm_arm_night` |
| `media` | `lecture`, `volume` (0–100) | `media_player.media_play` / `media_pause` / `volume_set` |
| `aspirateur` | `nettoie` | `vacuum.start` / `vacuum.return_to_base` |
| `capteur` | aucune (lecture seule) ; `genre` : `mouvement`, `ouverture`, `fuite`, `fumee` | `binary_sensor.*` |
| `mesure` | aucune (lecture seule) ; `genre` : `temperature` (°C), `humidite` (%), `puissance` (W), `energie` (kWh du jour) | `sensor.*` ; Wh convertis en kWh, kW en W, d'après `unit_of_measurement` |
| `camera` | aucune (lecture seule) ; `entite` **ou** `go2rtc` (voir plus bas) | `camera.*` par `/api/camera_proxy` et `/api/camera_proxy_stream` |
| `meteo` | aucune (lecture seule) ; `piece` facultative | `weather.*` ; prévisions par `weather.get_forecasts` (toutes les 30 min), vent en km/h |

Un panneau d'alarme qui exige un code n'est pas encore géré : le hub n'en transmet aucun.

### Accessibilité

Le bouton « Accessibilité », en bas de la tablette, règle les couleurs (rouge-vert, bleu-jaune, niveaux de
gris), la taille du texte (100 à 150 %), un contraste renforcé, des animations réduites et une police plus
lisible. Au départ, la tablette suit les réglages de l'appareil ; les choix faits ici restent sur cet appareil.

### Accueil

La tablette s'ouvre sur l'espace « Accueil », la maison résumée en cartes : météo du moment et
prévisions sur cinq jours (appareil `meteo`), températures pièce par pièce et dehors, lumières
allumées (et « Tout éteindre »), alertes et sécurité (alarme, serrures, capteurs actifs), énergie,
musique en cours, ambiances. Une carte n'apparaît que si la maison a de quoi la remplir. Une
colonne sur téléphone, deux puis trois sur tablette, quatre sur grand écran.

### Énergie et températures

Une `mesure` (`{ "id": "compteur", "type": "mesure", "genre": "puissance", "piece": "cuisine", "nom": …, "entite": "sensor.compteur_puissance" }`)
a pour état `{ valeur }`, un nombre ou `null` si la sonde envoie autre chose ; `unavailable` et
`unknown` donnent `indisponible`, jamais 0. Dès qu'une maison en déclare une, la tablette ajoute un
espace « Énergie » à côté de « Maison » : puissance instantanée et énergie du jour en tête, puis
chaque mesure avec sa courbe des 24 h. Les tuiles restent aussi dans leur pièce.

- `energie` est l'énergie **du jour** : brancher le capteur quotidien d'un `utility_meter` de Home
  Assistant, pas l'index total du compteur.
- Les totaux additionnent les mesures d'un même genre : déclarer le compteur général, ou des
  sous-compteurs sans lui, jamais les deux. Un total se tait dès qu'une de ses mesures se tait.
- Un compteur de puissance remplace, dans le résumé en tête, la somme des prises.
- En simulation, la température suit le chauffage de la pièce (une pièce sans chauffage est plus
  fraîche), la puissance vaut les prises allumées plus un fond de 150 W, et l'énergie du jour
  s'accumule avec l'horloge de la maison puis repart de zéro à minuit.

`GET /api/historique?appareil=<id>&heures=<1..168>` (24 par défaut) rend `{ "points": [[ms, valeur], …] }`,
200 points au plus. Avec Home Assistant, le hub interroge `/api/history/period` (8 s au plus) : le
jeton ne quitte jamais le serveur. En simulation, la courbe est calculée, la même à chaque demande.

### Caméras

Deux façons de déclarer une caméra, l'une ou l'autre (la configuration est refusée au démarrage sinon) :

```json
{ "id": "camera-entree", "type": "camera", "piece": "salon", "nom": "Entrée", "entite": "camera.entree" },
{ "id": "camera-jardin", "type": "camera", "piece": "jardin", "nom": "Jardin",
  "go2rtc": { "url": "http://127.0.0.1:1984", "source": "jardin" } }
```

- `entite` : une caméra connue de Home Assistant. Le hub lit l'image fixe par `/api/camera_proxy/<entite>`
  et le direct par `/api/camera_proxy_stream/<entite>`, avec le jeton, qui ne quitte jamais le serveur.
- `go2rtc` : `url` en `http://` ou `https://`, `source` le nom du flux dans `go2rtc.yaml`
  (`streams: { jardin: rtsp://… }`). Image par `<url>/api/frame.jpeg?src=<source>`, direct par
  `<url>/api/stream.mjpeg?src=<source>`, sans jeton. Laisser go2rtc écouter sur `127.0.0.1` quand il tourne
  sur la même machine : le hub est alors le seul chemin vers la caméra.

La tablette passe toujours par le hub : `GET /api/camera/<id>/image` et `GET /api/camera/<id>/direct`
(MJPEG). Le hub relaie sans rien garder ni mettre en cache, reprend le type de l'amont (une image ou un
flux `multipart/x-mixed-replace`, rien d'autre), abandonne au bout de 8 s sans réponse et coupe l'amont
dès que la tablette ferme le direct. Les adresses viennent seulement de `maison.json`, jamais de la
requête ; les adresses go2rtc ne sont pas envoyées à la tablette. Un identifiant qui n'est pas une caméra
donne 404.

Dès qu'une maison déclare une caméra, la tablette ajoute un espace « Caméras » après « Énergie » : une
carte par caméra, image rafraîchie toutes les 10 s tant que l'espace est affiché ; un toucher ouvre le
direct en grand (Fermer ou Échap le coupe). Dans sa pièce, la caméra a aussi une vignette, rafraîchie
chaque minute, qui ouvre le même direct. Rien n'est lu pendant la veille de nuit. En simulation, l'image
est dessinée (pièce, nom de la caméra, heure de la maison), et le direct montre la même image.

Toute commande est validée par `interface/modele.js` avant d'atteindre un appareil : appareil
inconnu, champ qui ne s'applique pas ou type faux donnent une réponse 400. Les nombres sont
ramenés dans leur plage. La configuration est vérifiée au démarrage, ambiances comprises.

L'ambiance « Départ » de l'exemple ne coupe pas la prise de l'imprimante 3D, et c'est voulu :
couper une impression en cours la perd.

### Automatismes

```json
{ "id": "fuite", "quand": { "appareil": "fuite-sdb", "actif": true }, "alerte": true,
  "nom": "Fuite d'eau : lave-linge coupé",
  "alors": [{ "appareil": "lave-linge", "allume": false }] }
```

- `quand` : une heure (`{ "heure": "20:00" }`) ou un appareil qui **prend** une valeur
  (`{ "appareil": "alarme", "mode": "absence" }`). Seul le passage compte : un état qui dure ne
  relance rien, et un appareil qui revient d'une panne ne déclenche rien.
- `si` : conditions sur l'état au même moment ; une liste de valeurs admet chacune
  (`{ "appareil": "alarme", "mode": ["absence", "nuit"] }`).
- `alors` : des commandes (même forme que les ambiances) ou `{ "ambiance": "nuit" }`.
- `alerte: true` : bandeau rouge sur la tablette jusqu'à ce qu'on appuie sur « Compris », et
  notification sur les téléphones déclarés. Si l'automatisme repart avant l'acquittement, il est
  noté au journal mais n'ajoute ni second bandeau ni seconde notification.
- Un automatisme n'en déclenche pas un autre : pas de cascade, donc pas de boucle possible.
- Une heure ne part qu'en avançant : régler l'horloge en arrière ne rejoue rien.

C'est le hub qui exécute ses automatismes, à chaque relecture de Home Assistant. Ne pas
déclarer le même automatisme des deux côtés : il partirait deux fois.

Le journal (15 derniers événements) et les alertes vivent en mémoire : un redémarrage les efface.
En simulation, `POST /api/simuler` `{ "appareil": "fuite-sdb", "actif": true, "duree": 5000 }`
déclenche un capteur pour essayer ses automatismes sans matériel.

### Alertes sur le téléphone

```json
"notifications": { "services": ["notify.mobile_app_iphone_de_marie", "notify.mobile_app_pixel_7"] }
```

À chaque nouvelle alerte, le hub appelle `notify.<service>` de Home Assistant pour chaque téléphone :
titre « Domo Hub », message « nom de l'automatisme · heure », avec `tag` (l'id de l'automatisme,
pour qu'une nouvelle alerte remplace l'ancienne sur le téléphone) et `interruption-level:
time-sensitive` (iPhone : l'alerte passe le mode Concentration si l'app Home Assistant y est autorisée).

- Trouver le nom du service : installer l'application Home Assistant (Companion) sur le téléphone et
  la connecter, puis dans Home Assistant, **Outils de développement > Actions**, taper `notify.mobile_app`
  dans le champ : il y a une action par téléphone. « Exécuter l'action » avec un `message` vérifie
  qu'elle arrive.
- Rien ne part en simulation, ni quand on appuie sur « Compris ». Chaque appel a 12 s ; un échec est
  journalisé (`[hub] notification …`) et n'empêche ni les autres téléphones ni l'automatisme.
- Il faut Home Assistant : sans lui, pas de téléphone à prévenir.

### Mode nuit de la tablette

```json
"tablette": { "nuit": { "de": "22:30", "a": "06:30" } }
```

Dans la plage (qui peut passer minuit, fin exclue), la tablette passe au noir avec l'heure seule, en
grand et en gris sombre. Le premier toucher la réveille sans actionner le bouton qui se trouve dessous ;
elle se rendort 60 s après le dernier toucher. Une alerte non acquittée la garde allumée. L'heure est
celle de la maison : dans la démo de kutimo.fr, avancer l'horloge au-delà de 22 h 30 l'endort.

## Architecture

```
interface/          servi tel quel au navigateur, et importé par kutimo.fr
  modele.js         types, validation, ambiances, automatismes, journal, simulation (pur, sans réseau)
  tablette.js       l'interface ; reçoit une « source » { maison, lire, vie, agir, ecouter, historique,
                    urlImage, urlDirect } (adresse d'une image de caméra : data: en démo, /api/camera sinon)
  connexion.js      source « vrai hub » : /api/maison, /api/action, /api/flux (SSE), /api/historique, /api/camera
  textes.js         textes FR / EN / ES / DE
  tablette.css      styles, tous sous .kh
serveur/
  index.js          HTTP sans dépendance : fichiers, API, flux en direct
  homeassistant.js  source Home Assistant : relecture toutes les 3 s, appels de service
test/               node --test
```

- **Home Assistant reste la source de vérité.** Le hub relit l'état après chaque commande et
  signale ce qui n'est pas confirmé. Il ne présume jamais qu'un acquittement suffit.
- **Une entité muette s'affiche « Indisponible »**, jamais « éteinte ».
- Délais : 8 s en lecture et 12 s en action vers Home Assistant.
- Pas d'authentification, donc **réseau local uniquement**. Ne jamais l'exposer directement
  sur internet. Pour un accès à distance, passer par un VPN (Tailscale).
- Navigateurs visés : Safari 15+, Chrome, Firefox récents (modules ES). Une tablette trop ancienne
  pour ces navigateurs (iOS 10, Android 6) n'est pas prise en charge.

## Extension propre à une installation

Ce qui ne concerne qu'une maison (un ancien système à garder, un équipement maison) ne va pas
dans ce dépôt : `EXTENSION=<dossier>` le branche au hub sans toucher au produit.

- `<dossier>/serveur.js` exporte `requete(req, res)`, appelée pour toute requête que le hub ne
  connaît pas (ses routes et ses fichiers passent d'abord) ; rendre `true` si elle a répondu.
  `upgrade(req, socket, tete)`, facultative, reçoit les WebSocket.
- `<dossier>/interface/` est servi sous `/extension/`. S'il contient `tablette.js`, la tablette
  l'importe et appelle `panneaux({ langue })`, qui rend des espaces `{ id, titre, monter(zone) }`
  affichés après « Maison » et « Énergie ». Un espace marqué `accueil: true` s'ouvre au démarrage et
  remplace l'Accueil du hub (un seul dans la barre, en tête). `monter` peut rendre `{ visible(oui), detruire() }` :
  `visible` est appelée à chaque changement d'espace. Une extension qui plante est ignorée : la
  maison reste pilotable.

`HTTPS_PORT`, `HTTPS_CERT`, `HTTPS_CLE` (et `HTTPS_HOTE` pour se lier à une seule adresse) ajoutent
une écoute https, nécessaire au micro du navigateur. Sans certificat lisible, le hub reste en http ;
un certificat renouvelé sur le disque est repris sans redémarrer.
