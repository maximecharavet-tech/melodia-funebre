/* Questionnaire famille — Melodia Funèbre.
   Un seul code pour le web (/q/<code>), Android et iPhone (Capacitor).

   Parcours : accueil (code) → bienvenue (ce qui sera demandé) → une question
   par écran, groupées en six sections → récapitulatif → « Transmettre » → merci.

   Les réponses sont gardées sur l'appareil à chaque frappe, puis envoyées
   toutes seules au dossier de l'agence (/api/pro/famille) : après une pause
   de saisie, à chaque écran, au retour du réseau, au retour dans l'appli et
   toutes les 30 s s'il reste quelque chose à envoyer. Rien ne se perd hors
   ligne. Le code n'est jamais laissé dans l'adresse ni envoyé ailleurs. */
import { SECTIONS, ENERGIE, accorder, visible, parcours, manquants, ecranManque, lisible } from './schema.mjs?v=2';

/* ───────────── plate-forme ───────────── */
const CAP = window.Capacitor;
const NATIF = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
const SITE = 'https://melodia-funebre.fr';
const API = (NATIF ? SITE : '') + '/api/pro/famille';
const plugin = (nom) => { try { return NATIF && CAP.registerPlugin ? CAP.registerPlugin(nom) : null; } catch { return null; } };
const Haptique = plugin('Haptics');
const Appli = plugin('App');
const Reglages = plugin('Preferences');
const Reseau = plugin('Network');
const Ecran = plugin('SplashScreen');
const vibrer = (style = 'LIGHT') => { try { Haptique && Haptique.impact({ style }); } catch { /* sans retour haptique */ } };
const reussite = () => { try { Haptique && Haptique.notification({ type: 'SUCCESS' }); } catch { /* idem */ } };

/* ───────────── état ───────────── */
const CLE = 'mf-questionnaire-v1';
const P = parcours(false);
/* serveur : dernières réponses lues au serveur. avant : pour chaque champ touché,
   ce que la personne y voyait, et ce qui est déjà parti sans confirmation : le
   serveur n'écrase pas une réponse qu'elle n'a pas vue. choix : champs où une
   autre réponse est arrivée ; rien ne part avant qu'elle choisisse. */
/* touches : « section.cle » → numéro de la frappe ; seuls ces champs partent au
   serveur, qui les pose un à un. Un champ non touché n'est jamais renvoyé :
   deux appareils, ou le conseiller, ne s'écrasent pas. */
const E = { code: null, session: null, donnees: {}, touches: {}, version: 0, pos: 0, sale: false, maj: 0, termine: false, aTerminer: false, demo: false, perdu: false, nonParties: [], serveur: null, avant: {}, choix: {} };
let vue = 'accueil';
let retourRecap = false;
let erreurAccueil = '';
let etatEnvoi = 'ok';
let envoiEnCours = null;
let minuterieEnvoi = 0;
let minuterieLocal = 0;
let dernierPointeur = 0;
let gen = 0;            // monte quand l'appareil change de dossier ou s'efface : les réponses en route sont ignorées
let envois = 0;         // envois réussis : une lecture partie avant le dernier envoi est périmée
let terminerEnCours = null;
let bloque = false;     // le serveur a refusé une réponse : plus d'envoi avant une nouvelle modification
let refuses = null;     // champs refusés (appli d'une autre version), et la version du serveur
let attente409 = 1500;  // délai croissant quand une autre sauvegarde passe devant
let ouvertureSilencieuse = null;
let pret = false;
let lienEnAttente = null;

/* Champ par clé, et champs qui dépendent d'un autre (condition « si »). */
const CHAMP = {};
const DEPENDANTS = {};
for (const s of SECTIONS) for (const e of s.ecrans) if (!e.conseiller) for (const c of e.champs) {
  CHAMP[s.id + '.' + c.cle] = c;
  if (c.si) { const k = s.id + '.' + c.si.split('!=')[0]; (DEPENDANTS[k] = DEPENDANTS[k] || []).push(s.id + '.' + c.cle); }
}

/* Web : un seul onglet écrit à la fois (le dernier ouvert). Un vieil onglet qui
   se réveille n'efface ni ne renvoie rien. */
const JETON = 'mf-questionnaire-onglet';
const MOI = Math.random().toString(36).slice(2);
const actif = () => { if (NATIF) return true; try { const j = localStorage.getItem(JETON); return !j || j === MOI; } catch { return true; } };
const prendreLaMain = () => { if (!NATIF) try { localStorage.setItem(JETON, MOI); } catch { /* stockage bloqué */ } };
function verifierOnglet() {
  if (actif()) return true;
  clearTimeout(minuterieEnvoi); clearTimeout(minuterieLocal);
  if (pret && vue !== 'ailleurs') aller('ailleurs', { transition: false });
  return false;
}
if (!NATIF) {
  addEventListener('storage', (e) => { if (e.key === JETON) verifierOnglet(); });
  addEventListener('pageshow', (e) => { if (e.persisted) verifierOnglet(); }); // page rendue par « retour »
}

const stock = {
  async lire() {
    try {
      const v = Reglages ? (await Reglages.get({ key: CLE })).value : localStorage.getItem(CLE);
      return v ? JSON.parse(v) : null;
    } catch { return null; }
  },
  async ecrire() {
    if (!actif()) return; // un autre onglet a pris la suite
    const { code, session, donnees, touches, version, pos, sale, maj, termine, aTerminer, demo, perdu, nonParties, serveur, avant, choix } = E;
    const v = JSON.stringify({ code, session, donnees, touches, version, pos, sale, maj, termine, aTerminer, demo, perdu, nonParties, serveur, avant, choix });
    try { if (Reglages) await Reglages.set({ key: CLE, value: v }); else localStorage.setItem(CLE, v); } catch { /* stockage plein ou bloqué */ }
  },
  async effacer() {
    try { if (Reglages) await Reglages.remove({ key: CLE }); else localStorage.removeItem(CLE); } catch { /* rien */ }
  }
};
const sauverBientot = () => { clearTimeout(minuterieLocal); minuterieLocal = setTimeout(() => stock.ecrire(), 250); };

/* ───────────── outils DOM ───────────── */
function h(tag, attrs, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v; // réservé aux icônes écrites ici
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const e of enfants.flat()) if (e != null && e !== false) el.append(e.nodeType ? e : document.createTextNode(String(e)));
  return el;
}
const ICONES = {
  retour: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  suite: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  ok: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  nuage: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 9.5 4.25 4.25 0 0 0 7 18z"/><path d="M4 4l16 16"/></svg>',
  crayon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>',
  coeur: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>',
  cadenas: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>',
  horloge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
};
const icone = (n) => h('span', { html: ICONES[n], class: 'ic' }).firstChild;
const annoncer = (t) => { const a = document.getElementById('annonce'); a.textContent = ''; setTimeout(() => { a.textContent = t; }, 30); };
const A = (t) => accorder(t, E.donnees);
const aujourdhui = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const vide = (v) => v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '');
const repondu = (c, v) => (c.type === 'case' ? v === true : !vide(v));

/* ───────────── code ───────────── */
const ALPHABET = /^[0-9A-HJKMNP-TV-Z]{10}$/;
function normaliserCode(brut) {
  const s = String(brut || '').toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return ALPHABET.test(s) ? s : null;
}
const afficherCode = (c) => c.slice(0, 5) + '-' + c.slice(5);
function codeDepuisAdresse(url) {
  try {
    const u = new URL(url, location.href);
    if (u.searchParams.get('demo') === '1') return 'DEMO';
    const m = u.pathname.match(/\/q\/([0-9A-Za-z-]{10,11})\/?$/) || [null, u.searchParams.get('code') || u.hash.replace(/^#/, '')];
    return normaliserCode(m[1]);
  } catch { return null; }
}

/* ───────────── serveur ───────────── */
async function api(corps, { keepalive = false } = {}) {
  if (corps.code === 'DEMO') return demo(corps);
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(API, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps),
      credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', keepalive, signal: ctrl.signal
    });
    return { status: r.status, json: await r.json().catch(() => ({})) };
  } catch { return { status: 0, json: {} }; } finally { clearTimeout(t); }
}

/* Ce que la famille envoie : les champs touchés, textes nettoyés. Un champ
   touché mais vide, ou caché par sa condition, est retiré au serveur. */
function aEnvoyer() {
  const touches = Object.keys(E.touches).filter((t) => CHAMP[t] && !E.choix[t]);
  const donnees = {};
  for (const t of touches) {
    const [sid, k] = t.split('.');
    const sec = E.donnees[sid] || {};
    if (!visible(CHAMP[t], sec)) continue;
    const v = typeof sec[k] === 'string' ? sec[k].trim() : sec[k];
    if (vide(v)) continue;
    (donnees[sid] = donnees[sid] || {})[k] = v;
  }
  return { donnees, touches };
}

