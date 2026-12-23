// Questionnaire de la famille, de bout en bout, dans un vrai navigateur :
// envoi automatique, hors ligne puis retour du réseau, reprise, deux appareils,
// lien révoqué, démonstration. `npm run e2e` (dossier apps/questionnaire).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as playwright from 'playwright';
import { demarrer as demarrerBanc } from './serveur.mjs';

let navigateur;
const aFermer = [];
test.before(async () => { navigateur = await playwright[process.env.NAVIGATEUR || 'chromium'].launch(); });
test.afterEach(async () => { while (aFermer.length) await aFermer.pop()().catch(() => {}); });
test.after(async () => { await navigateur.close(); });

async function demarrer() {
  const banc = await demarrerBanc();
  aFermer.push(banc.fermer);
  return banc;
}

async function ouvrirPage(banc, { adresse } = {}) {
  const ctx = await navigateur.newContext({ ...playwright.devices['iPhone 13'], locale: 'fr-FR' });
  aFermer.push(() => ctx.close());
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  // Safari signale, puis ignore, l'option de clavier réservée à Chrome : sans effet.
  page.on('console', (m) => { if (m.type() === 'error' && !/"interactive-widget" not recognized/.test(m.text())) erreurs.push(m.text()); });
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
  const ctx = await navigateur.newContext({ ...playwright.devices['iPhone 13'], locale: 'fr-FR' });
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
  await banc.fermer(); // vraie coupure : la simulation hors ligne de WebKit empêche toute navigation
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

/* ── quand une réponse ne peut pas partir ── */

test('réponse refusée : signalée sous le champ, jamais renvoyée en boucle, puis montrée après la transmission', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { page, erreurs } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  // Une appli d'une autre version : la valeur arrive au vrai serveur dans une forme qu'il refuse.
  await page.route('**/api/pro/famille', (route) => {
    const c = route.request().postDataJSON();
    if (c.action === 'enregistrer' && (c.touches || []).includes('vie.metier')) c.donnees.vie.metier = { forme: 'inconnue' };
    return route.continue({ postData: JSON.stringify(c) });
  });
  await section(page, 'Sa vie');
  await page.locator('input[type=text]').first().fill('Institutrice');
  await page.waitForSelector('[data-champ="vie.metier"] .refus');
  assert.match(await page.locator('#etat').innerText(), /Non enregistré/);
  assert.equal(await page.locator('input[type=text]').first().inputValue(), 'Institutrice', 'la saisie reste à l’écran');
  const n = banc.appels.filter((a) => a === 'enregistrer').length;
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.waitForTimeout(5000);
  assert.equal(banc.appels.filter((a) => a === 'enregistrer').length, n, 'même réponse renvoyée en boucle');
  // Rechargée, puis « Transmettre » : le refus est dit, puis la réponse reste visible.
  await page.reload();
  await page.locator('.barre .lien', { hasText: 'Récapitulatif' }).click();
  await page.waitForSelector('.alerte.refus');
  assert.equal(banc.prevenus.length, 0, 'transmis avant que la famille sache');
  await page.locator('[data-transmettre]').click();
  await page.waitForSelector('.sceau');
  assert.match(await page.locator('.nonparties').innerText(), /Institutrice/);
  assert.doesNotMatch(await page.locator('#etat').innerText(), /Non enregistré/, 'en-tête contradictoire avec « Merci »');
  assert.equal(banc.prevenus.length, 1);
  assert.deepEqual(erreurs, []);
});

test('envoi trop long (413) : dit, non renvoyé, et repris dès que la réponse change', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  let refuse = true, essais = 0;
  await page.route('**/api/pro/famille', (route) => {
    if (!refuse || route.request().postDataJSON().action !== 'enregistrer') return route.continue();
    essais++;
    return route.fulfill({ status: 413, contentType: 'application/json', body: '{"ok":false,"code":"TROP_LONG"}' });
  });
  await section(page, 'Sa vie');
  await page.locator('input[type=text]').first().fill('Institutrice');
  await page.waitForSelector('#etat[data-e="refus"]');
  await page.waitForTimeout(5000);
  assert.equal(essais, 1);
  refuse = false;
  await page.locator('input[type=text]').first().fill('Institutrice à Brest');
  await attendre(() => (banc.reponses().vie || {}).metier === 'Institutrice à Brest');
});

