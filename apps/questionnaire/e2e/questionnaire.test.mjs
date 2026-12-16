// Questionnaire de la famille, de bout en bout, dans un vrai navigateur :
// envoi automatique, hors ligne puis retour du réseau, reprise, deux appareils,
// lien révoqué, démonstration. `npm run e2e` (dossier apps/questionnaire).
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { demarrer as demarrerBanc } from './serveur.mjs';

let navigateur;
const aFermer = [];
test.before(async () => { navigateur = await chromium.launch(); });
test.afterEach(async () => { while (aFermer.length) await aFermer.pop()().catch(() => {}); });
test.after(async () => { await navigateur.close(); });

async function demarrer() {
  const banc = await demarrerBanc();
  aFermer.push(banc.fermer);
  return banc;
}

async function ouvrirPage(banc, { adresse } = {}) {
  const ctx = await navigateur.newContext({ ...devices['iPhone 13'], locale: 'fr-FR' });
  aFermer.push(() => ctx.close());
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') erreurs.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto(banc.url + (adresse || '/q/f#' + banc.code));
  return { ctx, page, erreurs };
}

const titre = (page) => page.locator('h1').first().innerText();
const attendre = async (fn, ms = 8000) => {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > fin) throw new Error('délai dépassé');
    await new Promise((r) => setTimeout(r, 100));
  }
};

/** Depuis l'écran de bienvenue : ouvre la section, puis sa première question. */
async function section(page, nom) {
  await page.locator('.etape', { hasText: nom }).click();
  await page.locator('[data-principal]').click();
}

test('lien : le code quitte l’adresse, la famille arrive sur la bienvenue', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page, erreurs } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  assert.ok(!page.url().includes(banc.code.slice(0, 5)), 'code resté dans l’adresse : ' + page.url());
  assert.match(await titre(page), /Jeanne/);
  assert.deepEqual(erreurs, []);
});

test('saisie : enregistrée toute seule, champ par champ, sans rien perdre', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page, erreurs } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await section(page, 'Sa vie');
  await page.locator('input[type=text]').first().fill('Institutrice');
  await attendre(() => banc.reponses().vie && banc.reponses().vie.metier === 'Institutrice');
  await page.waitForSelector('#etat.ok');
  assert.equal(banc.reponses().defunt.prenom, 'Jeanne', 'un champ non touché n’est pas réécrit');
  assert.deepEqual(erreurs, []);
});

test('hors ligne : gardé sur l’appareil, envoyé au retour du réseau, transmis une seule fois', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page, erreurs } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await section(page, 'La musique');
  await ctx.setOffline(true);
  await page.locator('.option', { hasText: 'Celtique' }).click();
  await page.waitForTimeout(300);
  await page.locator('[data-principal]').click();
  await page.waitForSelector('#etat[data-e="local"]', { timeout: 10000 });
  assert.equal((banc.reponses().musique || {}).style, undefined);
  // « Transmettre » hors ligne : écran d'attente, rien n'est perdu.
  await page.goto(banc.url + '/q/').catch(() => {}); // recharge hors ligne : rien ne doit casser
  await ctx.setOffline(false);
  await page.goto(banc.url + '/q/');
  await attendre(() => (banc.reponses().musique || {}).style === 'Celtique', 15000);
  await page.waitForSelector('.bienvenue');
  await page.locator('.barre .lien', { hasText: 'Récapitulatif' }).click();
  await ctx.setOffline(true);
  await page.locator('[data-transmettre]').click();
  await page.waitForSelector('text=Vos réponses sont en sécurité');
  await ctx.setOffline(false);
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.waitForSelector('h1:text("Merci")', { timeout: 15000 });
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.waitForTimeout(500);
  assert.equal(banc.prevenus.length, 1, 'l’agence est prévenue une fois');
  assert.deepEqual(erreurs.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to load resource|net::/.test(e)), []);
});

test('reprise : rechargée, la page revient où l’on en était avec les réponses', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await section(page, 'Sa vie');
  await page.locator('input[type=text]').first().fill('Marin');
  await page.waitForSelector('#etat.ok');
  await page.reload();
  await page.waitForSelector('.bienvenue');
  assert.match(await page.locator('.etape', { hasText: 'Sa vie' }).innerText(), /Commencée/);
  await section(page, 'Sa vie');
  assert.equal(await page.locator('input[type=text]').first().inputValue(), 'Marin');
});

