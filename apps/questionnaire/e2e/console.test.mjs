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
async function ouvrir({ avant } = {}) {
  const banc = await demarrerBanc();
  aFermer.push(banc.fermer);
  const ctx = await navigateur.newContext({ viewport: { width: 1280, height: 900 }, locale: 'fr-FR', serviceWorkers: 'block' });
  aFermer.push(() => ctx.close());
  await ctx.addInitScript(() => { if (location.protocol !== 'about:') localStorage.setItem('melodia_session', JSON.stringify({ access_token: 'jeton-a' })); });
  if (avant) await ctx.addInitScript(avant);
  const page = await ctx.newPage();
  const erreurs = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  const aller = async (p = page) => {
    await p.goto('about:blank');
    await p.goto(banc.url + '/pro#/dossiers/' + banc.id + '/questionnaire?etape=2');
    await p.getByRole('textbox', { name: /^Métier/ }).waitFor();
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

const etat = (page) => page.locator('.sauvegarde').innerText();
const metierDe = (page) => page.getByRole('textbox', { name: /^Métier/ });
const passionDe = (page) => page.getByRole('textbox', { name: /^Passion/ });
const choixDe = (page) => page.getByRole('region', { name: 'Réponses à départager' });
/** Les enregistrements du questionnaire échouent tant que `panne.active`. */
async function couper(ctx, code = 503) {
  const panne = { active: true, essais: 0 };
  await ctx.route('**/api/pro/dossiers', (r) => {
    const c = r.request().method() === 'POST' ? r.request().postDataJSON() : null;
    if (!c || c.action !== 'questionnaire') return r.continue();
    panne.essais++;
    return panne.active ? r.fulfill({ status: code, contentType: 'application/json', body: '{"ok":false,"message":"Service indisponible"}' }) : r.continue();
  });
  return panne;
}

test('réponse arrivée sous un champ déjà ouvert : la frappe ne l’écrase pas, le conseiller choisit', { timeout: 60000 }, async () => {
  const { banc, page, erreurs, metier, passion, choix } = await ouvrir();
  await banc.autreAppareil(['vie.passion'], { vie: { passion: 'Les roses' } });
  await metier.fill('Institutrice');
  await passion.focus(); // avant la réunion : le champ montre encore l'ancienne réponse, vide
  await attendre(() => banc.reponses().vie.metier === 'Institutrice');
  assert.equal(await passion.inputValue(), '');
  await page.keyboard.type('Le jardin');
  await choix.waitFor();
  assert.match(await choix.innerText(), /Les roses[\s\S]*Le jardin/);
  assert.match(await etat(page), /départager/);
  await page.waitForTimeout(2800);
  assert.equal(banc.reponses().vie.passion, 'Les roses', 'réponse de la famille écrasée sans rien demander');
  await choix.getByRole('button', { name: 'Garder ma saisie' }).click();
  await attendre(() => banc.reponses().vie.passion === 'Le jardin');
  assert.deepEqual(erreurs, []);
});

test('hors ligne au milieu d’une phrase : au retour, pas de faux choix et l’état est à jour', { timeout: 60000 }, async () => {
  const { banc, ctx, page, metier, choix } = await ouvrir();
  await ctx.setOffline(true);
  await metier.click();
  await page.keyboard.type('Institutrice');
  await page.locator('.sauvegarde', { hasText: 'au retour du réseau' }).waitFor();
  await ctx.setOffline(false);
  await attendre(() => (banc.reponses().vie || {}).metier === 'Institutrice');
  await enregistre(page);
  await page.keyboard.type(' à Brest');
  await attendre(() => banc.reponses().vie.metier === 'Institutrice à Brest');
  assert.equal(await choix.isVisible(), false, 'le conseiller en conflit avec lui-même');
});

test('dictée : elle continue après une réunion, s’arrête avec son bouton, et n’écrase rien', { timeout: 60000 }, async () => {
  const { banc, page, erreurs, metier, choix } = await ouvrir({ avant: () => {
    window.__micros = [];
    window.SpeechRecognition = window.webkitSpeechRecognition = class {
      start() { this.actif = true; window.__micros.push(this); }
      stop() { this.actif = false; if (this.onend) this.onend(); }
      dire(t) { const r = [{ transcript: t }]; r.isFinal = true; this.onresult({ resultIndex: 0, results: [r] }); }
    };
  } });
  const zone = page.getByRole('textbox', { name: /^Une anecdote/ });
  await page.getByRole('button', { name: /Dicter/ }).first().click();
  await banc.autreAppareil(['vie.anecdote', 'vie.passion'], { vie: { anecdote: 'Écrit par la famille.', passion: 'Les roses' } });
  await page.evaluate(() => window.__micros[0].dire('Elle chantait en cuisine.'));
  await choix.waitFor();
  await page.evaluate(() => window.__micros[0].dire('Tous les dimanches.'));
  assert.equal(await zone.inputValue(), 'Elle chantait en cuisine. Tous les dimanches.');
  assert.match(await choix.innerText(), /Écrit par la famille\.[\s\S]*Tous les dimanches\./);
  await page.waitForTimeout(2600);
  assert.equal(banc.reponses().vie.anecdote, 'Écrit par la famille.');
  await page.getByRole('button', { name: /Arrêter la dictée/ }).click();
  assert.equal(await page.evaluate(() => window.__micros[0].actif), false, 'micro resté ouvert');
  // Autre étape pendant une dictée : le micro se ferme.
  await page.getByRole('button', { name: /Dicter/ }).first().click();
  await page.locator('.etapes button').nth(2).click();
  assert.equal(await page.evaluate(() => window.__micros[1].actif), false);
  assert.equal(await metier.count(), 0);
  assert.deepEqual(erreurs, []);
});

test('dossier neuf, enregistrement en panne : rien n’est perdu, un seul dossier, renvoi tout seul', { timeout: 60000 }, async () => {
  const { banc, ctx, page } = await ouvrir();
  const panne = await couper(ctx);
  const avant = banc.dossiers().length;
  await page.goto('about:blank');
  await page.goto(banc.url + '/pro#/nouveau');
  const prenom = page.getByRole('textbox', { name: /^Prénom d/ });
  await prenom.fill('Marguerite');
  await page.locator('.sauvegarde', { hasText: 'dès que possible' }).waitFor();
  await page.reload();
  await prenom.waitFor();
  await attendre(async () => (await prenom.inputValue()) === 'Marguerite');
  panne.active = false;
  await page.reload();
  await attendre(() => banc.dossiers().some((d) => d.prenom_affiche === 'Marguerite'));
  assert.equal(banc.dossiers().length, avant + 1);
});

test('« Nouveau » quitté puis rouvert aussitôt : un seul dossier', { timeout: 60000 }, async () => {
  const { banc, page } = await ouvrir();
  const avant = banc.dossiers().length;
  await page.goto('about:blank');
  await page.goto(banc.url + '/pro#/nouveau');
  const prenom = page.getByRole('textbox', { name: /^Prénom d/ });
  await prenom.fill('Marguerite');
  await page.waitForTimeout(600);
  await page.evaluate(() => { location.hash = '#/aide'; });
  await prenom.waitFor({ state: 'detached' });
  await page.evaluate(() => { location.hash = '#/nouveau'; });
  await prenom.waitFor();
  await page.getByRole('textbox', { name: /^Nom de/ }).fill('Dupont');
  await page.waitForTimeout(3200);
  assert.deepEqual(banc.dossiers().slice(avant).map((d) => d.prenom_affiche), ['Marguerite']);
});

test('panne du serveur : dit en français, et renvoyé tout seul', { timeout: 60000 }, async () => {
  const { banc, ctx, page, metier } = await ouvrir();
  const panne = await couper(ctx);
  await metier.fill('Institutrice');
  await page.locator('.sauvegarde', { hasText: 'dès que possible' }).waitFor();
  assert.doesNotMatch(await page.locator('body').innerText(), /failed to fetch|load failed/i);
  panne.active = false;
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await attendre(() => (banc.reponses().vie || {}).metier === 'Institutrice');
  await enregistre(page);
});

test('choix en attente : gardés après la file, un second onglet, puis la commande', { timeout: 90000 }, async () => {
  const { banc, ctx, page, aller, metier, passion, choix } = await ouvrir();
  const autre = await ctx.newPage();
  await aller(autre);
  await banc.autreAppareil(['vie.metier'], { vie: { metier: 'Fleuriste' } });
  await metier.fill('Institutrice');
  await choix.waitFor();
  // Second onglet, ouvert avant : il enregistre autre chose sans effacer le choix.
  await passionDe(autre).fill('Le jardin');
  await attendre(() => banc.reponses().vie.passion === 'Le jardin');
  await autre.close();
  // Hors ligne, un second conflit naît dans la file : les deux sont demandés.
  await ctx.setOffline(true);
  await passion.fill('La couture');
  await page.locator('.sauvegarde', { hasText: 'au retour du réseau' }).waitFor();
  await page.goto('about:blank');
  await banc.autreAppareil(['vie.passion'], { vie: { passion: 'Les roses' } });
  await ctx.setOffline(false);
  await aller();
  await attendre(async () => /Institutrice/.test(await choix.innerText()) && /La couture/.test(await choix.innerText()));
  // Commandé avant d'avoir choisi : la saisie est montrée, pas oubliée.
  banc.statut('paye');
  await aller();
  await choix.waitFor();
  assert.match(await choix.innerText(), /Institutrice/);
  assert.match(await choix.innerText(), /La couture/);
});

test('deux onglets hors ligne : les deux saisies arrivent', { timeout: 60000 }, async () => {
  const { banc, ctx, page, aller, metier } = await ouvrir();
  const autre = await ctx.newPage();
  await aller(autre);
  await ctx.setOffline(true);
  await metier.fill('Institutrice');
  await page.locator('.sauvegarde', { hasText: 'au retour du réseau' }).waitFor();
  await passionDe(autre).fill('Le jardin');
  await autre.locator('.sauvegarde', { hasText: 'au retour du réseau' }).waitFor();
  await page.close();
  await ctx.setOffline(false);
  await attendre(() => { const v = banc.reponses().vie || {}; return v.metier === 'Institutrice' && v.passion === 'Le jardin'; });
  await attendre(async () => (await metierDe(autre).inputValue()) === 'Institutrice' || (await autre.locator('.sauvegarde').innerText()).includes('Enregistré'));
  assert.equal(await choixDe(autre).isVisible(), false);
});

test('« Reçu » montre la dernière réponse de la famille, jamais une ancienne', { timeout: 60000 }, async () => {
  const { banc, page, aller, metier, choix } = await ouvrir();
  await banc.autreAppareil(['vie.metier'], { vie: { metier: 'Fleuriste' } });
  await metier.fill('Institutrice');
  await choix.waitFor();
  await banc.autreAppareil(['vie.metier'], { vie: { metier: 'Fleuriste puis maire' } });
  // Écran resté ouvert : garder sa saisie repose la question avec la nouvelle réponse.
  await choix.getByRole('button', { name: 'Garder ma saisie' }).click();
  await attendre(async () => (await choix.isVisible()) && /Fleuriste puis maire/.test(await choix.innerText()));
  assert.equal(banc.reponses().vie.metier, 'Fleuriste puis maire');
  await banc.autreAppareil(['vie.metier'], { vie: { metier: 'Maire' } });
  await aller();
  await choix.waitFor();
  assert.match(await choix.innerText(), /Reçu : Maire/);
});

test('dossier remis en brouillon par la famille puis complété : la commande passe', { timeout: 60000 }, async () => {
  const { banc, page } = await ouvrir();
  banc.completer();
  await page.goto('about:blank');
  await page.goto(banc.url + '/pro#/dossiers/' + banc.id + '/questionnaire?etape=7');
  await page.locator('#btn-lancer').waitFor();
  await banc.autreAppareil(['message.ton'], {});
  assert.equal(banc.dossiers().find((d) => d.id === banc.id).status, 'brouillon');
  await banc.autreAppareil(['message.ton'], { message: { ton: 'serein' } });
  await page.locator('#btn-lancer').click();
  await attendre(() => banc.dossiers().find((d) => d.id === banc.id).status === 'complet');
});

test('choix à faire alors qu’on est en bas de page : dit à l’écran, près de l’état', { timeout: 60000 }, async () => {
  const { banc, page } = await ouvrir();
  await banc.autreAppareil(['vie.eviter'], { vie: { eviter: 'La maladie' } });
  const eviter = page.getByRole('textbox', { name: /^Sujets à éviter/ });
  await eviter.scrollIntoViewIfNeeded();
  await eviter.fill('Son divorce');
  await page.locator('.toast', { hasText: 'choisissez en haut de la page' }).waitFor();
  assert.match(await etat(page), /départager/);
});