/* Même réponse, aux espaces près. Case décochée = jamais cochée ; « Non » à une question est une réponse. */
const net = (v, t) => (vide(v) || (v === false && t && CHAMP[t] && CHAMP[t].type === 'case') ? '' : JSON.stringify(typeof v === 'string' ? v.trim() : v));
const copie = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const lireChamp = (source, t) => { const [sid, k] = t.split('.'); return ((source || {})[sid] || {})[k]; };
/* Reste à envoyer : les champs touchés, sauf ceux qui attendent un choix. */
const majSale = () => { E.sale = Object.keys(E.touches).some((t) => !E.choix[t]); };
/* Le serveur a parlé : ses réponses font foi, et un choix devenu inutile disparaît. */
function noterServeur(serveur) {
  E.serveur = copie(serveur || {});
  for (const t of Object.keys(E.choix)) {
    const recue = lireChamp(serveur, t);
    if (E.touches[t] == null || net(recue, t) === net(lireChamp(E.donnees, t), t)) { delete E.choix[t]; delete E.touches[t]; delete E.avant[t]; }
    else E.choix[t] = { recue: copie(recue) };
  }
  majSale();
}

/* Prend ce que le serveur sait (réponses d'un autre appareil, corrections du
   conseiller), sur place, sans jamais toucher un champ en cours d'envoi ici. */
function adopter(serveur) {
  let change = false;
  for (const s of SECTIONS) {
    const src = serveur && serveur[s.id] && typeof serveur[s.id] === 'object' ? serveur[s.id] : {};
    const sec = (E.donnees[s.id] = E.donnees[s.id] || {});
    for (const k of new Set([...Object.keys(sec), ...Object.keys(src)])) {
      if (E.touches[s.id + '.' + k] != null) continue;
      if (src[k] === undefined && vide(sec[k])) { delete sec[k]; continue; }
      if (JSON.stringify(sec[k]) === JSON.stringify(src[k])) continue;
      if (typeof sec[k] === 'string' && sec[k].trim() === src[k]) continue; // « Marie␠ » envoyé « Marie »
      if (src[k] === undefined) delete sec[k]; else sec[k] = src[k];
      change = true;
    }
  }
  return change;
}

/* Une réponse écrite ici que l'agence n'aura pas (dossier déjà commandé, ou
   valeur refusée) n'est jamais effacée en silence : elle est mise de côté et
   montrée, pour que la famille la dise à son conseiller. */
function mettreDeCote(cles) {
  for (const t of cles) {
    if (!CHAMP[t]) continue;
    const [sid, k] = t.split('.');
    const sec = E.donnees[sid] || {};
    E.nonParties = E.nonParties.filter((x) => x.t !== t);
    // Une réponse retirée (texte effacé, accord décoché) compte autant qu'une réponse écrite.
    const vue0 = (E.avant[t] || [])[0];
    if (visible(CHAMP[t], sec) && (repondu(CHAMP[t], sec[k]) || net(vue0, t))) E.nonParties.push({ t, v: sec[k] === undefined ? null : sec[k] });
    delete E.touches[t]; delete E.avant[t]; delete E.choix[t];
  }
  majSale();
}
/* L'agence l'a finalement (réponse du serveur perdue en route, ou saisie par le conseiller). */
function trierNonParties(serveur) {
  E.nonParties = E.nonParties.filter(({ t, v }) => net(lireChamp(serveur, t), t) !== net(v, t));
}
const direReponse = (t, v) => (CHAMP[t].type === 'case' ? (v === true ? 'Oui' : 'Non') : lisible(CHAMP[t], v, E.donnees) || 'Réponse retirée');
const texteNonParties = () => E.nonParties.map(({ t, v }) => A(CHAMP[t].lab || CHAMP[t].cle) + ' : ' + direReponse(t, v));

/* Nouvel affichage sans interrompre : jamais pendant une frappe, ni le focus ni le défilement ne bougent. */
function rafraichirDoux() {
  if (!['bienvenue', 'parcours', 'recap', 'lecture', 'merci'].includes(vue)) return;
  const actif = document.activeElement; // (le focus, pas l'onglet)
  if (actif && app.contains(actif) && actif.matches('input, textarea')) { majChamps(); return; }
  const y = window.scrollY;
  // Le focus (titre, puce, bouton) reste à sa place : VoiceOver et TalkBack ne la perdent pas.
  const sel = 'h1, button, a[href], input, textarea, [tabindex]';
  const i = actif && app.contains(actif) ? [...app.querySelectorAll(sel)].indexOf(actif) : -1;
  rendre({ doux: true });
  window.scrollTo(0, y);
  if (i >= 0) {
    const cible = app.querySelectorAll(sel)[i];
    if (cible && cible.tagName === actif.tagName) cible.focus({ preventScroll: true });
  }
}

/* Pendant une frappe : chaque champ à l'écran est mis à jour sur place. Ce qui est
   affiché est toujours la réponse connue, jamais un champ vide qu'un proche a rempli. */
function majChamps() {
  for (const el of app.querySelectorAll('[data-champ]')) {
    const t = el.dataset.champ;
    const change = el.maj ? el.maj() : false;
    if (change && el.contains(document.activeElement)) annoncer('Cette réponse vient d’être changée par votre conseiller ou un proche.');
    noterChamp(el, t);
  }
}

function planifierEnvoi(ms = 4000) {
  clearTimeout(minuterieEnvoi);
  minuterieEnvoi = setTimeout(() => { envoyer(); }, ms);
}

async function envoyer({ keepalive = false } = {}) {
  if (!verifierOnglet()) return false;
  if (!E.code || !E.sale || E.perdu || bloque || !E.session || !E.session.modifiable) return !E.sale;
  if (envoiEnCours) return envoiEnCours;
  const g = gen;
  envoiEnCours = (async () => {
    montrerEtat('encours');
    const pris = { ...E.touches };
    const { donnees, touches } = aEnvoyer();
    const avant = {};
    for (const t of touches) if (E.avant[t]) {
      avant[t] = [...E.avant[t]];
      const v = lireChamp(donnees, t);
      if (!E.avant[t].some((x) => net(x, t) === net(v, t))) E.avant[t] = [E.avant[t][0], ...E.avant[t].slice(1).slice(-9), v === undefined ? null : copie(v)];
    }
    stock.ecrire(); // la page peut se fermer avant la réponse : on saura que c'est parti
    const r = await api({ action: 'enregistrer', code: E.code, donnees, touches, avant }, { keepalive });
    if (g !== gen) return false;
    if (r.status === 200) {
      envois++;
      attente409 = 1500;
      E.version = r.json.version || E.version;
      // Un champ refusé reste « touché » ici : sa valeur n'est pas remplacée sans le dire.
      const refus = Array.isArray(r.json.refuses) ? r.json.refuses.filter((k) => pris[k] != null) : [];
      const differes = Array.isArray(r.json.differes) ? r.json.differes.filter((k) => pris[k] != null && CHAMP[k]) : [];
      for (const [k, n] of Object.entries(pris)) {
        if (refus.includes(k) || E.choix[k]) continue;
        if (differes.includes(k)) { E.choix[k] = { recue: null }; continue; } // rempli par noterServeur
        if (E.touches[k] === n) { delete E.touches[k]; delete E.avant[k]; }
        else if (r.json.donnees && E.avant[k]) { const v = lireChamp(r.json.donnees, k); E.avant[k] = [v === undefined ? null : v]; }
      }
      const nouveauChoix = differes.length > 0;
      if (r.json.donnees) noterServeur(r.json.donnees); else majSale();
      E.nonParties = E.nonParties.filter((x) => pris[x.t] == null || refus.includes(x.t));
      const change = !!r.json.donnees && adopter(r.json.donnees);
      if (!refus.length) refuses = null;
      if (change || nouveauChoix) rafraichirDoux();
      if (nouveauChoix) annoncer('Votre conseiller ou un proche a répondu autrement à une question : à vous de choisir.');
      await stock.ecrire();
      if (refus.length) {
        refuses = { champs: refus, serveur: r.json.donnees || null };
        bloque = true;
        montrerEtat('refus');
        montrerRefus();
        return false;
      }
      montrerEtat(E.sale ? 'local' : 'ok');
      if (E.sale) planifierEnvoi(1500);
      else if (E.aTerminer && !terminerEnCours) terminer(true);
      return !E.sale;
    }
    if (r.status === 404) { lienPerdu(); return false; }
    if (r.status === 409 && r.json.code === 'NON_MODIFIABLE') { await figer(); return false; }
    if (r.status === 400 || r.status === 413) {
      // Même envoi, même refus : on attend une nouvelle modification (pas de message chaque minute).
      bloque = true;
      refuses = { champs: [], serveur: null };
      montrerEtat('refus');
      montrerRefus();
      return false;
    }
    montrerEtat('local');
    if (r.status === 409) { planifierEnvoi(attente409); attente409 = Math.min(attente409 * 2, 60000); }
    else planifierEnvoi(r.status === 429 ? 60000 : 15000);
    return false;
  })();
  try { return await envoiEnCours; } finally { envoiEnCours = null; }
}

