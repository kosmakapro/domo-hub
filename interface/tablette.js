// Interface de la tablette : une seule, pour le vrai hub (index.html) comme pour la démo de
// kutimo.fr. Elle ne sait rien du réseau : elle reçoit une « source » qui expose
// { maison, lire(), vie(), agir(action), ecouter(fn), historique(), urlImage(), urlDirect() } —
// connexion.js pour le hub, creerSimulation() de modele.js pour la démo.
import { libelle, chauffe, CHAMPS, UNITES, dansPlage, minuteReelle, zoneTemperature, CONFORT } from './modele.js';
import { TEXTES } from './textes.js';
import { habiller, acces, fermerFenetre, glisser, rouler, sortir, deplier, travailler, MS } from './confort.js';

// Tracés d'icônes au trait (24 × 24), dessinés en CSS par currentColor.
const ICONES = {
  lampe: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  volet: '<path d="M3 3h18"/><path d="M20 7H8"/><path d="M20 11H8"/><path d="M8 15h12"/><path d="M10 19h10"/><path d="M4 3v14"/><circle cx="4" cy="19" r="2"/>',
  chauffage: '<path d="M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0Z"/>',
  prise: '<path d="M12 22v-5"/><path d="M9 8V2"/><path d="M15 8V2"/><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"/>',
  serrure: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  ouvert: '<rect width="18" height="11" x="3" y="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
  ambiance: '<path d="M7 4.5v15L19 12Z"/>',
  alarme: '<path d="M20 13c0 5-3.5 7.5-7.7 9a1 1 0 0 1-.6 0C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.2-2.7a1.2 1.2 0 0 1 1.6 0C14.5 3.8 17 5 19 5a1 1 0 0 1 1 1Z"/>',
  media: '<path d="M11 5 6 9H2v6h4l5 4Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>',
  aspirateur: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><path d="M12 3v3"/>',
  mouvement: '<circle cx="13" cy="4" r="2"/><path d="m8 22 3-7 3 3v4"/><path d="m6 11 3-3 4 1 3 3 3 1"/><path d="M11 15 10 9"/>',
  ouverture: '<path d="M13 4h3a2 2 0 0 1 2 2v14"/><path d="M2 20h3"/><path d="M13 20h9"/><path d="M10 12v.01"/><path d="M13 4.6v16.2a.5.5 0 0 1-.6.5L5 20V5.6a1 1 0 0 1 .8-1L12.4 3a.5.5 0 0 1 .6.5Z"/>',
  fuite: '<path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7Z"/>',
  fumee: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.2.3 1.5 1.3 2.7 2.5 2.7Z"/>',
  automatisme: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alerte: '<path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  moins: '<path d="M5 12h14"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  puissance: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8Z"/>',
  energie: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M8 17v-3"/><path d="M13 17V9"/><path d="M18 17V5"/>',
  meteo: '<path d="M12 2v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="M20 12h2"/><path d="m19.07 4.93-1.41 1.41"/><path d="M15.95 12.65a4 4 0 0 0-5.93-4.13"/><path d="M13 22H7a5 5 0 1 1 4.9-6H13a3 3 0 0 1 0 6Z"/>',
  acces: '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="7.4" r=".9"/><path d="M7.5 10.2c3 .9 6 .9 9 0"/><path d="M12 10.9v3l-2 4"/><path d="m12 13.9 2 4"/>',
  camera: '<path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
};
// Une mesure prend l'icône de son genre : thermomètre du chauffage, goutte de la fuite.
ICONES.temperature = ICONES.chauffage;
ICONES.humidite = ICONES.fuite;
// Ciel d'une condition météo (noms de Home Assistant) : mêmes traits que les autres icônes, jamais des
// emojis, dont le dessin change d'un appareil à l'autre. [icône, teinte].
const NUAGE = '<path d="M4 14.9A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.24"/>';
Object.assign(ICONES, {
  soleil: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
  lune: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  nuage: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  brume: `${NUAGE}<path d="M16 17H7M17 21H9"/>`,
  pluie: `${NUAGE}<path d="M16 14v6M8 14v6M12 16v6"/>`,
  orage: '<path d="M6 16.33A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.97"/><path d="m13 12-3 5h4l-3 5"/>',
  neige: `${NUAGE}<path d="M8 15h.01M8 19h.01M12 17h.01M12 21h.01M16 15h.01M16 19h.01"/>`,
  vent: '<path d="M12.8 19.6A2 2 0 1 0 14 16H2M17.5 8a2.5 2.5 0 1 1 2 4H2M9.8 4.4A2 2 0 1 1 11 8H2"/>',
});
const CIEL = {
  sunny: ['soleil', 'soleil'], 'clear-night': ['lune'], partlycloudy: ['meteo', 'soleil'], cloudy: ['nuage'], fog: ['brume'],
  rainy: ['pluie', 'eau'], pouring: ['pluie', 'eau'], lightning: ['orage', 'soleil'], 'lightning-rainy': ['orage', 'soleil'],
  snowy: ['neige', 'eau'], 'snowy-rainy': ['neige', 'eau'], hail: ['neige', 'eau'], windy: ['vent'], 'windy-variant': ['vent'], exceptional: ['alerte', 'soleil'],
};
const icone = (nom) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[nom]}</svg>`;

// Courbe faite main, sans bibliothèque. Rien que des nombres dans le tracé : sûr en innerHTML.
// `zones` ({ seuils, zoneDe }) : la courbe change de couleur en franchissant chaque seuil (températures),
// au lieu de prendre une seule couleur pour 24 h qui ont pu passer du frais au trop chaud.
let numeroCourbe = 0;
function courbe(points, zones = null) {
  const L = 300;
  const H = 64;
  const t0 = points[0][0];
  const duree = points[points.length - 1][0] - t0 || 1;
  const valeurs = points.map((p) => p[1]);
  const min = Math.min(...valeurs);
  const max = Math.max(...valeurs);
  const y = (v) => (max > min ? H - 4 - ((v - min) / (max - min)) * (H - 8) : H / 2);
  const xy = points.map(([t, v]) => `${(((t - t0) / duree) * L).toFixed(1)},${y(v).toFixed(1)}`).join(' L');
  let degrade = '';
  let [aire, trace] = ['', ''];
  if (zones) {
    const id = `kh-degrade-${++numeroCourbe}`;
    const decalage = (v) => ((H - y(v)) / H).toFixed(3);
    const arret = (o, v) => `<stop offset="${o}" style="stop-color:var(--kh-zone-${zones.zoneDe(v)})"/>`;
    const arrets = [arret(decalage(min), min)];
    for (const s of zones.seuils) if (s > min && s < max) arrets.push(arret(decalage(s), s), arret(decalage(s), s + 0.001));
    arrets.push(arret(decalage(max), max));
    degrade = `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${H}" x2="0" y2="0">${arrets.join('')}</linearGradient></defs>`;
    [aire, trace] = [` style="fill:url(#${id})"`, ` style="stroke:url(#${id})"`];
  }
  return `<svg viewBox="0 0 ${L} ${H}" preserveAspectRatio="none" aria-hidden="true">${degrade}<path class="kh-aire"${aire} d="M0,${H} L${xy} L${L},${H} Z"/><path class="kh-trace"${trace} d="M${xy}"/></svg>`;
}

