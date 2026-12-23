# Journal des versions

Domo Hub suit le [versionnage sémantique](https://semver.org/lang/fr/) : une version majeure peut
demander de modifier `maison.json`, une version mineure ajoute sans rien casser, un correctif
ne change que le comportement fautif.

## 1.2.3 — 23/12/2026

- Sécurité : un site malveillant ouvert dans la maison ne peut plus se faire passer pour le hub et le commander (« DNS
  rebinding »). **À faire si la tablette ouvre le hub par votre propre nom de domaine** : l'ajouter à la variable `HOTES`.
- Une ambiance ou un automatisme va jusqu'au bout même si un appareil est en panne ; ceux qui échouent sont nommés.
- L'écran ne revient plus en arrière après une réponse lente de Home Assistant.
- Des appuis rapprochés sur + ou − du chauffage comptent tous ; un curseur touché sans être déplacé ne se fige plus.
- Un certificat https abîmé ou une extension dont le WebSocket plante n'arrête plus le hub.
- Prévisions météo redemandées après 5 minutes si Home Assistant n'était pas prêt au démarrage.
- Au démarrage, le journal nomme les appareils sans `entite`. Une requête trop longue reçoit bien sa réponse d'erreur.

## 1.2.2 — 22/12/2026

- Volets sans réglage de position (radio, retour d'état supposé) : toucher la tuile ou lancer une ambiance les ouvre
  et les ferme de nouveau. Home Assistant refusait l'ordre « aller à 0 ou 100 % ».
- Accueil : avec un texte agrandi, un nom long (« Salle de bain », « Lave-linge ») passe à la ligne au lieu d'être coupé.

## 1.2.1 — 20/12/2026

- Lecture : titres des pièces plus grands et en minuscules, textes des boutons à 14 px au moins, noms d'appareils
  qui passent à la ligne au lieu d'être coupés.
- Météo dessinée au trait, comme les autres icônes, au lieu d'un emoji.
- Accueil allégé : dans une carte, les appareils sont séparés par un filet et non plus par un second cadre ;
  tuiles en couleur pleine, sans dégradé.
- `DESIGN.md` décrit les choix d'interface : couleurs, tailles, gestes, accessibilité.

## 1.2.0 — 20/12/2026

- Accessibilité : un bouton en bas de la tablette règle les couleurs (rouge-vert, bleu-jaune, niveaux de gris),
  la taille du texte, le contraste, les animations et une police plus lisible. Les réglages de l'appareil servent
  de départ. Le froid et le chaud se lisent aussi à une marque, plus seulement à la couleur.
- Animations : onglets qui glissent, chiffres qui roulent, caméra qui s'agrandit depuis sa vignette, ambiance
  qui se change en barre puis en coche, alerte acquittée qui sort. Rien ne bouge en « animations réduites ».
- Sur un écran bas (téléphone couché) ou en grand texte, toute la page défile au lieu de rogner les tuiles.
- Pour les extensions : ces gestes s'importent depuis `../confort.js`.

## 1.1.1 — 19/12/2026

- Sécurité : une commande doit arriver en `application/json`. Un site web ouvert dans un navigateur de la
  maison ne peut plus en poster une à l'insu de l'habitant. La tablette n'est pas concernée ; un script qui
  appelle `/api/action` doit envoyer cet en-tête.
- Première version disponible sur GitHub.

## 1.1.0 — 17/12/2026

- Espace « Accueil », ouvert au démarrage : météo et prévisions, températures intérieures et
  extérieure, lumières allumées, alertes et sécurité, énergie, musique en cours, ambiances, en cartes
  (1 colonne sur téléphone, 3 sur tablette, 4 sur grand écran). L'Accueil d'une extension le remplace.
- Type d'appareil `meteo` (entité `weather.*`), simulé sans Home Assistant.
- Lecteurs multimédia : titre et artiste du morceau en cours.

## 1.0.0 — 17/12/2026

Première version publiée, en logiciel libre sous licence MIT. Domo Hub s'appelait jusqu'ici « Kutimo Hub ».

- Tablette par pièce : lampes (intensité), volets, chauffage, prises, serrure, alarme, lecteurs
  multimédia, aspirateur, capteurs (mouvement, ouverture, fuite, fumée) et mesures.
- Ambiances en une touche, automatismes (heure ou changement d'état, conditions, sans cascade),
  journal des 15 derniers événements.
- Alertes : bandeau sur la tablette jusqu'à acquittement, notification sur les téléphones par
  l'application Home Assistant.
- Espace « Énergie » (puissance, énergie du jour, courbes des 24 h) et espace « Caméras »
  (Home Assistant ou go2rtc, relayées par le hub).
- Mode nuit de la tablette ; textes en français, anglais, espagnol et allemand.
- Home Assistant source de vérité : état relu après chaque commande, entité muette affichée
  « Indisponible ».
- Simulation complète sans Home Assistant, pour essayer avant d'installer.
- Installable sur l'écran d'accueil de la tablette (manifeste et icônes).
- Modèle de service systemd `domo-hub.service`, archive `.tgz` vérifiée.
