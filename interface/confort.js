// Accessibilité et gestes animés, partagés par la tablette et par les extensions (import '../confort.js').
// Les réglages restent sur l'appareil ; posés en attributs data-* sur chaque tablette (.kh), c'est
// tablette.css qui en fait des couleurs, une taille et des mouvements. Aucun effet tant qu'aucune
// tablette n'est montée : la démo de kutimo.fr importe ce module au milieu d'une autre page.
const CLE = 'confort';
export const MS = { vite: 150, moyen: 220, lent: 280 }; // mêmes durées que --vite, --moyen, --lent
const COURBE = 'cubic-bezier(.2,.85,.25,1)';
const CHOIX = { couleurs: ['normal', 'rouge-vert', 'bleu-jaune', 'gris'], texte: ['100', '115', '130', '150'] };
const media = (q) => (typeof matchMedia === 'function' ? matchMedia(q) : { matches: false });
const systeme = { contraste: media('(prefers-contrast: more)'), calme: media('(prefers-reduced-motion: reduce)') };

// Réglages en vigueur : ce qui a été choisi ici, le système pour le reste. Une valeur inconnue
// (mémoire abîmée, version plus récente) retombe sur le départ.
export function lireReglages(choix, depart = {}) {
  const r = { couleurs: 'normal', texte: '100', contraste: !!depart.contraste, calme: !!depart.calme, lisible: false };
  for (const cle of Object.keys(r)) {
    const v = (choix || {})[cle];
    if (CHOIX[cle] ? CHOIX[cle].includes(v) : typeof v === 'boolean') r[cle] = v;
  }
  return r;
}

let choix = {};
let courant = lireReglages();
const suiveurs = new Set(); // tablettes à habiller et formulaires à tenir à jour
function relire() {
  // Stockage interdit (navigation privée, cadre) : les réglages valent le temps de la page.
  try { choix = JSON.parse(localStorage.getItem(CLE)) || {}; } catch { /* on garde ce qu'on a */ }
  appliquer();
}
function appliquer() {
  courant = lireReglages(choix, { contraste: systeme.contraste.matches, calme: systeme.calme.matches });
  suiveurs.forEach((f) => f(courant));
}
function retenir(nouveau) {
  choix = nouveau;
  try { localStorage.setItem(CLE, JSON.stringify(choix)); } catch { /* idem */ }
  appliquer();
}
export const calme = () => courant.calme;

let ecoute = false;
function ecouter() {
  if (ecoute) return;
  ecoute = true;
  // Safari d'avant iOS 14 ne connaît que addListener.
  for (const m of Object.values(systeme)) if (m.addEventListener) m.addEventListener('change', appliquer); else if (m.addListener) m.addListener(appliquer);
  // Réglé dans un autre onglet, ou dans un cadre du même hub.
  window.addEventListener('storage', (ev) => { if (ev.key === CLE || ev.key === null) relire(); });
  document.addEventListener('pointermove', aimanter);
}

/** Pose les réglages sur une tablette ; rend de quoi l'oublier. */
export function habiller(racine) {
  ecouter();
  const poser = (r) => {
    for (const cle of ['couleurs', 'texte']) racine.setAttribute(`data-${cle}`, r[cle]);
    for (const cle of ['contraste', 'calme', 'lisible']) if (r[cle]) racine.setAttribute(`data-${cle}`, ''); else racine.removeAttribute(`data-${cle}`);
  };
  suiveurs.add(poser);
  relire();
  return () => {
    suiveurs.delete(poser);
    for (const cle of ['couleurs', 'texte', 'contraste', 'calme', 'lisible']) racine.removeAttribute(`data-${cle}`);
  };
}

// ── Formulaire des réglages
function creer(tag, attributs = {}, ...enfants) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attributs)) n.setAttribute(k, v);
  n.append(...enfants);
  return n;
}

