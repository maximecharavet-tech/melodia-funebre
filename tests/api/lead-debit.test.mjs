// Le formulaire public ne doit pas pouvoir être rejoué à l'infini.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tropDeDemandes } from '../../api/lead.js';

test('demandes : huit passent, la neuvième est refusée, puis la fenêtre se rouvre', () => {
  const t = 1_000_000;
  for (let i = 0; i < 8; i++) assert.equal(tropDeDemandes('203.0.113.7', t + i), false);
  assert.equal(tropDeDemandes('203.0.113.7', t + 9), true);
  assert.equal(tropDeDemandes('203.0.113.8', t + 9), false, 'une autre adresse n’est pas gênée');
  assert.equal(tropDeDemandes('203.0.113.7', t + 11 * 60_000), false);
});

test('demandes : sans adresse connue, on ne bloque personne', () => {
  for (let i = 0; i < 20; i++) assert.equal(tropDeDemandes('', 5), false);
});