/* Le refus se lit là où on est : sous le champ concerné, ou dans le récapitulatif. */
function montrerRefus() {
  if (!refuses) return;
  if (vue === 'recap') { rafraichirDoux(); return; }
  let vu = false;
  for (const t of refuses.champs) {
    const el = app.querySelector('[data-champ="' + t + '"]');
    if (!el || el.querySelector('.refus')) { vu = vu || !!el; continue; }
    el.append(h('p', { class: 'erreur refus', role: 'alert' }, 'Cette réponse n’a pas pu être enregistrée. Vous pouvez la modifier, ou la dire à votre conseiller.'));
    vu = true;
  }
  if (!vu) annoncer('Une réponse n’a pas pu être enregistrée. Le récapitulatif vous montre laquelle.');
}

/* Deux réponses pour une même question : la personne choisit, sous le champ, au
   récapitulatif ou après la transmission. */
function trancher(t, laMienne) {
  const c = E.choix[t];
  if (!c) return;
  delete E.choix[t];
  if (laMienne) {
    E.avant[t] = [c.recue === undefined ? null : c.recue];
    modifie(t);
    planifierEnvoi(600);
  } else {
    const [sid, k] = t.split('.');
    const sec = (E.donnees[sid] = E.donnees[sid] || {});
    if (vide(c.recue)) delete sec[k]; else sec[k] = copie(c.recue);
    delete E.touches[t]; delete E.avant[t];
    majSale();
    montrerEtat('ok');
  }
  stock.ecrire();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  rafraichirDoux();
  annoncer(laMienne ? 'Votre réponse est gardée.' : 'L’autre réponse est gardée.');
}
const boutonsChoix = (t) => h('div', { class: 'choix-b' },
  h('button', { type: 'button', class: 'btn', onclick: () => trancher(t, true) }, 'Garder ma réponse'),
  h('button', { type: 'button', class: 'btn', onclick: () => trancher(t, false) }, 'Prendre l’autre'));
/* Notes sous un champ : réponse refusée, ou réponse à choisir. */
function noterChamp(el, t) {
  const ancien = el.querySelector(':scope > .choix');
  const recue = E.choix[t] ? direReponse(t, E.choix[t].recue) : null;
  if (ancien && ancien.dataset.recue === recue) return;
  if (ancien) ancien.remove();
  if (recue == null) return;
  el.append(h('div', { class: 'choix', 'data-recue': recue, role: 'group', 'aria-label': 'Deux réponses pour cette question' },
    h('p', {}, 'Votre conseiller ou un proche a répondu : ', h('b', {}, '« ' + recue + ' »')), boutonsChoix(t)));
}

function modifie(...cles) {
  bloque = false;
  if (refuses) {
    // Une autre réponse change : le champ refusé garde son signalement.
    refuses.champs = refuses.champs.filter((t) => !cles.includes(t));
    for (const c of cles) { const p = app.querySelector('[data-champ="' + c + '"] .refus'); if (p) p.remove(); }
  }
  E.maj++;
  for (const c of cles) for (const t of [c, ...(DEPENDANTS[c] || [])]) {
    if (E.touches[t] == null && E.serveur) { const v = lireChamp(E.serveur, t); E.avant[t] = [v === undefined ? null : copie(v)]; }
    E.touches[t] = E.maj;
  }
  majSale();
  sauverBientot();
  montrerEtat('local-attente');
  planifierEnvoi();
  majBoutonPrincipal();
}

/* Envoi ou transmission restés en attente : au retour du réseau, dans l'appli, toutes les 30 s. */
function relancer() {
  if (!verifierOnglet()) return;
  if (E.perdu || !E.code || !E.session || !E.session.modifiable) return;
  if (E.sale) { if (!bloque) envoyer(); }
  else if (E.aTerminer) terminer(true);
}

/* L'agence a commandé : plus d'écriture ici. On montre ce qu'elle a reçu,
   et à part les réponses d'ici qui n'ont pas pu partir ; rien ne se relance. */
async function figer() {
  clearTimeout(minuterieEnvoi);
  E.session.modifiable = false;
  E.aTerminer = false;
  mettreDeCote(Object.keys(E.touches));
  bloque = false;
  refuses = null;
  montrerEtat('rien');
  await stock.ecrire();
  await ouvrir(E.code, { silencieux: true }); // ce que l'agence a vraiment reçu
  if (vue !== 'lecture' && !E.perdu) aller('lecture');
}

async function ouvrir(code, { silencieux = false } = {}) {
  if (!silencieux) return lire(code, false);
  if (!ouvertureSilencieuse) ouvertureSilencieuse = lire(code, true).finally(() => { ouvertureSilencieuse = null; });
  return ouvertureSilencieuse;
}

async function lire(code, silencieux) {
  const g = gen, n = envois;
  const r = await api({ action: 'ouvrir', code });
  if (g !== gen) return false; // appareil effacé ou autre dossier entre-temps
  if (r.status === 200) {
    const j = r.json;
    const memeDossier = !!E.session && E.session.reference === j.reference;
    const serveur = j.donnees && typeof j.donnees === 'object' ? j.donnees : {};
    let change = false;
    if (!memeDossier) {
      if (E.session && E.sale && !E.perdu && !E.demo && !confirm('Des réponses d’un autre questionnaire n’ont pas encore été envoyées depuis cet appareil. Les abandonner pour ouvrir celui-ci ?')) {
        erreurAccueil = '';
        aller('accueil');
        return false;
      }
      gen++;
      bloque = false; refuses = null; attente409 = 1500;
      Object.assign(E, { donnees: serveur, serveur: copie(serveur), avant: {}, choix: {}, touches: {}, sale: false, pos: 0, aTerminer: false, nonParties: [], version: j.version || 0 });
    } else if (n === envois) {
      // Lue après le dernier envoi réussi : elle peut porter ce qu'un autre a écrit.
      if (!j.modifiable && Object.keys(E.touches).length) { mettreDeCote(Object.keys(E.touches)); E.aTerminer = false; change = true; }
      change = adopter(serveur) || change;
      const choixAvant = JSON.stringify(E.choix);
      noterServeur(serveur);
      change = change || JSON.stringify(E.choix) !== choixAvant;
      const avant = E.nonParties.length;
      trierNonParties(serveur);
      change = change || E.nonParties.length !== avant;
      E.version = Math.max(E.version || 0, j.version || 0);
    }
    E.code = code;
    E.perdu = false;
    E.demo = code === 'DEMO';
    E.termine = !!j.termine_le;
    const ag = j.agence || {};
    E.session = { agence: { nom: ag.nom || '', telephone: ag.telephone || '', email: ag.email || '', logo: ag.logo || null }, reference: j.reference || '', prenom: j.prenom || '', modifiable: !!j.modifiable, expire_le: j.expire_le || null };
    await stock.ecrire();
    if (E.sale) envoyer();
    if (!silencieux || vue === 'accueil' || vue === 'perdu') aller(!E.session.modifiable ? 'lecture' : E.aTerminer ? 'attente' : E.termine ? 'merci' : 'bienvenue');
    else if (!E.session.modifiable && vue !== 'lecture') aller('lecture');
    else if (change) rafraichirDoux(); // réponses changées ailleurs entre-temps
    return true;
  }
  if (silencieux) {
    if (r.status === 404) lienPerdu();
    return false;
  }
  erreurAccueil = r.status === 0
    ? 'Pas de connexion pour le moment. Vérifiez le réseau, puis réessayez.'
    : (r.json && r.json.message) || 'Ce code n’est pas reconnu. Vérifiez-le auprès de votre conseiller.';
  aller('accueil');
  return false;
}

/* Lien révoqué ou expiré : plus aucun envoi avec ce code, réponses gardées ici. */
function lienPerdu() {
  E.perdu = true;
  clearTimeout(minuterieEnvoi);
  stock.ecrire();
  if (vue !== 'accueil') aller('perdu');
}

async function terminer(silencieux = false) {
  if (terminerEnCours) return terminerEnCours;
  terminerEnCours = transmettre(silencieux);
  try { return await terminerEnCours; } finally { terminerEnCours = null; }
}