let numero = 0;
/** Les réglages, à poser dans la fenêtre « Accessibilité » ou dans la page de réglages d'une extension. */
export function formulaire(T) {
  const groupe = `kh-confort-${++numero}`;
  const majs = [];
  const boite = creer('div', { class: 'kh-confort' });
  const choisir = (cle, titre, nomDe) => {
    const liste = creer('div', { class: `kh-choix kh-confort-${cle}` });
    for (const valeur of CHOIX[cle]) {
      const entree = creer('input', { type: 'radio', name: `${groupe}-${cle}`, value: valeur });
      const label = creer('label', { class: 'kh-choix-bouton' }, entree, ...nomDe(valeur));
      entree.addEventListener('change', () => {
        glisser(liste.querySelector('.kh-choisi')); // sa place, jamais mesurée tant que le formulaire était caché
        retenir({ ...choix, [cle]: valeur });
      });
      majs.push((r) => {
        entree.checked = r[cle] === valeur;
        label.classList.toggle('kh-choisi', entree.checked);
        if (entree.checked) glisser(label);
      });
      liste.append(label);
    }
    return creer('fieldset', {}, creer('legend', {}, titre), liste);
  };
  const interrupteur = (cle) => {
    const entree = creer('input', { type: 'checkbox', role: 'switch' });
    entree.addEventListener('change', () => { retenir({ ...choix, [cle]: entree.checked }); relancer(entree.parentNode, 'kh-actionne'); });
    majs.push((r) => { entree.checked = r[cle]; });
    return creer('label', { class: 'kh-interrupteur' },
      creer('span', {}, T[`confort_${cle}`], creer('small', {}, T[`confort_${cle}_aide`])), entree, creer('i', { 'aria-hidden': 'true' }));
  };
  const origine = creer('button', { type: 'button', class: 'kh-reessayer' }, T.confort_systeme);
  origine.addEventListener('click', () => retenir({}));
  boite.append(
    choisir('couleurs', T.confort_couleurs, (v) => [creer('span', {}, T[`confort_${v}`]), creer('small', {}, T[`confort_${v}_aide`])]),
    choisir('texte', T.confort_texte, (v) => [`${v} %`]),
    ...['contraste', 'calme', 'lisible'].map(interrupteur),
    origine,
  );
  let pose = false;
  const suivre = (r) => {
    // Formulaire retiré de la page : on cesse de le tenir à jour.
    if (boite.isConnected) pose = true; else if (pose) { suiveurs.delete(suivre); return; }
    majs.forEach((f) => f(r));
  };
  suiveurs.add(suivre);
  suivre(courant);
  return boite;
}

// ── Fenêtres. <dialog> garde seul le focus, Échap et le fond inerte ; un Safari qui ne le connaît
// pas l'affiche quand même (attribut open, mis en page par tablette.css).
export function ouvrirFenetre(fenetre, depuis) {
  if (fenetre.showModal) fenetre.showModal(); else fenetre.setAttribute('open', '');
  fenetre.classList.remove('kh-part');
  if (!depuis) return;
  // Elle grandit depuis ce qui l'ouvre.
  const [d, f] = [depuis.getBoundingClientRect(), fenetre.getBoundingClientRect()];
  const k = f.width / fenetre.offsetWidth || 1;
  fenetre.style.transformOrigin = `${(d.left + d.width / 2 - f.left) / k}px ${(d.top + d.height / 2 - f.top) / k}px`;
}
export function fermerFenetre(fenetre) {
  fenetre.classList.add('kh-part');
  setTimeout(() => {
    if (!fenetre.classList.contains('kh-part')) return; // rouverte entre-temps
    fenetre.classList.remove('kh-part');
    if (fenetre.close) fenetre.close(); else fenetre.removeAttribute('open');
  }, MS.vite);
}