test('dossier commandé pendant la saisie : lecture seule, la réponse restée ici est montrée, rien ne boucle', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await section(page, 'Sa vie');
  await page.locator('input[type=text]').first().fill('Institutrice');
  banc.statut('paye');
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.waitForSelector('.nonparties');
  assert.match(await titre(page), /Vos réponses/);
  assert.match(await page.locator('.nonparties').innerText(), /Institutrice/);
  assert.equal((banc.reponses().vie || {}).metier, undefined);
  const n = banc.appels.length;
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.waitForTimeout(3000);
  assert.equal(banc.appels.length, n);
  await page.reload();
  await page.waitForSelector('.nonparties');
  assert.match(await page.locator('.nonparties').innerText(), /Institutrice/, 'perdue au rechargement');
});

test('dossier commandé au moment de transmettre : aucune transmission n’est tentée ensuite', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await page.locator('.barre .lien', { hasText: 'Récapitulatif' }).click();
  await page.locator('.recap-l', { hasText: 'dans la vie' }).first().click();
  await page.locator('input[type=text]').first().fill('Institutrice');
  banc.statut('paye');
  await page.locator('[data-principal]').click();
  await page.locator('[data-transmettre]').click();
  await page.waitForSelector('.nonparties');
  await page.waitForTimeout(1000);
  assert.ok(!banc.appels.includes('terminer'), banc.appels.join(', '));
  assert.equal(banc.prevenus.length, 0);
});

test('réponse arrivée d’un autre proche : le focus reste sur le choix en cours', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await section(page, 'Sa vie');
  const puce = page.locator('.puce').first();
  for (let i = 0; i < 12 && !(await puce.count()); i++) { await page.locator('[data-principal]').click(); await page.waitForTimeout(500); }
  await puce.focus();
  await page.keyboard.press('Space');
  const v = await puce.getAttribute('data-v');
  await page.evaluate(() => { window.__h1 = document.querySelector('h1'); });
  await banc.autreAppareil(['vie.metier'], { vie: { metier: 'Fleuriste' } });
  await attendre(() => page.evaluate(() => !document.contains(window.__h1))); // l'écran a bien été réaffiché
  assert.equal(await page.evaluate(() => document.activeElement.dataset.v), v);
});

test('téléphone lent : le titre ne reprend pas le focus d’un champ déjà touché', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await page.waitForTimeout(500);
  await page.evaluate(() => { const vrai = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => setTimeout(() => vrai(f), 600); });
  await page.locator('.etape', { hasText: 'Sa vie' }).click();
  await attendre(() => page.evaluate(() => document.activeElement.tagName === 'H1')); // sans champ touché, le titre est bien annoncé
  await page.locator('[data-principal]').click();
  await page.locator('input[type=text]').first().focus();
  await page.waitForTimeout(1000);
  await page.keyboard.type('Institutrice');
  assert.equal(await page.locator('input[type=text]').first().inputValue(), 'Institutrice');
});

test('texte agrandi à 200 % : chiffres dans leurs pastilles, rien ne déborde, à 320 px', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { page } = await ouvrirPage(banc);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.waitForSelector('.bienvenue');
  const mesurer = () => page.evaluate(() => {
    const out = [];
    const large = 320; // innerWidth s'élargit avec le débordement en émulation mobile
    if (document.documentElement.scrollWidth > large) out.push('défilement horizontal');
    for (const el of document.querySelectorAll('.num, .n')) {
      const g = document.createRange(); g.selectNodeContents(el);
      const t = g.getBoundingClientRect(), c = el.getBoundingClientRect();
      if (t.width > c.width || t.height > c.height * 1.35 || t.left < c.left - 1 || t.right > c.right + 1) out.push(el.className + ' : chiffre hors de sa pastille');
      if (parseFloat(getComputedStyle(el).width) < parseFloat(getComputedStyle(el).fontSize) * 1.3) out.push(el.className + ' : pastille trop petite');
    }
    for (const el of document.querySelectorAll('h1, h2, .btn, .lien, .etape, .etape b, .lab, .option, .puce, .barre-in')) {
      const r = el.getBoundingClientRect();
      if (r.width && (r.left < -1 || r.right > large + 1 || (el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).display !== 'inline'))) out.push('coupé : ' + el.textContent.slice(0, 40));
    }
    return out;
  });
  const agrandir = () => page.evaluate(() => { document.documentElement.style.fontSize = '34px'; });
  await agrandir();
  await page.waitForTimeout(400);
  assert.deepEqual(await mesurer(), [], 'bienvenue');
  // Tout le parcours, puis le récapitulatif.
  await page.locator('.etape').first().click();
  const defauts = [];
  for (let i = 0; i < 60; i++) {
    await page.waitForTimeout(350);
    const t = await titre(page);
    for (const d of await mesurer()) defauts.push(t + ' → ' + d);
    if (await page.locator('[data-transmettre]').count()) break;
    await page.locator('[data-principal]').click();
  }
  assert.ok(await page.locator('[data-transmettre]').count(), 'récapitulatif jamais atteint');
  assert.deepEqual(defauts, []);
});