// En attendant l'historique : la même courbe, en gris, pour que la carte ne saute pas à son arrivée.
const SQUELETTE = courbe([[0, 2], [1, 3], [2, 2.4], [3, 4], [4, 3.2]]);

// Les textes venus de la configuration passent par textContent, jamais par innerHTML.
function el(tag, attrs = {}, enfants = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(enfants)) if (c) n.append(c);
  return n;
}

export function monterTablette(racine, { source, langue = 'fr', surPiece, panneaux = [] } = {}) {
  const T = TEXTES[langue] || TEXTES.fr;
  const dire = (cle, n) => T[cle].replace('{n}', n);
  const chiffre = new Intl.NumberFormat(langue, { maximumFractionDigits: 1 });
  const entier = new Intl.NumberFormat(langue, { maximumFractionDigits: 0 });
  const enUnite = (genre, v) => (typeof v === 'number' ? `${(genre === 'puissance' || genre === 'humidite' ? entier : chiffre).format(v)} ${UNITES[genre]}` : '—');
  const degres = (t) => (typeof t === 'number' ? `${chiffre.format(t)} °C` : '—');
  const ciel = (c) => T[`ciel_${c}`] || c || '—';
  const { maison } = source;
  const nomDe = (id) => libelle((maison.appareils.find((a) => a.id === id) || {}).nom, langue) || id;
  let etat = source.lire();
  // Couleur d'une température selon la zone de confort (bleu froid → vert → rouge), portée par data-zone ;
  // une marque (flocon, vapeur) et une infobulle la disent aussi à qui ne voit pas la couleur.
  const confort = maison.confort || CONFORT;
  const zonesConfort = { seuils: [confort.min - 2, confort.min, confort.max, confort.max + 3], zoneDe: (v) => zoneTemperature(v, confort) };
  const teinter = (n, t) => { const z = zoneTemperature(t, confort); if (z) { n.dataset.zone = z; n.title = T[`zone_${z}`]; } else { delete n.dataset.zone; n.removeAttribute('title'); } };
  const majs = [];

  let minuterieMessage = null;
  const message = (texte, duree = 4000) => {
    clearTimeout(minuterieMessage);
    zoneMessage.replaceChildren(...(texte ? [el('span', { text: texte })] : []));
    if (texte && duree) minuterieMessage = setTimeout(() => {
      zoneMessage.firstChild.classList.add('kh-part');
      minuterieMessage = setTimeout(() => zoneMessage.replaceChildren(), MS.vite);
    }, duree);
  };

  async function envoyer(action) {
    try {
      const r = await source.agir(action);
      if (r && r.nonConfirmes && r.nonConfirmes.length) message(T.nonConfirme.replace('{noms}', r.nonConfirmes.map(nomDe).join(', ')));
      return r;
    } catch (e) {
      message(dire('echec', e.message));
      return null;
    }
  }

  // Curseur : envoie pendant le glissé (au plus toutes les 200 ms) puis au lâcher, et n'est
  // pas ramené en arrière par une mise à jour d'état reçue pendant qu'on le tient.
  function curseur(min, max, pas, etiquette, envoyerValeur) {
    const input = el('input', { type: 'range', min, max, step: pas, class: 'kh-curseur', 'aria-label': etiquette });
    let tenu = false;
    let dernier = 0;
    let attente = null;
    const remplir = () => input.style.setProperty('--v', `${((input.value - min) / (max - min)) * 100}%`);
    const pousser = () => { attente = null; dernier = Date.now(); envoyerValeur(Number(input.value)); };
    input.addEventListener('pointerdown', () => { tenu = true; });
    input.addEventListener('input', () => {
      tenu = true;
      remplir();
      if (!attente) attente = setTimeout(pousser, Math.max(0, 200 - (Date.now() - dernier)));
    });
    input.addEventListener('change', () => { clearTimeout(attente); pousser(); tenu = false; });
    // Un appui sans déplacement n'émet pas « change » : sans ces événements, le curseur resterait figé.
    ['pointerup', 'pointercancel', 'blur'].forEach((n) => input.addEventListener(n, () => { tenu = false; }));
    return {
      input,
      fixer(v, actif = true) {
        input.disabled = !actif;
        if (!tenu && v != null) { input.value = v; remplir(); }
      },
    };
  }

  function tuile(a) {
    const nom = libelle(a.nom, langue);
    const zoneEtat = el('span', { class: 'kh-etat' });
    const pictogramme = el('span', { class: 'kh-icone', html: icone(a.type === 'capteur' || a.type === 'mesure' ? a.genre : a.type) });
    const entete = [pictogramme, el('span', { class: 'kh-nom', text: nom }), zoneEtat];
    // Une caméra n'a pas d'état à suivre : c'est son image qui dit si elle répond.
    if (a.type === 'camera') {
      const v = vignette(a, true);
      v.charger();
      return el('article', { class: 'kh-tuile kh-camera', 'data-appareil': a.id }, [
        el('div', { class: 'kh-entete' }, [pictogramme, el('span', { class: 'kh-nom', text: nom }), v.quand]), v.cadre,
      ]);
    }
    const carte = el('article', { class: `kh-tuile kh-${a.type}`, 'data-appareil': a.id });
    let maj;

    if (a.type === 'alarme') {
      const modes = CHAMPS.alarme.mode.map((mode) => el('button', {
        type: 'button', class: 'kh-choix-bouton', text: T[`mode_${mode}`], onclick: () => envoyer({ appareil: a.id, mode }),
      }));
      carte.append(el('div', { class: 'kh-entete' }, entete), el('div', { class: 'kh-choix', role: 'group', 'aria-label': nom }, modes));
      maj = (e) => {
        const ok = !e.indisponible;
        CHAMPS.alarme.mode.forEach((mode, i) => { modes[i].disabled = !ok; modes[i].setAttribute('aria-pressed', String(ok && e.mode === mode)); if (ok && e.mode === mode) glisser(modes[i]); });
        zoneEtat.textContent = !ok ? T.indisponible : e.mode === 'arret' ? T.alarmeCoupee : e.mode ? T.alarmeArmee : '…';
        carte.classList.toggle('kh-actif', ok && !!e.mode && e.mode !== 'arret');
      };
    } else if (a.type === 'capteur') {
      // Lecture seule : un capteur se lit, il ne se commande pas.
      carte.append(el('div', { class: 'kh-entete' }, entete));
      maj = (e) => {
        const ok = !e.indisponible;
        zoneEtat.textContent = ok ? T[`${a.genre}_${e.actif ? 'oui' : 'non'}`] : T.indisponible;
        carte.classList.toggle('kh-actif', ok && e.actif);
        carte.classList.toggle('kh-danger', ok && e.actif && (a.genre === 'fuite' || a.genre === 'fumee'));
      };
    } else if (a.type === 'mesure' || a.type === 'meteo') {
      carte.append(el('div', { class: 'kh-entete' }, entete));
      maj = (e) => {
        if (a.type === 'meteo') { zoneEtat.textContent = e.indisponible ? T.indisponible : `${ciel(e.condition)} · ${degres(e.temperature)}`; return; }
        zoneEtat.textContent = e.indisponible ? T.indisponible : enUnite(a.genre, e.valeur);
        if (a.genre === 'temperature') teinter(zoneEtat, e.indisponible ? null : e.valeur);
      };
    } else if (a.type === 'chauffage') {
      const temp = el('p', { class: 'kh-temp' });
      const consigne = el('span', { class: 'kh-consigne' });
      // Appuis rapprochés : chacun part de la consigne visée, pas de celle que l'appareil n'a pas encore prise.
      let visee = null;
      const regler = async (delta) => {
        const [mini, maxi] = CHAMPS.chauffage.consigne;
        const c = Math.min(maxi, Math.max(mini, (visee || (etat[a.id] || {}).consigne || 19) + delta));
        visee = c;
        await envoyer({ appareil: a.id, consigne: c });
        if (visee === c) visee = null;
      };
      const moins = el('button', { type: 'button', class: 'kh-rond', 'aria-label': `${T.moins} (${nom})`, html: icone('moins'), onclick: () => regler(-0.5) });
      const plus = el('button', { type: 'button', class: 'kh-rond', 'aria-label': `${T.plus} (${nom})`, html: icone('plus'), onclick: () => regler(0.5) });
      carte.append(el('div', { class: 'kh-entete' }, entete), temp, el('div', { class: 'kh-reglage' }, [moins, consigne, plus]));
      maj = (e) => {
        const ok = !e.indisponible;
        rouler(temp, ok ? degres(e.temperature) : '—');
        teinter(temp, ok ? e.temperature : null);
        rouler(consigne, ok ? dire('consigne', chiffre.format(e.consigne)) : '');
        zoneEtat.textContent = ok ? (chauffe(e) ? T.chauffe : T.aTemperature) : T.indisponible;
        carte.classList.toggle('kh-actif', chauffe(e));
        moins.disabled = !ok;
        plus.disabled = !ok;
      };
    } else {
      const bascule = el('button', { type: 'button', class: 'kh-bascule' }, entete);
      carte.append(bascule);
      let reglage = null;
      if (a.type === 'lampe') {
        reglage = curseur(1, 100, 1, `${T.intensite} (${nom})`, (v) => envoyer({ appareil: a.id, intensite: v }));
        bascule.addEventListener('click', () => envoyer({ appareil: a.id, allume: !(etat[a.id] || {}).allume }));
      } else if (a.type === 'volet') {
        reglage = curseur(0, 100, 1, `${T.ouverture} (${nom})`, (v) => envoyer({ appareil: a.id, position: v }));
        bascule.addEventListener('click', () => envoyer({ appareil: a.id, position: (etat[a.id] || {}).position > 0 ? 0 : 100 }));
      } else if (a.type === 'prise') {
        bascule.addEventListener('click', () => envoyer({ appareil: a.id, allume: !(etat[a.id] || {}).allume }));
      } else if (a.type === 'serrure') {
        bascule.addEventListener('click', () => envoyer({ appareil: a.id, verrouille: !(etat[a.id] || {}).verrouille }));
      } else if (a.type === 'media') {
        reglage = curseur(0, 100, 1, `${T.volume} (${nom})`, (v) => envoyer({ appareil: a.id, volume: v }));
        bascule.addEventListener('click', () => envoyer({ appareil: a.id, lecture: !(etat[a.id] || {}).lecture }));
      } else if (a.type === 'aspirateur') {
        bascule.addEventListener('click', () => envoyer({ appareil: a.id, nettoie: !(etat[a.id] || {}).nettoie }));
      }
      if (reglage) carte.append(reglage.input);

      maj = (e) => {
        const ok = !e.indisponible;
        bascule.disabled = !ok;
        let actif = false;
        let texte = T.indisponible;
        if (a.type === 'lampe') {
          actif = ok && e.allume;
          if (ok) texte = e.allume ? `${e.intensite != null ? e.intensite : 100} %` : T.arret;
          reglage.fixer(e.intensite, ok);
        } else if (a.type === 'volet') {
          actif = ok && e.position > 0;
          if (ok) texte = e.position === 0 ? T.ferme : e.position >= 100 ? T.ouvert : dire('ouvertA', e.position);
          reglage.fixer(e.position, ok);
        } else if (a.type === 'prise') {
          actif = ok && e.allume;
          if (ok) texte = e.allume ? (e.puissance ? `${T.marche} · ${dire('conso', chiffre.format(e.puissance))}` : T.marche) : T.arret;
        } else if (a.type === 'serrure') {
          actif = ok && !e.verrouille;
          if (ok) texte = e.verrouille ? T.verrouille : T.deverrouille;
          pictogramme.innerHTML = icone(ok && !e.verrouille ? 'ouvert' : 'serrure');
        } else if (a.type === 'media') {
          actif = ok && e.lecture;
          // Ce qui joue, quand le lecteur le dit ; le volume se lit déjà sur le curseur.
          const morceau = [e.titre, e.artiste].filter(Boolean).join(' · ');
          if (ok) texte = e.lecture ? morceau || `${T.lecture} · ${e.volume != null ? e.volume : '—'} %` : T.pause;
          reglage.fixer(e.volume, ok);
        } else if (a.type === 'aspirateur') {
          actif = ok && e.nettoie;
          if (ok) texte = e.nettoie ? (e.progression != null ? dire('menage', Math.round(e.progression)) : T.menageEnCours) : T.base;
        }
        if (a.type !== 'volet') bascule.setAttribute('aria-pressed', String(a.type === 'serrure' ? !!e.verrouille : actif));
        zoneEtat.textContent = texte;
        // Le nom lu reprend le texte affiché, puis dit ce que le geste fera (commande vocale, lecteur d'écran).
        if (a.type === 'volet') bascule.setAttribute('aria-label', `${bascule.textContent.trim()} · ${actif ? T.fermer : T.ouvrir}`);
        carte.classList.toggle('kh-actif', actif);
      };
    }
    carte.classList.add('kh-tuile');
    majs.push(() => {
      const e = etat[a.id] || { indisponible: true };
      carte.classList.toggle('kh-indispo', !!e.indisponible);
      maj(e);
    });
    return carte;
  }

  // --- Caméras. Une image fixe ne se recharge que si elle est à l'écran : toutes les 10 s dans l'espace
  // Caméras, toutes les minutes en vignette dans sa pièce (une tablette murale reste des jours sur
  // « Maison », et Home Assistant peut lancer ffmpeg pour chaque image). Le direct ne s'ouvre qu'à la demande.
  const cameras = maison.appareils.filter((a) => a.type === 'camera');
  const vignettes = [];
  function vignette(a, lent) {
    const nom = libelle(a.nom, langue);
    const quand = el('span', { class: 'kh-etat' });
    const img = el('img', { alt: dire('imageCamera', nom) });
    const panne = el('div', { class: 'kh-panne', hidden: true }, [
      el('span', { text: T.injoignable }),
      el('button', { type: 'button', class: 'kh-reessayer', text: T.reessayer, onclick: () => v.charger() }),
    ]);
    const recue = () => v.cadre.classList.remove('kh-attente');
    img.addEventListener('load', () => { recue(); img.hidden = false; panne.hidden = true; quand.textContent = dire('imageDe', heureMaison()); });
    img.addEventListener('error', () => { recue(); img.hidden = true; panne.hidden = false; quand.textContent = ''; });
    const v = {
      lent,
      quand,
      cadre: el('div', { class: 'kh-cadre kh-attente' }, [
        el('button', { type: 'button', class: 'kh-voir', 'aria-label': dire('voirDirect', nom), onclick: (ev) => ouvrirDirect(a, ev.currentTarget) }, img),
        panne,
      ]),
      charger: () => { img.src = source.urlImage(a.id, langue); },
    };
    vignettes.push(v);
    return v;
  }

  // Direct en grand, par-dessus la tablette (MJPEG dans un <img>). Une seule caméra à la fois.
  const imgDirect = el('img', { class: 'kh-direct-image' });
  const titreDirect = el('strong', { class: 'kh-direct-nom' });
  const boutonFermer = el('button', { type: 'button', class: 'kh-fermer kh-principal', text: T.fermer, onclick: () => fermerDirect() });
  const panneDirect = el('div', { class: 'kh-panne', hidden: true }, [
    el('span', { text: T.injoignable }),
    el('button', { type: 'button', class: 'kh-reessayer', text: T.reessayer, onclick: () => voirDirect() }),
  ]);
  const zoneDirect = cameras.length ? el('div', { class: 'kh-direct', role: 'dialog', 'aria-modal': 'true', hidden: true }, [
    el('div', { class: 'kh-direct-tete' }, [el('span', { class: 'kh-pastille', text: T.direct }), titreDirect, boutonFermer]),
    el('div', { class: 'kh-direct-cadre' }, [imgDirect, panneDirect]),
  ]) : null;
  let cameraDirect = null;
  let retourFocus = null;
  let repli = null; // animation de fermeture en cours
  const cadreDirect = imgDirect.parentNode;
  const attendre = (oui) => { if (cadreDirect) cadreDirect.classList.toggle('kh-tourne', oui); };
  imgDirect.addEventListener('load', () => attendre(false));
  function voirDirect() {
    attendre(true);
    imgDirect.hidden = false;
    panneDirect.hidden = true;
    imgDirect.src = source.urlDirect(cameraDirect.id, langue);
  }
  imgDirect.addEventListener('error', () => {
    if (!cameraDirect) return;
    attendre(false);
    imgDirect.removeAttribute('src');
    imgDirect.hidden = true;
    panneDirect.hidden = false;
  });
  const echap = (ev) => { if (ev.key === 'Escape') fermerDirect(); };
  function ouvrirDirect(a, depuis) {
    const nom = libelle(a.nom, langue);
    cameraDirect = a;
    retourFocus = depuis;
    titreDirect.textContent = nom;
    zoneDirect.setAttribute('aria-label', dire('directCamera', nom));
    imgDirect.alt = dire('directCamera', nom);
    if (repli) { repli.cancel(); repli = null; }
    zoneDirect.classList.remove('kh-ferme');
    zoneDirect.hidden = false;
    // La vignette touchée devient l'écran ; la fermeture fait le chemin inverse.
    deplier(zoneDirect, depuis);
    voirDirect();
    boutonFermer.focus({ preventScroll: true });
    document.addEventListener('keydown', echap);
  }
  // removeAttribute('src'), jamais src='' : une adresse vide ne coupe pas toujours le flux MJPEG et
  // déclenche une erreur ; sans attribut, le navigateur lâche la connexion.
  function fermerDirect() {
    if (!cameraDirect) return;
    cameraDirect = null;
    document.removeEventListener('keydown', echap);
    const fini = () => {
      if (cameraDirect) return; // rouvert pendant l'animation
      imgDirect.removeAttribute('src');
      zoneDirect.hidden = true;
      if (repli) { repli.cancel(); repli = null; }
    };
    zoneDirect.classList.add('kh-ferme');
    repli = deplier(zoneDirect, retourFocus, true);
    if (repli) setTimeout(fini, MS.lent); else fini();
    if (retourFocus && retourFocus.isConnected) retourFocus.focus({ preventScroll: true });
  }

  // Espace « Caméras » : une carte par caméra, pièce par pièce.
  function monterCameras(zone) {
    const miennes = [];
    const carte = (a) => {
      const v = vignette(a, false);
      miennes.push(v);
      return el('article', { class: 'kh-tuile kh-camera-carte', 'data-camera': a.id }, [
        v.cadre,
        el('div', { class: 'kh-legende' }, [
          el('span', { class: 'kh-mesure-piece', text: libelle((maison.pieces.find((p) => p.id === a.piece) || {}).nom, langue) }),
          el('span', { class: 'kh-nom', text: libelle(a.nom, langue) }),
          v.quand,
        ]),
      ]);
    };
    zone.append(el('div', { class: 'kh-defile' }, el('div', { class: 'kh-grille kh-grille-cameras' },
      maison.pieces.flatMap((p) => cameras.filter((a) => a.piece === p.id)).map(carte))));
    // Affiché : une image fraîche tout de suite, sans attendre la minuterie.
    return { visible(oui) { if (oui) miennes.forEach((v) => v.charger()); } };
  }

  // --- Structure
  const heure = el('span', { class: 'kh-heure' });
  const date = el('span', { class: 'kh-date' });
  const resume = el('ul', { class: 'kh-resume' });
  const boutonAmbiance = (amb) => {
    const nom = libelle(amb.nom, langue);
    return el('button', {
      type: 'button',
      class: 'kh-ambiance',
      onclick: async (ev) => { if (await travailler(ev.currentTarget, () => envoyer({ ambiance: amb.id }))) message(dire('ambianceFaite', nom), 2500); },
    }, [el('span', { class: 'kh-icone', html: icone('ambiance') }), el('span', { text: nom })]);
  };
  const ambiances = el('div', { class: 'kh-ambiances' }, (maison.ambiances || []).map(boutonAmbiance));

  const sections = maison.pieces.map((p) => {
    const appareils = maison.appareils.filter((a) => a.piece === p.id);
    const sec = el('section', { class: 'kh-piece', 'data-piece': p.id }, [
      el('h2', { class: 'kh-titre-piece', text: libelle(p.nom, langue) }),
      el('div', { class: 'kh-grille' }, appareils.map(tuile)),
    ]);
    return { id: p.id, sec, vide: !appareils.length };
  });

  const onglets = el('nav', { class: 'kh-onglets', 'aria-label': T.pieces });
  const boutonsOnglet = [{ id: null, nom: T.tout }].concat(maison.pieces.map((p) => ({ id: p.id, nom: libelle(p.nom, langue) })))
    .map(({ id, nom }) => {
      const b = el('button', { type: 'button', class: 'kh-onglet', text: nom, onclick: () => choisirPiece(id, true) });
      onglets.append(b);
      return { id, b };
    });

  const zoneMessage = el('p', { class: 'kh-message', role: 'status', 'aria-live': 'polite' });
  const aVie = typeof source.vie === 'function';
  const zoneAlertes = el('div', { class: 'kh-alertes', role: 'alert' });
  const listeJournal = el('ol', { class: 'kh-journal' });
  const activite = aVie ? el('section', { class: 'kh-activite', 'aria-label': T.activite }, [
    el('h2', { class: 'kh-titre-piece', text: T.activite }), listeJournal,
  ]) : null;
  const heureDe = (minute) => {
    const m = ((Math.floor(minute) % 1440) + 1440) % 1440;
    return new Date(2000, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString(langue, { hour: '2-digit', minute: '2-digit' });
  };
  const heureMaison = () => (aVie ? heureDe(source.vie().minute) : new Date().toLocaleTimeString(langue, { hour: '2-digit', minute: '2-digit' }));
  // Ce qu'une ligne du journal dit : un capteur se lit avec son état, une ambiance avec son nom.
  function ligneJournal(j) {
    const app = j.appareil && maison.appareils.find((a) => a.id === j.appareil);
    const nom = libelle(j.nom, langue);
    const texte = j.genre === 'capteur' && app ? `${nom} : ${T[`${app.genre}_oui`]}` : j.genre === 'ambiance' ? dire('ambianceFaite', nom) : nom;
    const ic = j.genre === 'capteur' && app ? app.genre : j.genre === 'alerte' ? 'alerte' : j.genre === 'ambiance' ? 'ambiance' : 'automatisme';
    return el('li', { class: `kh-ligne kh-${j.genre}` }, [
      el('time', { class: 'kh-quand', text: heureDe(j.minute) }),
      el('span', { class: 'kh-icone', html: icone(ic) }),
      el('span', { text: texte }),
    ]);
  }
  // Garde les lignes déjà là : seules les nouvelles apparaissent, seules les disparues sortent.
  function accorder(zone, liste, faire, partir) {
    const avant = new Map([...zone.children].filter((n) => n.dataset.vie).map((n) => [n.dataset.vie, n]));
    const voulues = liste.map((x) => {
      const id = String(x.id);
      const n = avant.get(id) || faire(x);
      avant.delete(id);
      n.dataset.vie = id;
      return n;
    });
    avant.forEach((n) => { delete n.dataset.vie; partir(n); });
    let repere = zone.firstElementChild;
    for (const n of voulues) {
      while (repere && !repere.dataset.vie) repere = repere.nextElementSibling; // celle-là sort
      if (n === repere) repere = repere.nextElementSibling; else zone.insertBefore(n, repere);
    }
  }
  // Rendus seulement quand leur contenu change : un bouton refait à chaque seconde se déroberait sous le doigt.
  let signatureVie = '';
  function majVie() {
    if (!aVie) return;
    const { journal, alertes } = source.vie();
    const signature = `${alertes.map((x) => x.id)}|${journal.map((x) => x.id)}`;
    if (signature === signatureVie) return;
    signatureVie = signature;
    accorder(zoneAlertes, alertes, (x) => el('div', { class: 'kh-bandeau' }, [
      el('span', { class: 'kh-icone', html: icone('alerte') }),
      el('span', { class: 'kh-bandeau-texte' }, [el('strong', { text: libelle(x.nom, langue) }), el('span', { text: ` · ${heureDe(x.minute)}` })]),
      el('button', { type: 'button', class: 'kh-compris kh-principal', text: T.compris, onclick: () => envoyer({ acquitter: x.id }) }),
    ]), sortir);
    accorder(listeJournal, journal.length ? journal.slice(0, 8) : [{ id: 'vide' }],
      (j) => (j.id === 'vide' ? el('li', { class: 'kh-ligne kh-vide', text: T.rienEncore }) : ligneJournal(j)), (n) => n.remove());
  }

  // --- Mesures. Un total additionne les compteurs d'un genre (le général, ou des sous-compteurs sans
  // lui) et se tait dès qu'un seul se tait : un total partiel passerait pour une mesure.
  const mesures = maison.appareils.filter((a) => a.type === 'mesure');
  function total(genre) {
    const liste = mesures.filter((a) => a.genre === genre);
    if (!liste.length) return undefined;
    let somme = 0;
    for (const a of liste) {
      const e = etat[a.id] || {};
      if (e.indisponible || typeof e.valeur !== 'number') return null;
      somme += e.valeur;
    }
    return somme;
  }

  // Espace « Énergie » : les totaux en tête, puis chaque mesure, pièce par pièce, avec sa courbe des
  // 24 h, chargée à l'ouverture de l'espace puis toutes les 5 min tant qu'il reste affiché.
  // Une seule grille plutôt qu'une section par pièce : une ou deux sondes par pièce laisseraient
  // surtout du vide.
  function monterEnergie(zone) {
    const miennes = [];
    const chargeurs = [];
    const totaux = ['puissance', 'energie'].filter((g) => total(g) !== undefined).map((genre) => {
      const valeur = el('strong', { class: 'kh-total-valeur' });
      miennes.push(() => { const v = total(genre); rouler(valeur, v === null ? T.indisponible : enUnite(genre, v)); });
      return el('div', { class: `kh-total kh-total-${genre}` }, [
        el('span', { class: 'kh-icone', html: icone(genre) }), el('span', { class: 'kh-total-titre', text: T[`total_${genre}`] }), valeur,
      ]);
    });
    const carte = (a) => {
      const nom = libelle(a.nom, langue);
      const piece = libelle((maison.pieces.find((p) => p.id === a.piece) || {}).nom, langue);
      const valeur = el('span', { class: 'kh-mesure-valeur' });
      const trace = el('div', { class: `kh-courbe kh-courbe-${a.genre}`, role: 'img' });
      const bornes = el('p', { class: 'kh-bornes' });
      const montrer = (texte, svg = '') => {
        trace.classList.toggle('kh-revele', trace.classList.contains('kh-attente'));
        trace.classList.toggle('kh-attente', svg === SQUELETTE);
        trace.innerHTML = svg;
        trace.setAttribute('aria-label', `${piece} · ${nom}, ${texte}`);
        bornes.textContent = texte;
      };
      montrer(T.chargement, SQUELETTE);
      miennes.push(() => {
        const e = etat[a.id] || {};
        rouler(valeur, e.indisponible ? T.indisponible : enUnite(a.genre, e.valeur));
        // La courbe prend la couleur de la valeur actuelle, comme le chiffre au-dessus d'elle.
        if (a.genre === 'temperature') for (const n of [valeur, trace]) teinter(n, e.indisponible ? null : e.valeur);
      });
      chargeurs.push(async () => {
        let points = null;
        try { points = await source.historique(a.id, 24); } catch { /* affiché ci-dessous */ }
        if (!points) return montrer(T.historiqueIndispo);
        if (points.length < 2) return montrer(T.pasHistorique);
        const valeurs = points.map((p) => p[1]);
        return montrer(T.courbe.replace('{min}', enUnite(a.genre, Math.min(...valeurs))).replace('{max}', enUnite(a.genre, Math.max(...valeurs))), courbe(points, a.genre === 'temperature' ? zonesConfort : null));
      });
      return el('article', { class: 'kh-tuile kh-courbe-carte', 'data-mesure': a.id }, [
        el('div', { class: 'kh-mesure-tete' }, [
          el('span', { class: 'kh-icone', html: icone(a.genre) }), el('span', { class: 'kh-mesure-piece', text: piece }), el('span', { class: 'kh-nom', text: nom }), valeur,
        ]),
        trace, bornes,
      ]);
    };
    zone.append(el('div', { class: 'kh-defile', tabindex: '0', role: 'region', 'aria-label': T.energie }, [
      totaux.length ? el('div', { class: 'kh-totaux' }, totaux) : null,
      el('div', { class: 'kh-grille kh-grille-large' }, maison.pieces.flatMap((p) => mesures.filter((a) => a.piece === p.id)).map(carte)),
    ]));
    miennes.forEach((f) => f());
    majs.push(...miennes);
    let minuterie = null;
    return {
      visible(oui) {
        clearInterval(minuterie);
        minuterie = oui ? setInterval(() => chargeurs.forEach((f) => f()), 5 * 60000) : null;
        if (oui) chargeurs.forEach((f) => f());
      },
      detruire: () => clearInterval(minuterie),
    };
  }

  // Puissance de la maison : un compteur mesure tout, prises comprises, il passe avant la somme des prises.
  function puissanceTotale() {
    const compteur = total('puissance');
    return compteur !== undefined ? compteur
      : maison.appareils.reduce((s, a) => s + (typeof (etat[a.id] || {}).puissance === 'number' ? etat[a.id].puissance : 0), 0);
  }

  // --- Espace « Accueil » : la maison résumée en cartes, à partir de ce que la tablette lit déjà.
  // Une colonne au téléphone, trois sur tablette, quatre sur grand écran (tablette.css). Une carte
  // ne se refait que si ce qu'elle montre change : un bouton refait à chaque seconde se déroberait
  // sous le doigt. Les tuiles reprises (musique, alarme, serrures) se mettent à jour d'elles-mêmes.
  const deType = (t) => maison.appareils.filter((a) => a.type === t);
  const nomPiece = (id) => libelle((maison.pieces.find((p) => p.id === id) || {}).nom, langue);
  const jourCourt = new Intl.DateTimeFormat(langue, { weekday: 'short' });
  // Le 1er janvier 2023 était un dimanche : jour 0 de getDay().
  const nomJour = (j) => jourCourt.format(new Date(2023, 0, 1 + j));
  const meteos = deType('meteo');
  const lampes = deType('lampe');
  // Température d'une pièce : sa sonde, sinon son chauffage ; son humidité à côté, s'il y a une sonde.
  const piecesTemp = maison.pieces.map((p) => ({
    p,
    t: mesures.find((a) => a.piece === p.id && a.genre === 'temperature') || maison.appareils.find((a) => a.piece === p.id && a.type === 'chauffage'),
    h: mesures.find((a) => a.piece === p.id && a.genre === 'humidite'),
  })).filter((x) => x.t);
  const securite = maison.appareils.filter((a) => a.type === 'alarme' || a.type === 'serrure');
  const capteurs = deType('capteur');
  const copie = (a) => { const t = tuile(a); t.removeAttribute('data-appareil'); return t; };
  const ligneA = (gauche, droite, cls) => el('div', { class: `kh-a-ligne${cls ? ` ${cls}` : ''}` }, [el('span', { class: 'kh-a-gauche' }, gauche), droite]);
  const bouton = (texte, onclick, cls = '') => el('button', { type: 'button', class: `kh-a-bouton ${cls}`, text: texte, onclick });

  // Carte qui se refait entière : `signature()` dit si son contenu a changé, `faire()` rend ses enfants.
  const changeante = (signature, faire) => (corps) => {
    let avant = null;
    return () => { const s = signature(); if (s !== avant) { avant = s; corps.replaceChildren(...faire()); } };
  };
  // Grand chiffre d'une carte refaite : il défile depuis celui de la carte d'avant.
  const grands = {};
  const grand = (cle, texte) => {
    const n = el('strong', { class: 'kh-a-grand' });
    rouler(n, texte, grands[cle]);
    grands[cle] = texte;
    return n;
  };
  const tempsDe = (a) => { const e = etat[a.id] || {}; return e.indisponible ? null : a.type === 'chauffage' ? e.temperature : e.valeur; };

  const imageCiel = (condition, classe = '') => {
    const [nom, teinte] = CIEL[condition] || [];
    return el('span', { class: `${classe}${teinte ? ` kh-a-ciel-${teinte}` : ''}`, html: nom ? icone(nom) : '' });
  };
  const cartesAccueil = [
    meteos.length && { cle: 'meteo', titre: T.meteo, icone: 'meteo', monter: changeante(() => JSON.stringify(meteos.map((a) => etat[a.id])), () => meteos.flatMap((a) => {
      const e = etat[a.id] || {};
      if (e.indisponible) return [el('p', { class: 'kh-a-doux', text: `${libelle(a.nom, langue)} · ${T.indisponible}` })];
      const details = [typeof e.humidite === 'number' && dire('humiditeA', entier.format(e.humidite)), typeof e.vent === 'number' && dire('ventA', entier.format(e.vent))].filter(Boolean).join(' · ');
      return [
        el('div', { class: 'kh-a-ciel' }, [
          imageCiel(e.condition, 'kh-a-ciel-icone'),
          el('div', {}, [grand(a.id, degres(e.temperature)), el('div', { text: ciel(e.condition) }), details ? el('div', { class: 'kh-a-doux', text: details }) : null]),
        ]),
        (e.previsions || []).length ? el('div', { class: 'kh-a-previsions' }, e.previsions.slice(0, 5).map((f) => el('div', { class: 'kh-a-prevision', title: ciel(f.condition) }, [
          el('span', { class: 'kh-a-doux', text: nomJour(f.jour) }),
          imageCiel(f.condition),
          el('strong', { text: typeof f.max === 'number' ? `${entier.format(f.max)}°` : '—' }),
          el('span', { class: 'kh-a-doux', text: typeof f.min === 'number' ? `${entier.format(f.min)}°` : '' }),
        ]))) : null,
      ];
    })) },
    (piecesTemp.length || meteos.length) && { cle: 'temperatures', titre: T.temperatures, icone: 'temperature', monter: changeante(
      () => JSON.stringify([meteos.map((a) => (etat[a.id] || {}).temperature), piecesTemp.map((x) => [tempsDe(x.t), x.h && tempsDe(x.h)])]),
      () => [
        ...meteos.map((a) => { const t = (etat[a.id] || {}).indisponible ? null : (etat[a.id] || {}).temperature; return ligneA(T.dehors, el('strong', { text: degres(t) }), 'kh-a-dehors'); }),
        ...piecesTemp.map((x) => {
          const t = tempsDe(x.t);
          const h = x.h ? tempsDe(x.h) : null;
          const valeur = el('strong', { text: degres(t) });
          teinter(valeur, t);
          return ligneA(nomPiece(x.p.id), el('span', {}, [typeof h === 'number' ? el('span', { class: 'kh-a-doux kh-a-humidite', text: `${entier.format(h)} %` }) : null, valeur]));
        }),
      ]) },
    lampes.length && { cle: 'lumieres', titre: T.lumieres, icone: 'lampe', monter: changeante(
      () => lampes.map((a) => { const e = etat[a.id] || {}; return e.indisponible ? 'x' : e.allume ? 1 : 0; }).join(),
      () => {
        const allumees = lampes.filter((a) => (etat[a.id] || {}).allume && !(etat[a.id] || {}).indisponible);
        const eteindre = bouton(T.toutEteindre, () => envoyer({ type: 'lampe', allume: false }));
        eteindre.disabled = !allumees.length;
        return [
          ligneA(grand('lampes', `${allumees.length}/${lampes.length}`), eteindre),
          allumees.length
            ? el('div', { class: 'kh-a-puces' }, allumees.map((a) => bouton(`${libelle(a.nom, langue)} · ${nomPiece(a.piece)}`, () => envoyer({ appareil: a.id, allume: false }), 'kh-a-puce kh-a-allumee')))
            : el('p', { class: 'kh-a-doux', text: T.lampes0 }),
        ];
      }) },
    (securite.length || capteurs.length) && { cle: 'securite', titre: T.securite, icone: 'alarme', monter: (corps) => {
      const signaux = el('div', { class: 'kh-a-signaux' });
      corps.append(...securite.map(copie), signaux);
      return changeante(() => JSON.stringify([capteurs.map((a) => (etat[a.id] || {}).actif), aVie ? source.vie().alertes.map((x) => x.id) : []]), () => {
        const alertes = aVie ? source.vie().alertes : [];
        const actifs = capteurs.filter((a) => (etat[a.id] || {}).actif && !(etat[a.id] || {}).indisponible);
        if (!alertes.length && !actifs.length) return [el('p', { class: 'kh-a-calme', text: T.rienASignaler })];
        return [
          ...alertes.map((x) => ligneA([el('span', { class: 'kh-icone', html: icone('alerte') }), el('span', { text: libelle(x.nom, langue) })], el('span', { class: 'kh-a-doux', text: heureDe(x.minute) }), 'kh-a-danger')),
          ...actifs.map((a) => ligneA([el('span', { class: 'kh-icone', html: icone(a.genre) }), el('span', { text: `${libelle(a.nom, langue)} · ${nomPiece(a.piece)}` })],
            el('span', { text: T[`${a.genre}_oui`] }), a.genre === 'fuite' || a.genre === 'fumee' ? 'kh-a-danger' : 'kh-a-vif')),
        ];
      })(signaux);
    } },
    (total('puissance') !== undefined || total('energie') !== undefined || deType('prise').length) && { cle: 'energie', titre: T.energie, icone: 'puissance', monter: changeante(
      () => JSON.stringify([puissanceTotale(), total('energie'), deType('prise').map((a) => etat[a.id])]),
      () => {
        const jour = total('energie');
        const prises = deType('prise').filter((a) => (etat[a.id] || {}).allume && !(etat[a.id] || {}).indisponible);
        return [
          el('div', { class: 'kh-a-chiffres' }, [
            el('div', {}, [grand('puissance', enUnite('puissance', puissanceTotale())), el('span', { class: 'kh-a-doux', text: T.total_puissance })]),
            jour !== undefined ? el('div', {}, [grand('energie', jour === null ? T.indisponible : enUnite('energie', jour)), el('span', { class: 'kh-a-doux', text: T.total_energie })]) : null,
          ]),
          ...prises.map((a) => ligneA(libelle(a.nom, langue), el('span', { class: 'kh-a-doux', text: typeof etat[a.id].puissance === 'number' ? enUnite('puissance', etat[a.id].puissance) : T.marche }))),
          mesures.length ? bouton(T.voirEnergie, () => choisirEspace('energie'), 'kh-a-lien') : null,
        ];
      }) },
    deType('media').length && { cle: 'musique', titre: T.musique, icone: 'media', monter: (corps) => { corps.append(...deType('media').map(copie)); return null; } },
    (maison.ambiances || []).length && { cle: 'ambiances', titre: T.ambiances, icone: 'ambiance', monter: (corps) => { corps.append(el('div', { class: 'kh-a-ambiances' }, maison.ambiances.map(boutonAmbiance))); return null; } },
  ].filter(Boolean);

  function monterAccueil(zone) {
    const miennes = [];
    const cartes = cartesAccueil.map((c) => {
      const corps = el('div', { class: 'kh-a-corps' });
      const maj = c.monter(corps);
      if (maj) miennes.push(maj);
      return el('section', { class: `kh-a-carte kh-a-${c.cle}`, 'aria-label': c.titre }, [
        el('h2', { class: 'kh-a-titre' }, [el('span', { class: 'kh-icone', html: icone(c.icone) }), el('span', { text: c.titre })]), corps,
      ]);
    });
    zone.append(el('div', { class: 'kh-defile kh-accueil' }, el('div', { class: 'kh-a-grille' }, cartes)));
    // Les tuiles reprises se sont inscrites dans majs ; les cartes s'y ajoutent.
    majs.push(...miennes);
    majs.forEach((f) => f());
  }

  // Espaces ({ id, titre, monter(zone) }) : ceux du hub, puis ceux d'une extension. Montés au premier
  // affichage puis gardés, pour qu'une page intégrée ne se recharge pas à chaque passage ;
  // `visible(oui)`, facultatif dans ce que rend monter(), suit chaque changement d'espace.
  // L'Accueil d'une extension remplace celui du hub : un seul « Accueil » dans la barre.
  const natifs = [
    cartesAccueil.length && !panneaux.some((p) => p.accueil) && { id: 'accueil', titre: T.accueil, accueil: true, monter: monterAccueil },
    mesures.length && { id: 'energie', titre: T.energie, monter: monterEnergie },
    cameras.length && { id: 'cameras', titre: T.cameras, monter: monterCameras },
  ].filter(Boolean);
  const espaces = natifs.concat(panneaux).map((p) => ({ ...p, zone: el('div', { class: 'kh-espace', hidden: true }), monte: null }));
  const barreEspaces = espaces.length ? el('nav', { class: 'kh-onglets kh-espaces', 'aria-label': T.espaces }) : null;
  // L'espace d'accueil se place en tête de barre, avant « Maison ».
  const boutonsEspace = espaces.length ? [...espaces.filter((e) => e.accueil), { id: null, titre: T.maison }, ...espaces.filter((e) => !e.accueil)].map(({ id, titre }) => {
    const b = el('button', { type: 'button', class: 'kh-onglet', text: titre, 'aria-pressed': String(id === null), onclick: () => choisirEspace(id) });
    barreEspaces.append(b);
    return { id, b };
  }) : [];
  function choisirEspace(id) {
    fermerDirect();
    for (const { id: eid, b } of boutonsEspace) { b.setAttribute('aria-pressed', String(eid === id)); if (eid === id) glisser(b); }
    defile.hidden = id !== null;
    if (id === null) glisser(onglets.querySelector('[aria-pressed="true"]') || onglets.firstChild);
    for (const e of espaces) {
      e.zone.hidden = e.id !== id;
      if (e.id === id && !e.monte) e.monte = e.monter(e.zone) || {};
      if (e.monte && e.monte.visible) e.monte.visible(e.id === id);
    }
  }

  // --- Mode nuit : dans la plage de maison.json, la tablette murale n'éclaire plus la pièce. Le voile
  // reçoit le premier toucher en entier (clic compris) : le bouton dessous ne part pas. Réveillée,
  // elle le reste 60 s après le dernier toucher ; une alerte non acquittée la garde allumée, et le
  // « Compris » compte comme un toucher, pour que l'écran ne s'éteigne pas sous le doigt.
  const plageNuit = (maison.tablette || {}).nuit;
  const heureNuit = el('span', { class: 'kh-nuit-heure' });
  const voile = plageNuit ? el('button', { type: 'button', class: 'kh-nuit', hidden: true, 'aria-label': T.reveiller, onclick: () => reveiller() }, heureNuit) : null;
  let reveil = null;
  function reveiller() {
    clearTimeout(reveil);
    reveil = setTimeout(() => { reveil = null; horloge(); }, 60000);
    horloge();
  }
  // Voile affiché, c'est son clic qui réveille : réveiller dès l'appui ferait passer le clic dessous.
  const prolonger = () => { if (voile.hidden) reveiller(); };
  if (voile) racine.addEventListener('pointerdown', prolonger);

  // Toutes les 10 s, les images à l'écran ; rien pendant le direct, la veille ou un onglet caché.
  let tour = 0;
  const minuterieCameras = cameras.length ? setInterval(() => {
    tour += 1;
    if (cameraDirect || document.hidden || (voile && !voile.hidden)) return;
    for (const v of vignettes) if (v.cadre.offsetParent && (!v.lent || tour % 6 === 0)) v.charger();
  }, 10000) : null;

  racine.classList.add('kh');
  const deshabiller = habiller(racine);
  const defile = el('div', { class: 'kh-defile' }, [
    maison.ambiances && maison.ambiances.length ? el('section', { class: 'kh-bloc', 'aria-label': T.ambiances }, [ambiances]) : null,
    onglets,
    el('div', { class: 'kh-pieces' }, sections.map((s) => s.sec)),
    activite,
  ]);
  racine.replaceChildren(
    el('header', { class: 'kh-tete' }, [el('div', { class: 'kh-horloge' }, [heure, date]), resume]),
    ...(barreEspaces ? [barreEspaces] : []),
    zoneAlertes,
    defile,
    ...espaces.map((e) => e.zone),
    el('footer', { class: 'kh-pied' }, [zoneMessage, acces(racine, T, el('span', { class: 'kh-icone', html: icone('acces') }))]),
    ...(zoneDirect ? [zoneDirect] : []),
    ...(voile ? [voile] : []),
  );
  // Un espace d'extension marqué `accueil` s'ouvre au démarrage à la place de la vue des pièces.
  const depart = espaces.find((e) => e.accueil);
  if (depart) choisirEspace(depart.id); else if (barreEspaces) glisser(barreEspaces.querySelector('[aria-pressed="true"]'));

  function choisirPiece(id, parUtilisateur = false) {
    for (const { id: pid, b } of boutonsOnglet) { b.setAttribute('aria-pressed', String(pid === id)); if (pid === id) glisser(b); }
    for (const s of sections) s.sec.hidden = s.vide || (id !== null && s.id !== id);
    if (activite) activite.hidden = id !== null;
    if (parUtilisateur && surPiece) surPiece(id);
  }

  function majResume() {
    const lampes = maison.appareils.filter((a) => a.type === 'lampe' && (etat[a.id] || {}).allume).length;
    const temps = maison.appareils.filter((a) => a.type === 'chauffage' && etat[a.id] && etat[a.id].temperature != null && !etat[a.id].indisponible)
      .map((a) => etat[a.id].temperature);
    const watts = puissanceTotale();
    const meteo = meteos.length ? etat[meteos[0].id] : null;
    const serrures = maison.appareils.filter((a) => a.type === 'serrure');
    const idAlarme = (maison.appareils.find((a) => a.type === 'alarme') || {}).id;
    const alarme = idAlarme && etat[idAlarme] && !etat[idAlarme].indisponible ? etat[idAlarme] : null;
    const ouvertes = serrures.filter((a) => etat[a.id] && !etat[a.id].indisponible && !etat[a.id].verrouille);
    const puces = [
      ['lampe', lampes === 0 ? T.lampes0 : lampes === 1 ? T.lampes1 : dire('lampesN', lampes), lampes > 0],
      meteo && !meteo.indisponible && typeof meteo.temperature === 'number' ? ['meteo', dire('exterieur', chiffre.format(meteo.temperature)), false] : null,
      temps.length ? ['chauffage', dire('interieur', chiffre.format(temps.reduce((s, t) => s + t, 0) / temps.length)), false] : null,
      watts ? ['puissance', dire('conso', entier.format(watts)), false] : null,
      alarme ? ['alarme', alarme.mode === 'arret' ? T.alarmeCoupee : alarme.mode ? `${T.alarmeArmee} · ${T[`mode_${alarme.mode}`]}` : '…', !!alarme.mode && alarme.mode !== 'arret'] : null,
      serrures.length ? [ouvertes.length ? 'ouvert' : 'serrure', ouvertes.length ? `${T.deverrouille} · ${ouvertes.map((a) => libelle(a.nom, langue)).join(', ')}` : T.verrouille, ouvertes.length > 0] : null,
    ].filter(Boolean);
    resume.replaceChildren(...puces.map(([ic, texte, vif]) => el('li', { class: vif ? 'kh-puce kh-vif' : 'kh-puce' }, [el('span', { class: 'kh-icone', html: icone(ic) }), el('span', { text: texte })])));
  }

  function rendre() {
    majs.forEach((f) => f());
    majResume();
    majVie();
    horloge();
  }

  // L'heure vient de la source quand elle en a une : la démo fait tourner la sienne, et le mode
  // nuit la suit aussi.
  function horloge() {
    const d = new Date();
    const vie = aVie ? source.vie() : null;
    heure.textContent = vie ? heureDe(vie.minute) : d.toLocaleTimeString(langue, { hour: '2-digit', minute: '2-digit' });
    date.textContent = d.toLocaleDateString(langue, { weekday: 'long', day: 'numeric', month: 'long' });
    if (!voile) return;
    heureNuit.textContent = heure.textContent;
    voile.hidden = reveil !== null || (vie && vie.alertes.length > 0) || !dansPlage(vie ? vie.minute : minuteReelle(), plageNuit);
    // Endormie, plus de direct : personne ne le regarde.
    if (!voile.hidden) { fermerDirect(); racine.querySelectorAll('dialog[open]').forEach(fermerFenetre); }
    // Endormie, rien sous le voile ne doit rester atteignable au clavier ni par un lecteur d'écran.
    for (const enfant of racine.children) if (enfant !== voile) enfant.inert = !voile.hidden;
  }

  const minuterieHorloge = setInterval(horloge, 15000);
  choisirPiece(null);
  rendre();
  const desabonner = source.ecouter((nouvel, info) => {
    if (info && 'connecte' in info) {
      racine.classList.toggle('kh-hors-ligne', !info.connecte);
      if (!info.connecte) message(T.connexionPerdue, 0); else message('', 1);
    }
    if (nouvel) { etat = nouvel; rendre(); }
  });

  return {
    // Pièce choisie de l'extérieur (la maison 3D de la démo) : on revient sur la vue des pièces.
    choisirPiece: (id) => { choisirEspace(null); choisirPiece(id); },
    detruire() {
      desabonner();
      deshabiller();
      for (const e of espaces) if (e.monte && e.monte.detruire) e.monte.detruire();
      fermerDirect();
      clearInterval(minuterieCameras);
      clearInterval(minuterieHorloge);
      clearTimeout(minuterieMessage);
      clearTimeout(reveil);
      racine.removeEventListener('pointerdown', prolonger);
      racine.replaceChildren();
      racine.classList.remove('kh', 'kh-hors-ligne');
    },
  };
}