async function transmettre(silencieux) {
  if (bloque) {
    if (silencieux) return;
    if (!refuses || !refuses.champs.length) { aller('recap'); return; } // trop long : le récapitulatif le dit
    // Choix explicite de transmettre : le conseiller garde la réponse qu'il a,
    // celle d'ici est mise de côté et montrée.
    const { champs, serveur } = refuses;
    mettreDeCote(champs);
    if (serveur) adopter(serveur);
    bloque = false;
    refuses = null;
    montrerEtat('rien'); // le refus est dit par l'encadré, plus par l'en-tête
  }
  if (!silencieux) { const b = document.querySelector('[data-transmettre]'); if (b) { b.disabled = true; b.textContent = 'Transmission…'; } }
  E.aTerminer = true;
  await stock.ecrire();
  const envoye = await envoyer();
  if (E.perdu || !E.session || !E.session.modifiable) return; // lien révoqué, ou déjà commandé : l'écran l'a dit
  if (bloque) {
    // Refus découvert à l'instant : on le montre, ce n'est pas une coupure de réseau.
    E.aTerminer = false;
    await stock.ecrire();
    if (!silencieux || vue === 'attente') aller('recap');
    return;
  }
  if (!envoye && E.sale) {
    if (!silencieux) {
      annoncer('Pas de connexion : vos réponses partiront dès le retour du réseau.');
      aller('attente');
    }
    return;
  }
  const g = gen;
  const r = await api({ action: 'terminer', code: E.code });
  if (g !== gen) return;
  if (r.status === 200) {
    E.termine = true;
    E.aTerminer = false;
    await stock.ecrire();
    reussite();
    if (!silencieux || vue === 'attente' || vue === 'recap') aller('merci');
    else annoncer('Vos réponses ont été transmises à votre conseiller.');
  } else if (r.status === 404) { E.aTerminer = false; lienPerdu(); }
  else if (r.status === 409 && r.json.code === 'NON_MODIFIABLE') await figer();
  else if (!silencieux) aller('attente');
}

/* ───────────── démonstration (?demo=1 ou code « DEMO ») ───────────── */
const DEMO = { donnees: { defunt: { prenom: 'Jeanne', genre: 'elle' } }, version: 1, termine: null };
function demo(c) {
  const ok = (json) => Promise.resolve({ status: 200, json: Object.assign({ ok: true }, json) });
  if (c.action === 'ouvrir') {
    return ok({
      agence: { nom: 'Pompes funèbres de démonstration', telephone: '01 23 45 67 89', email: '' },
      reference: 'DEMO-0001', prenom: 'Jeanne', donnees: JSON.parse(JSON.stringify(DEMO.donnees)), version: DEMO.version,
      modifiable: true, termine_le: DEMO.termine, manquants: [], expire_le: null
    });
  }
  if (c.action === 'enregistrer') {
    // Comme le serveur : chaque champ touché est posé, ou retiré s'il manque.
    for (const t of c.touches || []) {
      const [sid, k] = t.split('.');
      const sec = (DEMO.donnees[sid] = DEMO.donnees[sid] || {});
      const v = c.donnees[sid] && c.donnees[sid][k];
      if (v === undefined) delete sec[k]; else sec[k] = JSON.parse(JSON.stringify(v));
    }
    DEMO.version++;
    return ok({ version: DEMO.version, manquants: [], donnees: JSON.parse(JSON.stringify(DEMO.donnees)) });
  }
  DEMO.termine = DEMO.termine || new Date().toISOString();
  return ok({ termine_le: DEMO.termine, manquants: [] });
}

/* ───────────── rendu ───────────── */
const app = document.getElementById('app');

function aller(v, { pos, transition = true } = {}) {
  if (pos != null) E.pos = pos;
  vue = v;
  sauverBientot();
  const faire = () => { rendre(); };
  const reduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (transition && !reduit && document.startViewTransition && app.childElementCount) {
    // Une transition interrompue (deux écrans enchaînés) change d'écran quand même : rien à signaler.
    const t = document.startViewTransition(faire);
    t.ready.catch(() => {});
    t.finished.catch(() => {});
    t.updateCallbackDone.catch((e) => { setTimeout(() => { throw e; }); }); // une vraie erreur de rendu reste visible
  } else faire();
}

function rendre({ doux = false } = {}) {
  if (!doux) document.body.classList.remove('clavier');
  app.replaceChildren();
  const ecrans = { accueil: vAccueil, bienvenue: vBienvenue, parcours: vParcours, recap: vRecap, merci: vMerci, lecture: vLecture, perdu: vPerdu, attente: vAttente, confidentialite: vConfidentialite, ailleurs: vAilleurs };
  (ecrans[vue] || vAccueil)();
  epingles();
  if (doux) return;
  window.scrollTo(0, 0);
  const titre = app.querySelector('h1');
  if (titre) {
    titre.setAttribute('tabindex', '-1');
    // Déjà dans un champ (téléphone lent, geste rapide) : le titre ne reprend pas le focus, la frappe serait perdue.
    requestAnimationFrame(() => {
      const a = document.activeElement; // Safari donne le focus à <main> quand on touche un bouton : ce n'est pas un champ
      if (!(a && app.contains(a) && a.matches('input, textarea'))) titre.focus({ preventScroll: true });
    });
  }
}

function tete() {
  const ag = (E.session && E.session.agence && E.session.agence.nom) || 'Melodia Funèbre';
  const pour = E.session && (E.donnees.defunt && E.donnees.defunt.prenom || E.session.prenom);
  return h('header', { class: 'tete' },
    h('img', { class: 'mono', src: 'assets/monogramme.webp', alt: '', width: 36, height: 36 }),
    h('div', { class: 'tete-t' }, h('b', {}, ag), h('span', {}, pour ? 'Pour ' + pour : 'Questionnaire de la famille', E.demo ? h('em', { class: 'demo' }, ' · Démonstration') : null)),
    h('div', { class: 'etat', id: 'etat', role: 'status' })
  );
}

/* L'état n'est réécrit que s'il change : un lecteur d'écran ne l'entend pas à chaque frappe. */
function montrerEtat(e) {
  if (e !== 'local-attente') etatEnvoi = e;
  const el = document.getElementById('etat');
  if (!el) return;
  const cle = e === 'local-attente' ? (E.sale ? 'encours' : 'choix') : e === 'ok' && E.sale ? 'rien' : e === 'ok' && Object.keys(E.choix).length ? 'choix' : e;
  if (el.dataset.e === cle) return;
  el.dataset.e = cle;
  el.className = 'etat';
  el.replaceChildren();
  if (cle === 'encours') { el.append(h('span', { class: 'pt' }), h('span', { 'aria-hidden': 'true' }, 'Enregistrement')); return; }
  if (cle === 'local') { el.append(icone('nuage'), 'Gardé sur cet appareil'); return; }
  if (cle === 'choix') { el.append(icone('info'), 'Une réponse à choisir'); return; }
  if (cle === 'refus') { el.append(icone('info'), 'Non enregistré'); return; }
  if (cle === 'ok') { el.classList.add('ok'); el.append(icone('ok'), 'Enregistré'); }
}

function barre(...enfants) {
  return h('nav', { class: 'barre', 'aria-label': 'Navigation' }, h('div', { class: 'barre-in' }, ...enfants));
}

function boutonRetour(action) {
  return h('button', { class: 'icone-btn', type: 'button', 'aria-label': 'Question précédente', onclick: action, html: ICONES.retour });
}

/* ── accueil : saisie du code ── */
function vAccueil() {
  const champ = h('input', {
    class: 'code-champ', id: 'code', type: 'text', inputmode: 'text', autocomplete: 'one-time-code', autocapitalize: 'characters',
    autocorrect: 'off', spellcheck: 'false', maxlength: 11, placeholder: 'XXXXX-XXXXX', 'aria-describedby': 'code-aide code-err', enterkeyhint: 'go',
    oninput: (e) => {
      const s = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 10);
      e.target.value = s.length > 5 ? s.slice(0, 5) + '-' + s.slice(5) : s;
      bouton.disabled = !(normaliserCode(s) || s === 'DEMO');
    }
  });
  const bouton = h('button', { class: 'btn or grand plein', type: 'submit', disabled: true }, 'Commencer');
  const form = h('form', {
    novalidate: true,
    onsubmit: async (e) => {
      e.preventDefault();
      const brut = champ.value.replace(/-/g, '');
      const code = brut === 'DEMO' ? 'DEMO' : normaliserCode(brut);
      if (!code) return;
      bouton.disabled = true; bouton.textContent = 'Ouverture…';
      erreurAccueil = '';
      if (E.code && E.code !== code && E.sale && !E.perdu) await envoyer();
      await ouvrir(code);
      bouton.disabled = false; bouton.textContent = 'Commencer';
    }
  },
  h('label', { class: 'vh', for: 'code' }, 'Votre code'),
  champ,
  h('p', { class: 'erreur', id: 'code-err', role: 'alert' }, erreurAccueil),
  bouton);

  app.append(h('section', { class: 'accueil' },
    h('div', { class: 'aube', 'aria-hidden': 'true' }),
    h('div', { class: 'accueil-c entre' },
      h('img', { class: 'lockup', src: 'assets/lockup.webp', alt: 'Melodia Funèbre', width: 150, height: 155 }),
      h('h1', {}, 'Une vie, une ', h('em', {}, 'chanson')),
      h('div', { class: 'filet', 'aria-hidden': 'true' }, h('i')),
      h('p', { class: 'chapo' }, 'Quelques souvenirs, à votre rythme, pour composer une chanson à l’image de la personne que vous avez aimée.'),
      form,
      h('p', { class: 'note', id: 'code-aide' }, 'Le code figure dans le message ou sur la carte remis par votre conseiller funéraire.'),
      h('p', { class: 'pied' }, h('button', { class: 'lien discret', type: 'button', onclick: () => aller('confidentialite') }, 'Confidentialité'))
    )
  ));
  if (!erreurAccueil && !NATIF) setTimeout(() => champ.focus(), 400);
}

