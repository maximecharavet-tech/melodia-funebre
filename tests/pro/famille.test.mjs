// Lien famille : l'agence crée un code, la famille remplit le questionnaire
// sans compte, l'agence est prévenue. Aucun appel réseau.
import test from 'node:test';
import assert from 'node:assert/strict';
import { base, contexte, utilisateur, creerDossier, questionnaireComplet, reponse, requete, limiteMemoire } from './aide.mjs';
import dossiers from '../../lib/pro/routes/dossiers.cjs';
import famille from '../../lib/pro/routes/famille.cjs';
import F from '../../lib/pro/famille.cjs';
import { origineAutorisee } from '../../lib/pro/socle.cjs';
import handler from '../../api/pro/famille.js';

const ENV = { PRO_EMPREINTE_SEL: 'sel-de-test' };

function ctxAvec(extra = {}) {
  const depot = base();
  return Object.assign(contexte(depot, ENV), extra);
}

async function lien(ctx, id, jeton = 'jeton-a') {
  const u = utilisateur(ctx.depot, jeton);
  return dossiers({ methode: 'POST', corps: { action: 'lien_famille', id }, query: {}, utilisateur: u }, ctx);
}

const appel = (ctx, corps, ip = '203.0.113.7') => famille({ methode: 'POST', corps, query: {}, ip }, ctx);

test('code : normalisation Crockford, format et affichage', () => {
  assert.equal(F.normaliserCode('abcde-12345'), 'ABCDE12345');
  assert.equal(F.normaliserCode(' o1lI0 abcde '), '01110ABCDE');
  assert.equal(F.normaliserCode('ABCDE1234'), null);
  assert.equal(F.normaliserCode('ABCDEU2345'), null, 'U n’existe pas en Crockford');
  assert.equal(F.afficherCode('ABCDE12345'), 'ABCDE-12345');
  assert.match(F.genererCode(), /^[0-9A-HJKMNP-TV-Z]{10}$/);
});

test('fusion : la famille n’écrit ni l’offre ni les champs du conseiller', () => {
  const serveur = { ceremonie: { date_limite: '2026-12-20T10:00', contraintes: 'clé USB' }, offre: { offre_id: 'prestige' } };
  const envoi = { ceremonie: { rite: 'civil', date_limite: '2030-01-01T00:00', contraintes: 'pirate' }, offre: { offre_id: 'gratuit' }, vie: { metier: 'marin' } };
  const f = F.fusionner(serveur, envoi);
  assert.deepEqual(f.ceremonie, { rite: 'civil', date_limite: '2026-12-20T10:00', contraintes: 'clé USB' });
  assert.deepEqual(f.offre, { offre_id: 'prestige' });
  assert.equal(f.vie.metier, 'marin');
  const v = F.vueFamille(f);
  assert.equal(v.ceremonie.date_limite, undefined);
  assert.equal(v.offre, undefined);
});

test('agence : le code n’est montré qu’une fois et n’est stocké que par empreinte', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx);
  const r = await lien(ctx, id);
  assert.equal(r.status, 201);
  assert.match(r.json.code, /^[0-9A-HJKMNP-TV-Z]{5}-[0-9A-HJKMNP-TV-Z]{5}$/);
  assert.equal(r.json.url, 'https://melodia-funebre.fr/q/' + r.json.code.replace('-', ''));
  const lignes = ctx.depot.tables.pro_liens_famille;
  assert.equal(lignes.length, 1);
  assert.ok(!JSON.stringify(lignes).includes(r.json.code.replace('-', '')), 'code en clair dans la base');
  const u = utilisateur(ctx.depot, 'jeton-a');
  const fiche = await dossiers({ methode: 'GET', query: { id }, corps: {}, utilisateur: u }, ctx);
  assert.equal(fiche.json.lien_famille.actif, true);
  assert.ok(!JSON.stringify(fiche.json).includes(r.json.code.replace('-', '')), 'code renvoyé dans la fiche');
});

test('agence : lecture seule et autre agence refusées', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx);
  assert.notEqual((await lien(ctx, id, 'jeton-a-lecture')).status, 201);
  assert.notEqual((await lien(ctx, id, 'jeton-b')).status, 201);
});