/* ─── Deux personnes sur la même question ─── */
const champDe = (page, cle) => page.locator('[data-champ="' + cle + '"]');

test('réponse d’un proche arrivée sous le champ ouvert : montrée sur place, jamais écrasée', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { page, erreurs } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await section(page, 'Sa vie');
  const passion = champDe(page, 'vie.passion').locator('input');
  await banc.autreAppareil(['vie.passion'], { vie: { passion: 'Les roses' } });
  await champDe(page, 'vie.metier').locator('input').fill('Institutrice');
  await passion.focus();
  await attendre(async () => (await passion.inputValue()) === 'Les roses');
  assert.ok(await passion.evaluate((el) => el === document.activeElement), 'le focus reste dans le champ');
  await page.keyboard.type(' anciennes');
  await attendre(() => banc.reponses().vie.passion === 'Les roses anciennes');
  assert.equal(banc.reponses().vie.metier, 'Institutrice');
  assert.deepEqual(erreurs, []);
});

for (const mienne of [true, false]) {
  test('même question répondue des deux côtés : la personne garde ' + (mienne ? 'sa réponse' : 'l’autre réponse'), { timeout: 60000 }, async () => {
    const banc = await demarrer();
    const { page, erreurs } = await ouvrirPage(banc);
    await page.waitForSelector('.bienvenue');
    await section(page, 'Sa vie');
    await banc.autreAppareil(['vie.metier'], { vie: { metier: 'Fleuriste' } });
    const metier = champDe(page, 'vie.metier');
    await metier.locator('input').fill('Institutrice');
    await metier.locator('.choix').waitFor();
    assert.match(await metier.locator('.choix').innerText(), /Fleuriste/);
    assert.equal(await metier.locator('input').inputValue(), 'Institutrice', 'la saisie reste à l’écran');
    assert.equal(banc.reponses().vie.metier, 'Fleuriste', 'rien n’est écrasé avant le choix');
    assert.match(await page.locator('#etat').innerText(), /à choisir/);
    await metier.locator('button', { hasText: mienne ? 'Garder ma réponse' : 'Prendre l’autre' }).click();
    const attendu = mienne ? 'Institutrice' : 'Fleuriste';
    await attendre(async () => (await champDe(page, 'vie.metier').locator('input').inputValue()) === attendu);
    await attendre(() => banc.reponses().vie.metier === attendu);
    await page.waitForSelector('#etat.ok');
    assert.equal(await page.locator('.choix').count(), 0);
    assert.deepEqual(erreurs, []);
  });
}

test('page fermée avant la confirmation : la correction du conseiller n’est pas écrasée à la réouverture', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await section(page, 'Sa vie');
  // Le serveur reçoit, la page ne lit jamais la réponse.
  await ctx.route('**/api/pro/famille', async (r) => {
    if (r.request().postDataJSON().action !== 'enregistrer') return r.continue();
    await fetch(r.request().url(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: r.request().postData() });
  });
  await champDe(page, 'vie.metier').locator('input').fill('Institutrise');
  await attendre(() => (banc.reponses().vie || {}).metier === 'Institutrise');
  await page.close();
  await ctx.unroute('**/api/pro/famille');
  await banc.autreAppareil(['vie.metier'], { vie: { metier: 'Institutrice' } });
  const page2 = await ctx.newPage();
  await page2.goto(banc.url + '/q/f');
  await page2.waitForSelector('.bienvenue');
  await page2.waitForTimeout(2000);
  assert.equal(banc.reponses().vie.metier, 'Institutrice', 'vieille réponse renvoyée');
  await page2.locator('.barre .lien', { hasText: 'Récapitulatif' }).click();
  assert.match(await page2.locator('.nonparties').innerText(), /Institutrise[\s\S]*Institutrice/);
});

