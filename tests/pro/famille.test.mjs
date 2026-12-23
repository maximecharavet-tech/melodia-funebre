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
  assert.equal(r.json.url, 'https://melodia-funebre.fr/q/f#' + r.json.code, 'code dans le fragment, jamais dans le chemin ; /q/f sans redirection');
  assert.ok(Date.parse(r.json.expire_le) > Date.now() - 365 * 86_400_000, 'date d’expiration rendue à l’agence');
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

test('famille : envois rapprochés regroupés, la version monte, celle du conseiller n’est jamais réécrite', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const { code } = (await lien(ctx, id)).json;
  const versions = () => ctx.depot.tables.pro_questionnaires.filter((l) => l.dossier_id === id);
  const avant = versions().length;
  const conseiller = JSON.stringify(versions().at(-1));

  const e1 = await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'marin', traits: ['fidèle'] } } });
  assert.equal(versions().length, avant + 1, 'la version du conseiller est gardée, la famille en ouvre une');
  assert.equal(JSON.stringify(versions()[avant - 1]), conseiller);
  const e2 = await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'marin pêcheur', traits: ['fidèle'] } } });
  assert.equal(e2.json.version, e1.json.version + 1, 'la version monte à chaque sauvegarde');
  assert.equal(versions().length, avant + 1, 'mais la même ligne est complétée');
  assert.equal(versions().at(-1).donnees.vie.metier, 'marin pêcheur');
  assert.equal(e2.json.donnees.vie.metier, 'marin pêcheur', 'le serveur renvoie l’état fusionné');

  const e3 = await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'marin pêcheur', traits: ['fidèle'] } } });
  assert.equal(e3.json.version, e2.json.version, 'envoi identique : rien n’est écrit');

  ctx.avancer(F.FENETRE_VERSION_MS + 1000);
  await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'gardien de phare', traits: ['fidèle'] } } });
  assert.equal(versions().length, avant + 2, 'nouvelle ligne après la fenêtre');
});

test('famille : la console qui a lu une version plus ancienne ne peut plus écraser la famille', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const { code } = (await lien(ctx, id)).json;
  await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'marin', traits: ['fidèle'] } } });
  const u = utilisateur(ctx.depot, 'jeton-a');
  const lue = (await dossiers({ methode: 'GET', query: { id }, corps: {}, utilisateur: u }, ctx)).json.questionnaire;
  await appel(ctx, { action: 'enregistrer', code, donnees: { vie: { metier: 'marin pêcheur', traits: ['fidèle'] } } });
  const r = await dossiers({ methode: 'POST', utilisateur: u, query: {}, corps: { action: 'questionnaire', id, donnees: lue.donnees, version_base: lue.version } }, ctx);
  assert.equal(r.status, 409, 'la console a lu avant la dernière sauvegarde de la famille');
  assert.equal(ctx.depot.tables.pro_questionnaires.at(-1).donnees.vie.metier, 'marin pêcheur');
});

test('famille : champ par champ, deux appareils et le conseiller ne s’écrasent pas', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const { code } = (await lien(ctx, id)).json;
  const der = () => ctx.depot.tables.pro_questionnaires.filter((l) => l.dossier_id === id).at(-1).donnees;
  const prenom = der().defunt.prenom;
  // Téléphone A : le métier. Téléphone B (copie ancienne) : l'anecdote.
  await appel(ctx, { action: 'enregistrer', code, touches: ['vie.metier'], donnees: { vie: { metier: 'marin' } } });
  await appel(ctx, { action: 'enregistrer', code, touches: ['vie.anecdote'], donnees: { vie: { anecdote: 'La tempête de 87.' }, defunt: { prenom: 'Pirate' } } });
  assert.equal(der().vie.metier, 'marin');
  assert.equal(der().vie.anecdote, 'La tempête de 87.');
  assert.equal(der().defunt.prenom, prenom, 'un champ non touché n’est jamais réécrit');
  // Un champ touché et absent de l'envoi est retiré (réponse effacée, ou cachée).
  await appel(ctx, { action: 'enregistrer', code, touches: ['vie.anecdote', 'offre.offre_id', 'ceremonie.date_limite'], donnees: { offre: { offre_id: 'x' } } });
  assert.equal(der().vie.anecdote, undefined);
  assert.equal(der().offre.offre_id, 'prestige');
  assert.ok(der().ceremonie.date_limite);
});