/** Bouton « Accessibilité » d'une tablette, et sa fenêtre. */
export function acces(racine, T, icone) {
  let fenetre = null;
  const bouton = creer('button', { type: 'button', class: 'kh-acces', 'aria-haspopup': 'dialog' }, icone, creer('span', {}, T.confort_titre));
  bouton.addEventListener('click', () => {
    if (!fenetre) {
      const fermer = creer('button', { type: 'button', class: 'kh-fermer kh-principal' }, T.fermer);
      fermer.addEventListener('click', () => fermerFenetre(fenetre));
      fenetre = creer('dialog', { class: 'kh-fenetre', 'aria-label': T.confort_titre },
        creer('div', { class: 'kh-fenetre-tete' }, creer('h2', {}, T.confort_titre), fermer), formulaire(T));
      fenetre.addEventListener('cancel', (ev) => { ev.preventDefault(); fermerFenetre(fenetre); });
      fenetre.addEventListener('click', (ev) => { if (ev.target === fenetre) fermerFenetre(fenetre); });
      racine.append(fenetre);
    }
    ouvrirFenetre(fenetre, bouton);
  });
  return bouton;
}

// ── Gestes. Le mouvement est dans tablette.css, qui l'éteint en « animations réduites » ; ici, les mesures.
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
function relancer(n, classe) {
  n.classList.remove(classe);
  void n.offsetWidth; // sans cette lecture, le navigateur ne voit pas la classe partir
  n.classList.add(classe);
  // Laissée en place, elle rejouerait à chaque réaffichage d'un élément caché.
  setTimeout(() => n.classList.remove(classe), MS.lent + 60);
}

/** Refusé : l'élément tremble une fois. */
export const secouer = (n) => relancer(n, 'kh-secousse');

const places = new WeakMap();
/** Un seul indicateur (le ::before du bouton actif) glisse depuis la place du précédent. */
export function glisser(actif) {
  const groupe = actif.parentNode;
  const p = { x: actif.offsetLeft, y: actif.offsetTop, l: actif.offsetWidth, h: actif.offsetHeight };
  if (!groupe || !p.l) return;
  const a = places.get(groupe);
  places.set(groupe, p);
  if (!a || (a.x === p.x && a.y === p.y)) return;
  const s = actif.style;
  s.setProperty('--gx', `${a.x - p.x}px`);
  s.setProperty('--gy', `${a.y - p.y}px`);
  s.setProperty('--gl', a.l / p.l);
  s.setProperty('--gh', a.h / p.h);
  relancer(actif, 'kh-glisse');
}

/** Seuls les chiffres modifiés défilent ; l'élément redevient un simple texte à la fin. */
export function rouler(n, texte, avant = n.dataset.valeur) {
  if (n.dataset.valeur === texte) return;
  n.dataset.valeur = texte;
  n.textContent = texte;
  if (!avant || calme()) return;
  const decalage = avant.length - texte.length; // alignés à droite : « 9 W » → « 10 W »
  let bouge = false;
  const morceaux = [...texte].map((c, i) => {
    const a = avant[i + decalage] || '';
    if (a === c || !/\d/.test(c) || !/\d/.test(a)) return c;
    bouge = true;
    return creer('span', { class: 'kh-chiffre' }, creer('i', { class: c > a ? 'kh-monte' : 'kh-descend', 'data-avant': a }, c));
  });
  if (!bouge) return;
  n.replaceChildren(...morceaux);
  setTimeout(() => { if (n.dataset.valeur === texte) n.textContent = texte; }, MS.lent + 60);
}