/* ── bienvenue : ce qui sera demandé ── */
function etatSection(s) {
  const d = E.donnees[s.id] || {};
  const m = manquants(E.donnees).filter((k) => k.startsWith(s.id + '.'));
  const rempli = Object.values(d).some((v) => !vide(v) && v !== false);
  return rempli && !m.length ? 'fait' : rempli ? 'entame' : 'vide';
}

function vBienvenue() {
  const ag = E.session.agence.nom || 'Votre conseiller';
  const prenom = (E.donnees.defunt && E.donnees.defunt.prenom) || E.session.prenom;
  const entame = SECTIONS.some((s) => etatSection(s) !== 'vide') || E.pos > 0;
  const logo = E.session.agence.logo && /^https:\/\//.test(E.session.agence.logo)
    ? h('img', { class: 'logo-agence', src: E.session.agence.logo, alt: ag, onerror: (e) => e.target.remove() }) : null;
  const debutSection = (s) => P.findIndex((e) => e.type === 'section' && e.section === s);
  const tel = E.session.agence.telephone;
  app.append(tete(), h('div', { class: 'bandeau', 'aria-hidden': 'true' }), h('div', { class: 'page bienvenue entre' },
    logo,
    h('p', { class: 'surtitre' }, ag + ' vous accompagne'),
    h('h1', {}, prenom ? h('span', {}, 'Une chanson pour ', h('em', {}, prenom)) : h('span', {}, 'Une vie, une ', h('em', {}, 'chanson'))),
    h('p', { class: 'q-aide' }, 'Racontez-nous qui ' + (prenom || 'cette personne') + ' était : ses mots, ses goûts, ce qui vous fait encore sourire. Nous en ferons une chanson, écrite et composée pour la cérémonie.'),
    h('ul', { class: 'promesses' },
      h('li', {}, icone('horloge'), 'Une dizaine de minutes, une question à la fois.'),
      h('li', {}, icone('coeur'), 'Répondez à ce que vous savez : vous pouvez passer une question.'),
      h('li', {}, icone('cadenas'), 'Tout s’enregistre au fur et à mesure. Vous pouvez vous arrêter et reprendre plus tard.')
    ),
    h('ol', { class: 'etapes', 'aria-label': 'Les six sections' },
      SECTIONS.map((s) => {
        const e = etatSection(s);
        return h('li', { class: e === 'fait' ? 'fait' : '' }, h('button', { type: 'button', class: 'etape', onclick: () => { vibrer(); aller('parcours', { pos: debutSection(s) }); } },
          h('span', { class: 'n', 'aria-hidden': 'true' }, e === 'fait' ? icone('ok') : String(s.n)),
          h('span', { class: 'etape-t' }, h('b', {}, s.titre), h('small', {}, e === 'fait' ? 'Complète' : e === 'entame' ? 'Commencée' : A(s.sous).split('.')[0] + '.')),
          icone('suite')));
      })
    ),
    tel ? h('p', { class: 'note' }, 'Une question ? ', h('a', { href: 'tel:' + tel.replace(/[^\d+]/g, '') }, 'Appelez ' + ag)) : null
  ), barre(
    entame ? h('button', { class: 'lien', type: 'button', onclick: () => aller('recap') }, 'Récapitulatif') : null,
    h('button', { class: 'btn or', type: 'button', onclick: () => { vibrer(); aller('parcours'); } }, entame ? 'Reprendre' : 'Commencer', icone('suite'))
  ));
  montrerEtat(etatEnvoi);
}

/* ── une question par écran ── */
function filSection(s) {
  return h('div', { class: 'fil' },
    h('ol', { 'aria-hidden': 'true' }, SECTIONS.map((x) => h('li', { class: x.n < s.n ? 'fait' : x.n === s.n ? 'ici' : '' }))),
    h('p', {}, 'Section ' + s.n + ' sur ' + SECTIONS.length + ' · ' + s.titre)
  );
}

function ecranRempli(etape) {
  const d = E.donnees[etape.section.id] || {};
  return etape.ecran.champs.some((c) => visible(c, d) && repondu(c, d[c.cle]));
}

function majBoutonPrincipal() {
  const b = document.querySelector('[data-principal]');
  const etape = P[E.pos];
  if (!b || !etape || etape.type !== 'question') return;
  const rempli = ecranRempli(etape);
  const requis = etape.ecran.champs.some((c) => c.req);
  b.firstChild.textContent = retourRecap ? 'Valider' : rempli ? 'Continuer' : requis ? 'Passer pour l’instant' : 'Passer';
  b.classList.toggle('or', rempli || retourRecap);
}

function avancer() {
  vibrer();
  if (E.sale) planifierEnvoi(600);
  if (retourRecap) { retourRecap = false; aller('recap'); return; }
  if (E.pos >= P.length - 1) { aller('recap'); return; }
  aller('parcours', { pos: E.pos + 1 });
}
function reculer() {
  if (retourRecap) { retourRecap = false; aller('recap'); return; }
  if (E.pos <= 0) { aller('bienvenue'); return; }
  aller('parcours', { pos: E.pos - 1 });
}

function vParcours() {
  const etape = P[Math.min(E.pos, P.length - 1)];
  const s = etape.section;
  if (etape.type === 'section') {
    app.append(tete(), h('div', { class: 'page centre ouverture entre' },
      h('div', { class: 'num', 'aria-hidden': 'true' }, String(s.n)),
      h('p', { class: 'surtitre' }, 'Section ' + s.n + ' sur ' + SECTIONS.length),
      h('h1', {}, A(s.titre)),
      h('p', { class: 'sous' }, A(s.sous))
    ), barre(
      boutonRetour(reculer),
      h('button', { class: 'btn or', type: 'button', 'data-principal': true, onclick: avancer }, s.n === 1 && etatSection(s) === 'vide' ? 'Commencer' : 'Continuer', icone('suite'))
    ));
    annoncer('Section ' + s.n + ' sur ' + SECTIONS.length + ' : ' + s.titre);
    montrerEtat(etatEnvoi);
    return;
  }

  const ecran = etape.ecran;
  const d = (E.donnees[s.id] = E.donnees[s.id] || {});
  const seulRadio = ecran.champs.length === 1 && ecran.champs[0].type === 'radio';
  const champs = h('div', { class: 'champs' });
  const conditionnels = [];
  for (const c of ecran.champs) {
    const el = champ(c, s, d, { titre: ecran.champs.length === 1 ? A(ecran.q) : null, seulRadio, majConditions });
    if (c.si) conditionnels.push([c, el]);
    champs.append(el);
  }
  const alerteDates = h('p', { class: 'erreur', role: 'status', 'aria-live': 'polite' });
  function majConditions() {
    for (const [c, el] of conditionnels) el.hidden = !visible(c, d);
    // Dates : une incohérence est signalée, jamais bloquante.
    if ('naissance' in d || 'deces' in d) {
      const n = d.naissance, m = d.deces;
      alerteDates.textContent = n && m && n > m ? 'La date de naissance est après la date du décès : pouvez-vous vérifier ?' : '';
    }
  }
  majConditions();

  app.append(tete(), h('form', { class: 'page entre', novalidate: true, onsubmit: (e) => { e.preventDefault(); avancer(); } },
    filSection(s),
    h('h1', { class: 'q' }, A(ecran.q)),
    ecran.aide ? h('p', { class: 'q-aide' }, A(ecran.aide)) : null,
    ecran.info ? h('div', { class: 'info' }, ecran.info, ecran.lienConfidentialite ? h('div', {}, h('button', { class: 'lien', type: 'button', onclick: () => aller('confidentialite') }, 'En savoir plus')) : null) : null,
    champs,
    ecran.champs.some((c) => c.passe) ? alerteDates : null,
    h('button', { type: 'submit', class: 'vh', tabindex: '-1' }, 'Continuer')
  ), barre(
    boutonRetour(reculer),
    h('button', { class: 'btn', type: 'button', 'data-principal': true, onclick: avancer }, 'Continuer', icone('suite'))
  ));
  majBoutonPrincipal();
  montrerEtat(etatEnvoi);
}

let idSeq = 0;
function champ(c, s, d, opts) {
  const el = dessinerChamp(c, s, d, opts);
  const cle = s.id + '.' + c.cle;
  el.dataset.champ = cle;
  noterChamp(el, cle);
  if (refuses && refuses.champs.includes(cle)) el.append(h('p', { class: 'erreur refus' }, 'Cette réponse n’a pas pu être enregistrée. Vous pouvez la modifier, ou la dire à votre conseiller.'));
  return el;
}

