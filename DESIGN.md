# DESIGN.md - Domo Hub

## Contexte

- Type : tableau de bord domotique, posé au mur sur une tablette, lu de loin puis touché de près. Aussi ouvert au téléphone.
- Public : toute la maison, y compris quelqu'un qui n'a rien installé. Action principale : voir ce qui se passe, agir d'un doigt.
- Adjectifs : calme, lisible, chaleureux, immédiat. Essence : « la maison en un regard ».
- Mode : sombre seulement (mur, chambre, nuit). Densité : équilibrée.
- Contrainte forte : tourne tel quel sur de vieux Safari. Ni `?.`, ni `??`, ni `inset`, ni `:has`, ni `color-mix`, ni `oklch()` : les couleurs restent en hexadécimal.

## Direction et signature

- Direction : nuit bleutée, surfaces pleines sans bord ni ombre, une seule lumière chaude.
- Signature : **la température porte sa couleur de zone**, avec une marque ❄ ou ♨ en plus, et la courbe change de couleur à chaque seuil ; **la tuile d'une lampe allumée se réchauffe** (aplat `--kh-chaud-fond`). Tout le reste se tait pour que ces deux signaux se voient.

## Typographie

- Police du système, voulue : aucune police à télécharger sur un réseau local, et les réglages d'accessibilité de l'appareil s'y appliquent.
- Échelle : 12 (pastille) · 13 (note) · 14 (texte secondaire, petit bouton) · 15 (corps) · 16 et 17 (titre de carte, de pièce) · 22 (mesure) · 34 (heure). Rien d'interactif sous 14.
- Graisses 400, 600, 650. Chiffres toujours en `tabular-nums`. Titres en casse de phrase, jamais en capitales.

## Couleur

Source : jetons `--kh-*` en tête de `interface/tablette.css`.

| Rôle | Jeton | Valeur |
|---|---|---|
| fond, carte, carte enfoncée | `--kh-fond`, `--kh-carte`, `--kh-carte-2` | `#12121c`, `#1d1d2b`, `#262638` |
| texte, texte discret, trait | `--kh-texte`, `--kh-doux`, `--kh-trait` | `#ececf6`, `#9a9ab4`, `#34344a` |
| action, texte posé dessus | `--kh-accent`, `--kh-sur-accent` | `#7b7bf0`, `#12121c` |
| allumé, froid | `--kh-chaud`, `--kh-froid` | `#ffb547`, `#5fb8ff` |
| bon, alerte | `--kh-ok`, `--kh-alerte` | `#7be0a6`, `#ff7a6b` |

- Aucune couleur écrite hors d'un jeton : les palettes rouge-vert, bleu-jaune et gris ne changent que les jetons.
- L'élévation se fait par la clarté (fond, carte, carte enfoncée).

## Espacement, rayons, surfaces

- Base 2 px : 6 · 10 · 14 · 18 · 24. Serré dans une tuile, 24 entre deux pièces.
- Rayons : 16 pour une carte, 12 pour un contrôle, 999 pour une pastille.
- Ni ombre portée, ni dégradé, ni carte dans une carte : dans une carte, les appareils sont séparés par un filet.

## Composants

- Bouton principal plein, un par vue ; secondaire en pilule à trait ; choix exclusif en segments avec repère qui glisse.
- Chaque contrôle a ses états : repos, survol, pressé (`scale(.97)`), focus, inactif, en attente, refusé (secousse et message écrit).
- Focus : anneau de 2 px `--kh-accent`, décalé de 2 px. Cibles : 40 px, jamais sous 24.
- Un nom d'appareil passe à la ligne, il n'est pas coupé.
- Attente : squelette à la forme du contenu. Vide et erreur : une phrase qui dit quoi faire.

## Mouvement

- Courbe `cubic-bezier(.2,.85,.25,1)` ; durées .15 s, .22 s, .28 s. Seuls `transform`, `opacity`, couleurs, `clip-path` et `stroke-dashoffset` bougent.
- « Animations réduites » (réglage ou système) : fondus seuls.

## Icônes

- Tracés au trait, grille 24, trait 1,8, bouts ronds. Le ciel est dessiné au même trait. Exception : 1,4 sur l'icône météo de 46 px, à poids égal pour l'œil.
- Les emojis des ambiances viennent de la configuration de l'habitant, ce sont des données.

## Accessibilité

- WCAG 2.2 AA, AAA en « contraste renforcé ». Bouton en bas de la tablette : couleurs, taille du texte (100 à 150 %), contraste, animations, police lisible. Départ = réglages du système.
- Jamais d'information par la couleur seule. Tout se fait au clavier ; la page reste lisible à 320 px et à 150 %.

## Audit « slop »

- 20/12/2026, à l'écran (1180, 390 et 320 px ; contraste renforcé à 150 % ; clavier ; axe) : **8,5 / 10**.
- Corrigé : dégradés des tuiles, titres en petites capitales, cartes emboîtées, rayon de 18, météo en emoji, textes interactifs sous 14 px, noms d'appareils coupés, noir pur.
- Points perdus, assumés (identité du produit) : police du système sans paire titre et texte ; accent indigo.
- Autres exceptions : blanc et noir purs réservés au « contraste renforcé » ; heure de l'écran de nuit volontairement terne.
- 22/12/2026, contrôle sur la démo publique : gestes, contrastes et réglages conformes. Corrigé : noms encore coupés à 150 % sur l'accueil (320 et 390 px). Le correctif est mesuré à 100 et 150 %, de 320 à 1180 px.

## Journal

- 20/12/2026 : création, d'après l'interface 1.2.1.
