// Réglages d'accessibilité : ce qui est retenu sur l'appareil, le système pour le reste ; et des
// libellés complets dans chaque langue (un manque s'afficherait « undefined »).
import test from 'node:test';
import assert from 'node:assert/strict';
import { lireReglages } from '../interface/confort.js';
import { TEXTES } from '../interface/textes.js';

const DEPART = { couleurs: 'normal', texte: '100', contraste: false, calme: false, lisible: false };

test('sans choix, les réglages du système', () => {
  assert.deepEqual(lireReglages(null), DEPART);
  assert.deepEqual(lireReglages({}, { calme: true, contraste: true }), { ...DEPART, calme: true, contraste: true });
});

test('un choix fait ici passe devant le système, même pour éteindre', () => {
  assert.equal(lireReglages({ calme: false }, { calme: true }).calme, false);
  assert.deepEqual(lireReglages({ couleurs: 'gris', texte: '150', lisible: true }), { ...DEPART, couleurs: 'gris', texte: '150', lisible: true });
});

test('une valeur inconnue retombe sur le départ', () => {
  assert.deepEqual(lireReglages({ couleurs: 'sépia', texte: 150, contraste: 'oui', calme: 1, autre: true }), DEPART);
});

test('mêmes libellés dans toutes les langues', () => {
  const attendues = Object.keys(TEXTES.fr).sort();
  for (const langue of Object.keys(TEXTES)) assert.deepEqual(Object.keys(TEXTES[langue]).sort(), attendues, langue);
});