test('famille : une réponse arrivée entre-temps et jamais vue n’est pas écrasée (avant → differes)', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const { code } = (await lien(ctx, id)).json;
  const der = () => ctx.depot.tables.pro_questionnaires.filter((l) => l.dossier_id === id).at(-1).donnees;
  const poser = (metier, avant) => appel(ctx, { action: 'enregistrer', code, touches: ['vie.metier'], donnees: { vie: { metier } }, ...(avant ? { avant: { 'vie.metier': avant } } : {}) });
  await poser('fleuriste');
  // La personne avait vu « marin » : sa réponse attend, l'autre reste.
  let r = await poser('institutrice', ['marin']);
  assert.deepEqual(r.json.differes, ['vie.metier']);
  assert.equal(r.json.donnees.vie.metier, 'fleuriste');
  assert.equal(der().vie.metier, 'fleuriste');
  // Elle a vu « fleuriste » (ou l'a envoyée sans confirmation) : elle change.
  r = await poser('institutrice', ['marin', 'fleuriste ']);
  assert.equal(r.json.differes, undefined);
  assert.equal(der().vie.metier, 'institutrice');
  // « Non » est une réponse, une case décochée n'en est pas une.
  const e = [];
  F.fusionner({ consentements: { relecture_famille: false } }, { consentements: { relecture_famille: true } }, ['consentements.relecture_famille'], [], { 'consentements.relecture_famille': [null] }, e);
  F.fusionner({ consentements: { droit_image: false } }, { consentements: { droit_image: true } }, ['consentements.droit_image'], [], { 'consentements.droit_image': [null] }, e);
  assert.deepEqual(e, ['consentements.relecture_famille']);
  // Même réponse des deux côtés : rien à choisir. Formes inattendues : comme sans « avant ».
  assert.equal((await poser('institutrice', [null])).json.differes, undefined);
  for (const avant of ['x', 3, { a: 1 }]) assert.equal((await poser('libraire' + String(avant).length, avant)).status, 200);
  assert.match(der().vie.metier, /^libraire/);
});

test('famille : le conseiller a coché cinq traits, la famille peut en retirer un, pas en changer', async () => {
  const q = questionnaireComplet();
  q.vie.traits = ['drôle', 'tendre', 'fidèle', 'solaire', 'têtu·e'];
  assert.deepEqual(F.fusionner(q, { vie: { traits: q.vie.traits.slice(1) } }, ['vie.traits'], []).vie.traits, q.vie.traits.slice(1));
  const refuses = [];
  assert.deepEqual(F.fusionner(q, { vie: { traits: ['drôle', 'tendre', 'fidèle', 'rieur·se'] } }, ['vie.traits'], refuses).vie.traits, q.vie.traits);
  assert.deepEqual(refuses, ['vie.traits']);
});

test('famille : clés et types vérifiés, une valeur hors schéma n’est jamais écrite', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const { code } = (await lien(ctx, id)).json;
  const der = () => ctx.depot.tables.pro_questionnaires.filter((l) => l.dossier_id === id).at(-1).donnees;
  const avant = der();
  await appel(ctx, { action: 'enregistrer', code, touches: ['vie.proches', 'vie.inconnu', 'musique.style', 'musique.energie', 'vie.traits', 'defunt.naissance'],
    donnees: { vie: { proches: 'x', inconnu: 'y', traits: ['fidèle', 'méchant'] }, musique: { style: '<script>', energie: 1e9 }, defunt: { naissance: 'hier' } } });
  const d = der();
  assert.equal(d.vie.proches, undefined, 'une liste attendue, pas une chaîne');
  assert.equal(d.vie.inconnu, undefined);
  assert.equal(d.musique.style, avant.musique.style, 'valeur hors liste : la réponse du serveur reste');
  assert.equal(d.musique.energie, avant.musique.energie);
  assert.deepEqual(d.vie.traits, ['fidèle'], 'option inconnue retirée, les autres gardées');
  assert.equal(d.defunt.naissance, avant.defunt.naissance);
  assert.equal(d.defunt.prenom, avant.defunt.prenom);
  assert.equal(F.valeurPermise(F.CHAMPS.vie.proches, ['Paul', ' Marie ']).join(','), 'Paul,Marie');
  assert.equal(F.valeurPermise(F.CHAMPS.consentements.relecture_famille, false), false);
  assert.equal(F.valeurPermise(F.CHAMPS.vie.anecdote, 'x'.repeat(1501)), undefined);
});

test('famille : une réponse indispensable retirée remet un dossier « complet » en brouillon', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const d = ctx.depot.tables.pro_dossiers.find((x) => x.id === id);
  d.status = 'complet';
  const { code } = (await lien(ctx, id)).json;
  await appel(ctx, { action: 'enregistrer', code, touches: ['vie.metier'], donnees: { vie: { metier: 'marin' } } });
  assert.equal(d.status, 'complet', 'rien d’indispensable n’a été retiré');
  await appel(ctx, { action: 'enregistrer', code, touches: ['musique.style'], donnees: { musique: {} } });
  assert.equal(d.status, 'brouillon');
});

