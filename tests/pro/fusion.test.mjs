// Fusion à trois côtés du questionnaire (console) : base lue, saisie du
// conseiller, réponses arrivées entre-temps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fusion3, memes, ecarts, vierge, libelle, valeurLisible } from '../../assets/js/pro/fusion.js';
import { SECTIONS } from '../../q/schema.mjs';

const base = { vie: { metier: 'A', passion: 'B', proches: ['Paul'] } };

test('un champ changé d’un seul côté est gardé, sans conflit', () => {
  const r = fusion3(base, { vie: { metier: 'A2', passion: 'B', proches: ['Paul'] } }, { vie: { metier: 'A', passion: 'B2', proches: ['Paul', 'Léa'] }, message: { ton: 'serein' } });
  assert.deepEqual(r, { donnees: { vie: { metier: 'A2', passion: 'B2', proches: ['Paul', 'Léa'] }, message: { ton: 'serein' } }, conflits: [] });
});

test('changé des deux côtés : la réponse reçue reste, le conseiller choisit', () => {
  const r = fusion3(base, { vie: { ...base.vie, metier: 'moi' } }, { vie: { ...base.vie, metier: 'eux' } });
  assert.equal(r.donnees.vie.metier, 'eux');
  assert.deepEqual(r.conflits, [{ section: 'vie', cle: 'metier', mien: 'moi', serveur: 'eux' }]);
});

test('même changement, espaces ou vides près : aucun conflit', () => {
  assert.deepEqual(fusion3(base, { vie: { ...base.vie, metier: 'C ' } }, { vie: { ...base.vie, metier: 'C' } }).conflits, []);
  assert.deepEqual(fusion3({}, { vie: { traits: [] } }, { vie: { metier: '' } }).conflits, []);
  assert.ok(memes({ vie: { traits: [], metier: '' } }, {}));
  assert.ok(!memes({ consentements: { relecture_famille: false } }, {}), '« non » est une réponse');
});

test('une réponse effacée d’un côté est effacée ; effacée et changée, le conseiller choisit', () => {
  assert.equal(fusion3(base, { vie: { ...base.vie, metier: '' } }, base).donnees.vie.metier, '');
  const r = fusion3(base, { vie: { passion: 'B', proches: ['Paul'] } }, { vie: { ...base.vie, metier: 'eux' } });
  assert.equal(r.conflits.length, 1);
  assert.equal(r.conflits[0].mien, null);
});

test('ma propre saisie déjà arrivée au serveur n’est pas un changement d’un autre', () => {
  const recu = { vie: { ...base.vie, metier: 'Instit' } };
  const mien = { vie: { ...base.vie, metier: 'Institutrice' } };
  assert.equal(fusion3(base, mien, recu).conflits.length, 1);
  const r = fusion3(base, mien, recu, [{ vie: { metier: 'Instit' } }]);
  assert.deepEqual(r.conflits, []);
  assert.equal(r.donnees.vie.metier, 'Institutrice');
});

test('les entrées ne sont pas modifiées, et le résultat ne les partage pas', () => {
  const s = { vie: { proches: ['Léa'] } };
  const r = fusion3({}, {}, s);
  r.donnees.vie.proches.push('X');
  assert.deepEqual(s, { vie: { proches: ['Léa'] } });
  assert.notEqual(vierge().vie, vierge().vie);
  assert.deepEqual(ecarts({ vie: { metier: 'A' } }, {}), [{ section: 'vie', cle: 'metier', valeur: 'A' }]);
});

test('chaque champ du questionnaire famille a un libellé lisible dans la console', () => {
  for (const s of SECTIONS) for (const e of s.ecrans) for (const c of e.champs) assert.notEqual(libelle(s.id, c.cle), c.cle, s.id + '.' + c.cle);
  assert.equal(valeurLisible('defunt', 'naissance', '1941-03-02'), '02/03/1941');
  assert.equal(valeurLisible('vie', 'traits', []), 'sans réponse');
});