test('deux onglets : un seul écrit, l’ancien ne renvoie rien et le dit', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page: a } = await ouvrirPage(banc);
  await a.waitForSelector('.bienvenue');
  await section(a, 'Sa vie');
  await a.evaluate(() => { window.__f = window.fetch; window.fetch = () => Promise.reject(new TypeError('coupé')); });
  await champDe(a, 'vie.metier').locator('input').fill('Vieille réponse');
  await a.waitForSelector('#etat[data-e="local"]', { timeout: 12000 });
  const b = await ctx.newPage();
  await b.goto(banc.url + '/q/f#' + banc.code);
  await b.waitForSelector('.bienvenue');
  await attendre(() => (banc.reponses().vie || {}).metier === 'Vieille réponse'); // B reprend ce que A n'avait pas pu envoyer
  await section(b, 'Sa vie');
  await champDe(b, 'vie.metier').locator('input').fill('Nouvelle réponse');
  await attendre(() => banc.reponses().vie.metier === 'Nouvelle réponse');
  await a.waitForSelector('h1:text("ouvert ailleurs")');
  await a.evaluate(() => { window.fetch = window.__f; dispatchEvent(new Event('online')); });
  await a.waitForTimeout(1200);
  assert.equal(banc.reponses().vie.metier, 'Nouvelle réponse');
  // « Continuer ici » : l'onglet repart des dernières réponses, l'autre s'efface.
  await a.locator('button', { hasText: 'Continuer ici' }).click();
  await a.waitForSelector('.bienvenue');
  await b.waitForSelector('h1:text("ouvert ailleurs")');
});

test('titre annoncé même quand Safari donne le focus à la page entière', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await page.evaluate(() => document.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) { e.preventDefault(); document.getElementById('app').focus({ preventScroll: true }); }
  }, true));
  await page.locator('.etape').first().click();
  await attendre(() => page.evaluate(() => document.activeElement.tagName === 'H1'));
});

test('accord retiré et réponse effacée, dossier déjà commandé : la famille le voit', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  await banc.autreAppareil(['consentements.visibilite', 'consentements.droit_image'], { consentements: { visibilite: 'lien', droit_image: true } });
  const { page } = await ouvrirPage(banc);
  await page.waitForSelector('.bienvenue');
  await page.locator('.barre .lien', { hasText: 'Récapitulatif' }).click();
  await page.locator('.recap-l', { hasText: 'Une page en souvenir' }).click();
  await page.locator('.option.case').click();
  banc.statut('paye');
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.locator('.nonparties').waitFor();
  assert.match(await page.locator('.nonparties').innerText(), /Non/);
  assert.equal(banc.reponses().consentements.droit_image, true, 'le banc doit refuser l’écriture');
});

test('démonstration, puis le vrai lien : le vrai dossier s’ouvre', { timeout: 60000 }, async () => {
  const banc = await demarrer();
  const { ctx, page } = await ouvrirPage(banc, { adresse: '/q/?demo=1' });
  await page.waitForSelector('.bienvenue');
  const vrai = await ctx.newPage();
  await vrai.goto(banc.url + '/q/f#' + banc.code);
  await vrai.waitForSelector('.bienvenue');
  await attendre(async () => /Agence A/.test(await vrai.locator('.tete').innerText()));
  assert.ok(banc.appels.includes('ouvrir'), 'ouverture détournée vers la démonstration');
  await section(vrai, 'Sa vie');
  await champDe(vrai, 'vie.metier').locator('input').fill('Institutrice');
  await attendre(() => (banc.reponses().vie || {}).metier === 'Institutrice');
  assert.doesNotMatch(await vrai.locator('.tete').innerText(), /démonstration/i);
});
