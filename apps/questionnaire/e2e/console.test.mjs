// Le conseiller (console) et la famille remplissent le même dossier en même
// temps : vraie console, vraies routes, dépôt mémoire. Rien ne s'écrase.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as playwright from 'playwright';
import { demarrer as demarrerBanc } from './serveur.mjs';

let navigateur;
const aFermer = [];
test.before(async () => { navigateur = await playwright[process.env.NAVIGATEUR || 'chromium'].launch(); });
test.afterEach(async () => { while (aFermer.length) await aFermer.pop()().catch(() => {}); });
test.after(async () => { await navigateur.close(); });

const attendre = async (fn, ms = 9000) => {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > fin) throw new Error('délai dépassé');
    await new Promise((r) => setTimeout(r, 100));
  }
};

/** Console connectée, à l'étape 2 (métier, passion). */
async function ouvrir() {
  const banc = await demarrerBanc();
  aFermer.push(banc.fermer);
  const ctx = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fr-FR', serviceWorkers: 'block' });
  aFermer.push(() => ctx.close());
  await ctx.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('melodia_session', JSON.stringify({ access_token: 'jeton-a' })); });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  const aller = async () => {
    await page.goto('about:blank');
    await page.goto(banc.url + '/pro#/dossiers/' + banc.id + '/questionnaire?etape=2');
    await page.getByRole('textbox', { name: /^Métier/ }).waitFor();
  };
  await aller();
  return { banc, ctx, page, erreurs, aller, metier: page.getByRole('textbox', { name: /^Métier/ }), passion: page.getByRole('textbox', { name: /^Passion/ }), choix: page.getByRole('region', { name: 'Réponses à départager' }) };
}
const enregistre = (page) => page.locator('.sauvegarde', { hasText: 'Enregistré' }).waitFor();

test('champs différents : les deux saisies sont réunies, sans rien demander', { timeout: 60000 }, async () => {
  const { banc, page, erreurs, metier, passion, choix } = await ouvrir();
  await banc.autreAppareil(['vie.passion'], { vie: { passion: 'Les roses' } });
  await metier.fill('Institutrice');
  await attendre(() => (banc.reponses().vie || {}).metier === 'Institutrice');
  assert.equal(banc.reponses().vie.passion, 'Les roses', 'réponse de la famille écrasée');
  assert.equal(banc.reponses().defunt.prenom, 'Jeanne');
  await passion.focus(); // réaffiché avant la première frappe
  await attendre(async () => (await passion.inputValue()) === 'Les roses');
  assert.ok(await passion.evaluate((el) => el === document.activeElement), 'le champ suivant garde le focus');
  assert.equal(await choix.isVisible(), false);
  assert.deepEqual(erreurs, []);
});

for (const mien of [true, false]) {
  test('même champ des deux côtés : le conseiller choisit ' + (mien ? 'sa saisie' : 'la réponse reçue') + ', une seule fois', { timeout: 60000 }, async () => {
    const { banc, page, erreurs, aller, metier, choix } = await ouvrir();
    await banc.autreAppareil(['vie.metier'], { vie: { metier: 'Fleuriste' } });
    await metier.fill('Institutrice');
    await choix.waitFor();
    assert.match(await choix.innerText(), /Fleuriste[\s\S]*Institutrice/);
    assert.equal(banc.reponses().vie.metier, 'Fleuriste', 'rien n’est écrasé avant le choix');
    // Page fermée avant le choix : il est reposé.
    await aller();
    await choix.waitFor();
    await choix.getByRole('button', { name: mien ? 'Garder ma saisie' : 'Garder la réponse reçue' }).click();
    const attendu = mien ? 'Institutrice' : 'Fleuriste';
    await attendre(async () => (await metier.inputValue()) === attendu);
    await attendre(() => banc.reponses().vie.metier === attendu);
    if (mien) await enregistre(page);
    await page.waitForTimeout(600);
    await aller();
    await page.waitForTimeout(500);
    assert.equal(await choix.isVisible(), false, 'choix déjà fait, reposé au rechargement');
    assert.equal(await metier.inputValue(), attendu);
    assert.deepEqual(erreurs, []);
  });
}

test('hors ligne : la saisie du conseiller rejoint celle de la famille au retour du réseau', { timeout: 60000 }, async () => {
  const { banc, ctx, page, erreurs, metier, choix } = await ouvrir();
  await ctx.setOffline(true);
  await metier.fill('Institutrice');
  await page.locator('.sauvegarde', { hasText: 'Gardé sur cet appareil' }).waitFor();
  await banc.autreAppareil(['vie.passion'], { vie: { passion: 'Les roses' } });
  await ctx.setOffline(false);
  await attendre(() => (banc.reponses().vie || {}).metier === 'Institutrice');
  assert.equal(banc.reponses().vie.passion, 'Les roses');
  assert.equal(await choix.isVisible(), false);
  assert.deepEqual(erreurs, []);
});

test('dossier commandé entre-temps : la saisie du conseiller est montrée comme non enregistrée', { timeout: 60000 }, async () => {
  const { banc, page, aller, metier, choix } = await ouvrir();
  banc.statut('paye');
  await metier.fill('Institutrice');
  await page.locator('.sauvegarde', { hasText: 'Gardé sur cet appareil' }).waitFor();
  await aller();
  await choix.waitFor();
  assert.match(await choix.innerText(), /pas été enregistrée[\s\S]*Institutrice/);
  assert.equal(await metier.inputValue(), '', 'montrée comme reçue alors qu’elle ne l’est pas');
  await choix.getByRole('button', { name: 'J’ai noté, effacer' }).click();
  await choix.waitFor({ state: 'hidden' });
  await aller();
  await page.waitForTimeout(500);
  assert.equal(await choix.isVisible(), false);
});