test('famille : « Transmettre » deux fois en même temps ne prévient qu’une fois ; une mise à jour prévient de nouveau', async () => {
  const prevenus = [];
  const ctx = ctxAvec({ prevenirAgence: async (x) => { prevenus.push(x); return { ok: true }; } });
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const { code } = (await lien(ctx, id)).json;
  await Promise.all([appel(ctx, { action: 'terminer', code }), appel(ctx, { action: 'terminer', code })]);
  assert.equal(prevenus.length, 1);
  assert.equal(prevenus[0].miseAJour, false);
  ctx.avancer(60_000);
  await appel(ctx, { action: 'terminer', code });
  assert.equal(prevenus.length, 1, 'rien n’a changé : pas de second courriel');
  await appel(ctx, { action: 'enregistrer', code, touches: ['vie.metier'], donnees: { vie: { metier: 'gardien de phare' } } });
  ctx.avancer(60_000);
  await appel(ctx, { action: 'terminer', code });
  assert.equal(prevenus.length, 2);
  assert.equal(prevenus[1].miseAJour, true);
});

test('famille : une écriture du dossier manquée ne bloque ni la famille ni la console', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const { code } = (await lien(ctx, id)).json;
  const d = ctx.depot.tables.pro_dossiers.find((x) => x.id === id);
  const r1 = await appel(ctx, { action: 'enregistrer', code, touches: ['vie.metier'], donnees: { vie: { metier: 'marin' } } });
  // Panne simulée : la ligne est écrite, pas le numéro du dossier.
  d.questionnaire_version = r1.json.version - 1;
  ctx.avancer(20 * 60_000); // hors de la fenêtre de regroupement : nouvelle ligne
  const r2 = await appel(ctx, { action: 'enregistrer', code, touches: ['vie.metier'], donnees: { vie: { metier: 'marin pêcheur' } } });
  assert.equal(r2.status, 200, 'pas de 409 sans fin');
  assert.equal(r2.json.version, r1.json.version + 1);
  assert.equal(d.questionnaire_version, r2.json.version, 'le dossier est rattrapé');
  // Le dossier ne recule jamais : une requête lente plus ancienne n'y change rien.
  d.questionnaire_version = r2.json.version - 1;
  const u = utilisateur(ctx.depot, 'jeton-a');
  const lue = (await dossiers({ methode: 'GET', query: { id }, corps: {}, utilisateur: u }, ctx)).json.questionnaire;
  const rc = await dossiers({ methode: 'POST', utilisateur: u, query: {}, corps: { action: 'questionnaire', id, donnees: lue.donnees, version_base: lue.version } }, ctx);
  assert.equal(rc.status, 200, 'la console compare à la dernière ligne, celle qu’elle a lue');
  assert.equal(rc.json.version, r2.json.version + 1);
});

test('famille : une valeur hors type est signalée (refuses), jamais « enregistrée » en silence', async () => {
  const ctx = ctxAvec();
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const { code } = (await lien(ctx, id)).json;
  const r = await appel(ctx, { action: 'enregistrer', code, touches: ['musique.style', 'vie.traits', 'vie.metier'],
    donnees: { musique: { style: 'Rock alternatif' }, vie: { traits: ['fidèle', 'inventé'], metier: 'marin' } } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.refuses.sort(), ['musique.style', 'vie.traits']);
  assert.equal(r.json.donnees.vie.metier, 'marin');
  const ok = await appel(ctx, { action: 'enregistrer', code, touches: ['vie.metier'], donnees: { vie: { metier: 'marin pêcheur' } } });
  assert.equal(ok.json.refuses, undefined);
});

test('famille : agence non prévenue (panne passagère) → termine_le revient, le nouvel essai prévient', async () => {
  const prevenus = [];
  let panne = true;
  const ctx = ctxAvec({ prevenirAgence: async (x) => { if (panne) return { ok: false, status: 502, code: 'RESEND' }; prevenus.push(x); return { ok: true }; } });
  const id = await creerDossier(ctx, 'jeton-a', undefined, questionnaireComplet());
  const { code } = (await lien(ctx, id)).json;
  const r1 = await appel(ctx, { action: 'terminer', code });
  assert.equal(r1.status, 503);
  assert.equal(ctx.depot.tables.pro_liens_famille.find((l) => l.dossier_id === id).termine_le, null);
  panne = false;
  const r2 = await appel(ctx, { action: 'terminer', code });
  assert.equal(r2.status, 200);
  assert.equal(prevenus.length, 1);
  // Sans service de courriel configuré : rien à réessayer, la transmission aboutit.
  assert.equal(F.envoiPassager({ ok: false, status: 503, code: 'NOT_CONFIGURED' }), false);
  assert.equal(F.envoiPassager({ ok: false }), false, 'adresse absente ou invalide');
  assert.equal(F.envoiPassager({ ok: false, status: 429 }), true);
});
