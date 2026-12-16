// Questionnaire famille partagé (q/, embarqué dans les applis Android et iPhone) :
// mêmes clés que la console, mêmes règles « indispensable » que le noyau Rust.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { SECTIONS, manquants, accorder, parcours, lisible } from '../../q/schema.mjs';
import { noyau } from '../../lib/pro/noyau.cjs';
import { questionnaireComplet } from './aide.mjs';

const NOMS = ['defunt', 'vie', 'musique', 'ceremonie', 'message', 'consentements'];
const rust = (k, d) => k.questionnaireValider(d).etapes.filter((e) => NOMS.includes(e.nom)).flatMap((e) => [...e.manquants, ...(e.erreurs || [])]).sort();
// (le noyau range l'accord des proches nommés parmi les « erreurs » : l'appli le demande pareil)

test('sections et ordre identiques à la console', () => {
  assert.deepEqual(SECTIONS.map((s) => s.id), NOMS);
  const console = fs.readFileSync(new URL('../../assets/js/pro/vues/questionnaire.js', import.meta.url), 'utf8');
  for (const s of SECTIONS) for (const e of s.ecrans) for (const c of e.champs) {
    assert.ok(console.includes(`'${c.cle}'`), `clé ${s.id}.${c.cle} absente de la console`);
  }
});

test('règles « indispensable » identiques au noyau Rust', async () => {
  const k = await noyau();
  const cas = [
    {},
    questionnaireComplet(),
    { defunt: { prenom: 'Jeanne' }, vie: { passion: 'jardin', proches: ['Paul'] } },
    { vie: { traits_libre: 'tendre', proches: ['Paul'], proches_consentement: true }, consentements: { rgpd: true, relecture_famille: false } },
    { musique: { style: 'Gospel' }, message: { ton: 'serein' }, consentements: { visibilite: 'non' } }
  ];
  for (const d of cas) assert.deepEqual(manquants(d, { conseiller: true }).sort(), rust(k, d), JSON.stringify(d));
  assert.deepEqual(manquants(questionnaireComplet()), []);
});

test('accords au prénom et au genre', () => {
  const d = (genre) => ({ defunt: { prenom: 'jeanne', genre } });
  assert.equal(accorder('Une phrase qu’{il} répétait', d('elle')), 'Une phrase qu’elle répétait');
  assert.equal(accorder('Une phrase qu’{il} répétait', d('il')), 'Une phrase qu’il répétait');
  assert.equal(accorder('Trois mots pour décrire {prenom}', d('elle')), 'Trois mots pour décrire Jeanne');
  assert.equal(accorder('{Prenom}', {}), 'La personne');
  assert.doesNotMatch(accorder(JSON.stringify(SECTIONS), d('iel')), /\{(prenom|Prenom|il|Il|lui|e)\}/);
});

test('parcours : une question par écran, champs du conseiller hors parcours famille', () => {
  const famille = parcours(false).filter((e) => e.type === 'question');
  const tout = parcours(true).filter((e) => e.type === 'question');
  assert.equal(tout.length - famille.length, 1);
  assert.ok(famille.every((e) => !e.ecran.conseiller));
  assert.ok(famille.every((e) => e.ecran.champs.length <= 3));
});

test('lisible : récapitulatif en clair', () => {
  const c = SECTIONS.find((s) => s.id === 'consentements').ecrans[1].champs[0];
  assert.equal(lisible(c, false, {}), 'Non, notre conseiller s’en charge');
  const date = SECTIONS[0].ecrans[3].champs[0];
  assert.equal(lisible(date, '1950-03-21', {}), '21/03/1950');
});

test('page q/ : fichiers référencés présents, code jamais laissé dans l’adresse', () => {
  const racine = new URL('../../q/', import.meta.url);
  const html = fs.readFileSync(new URL('index.html', racine), 'utf8');
  for (const m of html.matchAll(/(?:href|src)="([^"#?]+)(?:\?[^"]*)?"/g)) {
    if (/^(https?:|\/)/.test(m[1])) continue;
    assert.ok(fs.existsSync(new URL(m[1], racine)), m[1]);
  }
  assert.match(html, /<base href="\/q\/">/);
  assert.match(html, /name="referrer" content="no-referrer"/);
  const app = fs.readFileSync(new URL('app.mjs', racine), 'utf8');
  assert.match(app, /history\.replaceState\(null, '', '\/q\/f'/);
  const css = fs.readFileSync(new URL('app.css', racine), 'utf8');
  for (const m of css.matchAll(/url\((assets\/[^)]+)\)/g)) assert.ok(fs.existsSync(new URL(m[1], racine)), m[1]);
  const vercel = JSON.parse(fs.readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'));
  assert.ok(vercel.rewrites.some((r) => r.source === '/q/f' && r.destination === '/q/index.html'), '/q/f : sans redirection (trailingSlash: false redirige /q/)');
  const sansCache = (chemin) => vercel.headers.some((h) => new RegExp('^' + h.source + '$').test(chemin) && h.headers.some((x) => x.key === 'Cache-Control' && x.value === 'no-store'));
  for (const c of ['/q', '/q/f', '/q/ABCDE-12345']) assert.ok(sansCache(c), c + ' en no-store');
});

test('serveur : la liste des champs famille suit le schéma (node scripts/famille-champs.mjs)', async () => {
  const { champsFamille } = await import('../../scripts/famille-champs.mjs');
  const json = JSON.parse(fs.readFileSync(new URL('../../lib/pro/famille-champs.json', import.meta.url), 'utf8'));
  assert.deepEqual(json, champsFamille());
  assert.equal(json.ceremonie.date_limite, undefined, 'un champ du conseiller n’est jamais écrit par la famille');
  // Chaque réponse que l'appli peut produire passe la vérification de type.
  const F = (await import('../../lib/pro/famille.cjs')).default;
  const exemple = { ligne: 'Jeanne', texte: 'Un souvenir.', liste: ['Paul', 'Marie'], case: true, date: '1941-03-21', energie: 50 };
  for (const [s, champs] of Object.entries(json)) {
    for (const [k, spec] of Object.entries(champs)) {
      const v = spec.options ? (spec.t === 'puces' ? [spec.options[0]] : spec.options.at(-1)) : exemple[spec.t];
      assert.deepEqual(F.valeurPermise(spec, v), v, s + '.' + k);
    }
  }
});

test('service worker web : chaque fichier de la coquille existe, l’API n’est jamais servie', () => {
  const racine = new URL('../../q/', import.meta.url);
  const sw = fs.readFileSync(new URL('sw.js', racine), 'utf8');
  const liste = JSON.parse(sw.match(/const COQUILLE = (\[[\s\S]*?\]);/)[1].replace(/'/g, '"'));
  for (const f of liste) if (f !== 'f') assert.ok(fs.existsSync(new URL(f.split('?')[0], racine)), f);
  assert.ok(liste.includes('f') && !liste.includes('./') && !liste.includes('index.html'), 'la page est rangée depuis /q/f (les autres adresses redirigent)');
  assert.match(sw, /!r\.redirected/, 'une réponse redirigée n’est jamais rangée');
  assert.match(sw, /url\.pathname\.startsWith\(portee\.pathname\)/, 'limité à /q/ (l’API /api/ en est exclue)');
  assert.match(sw, /req\.method !== 'GET'/);
});