function dessinerChamp(c, s, d, { titre, seulRadio, majConditions }) {
  const id = 'c' + (++idSeq);
  const lab = A(c.lab);
  const aide = c.aide ? h('p', { class: 'aide', id: id + '-a' }, A(c.aide)) : null;
  const cle = s.id + '.' + c.cle;
  const changer = (v) => { d[c.cle] = v; modifie(cle); majConditions(); };

  if (c.type === 'radio' || c.type === 'energie') {
    const opts = c.type === 'energie' ? ENERGIE.map(([v, l]) => [v, l]) : c.options;
    const fs = h('fieldset', { class: 'champ', 'aria-describedby': aide ? id + '-a' : null },
      h('legend', { class: titre ? 'vh' : 'lab' }, titre || lab));
    const grille = h('div', { class: c.type === 'energie' ? 'energie' : 'options' });
    opts.forEach(([v, l], i) => {
      const input = h('input', { type: 'radio', name: id, value: String(v), checked: d[c.cle] === v,
        onchange: () => {
          grille.querySelectorAll('.option').forEach((l) => l.classList.toggle('choisi', l.contains(input)));
          changer(v);
          vibrer();
          if (seulRadio && Date.now() - dernierPointeur < 600) setTimeout(() => { if (vue === 'parcours') avancer(); }, 320);
        } });
      const contenu = c.type === 'energie'
        ? [h('span', { class: 'barres', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4].map((k) => h('i', { class: k <= i ? 'on' : '', style: null }))), h('span', {}, l)]
        : [h('span', { class: 'rond', 'aria-hidden': 'true' }), h('span', {}, A(l))];
      grille.append(h('label', { class: 'option' + (d[c.cle] === v ? ' choisi' : '') }, input, ...contenu));
    });
    if (c.type === 'energie') grille.querySelectorAll('.barres').forEach((b) => b.querySelectorAll('i').forEach((x, k) => { x.style.height = (.35 + k * .235).toFixed(3) + 'rem'; }));
    fs.append(grille);
    if (aide) fs.append(aide);
    fs.maj = () => {
      let change = false;
      grille.querySelectorAll('input').forEach((x, i) => {
        const on = d[c.cle] === opts[i][0];
        if (x.checked !== on) { x.checked = on; change = true; }
        x.closest('.option').classList.toggle('choisi', on);
      });
      return change;
    };
    return fs;
  }

  if (c.type === 'case') {
    const input = h('input', { type: 'checkbox', id, checked: d[c.cle] === true, 'aria-describedby': aide ? id + '-a' : null, onchange: (e) => { e.target.parentNode.classList.toggle('choisi', e.target.checked); changer(e.target.checked); vibrer(); } });
    const el = h('div', { class: 'champ' }, h('label', { class: 'option case' + (d[c.cle] === true ? ' choisi' : ''), for: id }, input, h('span', { class: 'rond', 'aria-hidden': 'true' }), h('span', {}, lab)), aide);
    el.maj = () => {
      const on = d[c.cle] === true, change = input.checked !== on;
      input.checked = on;
      input.parentNode.classList.toggle('choisi', on);
      return change;
    };
    return el;
  }

  if (c.type === 'puces') {
    // Toujours relu dans les réponses : l'autre liste a pu retirer un choix.
    const choisis = () => new Set(Array.isArray(d[c.cle]) ? d[c.cle] : []);
    const groupe = h('div', { class: 'puces', role: 'group', 'aria-labelledby': id + '-l' });
    const maj = () => {
      const ch = choisis();
      groupe.querySelectorAll('.puce').forEach((b) => {
        const on = ch.has(b.dataset.v);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.disabled = !on && c.max && ch.size >= c.max;
      });
    };
    groupe.maj = maj;
    for (const [v, l] of c.options) {
      groupe.append(h('button', { type: 'button', class: 'puce', 'data-v': v, onclick: () => {
        const ch = choisis();
        if (ch.has(v)) ch.delete(v); else ch.add(v);
        const cles = [cle];
        if (c.exclut && ch.has(v) && Array.isArray(d[c.exclut]) && d[c.exclut].includes(v)) {
          d[c.exclut] = d[c.exclut].filter((x) => x !== v);
          cles.push(s.id + '.' + c.exclut);
          const autre = document.querySelector('[data-groupe="' + c.exclut + '"]');
          if (autre && autre.maj) autre.maj();
        }
        d[c.cle] = [...ch];
        modifie(...cles);
        majConditions();
        vibrer();
        maj();
      } }, l));
    }
    groupe.dataset.groupe = c.cle;
    maj();
    const el = h('div', { class: 'champ' }, h('p', { class: 'lab', id: id + '-l' }, lab, c.max ? h('span', { class: 'opt' }, ' · ' + c.max + ' au plus') : null), groupe, aide);
    el.maj = () => { maj(); return false; };
    return el;
  }

  const commun = { id, 'aria-describedby': aide ? id + '-a' : null, 'aria-required': c.req ? 'true' : null };
  let input;
  /* Une réponse venue d'ailleurs remplace le texte affiché, le curseur reste où il est. */
  const suivre = (el, lue, ecrite, apres) => {
    el.maj = () => {
      if (net(lue()) === net(d[c.cle])) return false;
      const ici = input === document.activeElement && input.type !== 'date' && input.type !== 'datetime-local';
      const fin = ici && input.selectionStart < input.value.length ? input.selectionStart : Infinity; // au bout du texte : il y reste
      input.value = ecrite();
      if (ici) input.setSelectionRange(Math.min(fin, input.value.length), Math.min(fin, input.value.length));
      if (apres) apres();
      return true;
    };
    return el;
  };
  if (c.type === 'texte') {
    const cpt = h('span', { class: 'cpt', 'aria-hidden': 'true' });
    const majCpt = () => { const n = (input.value || '').length; cpt.textContent = n > c.max * 0.6 ? n + ' / ' + c.max : ''; };
    input = h('textarea', { ...commun, rows: c.lignes || 4, maxlength: c.max, autocapitalize: 'sentences', placeholder: c.exemple ? A(c.exemple) : null, oninput: (e) => { changer(e.target.value); majCpt(); } });
    input.value = d[c.cle] || '';
    majCpt();
    return suivre(h('div', { class: 'champ' }, h('label', { class: titre ? 'vh' : 'lab', for: id }, titre || lab), input, cpt, aide), () => input.value, () => d[c.cle] || '', majCpt);
  }
  const enListe = (v) => v.split(',').map((x) => x.trim().slice(0, 120)).filter(Boolean).slice(0, 20);
  if (c.type === 'liste') {
    input = h('input', { ...commun, type: 'text', autocapitalize: 'words', enterkeyhint: 'next', maxlength: 600, placeholder: c.exemple || null,
      oninput: (e) => changer(enListe(e.target.value)) });
    input.value = Array.isArray(d[c.cle]) ? d[c.cle].join(', ') : '';
  } else {
    const type = c.type === 'date' || c.type === 'datetime-local' ? c.type : 'text';
    input = h('input', { ...commun, type, autocomplete: c.auto || 'off', autocapitalize: type === 'text' ? (c.mots ? 'words' : 'sentences') : null, enterkeyhint: 'next', maxlength: type === 'text' ? 200 : null,
      placeholder: c.exemple || null, max: c.passe ? aujourdhui() : null, oninput: (e) => changer(e.target.value) });
    input.value = d[c.cle] || '';
  }
  return suivre(h('div', { class: 'champ' }, h('label', { class: titre ? 'vh' : 'lab', for: id }, titre || lab), input, aide),
    () => (c.type === 'liste' ? enListe(input.value) : input.value), () => (c.type === 'liste' ? (Array.isArray(d[c.cle]) ? d[c.cle].join(', ') : '') : d[c.cle] || ''));
}