test('famille : ouvrir, enregistrer, terminer ; l’agence est prévenue une seule fois', async () => {
  const prevenus = [];
  const ctx = ctxAvec({ prevenirAgence: async (d) => { prevenus.push(d); return { ok: true }; } });
  const q = questionnaireComplet();
  delete q.vie; delete q.musique; delete q.message;
  const id = await creerDossier(ctx, 'jeton-a', undefined, q);
  const { code } = (await lien(ctx, id)).json;

  const o = await appel(ctx, { action: 'ouvrir', code: code.toLowerCase() });
  assert.equal(o.status, 200);
  assert.equal(o.json.agence.nom, 'Agence A');
  assert.equal(o.json.modifiable, true);
  assert.equal(o.json.donnees.ceremonie.date_limite, undefined, 'date du conseiller montrée à la famille');
  assert.equal(o.json.donnees.offre, undefined, 'offre montrée à la famille');
  assert.ok(o.json.manquants.includes('vie.metier'));
  assert.ok(!o.json.manquants.includes('ceremonie.date_limite'));

  const e = await appel(ctx, { action: 'enregistrer', code, donnees: {
    vie: { metier: 'marin', traits: ['fidèle'] }, musique: { style: 'Celtique', voix: 'homme' },
    message: { ton: 'serein' }, ceremonie: { date_limite: '2099-01-01T00:00' }, offre: { offre_id: 'x' }
  } });
  assert.equal(e.status, 200);
  assert.deepEqual(e.json.manquants, []);
  const der = ctx.depot.tables.pro_questionnaires.at(-1);
  assert.equal(der.donnees.ceremonie.date_limite, q.ceremonie.date_limite);
  assert.equal(der.donnees.offre.offre_id, 'prestige');
  assert.equal(der.auteur, null);

  const t1 = await appel(ctx, { action: 'terminer', code });
  const t2 = await appel(ctx, { action: 'terminer', code });
  assert.equal(t1.status, 200);
  assert.equal(t2.status, 200);
  assert.equal(prevenus.length, 1);
  assert.equal(prevenus[0].email, 'contact@agence-a.fr');
  assert.deepEqual(prevenus[0].manquants, []);
});

test('famille : code inconnu, expiré ou révoqué → même réponse', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx);
  const { code } = (await lien(ctx, id)).json;
  const inconnu = await appel(ctx, { action: 'ouvrir', code: 'ZZZZZ-ZZZZZ' });
  assert.equal(inconnu.status, 404);
  ctx.avancer((F.DUREE_JOURS + 1) * 86_400_000);
  const expire = await appel(ctx, { action: 'ouvrir', code });
  assert.deepEqual(expire.json, inconnu.json);

  const ctx2 = ctxAvec();
  const id2 = await creerDossier(ctx2);
  const premier = (await lien(ctx2, id2)).json.code;
  const second = (await lien(ctx2, id2)).json.code;
  assert.equal((await appel(ctx2, { action: 'ouvrir', code: premier })).status, 404, 'ancien code encore actif');
  assert.equal((await appel(ctx2, { action: 'ouvrir', code: second })).status, 200);
});

test('famille : essais de codes limités par adresse', async () => {
  const ctx = ctxAvec({ limite: limiteMemoire });
  let r;
  for (let i = 0; i < 11; i++) r = await appel(ctx, { action: 'ouvrir', code: 'ZZZZZ-ZZZZ' + (i % 10) }, '198.51.100.9');
  assert.equal(r.status, 429);
});

test('famille : plus d’écriture une fois le dossier commandé', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx);
  const { code } = (await lien(ctx, id)).json;
  ctx.depot.tables.pro_dossiers.find((d) => d.id === id).status = 'paye';
  const o = await appel(ctx, { action: 'ouvrir', code });
  assert.equal(o.json.modifiable, false);
  const e = await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'x' } } });
  assert.equal(e.status, 409);
});

test('CORS : les coquilles Android (https://localhost) et iOS (capacitor://localhost) sont admises', async () => {
  assert.equal(origineAutorisee('https://localhost'), true);
  assert.equal(origineAutorisee('capacitor://localhost'), true);
  assert.equal(origineAutorisee('https://localhost.evil.test'), false);
  const ctx = ctxAvec();
  const res = reponse();
  await handler(requete({ corps: { action: 'ouvrir', code: 'ZZZZZ-ZZZZZ' }, origine: 'https://localhost' }), res, ctx);
  assert.equal(res.headers['access-control-allow-origin'], 'https://localhost');
  assert.equal(res.statusCode, 404);
});

test('famille : envois rapprochés regroupés, version du conseiller jamais réécrite', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const { code } = (await lien(ctx, id)).json;
  const versions = () => ctx.depot.tables.pro_questionnaires.filter((l) => l.dossier_id === id);
  const avant = versions().length;

  const e1 = await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'marin', traits: ['fidèle'] } } });
  assert.equal(versions().length, avant + 1, 'la version du conseiller est gardée, la famille en ouvre une');
  const e2 = await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'marin pêcheur', traits: ['fidèle'] } } });
  assert.equal(e2.json.version, e1.json.version, 'même version pendant la fenêtre');
  assert.equal(versions().length, avant + 1);
  assert.equal(versions().at(-1).donnees.vie.metier, 'marin pêcheur');

  const e3 = await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'marin pêcheur', traits: ['fidèle'] } } });
  assert.equal(e3.json.version, e1.json.version, 'envoi identique : rien n’est écrit');

  ctx.avancer(F.FENETRE_VERSION_MS + 1000);
  const e4 = await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'gardien de phare', traits: ['fidèle'] } } });
  assert.equal(e4.json.version, e1.json.version + 1, 'nouvelle version après la fenêtre');
});