test('deux appareils : chacun garde ce que l’autre a écrit', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await section(page, 'Sa vie');
  // Un autre proche répond à l'anecdote depuis son téléphone.
  const r = await banc.autreAppareil(['vie.anecdote'], { vie: { anecdote: 'Les mûres du canal.' } });
  assert.equal(r.status, 200);
  await page.locator('input[type=text]').first().fill('Boulanger');
  await attendre(() => (banc.reponses().vie || {}).metier === 'Boulanger');
  assert.equal(banc.reponses().vie.anecdote, 'Les mûres du canal.', 'l’anecdote de l’autre appareil est gardée');
  // Et ce téléphone la récupère.
  await page.locator('[data-principal]').click();
  await page.locator('[data-principal]').click();
  assert.equal(await page.locator('textarea').inputValue(), 'Les mûres du canal.');
});

test('instruments : un choix retiré par l’autre liste ne revient pas', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await section(page, 'La musique');
  for (let i = 0; i < 4; i++) await page.locator('[data-principal]').click();
  await page.waitForSelector('[data-groupe="instruments"]');
  const souhaites = page.locator('[data-groupe="instruments"] .puce');
  const eviter = page.locator('[data-groupe="instruments_eviter"] .puce');
  await souhaites.filter({ hasText: /^piano$/ }).click();
  await eviter.filter({ hasText: /^piano$/ }).click();
  await souhaites.filter({ hasText: /^guitare$/ }).click();
  await attendre(() => JSON.stringify((banc.reponses().musique || {}).instruments) === '["guitare"]');
  assert.deepEqual(banc.reponses().musique.instruments_eviter, ['piano']);
  assert.equal(await souhaites.filter({ hasText: /^piano$/ }).getAttribute('aria-pressed'), 'false');
});

test('lien révoqué : plus d’envoi, réponses gardées, le nouveau code les reprend', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await section(page, 'Sa vie');
  const nouveau = await banc.nouveauCode(); // la console renouvelle : l'ancien code est révoqué
  await page.locator('input[type=text]').first().fill('Facteur');
  await page.waitForSelector('text=Ce lien n’est plus actif', { timeout: 10000 });
  const avant = banc.appels.length;
  await page.locator('button', { hasText: 'Saisir un nouveau code' }).click();
  await page.waitForTimeout(1500);
  assert.match(await titre(page), /Une vie, une/, 'l’écran ne saute pas pendant la saisie du nouveau code');
  assert.equal(banc.appels.length, avant, 'aucun envoi avec le code révoqué');
  await page.fill('#code', nouveau.code);
  await page.locator('button[type=submit]').click();
  await page.waitForSelector('.bienvenue');
  await attendre(() => (banc.reponses().vie || {}).metier === 'Facteur');
});

test('démonstration : marquée comme telle, sans aucun appel au serveur', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page, erreurs } = await ouvrirPage(banc, { adresse: '/q/?demo=1' });
  await page.waitForSelector('.bienvenue');
  assert.match(await page.locator('.tete').innerText(), /démonstration/i);
  await section(page, 'Sa vie');
  await page.locator('input[type=text]').first().fill('Essai');
  await page.waitForSelector('#etat.ok');
  assert.equal(banc.appels.length, 0);
  assert.deepEqual(erreurs, []);
});

test('web hors ligne : la page se rouvre sans réseau, réponses comprises', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const adresse = banc.url.replace('127.0.0.1', 'localhost'); // le service worker ne s'installe qu'en https ou sur localhost
  const ctx = await navigateur.newContext({ ...devices['iPhone 13'], locale: 'fr-FR' });
  aFermer.push(() => ctx.close());
  const page = await ctx.newPage();
  await page.goto(adresse + '/q/f#' + banc.code);
  await page.waitForSelector('.bienvenue');
  assert.equal(new URL(page.url()).pathname + new URL(page.url()).hash, '/q/f', 'le code quitte l’adresse');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // la page est désormais servie par le service worker
  await page.waitForSelector('.bienvenue');
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'page contrôlée par le service worker');
  await section(page, 'Sa vie');
  await page.locator('input[type=text]').first().fill('Fleuriste');
  await page.waitForSelector('#etat.ok');
  await ctx.setOffline(true);
  await page.goto(adresse + '/q/f');
  await page.waitForSelector('.bienvenue');
  assert.match(await page.locator('.etape', { hasText: 'Sa vie' }).innerText(), /Commencée/);
});

test('anciens liens : /q/#code (redirigé vers /q) et /q/<code> ouvrent le dossier', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { page } = await ouvrirPage(banc, { adresse: '/q/#' + banc.code });
  await page.waitForSelector('.bienvenue');
  assert.equal(new URL(page.url()).pathname, '/q/f');
  const deux = await ouvrirPage(banc, { adresse: '/q/' + banc.code });
  await deux.page.waitForSelector('.bienvenue');
  assert.equal(new URL(deux.page.url()).pathname, '/q/f', 'le code ne reste ni dans l’adresse ni dans l’historique');
});