/* Réponses qui n'ont pas pu partir : montrées telles quelles, à dire au conseiller. */
function blocNonParties() {
  if (!E.nonParties.length) return null;
  const n = E.nonParties.length;
  return h('section', { class: 'recap-s nonparties', 'aria-labelledby': 'np-t' },
    h('h2', { id: 'np-t' }, n === 1 ? 'Une réponse n’est pas partie' : n + ' réponses ne sont pas parties'),
    h('p', { class: 'np-aide' }, 'Votre conseiller ne ' + (n === 1 ? 'l’a pas reçue : pensez à la lui dire' : 'les a pas reçues : pensez à les lui dire') + (E.session.agence.email ? ', ou à lui écrire.' : '.')),
    E.nonParties.map(({ t, v }) => h('div', { class: 'recap-l' }, h('div', { class: 'txt' },
      h('p', { class: 'dt' }, A(CHAMP[t].lab || CHAMP[t].cle)), h('p', { class: 'dd' }, direReponse(t, v))))));
}
/* Réponses à choisir, réunies : la mienne, l'autre, deux boutons. */
function blocChoix() {
  const cles = Object.keys(E.choix).filter((t) => CHAMP[t]);
  if (!cles.length) return null;
  return h('section', { class: 'recap-s nonparties', 'aria-labelledby': 'ch-t' },
    h('h2', { id: 'ch-t' }, cles.length === 1 ? 'Une réponse à choisir' : cles.length + ' réponses à choisir'),
    h('p', { class: 'np-aide' }, 'Votre conseiller ou un proche a répondu autrement que vous. En attendant votre choix, sa réponse est gardée.'),
    cles.map((t) => h('div', { class: 'recap-l' }, h('div', { class: 'txt' },
      h('p', { class: 'dt' }, A(CHAMP[t].lab || CHAMP[t].cle)),
      h('p', { class: 'dd' }, 'Votre réponse : ' + direReponse(t, lireChamp(E.donnees, t))),
      h('p', { class: 'dd' }, 'L’autre : ' + direReponse(t, E.choix[t].recue)),
      boutonsChoix(t)))));
}
function lienEcrire(classe, texte = 'Écrire') {
  const ag = E.session && E.session.agence || {};
  if (!ag.email) return null;
  const corps = E.nonParties.length ? 'Bonjour,\n\nVoici ce qui n’a pas pu être transmis dans le questionnaire ' + E.session.reference + ' :\n\n' + texteNonParties().join('\n\n') + '\n' : '';
  const params = corps ? '?subject=' + encodeURIComponent('Questionnaire ' + E.session.reference) + '&body=' + encodeURIComponent(corps.replace(/\n/g, '\r\n')) : '';
  return h('a', { class: classe, href: 'mailto:' + ag.email + params }, texte);
}

/* ── récapitulatif ── */
function vRecap() {
  const lecture = vue === 'lecture';
  const m = manquants(E.donnees);
  const ag = E.session.agence.nom || 'votre conseiller';
  const page = h('div', { class: 'page entre' },
    h('p', { class: 'surtitre' }, lecture ? 'Questionnaire transmis' : 'Avant de transmettre'),
    h('h1', { class: 'q' }, lecture ? 'Vos réponses' : 'Relisez, si vous le souhaitez'),
    lecture
      ? h('p', { class: 'q-aide' }, 'Votre conseiller a transmis le questionnaire pour la composition. Pour changer une réponse, contactez ' + ag + '.')
      : h('p', { class: 'q-aide' }, 'Touchez une réponse pour la modifier.'),
    !lecture && m.length ? h('div', { class: 'alerte', role: 'note' }, icone('info'),
      h('span', {}, m.length === 1 ? 'Une réponse importante manque encore. ' : m.length + ' réponses importantes manquent encore. ',
        'Vous pouvez les ajouter, ou transmettre ainsi : votre conseiller les complètera avec vous.')) : null,
    !lecture && refuses && bloque ? h('div', { class: 'alerte refus', role: 'alert' }, icone('info'),
      h('span', {}, refuses.champs.length
        ? (refuses.champs.length === 1 ? 'Une réponse n’a pas pu être enregistrée : ' : 'Des réponses n’ont pas pu être enregistrées : ')
          + refuses.champs.filter((t) => CHAMP[t]).map((t) => '« ' + A(CHAMP[t].lab || CHAMP[t].cle) + ' »').join(', ') + (refuses.champs.length === 1
            ? '. Vous pouvez la modifier ci-dessous, ou transmettre ainsi : elle restera affichée pour que vous la disiez à votre conseiller.'
            : '. Vous pouvez les modifier ci-dessous, ou transmettre ainsi : elles resteront affichées pour que vous les disiez à votre conseiller.')
        : 'Vos dernières réponses n’ont pas pu être enregistrées, sans doute parce qu’elles sont trop longues. Raccourcissez un souvenir, puis transmettez.')) : null,
    lecture ? null : blocChoix(),
    blocNonParties()
  );
  for (const s of SECTIONS) {
    const d = E.donnees[s.id] || {};
    const dl = h('div', {});
    P.forEach((etape, pos) => {
      if (etape.type !== 'question' || etape.section !== s) return;
      const manque = ecranManque(etape.ecran, s, m);
      const valeurs = etape.ecran.champs.filter((c) => visible(c, d)).map((c) => [c, lisible(c, d[c.cle], E.donnees)]).filter(([, v]) => v);
      if (!valeurs.length && !manque) return;
      const contenu = h('div', { class: 'txt' },
        h('p', { class: 'dt' }, A(etape.ecran.q)),
        valeurs.length ? valeurs.map(([c, v]) => h('p', { class: 'dd' }, etape.ecran.champs.length > 1 ? A(c.lab) + ' : ' + v : v)) : h('p', { class: 'dd' }, 'À compléter'));
      dl.append(lecture
        ? h('div', { class: 'recap-l' }, contenu)
        : h('button', { type: 'button', class: 'recap-l' + (manque ? ' manque' : ''), onclick: () => { retourRecap = true; aller('parcours', { pos }); } }, contenu, icone('crayon')));
    });
    if (!dl.childElementCount) {
      if (lecture) continue;
      const debut = P.findIndex((e) => e.type === 'section' && e.section === s);
      dl.append(h('button', { type: 'button', class: 'recap-l', onclick: () => aller('parcours', { pos: debut }) }, h('div', { class: 'txt' }, h('p', { class: 'dd' }, 'Pas encore de réponse — compléter')), icone('crayon')));
    }
    page.append(h('section', { class: 'recap-s' }, h('h2', {}, h('span', { class: 'n', 'aria-hidden': 'true' }, String(s.n)), A(s.titre)), dl));
  }
  app.append(tete(), page, lecture ? contactBarre() : barre(
    h('button', { class: 'icone-btn', type: 'button', 'aria-label': 'Retour aux questions', html: ICONES.retour, onclick: () => aller('parcours', { pos: P.length - 1 }) }),
    h('button', { class: 'btn or', type: 'button', 'data-transmettre': true, onclick: () => terminer() }, E.termine ? 'Transmettre la mise à jour' : 'Transmettre à ' + (ag.length > 22 ? 'l’agence' : ag))
  ));
  montrerEtat(etatEnvoi);
}
const vLecture = vRecap;

function contactBarre() {
  const ag = E.session && E.session.agence || {};
  if (!ag.telephone && !ag.email) return null;
  return barre(
    lienEcrire('btn'),
    ag.telephone ? h('a', { class: 'btn or', href: 'tel:' + ag.telephone.replace(/[^\d+]/g, '') }, 'Appeler ' + (ag.nom && ag.nom.length < 20 ? ag.nom : 'l’agence')) : null
  );
}

/* ── merci ── */
function vMerci() {
  const ag = E.session.agence.nom || 'Votre conseiller';
  const prenom = (E.donnees.defunt && E.donnees.defunt.prenom) || E.session.prenom;
  app.append(tete(), h('div', { class: 'page centre entre' },
    h('div', { class: 'sceau', html: ICONES.ok }),
    h('h1', { class: 'q' }, 'Merci'),
    h('div', { class: 'filet', 'aria-hidden': 'true' }, h('i')),
    h('p', { class: 'q-aide' }, ag + ' a bien reçu vos réponses' + (prenom ? ' pour ' + prenom : '') + '. Votre conseiller vous recontactera si une précision est utile.'),
    blocChoix(), blocNonParties(), E.nonParties.length ? lienEcrire('lien', 'Écrire à mon conseiller') : null,
    h('p', { class: 'note' }, 'Vous pouvez fermer cette page. Vos réponses restent modifiables tant que la chanson n’est pas lancée.')
  ), barre(
    h('button', { class: 'btn plein', type: 'button', onclick: () => aller('recap') }, 'Relire ou modifier mes réponses')
  ));
  montrerEtat(etatEnvoi);
}

function vAttente() {
  app.append(tete(), h('div', { class: 'page centre entre' },
    h('div', { class: 'sceau', html: ICONES.nuage }),
    h('h1', { class: 'q' }, 'Vos réponses sont en sécurité'),
    h('p', { class: 'q-aide' }, 'Elles sont gardées sur cet appareil. Elles partiront toutes seules vers votre conseiller dès le retour du réseau, même si vous fermez l’application.')
  ), barre(
    h('button', { class: 'btn', type: 'button', onclick: () => aller('recap') }, 'Retour'),
    h('button', { class: 'btn or', type: 'button', onclick: () => terminer() }, 'Réessayer')
  ));
}