/** La ligne sort de côté, puis les suivantes prennent sa place. */
export async function sortir(ligne) {
  if (!ligne.animate) { ligne.remove(); return; }
  const suivantes = [];
  for (let n = ligne.nextElementSibling; n; n = n.nextElementSibling) suivantes.push([n, n.getBoundingClientRect()]);
  const voisine = ligne.nextElementSibling || ligne.previousElementSibling;
  const focus = ligne.contains(document.activeElement);
  ligne.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: calme() ? 'none' : 'translateX(40px)' }], { duration: MS.vite, easing: COURBE, fill: 'forwards' });
  await pause(MS.vite);
  ligne.remove();
  const suite = focus && voisine && voisine.querySelector('button:not(:disabled)');
  if (suite) suite.focus();
  if (calme()) return;
  for (const [n, a] of suivantes) {
    const p = n.getBoundingClientRect();
    const k = p.width / n.offsetWidth; // taille du texte agrandie : les px mesurés ne sont pas ceux de la feuille
    if (!k || (a.top === p.top && a.left === p.left)) continue;
    n.animate([{ transform: `translate(${(a.left - p.left) / k}px, ${(a.top - p.top) / k}px)` }, { transform: 'none' }], { duration: MS.moyen, easing: COURBE });
  }
}

/** La carte touchée s'agrandit jusqu'à l'écran ; `retour` fait le chemin inverse. Rend l'animation, ou null. */
export function deplier(ecran, carte, retour = false) {
  if (!ecran.animate || !carte || !carte.isConnected || ecran.hidden) return null;
  const [a, b] = [carte.getBoundingClientRect(), ecran.getBoundingClientRect()];
  if (!a.width || !b.width) return null;
  const k = b.width / ecran.offsetWidth || 1;
  const centre = (debut, taille, debut2, taille2) => (debut + taille / 2 - debut2 - taille2 / 2) / k;
  const petit = { opacity: 0, transform: calme() ? 'none' : `translate(${centre(a.left, a.width, b.left, b.width)}px, ${centre(a.top, a.height, b.top, b.height)}px) scale(${a.width / b.width})` };
  const grand = { opacity: 1, transform: 'none' };
  return ecran.animate(retour ? [grand, petit] : [petit, grand], { duration: MS.lent, easing: COURBE, fill: retour ? 'forwards' : 'none' });
}

/** Coche qui se dessine : le cercle, puis le trait. */
export function coche() {
  const n = creer('span', { class: 'kh-coche', 'aria-hidden': 'true' });
  n.innerHTML = '<svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" pathLength="1"/><path d="M6.2 10.4l2.6 2.6 5-5.6" pathLength="1"/></svg>';
  return n;
}

/** Le bouton devient une barre pendant l'action, puis une coche ; si elle rend une valeur fausse, il tremble. */
export async function travailler(bouton, action) {
  if (bouton.classList.contains('kh-travail')) return null;
  bouton.classList.add('kh-travail');
  bouton.setAttribute('aria-busy', 'true');
  let r = null;
  try { r = await action(); } finally {
    bouton.classList.remove('kh-travail');
    bouton.removeAttribute('aria-busy');
    if (!r) secouer(bouton);
  }
  if (r) {
    const faite = coche();
    bouton.append(faite);
    bouton.classList.add('kh-fini');
    setTimeout(() => { faite.remove(); if (!bouton.querySelector('.kh-coche')) bouton.classList.remove('kh-fini'); }, 1100);
  }
  return r;
}

// Bouton magnétique : l'action principale suit la souris de 6 px au plus et revient en douceur.
let aimante = null;
function aimanter(ev) {
  const b = ev.pointerType === 'mouse' && !calme() && ev.target.closest ? ev.target.closest('.kh .kh-principal:not(:disabled)') : null;
  if (aimante && aimante !== b) { aimante.style.removeProperty('--ax'); aimante.style.removeProperty('--ay'); }
  aimante = b;
  if (!b) return;
  const r = b.getBoundingClientRect();
  const part = (v, debut, longueur) => Math.max(-1, Math.min(1, ((v - debut) / longueur) * 2 - 1));
  b.style.setProperty('--ax', `${(part(ev.clientX, r.left, r.width) * 6).toFixed(1)}px`);
  b.style.setProperty('--ay', `${(part(ev.clientY, r.top, r.height) * 3).toFixed(1)}px`);
}