function vPerdu() {
  const ag = E.session && E.session.agence || {};
  app.append(tete(), h('div', { class: 'page centre entre' },
    h('h1', { class: 'q' }, 'Ce lien n’est plus actif'),
    h('p', { class: 'q-aide' }, 'Il a peut-être expiré, ou votre conseiller en a envoyé un nouveau. Vos réponses restent sur cet appareil : saisissez le nouveau code, elles seront reprises.')
  ), barre(
    ag.telephone ? h('a', { class: 'btn', href: 'tel:' + ag.telephone.replace(/[^\d+]/g, '') }, 'Appeler') : null,
    h('button', { class: 'btn or', type: 'button', onclick: () => { erreurAccueil = ''; aller('accueil'); } }, 'Saisir un nouveau code')
  ));
}

/* Ouvert dans un autre onglet : celui-ci n'écrit plus rien. */
function vAilleurs() {
  app.append(tete(), h('div', { class: 'page centre entre' },
    h('h1', { class: 'q' }, 'Ce questionnaire est ouvert ailleurs'),
    h('p', { class: 'q-aide' }, 'Vous l’avez ouvert dans un autre onglet. Vos réponses y sont ; vous pouvez fermer celui-ci.')
  ), barre(
    h('button', { class: 'btn or plein', type: 'button', onclick: () => { prendreLaMain(); location.reload(); } }, 'Continuer ici')
  ));
}

function vConfidentialite() {
  app.append(tete(), h('div', { class: 'page entre' },
    h('p', { class: 'surtitre' }, 'Confidentialité'),
    h('h1', { class: 'q' }, 'Vos réponses, et rien d’autre'),
    h('div', { class: 'champs' },
      h('p', {}, 'Ce questionnaire sert uniquement à composer la chanson et à vous la remettre. Vos réponses sont transmises à votre agence funéraire et à Melodia Funèbre, hébergées dans l’Union européenne, jamais revendues ni utilisées pour de la publicité.'),
      h('p', {}, 'L’application ne vous demande ni compte, ni adresse e-mail, ni accès à vos photos, contacts ou position. Elle garde vos réponses sur l’appareil le temps de les envoyer.'),
      h('p', {}, 'Les numéros de téléphone, adresses et e-mails écrits dans vos réponses ne sont jamais transmis à la composition. Vous pouvez demander l’accès, la correction ou l’effacement de vos réponses à tout moment auprès de votre agence ou à contact@melodia-funebre.fr.'),
      h('p', {}, h('a', { href: SITE + '/confidentialite', target: '_blank', rel: 'noopener noreferrer' }, 'Lire la politique de confidentialité complète'))
    )
  ), barre(
    h('button', { class: 'btn plein', type: 'button', onclick: () => aller(E.session ? (E.termine ? 'merci' : 'bienvenue') : 'accueil') }, 'Retour'),
    E.code ? h('button', { class: 'lien', type: 'button', onclick: oublier }, 'Effacer de cet appareil') : null
  ));
}

async function oublier() {
  if (E.sale && !E.perdu) await envoyer();
  if (E.sale && !confirm('Certaines réponses n’ont pas encore été envoyées. Les effacer quand même ?')) return;
  gen++; // une lecture ou un envoi encore en route ne réécrit plus rien
  bloque = false; refuses = null; attente409 = 1500;
  clearTimeout(minuterieEnvoi);
  clearTimeout(minuterieLocal);
  await stock.effacer();
  Object.assign(E, { code: null, session: null, donnees: {}, touches: {}, version: 0, pos: 0, sale: false, maj: 0, termine: false, aTerminer: false, demo: false, perdu: false, nonParties: [], serveur: null, avant: {}, choix: {} });
  aller('accueil');
}

/* Texte agrandi ou écran bas : quand la tête et la barre épinglées prendraient plus
   du tiers de la hauteur, elles suivent la page au lieu de cacher la question. */
function epingles() {
  const t = app.querySelector('.tete'), b = app.querySelector('.barre');
  const haut = (t ? t.offsetHeight : 0) + (b ? b.offsetHeight : 0);
  document.documentElement.classList.toggle('libre', haut > innerHeight / 3);
}
new ResizeObserver(() => epingles()).observe(app); // polices chargées, texte agrandi, rotation

/* ───────────── clavier, retour, réseau ───────────── */
const tactile = matchMedia('(pointer: coarse)');
document.addEventListener('pointerup', () => { dernierPointeur = Date.now(); }, true);
document.addEventListener('focusin', (e) => {
  if (tactile.matches && e.target.matches('input[type=text], input:not([type]), textarea')) {
    document.body.classList.add('clavier');
    setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300);
  }
});
document.addEventListener('focusout', () => setTimeout(() => {
  if (!document.activeElement || !document.activeElement.matches('input, textarea')) document.body.classList.remove('clavier');
}, 120));
/* Entrée sur un champ d'une ligne : champ suivant, puis question suivante. */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || !e.target.matches('.page input[type=text], .page input[type=date]')) return;
  e.preventDefault();
  const champs = [...document.querySelectorAll('.page input[type=text], .page input[type=date], .page input[type=datetime-local], .page textarea')].filter((x) => !x.closest('[hidden]'));
  const i = champs.indexOf(e.target);
  if (i >= 0 && i < champs.length - 1) champs[i + 1].focus(); else { e.target.blur(); avancer(); }
});

addEventListener('online', relancer);
document.addEventListener('visibilitychange', () => { if (!pret || !verifierOnglet()) return; if (document.visibilityState === 'hidden') { stock.ecrire(); envoyer({ keepalive: true }); } });
setInterval(() => { if (E.sale || E.aTerminer) relancer(); }, 30000);

if (Appli) {
  Appli.addListener('backButton', () => {
    if (vue === 'parcours') reculer();
    else if (vue === 'recap') aller('parcours', { pos: P.length - 1 });
    else if (vue === 'confidentialite') aller(E.session ? 'bienvenue' : 'accueil');
    else Appli.minimizeApp();
  });
  Appli.addListener('appUrlOpen', ({ url }) => {
    const c = codeDepuisAdresse(url);
    if (!c) return;
    if (!pret) { lienEnAttente = c; return; } // démarrage par lien : getLaunchUrl s'en charge
    ouvrirDepuisLien(c);
  });
  Appli.addListener('resume', () => { relancer(); if (E.code && !E.perdu) ouvrir(E.code, { silencieux: true }); });
}
if (Reseau) Reseau.addListener('networkStatusChange', (s) => { if (s.connected) relancer(); });

async function ouvrirDepuisLien(code) {
  if (code === E.code && E.session && !E.perdu) { if (vue === 'accueil' || vue === 'perdu') aller(E.termine ? 'merci' : 'bienvenue'); ouvrir(code, { silencieux: true }); return; }
  if (E.code && E.sale && !E.perdu) await envoyer();
  await ouvrir(code);
}

/* ───────────── démarrage ───────────── */
(async function demarrer() {
  let code = codeDepuisAdresse(location.href);
  if (!NATIF && /^\/q(\/|$)/.test(location.pathname) && (code || location.pathname !== '/q/f')) {
    /* Le code ne reste ni dans l'adresse, ni dans l'historique. Et la page se
       recharge toujours depuis /q/f : une adresse sans redirection, dans la
       portée du service worker (Vercel redirige /q/ vers /q, hors portée). */
    history.replaceState(null, '', '/q/f' + (code ? '' : location.search));
  }
  if (Appli && !code) {
    try { const l = await Appli.getLaunchUrl(); if (l && l.url) code = codeDepuisAdresse(l.url); } catch { /* lancé sans lien */ }
  }
  prendreLaMain();
  const garde = await stock.lire();
  if (garde && garde.code) {
    Object.assign(E, garde);
    if (!E.touches || typeof E.touches !== 'object') {
      // Gardé par une version précédente : tout ce qui n'est pas envoyé est touché.
      E.touches = {};
      if (E.sale) for (const t of Object.keys(CHAMP)) { const [sid, k] = t.split('.'); if (E.donnees[sid] && E.donnees[sid][k] !== undefined) E.touches[t] = 1; }
    }
    E.maj = Number.isFinite(E.maj) ? E.maj : 0;
    if (!Array.isArray(E.nonParties)) E.nonParties = [];
    for (const k of ['avant', 'choix']) if (!E[k] || typeof E[k] !== 'object') E[k] = {};
  }

  if (code && (code !== E.code || E.perdu)) await ouvrir(code);
  else if (E.code && E.session && E.perdu) aller('perdu', { transition: false });
  else if (E.code && E.session) {
    aller(!E.session.modifiable ? 'lecture' : E.aTerminer ? 'attente' : E.termine ? 'merci' : 'bienvenue', { transition: false });
    ouvrir(E.code, { silencieux: true });
    relancer();
  } else aller('accueil', { transition: false });
  pret = true;
  if (lienEnAttente && lienEnAttente !== E.code) ouvrirDepuisLien(lienEnAttente);
  lienEnAttente = null;

  try { Ecran && Ecran.hide({ fadeOutDuration: 250 }); } catch { /* pas d'écran de lancement */ }
  // Web seulement : la page se rouvre hors ligne. Les applis embarquent déjà tout.
  if (!NATIF && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => { /* navigation privée, ou refusé */ });
  }
})();
