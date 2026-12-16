/* Questionnaire famille — Melodia Funèbre.
   Un seul code pour le web (/q/<code>), Android et iPhone (Capacitor).

   Parcours : accueil (code) → bienvenue (ce qui sera demandé) → une question
   par écran, groupées en six sections → récapitulatif → « Transmettre » → merci.

   Les réponses sont gardées sur l'appareil à chaque frappe, puis envoyées
   toutes seules au dossier de l'agence (/api/pro/famille) : après une pause
   de saisie, à chaque écran, au retour du réseau, au retour dans l'appli et
   toutes les 30 s s'il reste quelque chose à envoyer. Rien ne se perd hors
   ligne. Le code n'est jamais laissé dans l'adresse ni envoyé ailleurs. */
import { SECTIONS, ENERGIE, accorder, visible, parcours, manquants, ecranManque, lisible } from './schema.mjs?v=1';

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
const E = { code: null, session: null, donnees: {}, version: 0, pos: 0, sale: false, maj: 0, termine: false, aTerminer: false, demo: false };
let vue = 'accueil';
let retourRecap = false;
let erreurAccueil = '';
let etatEnvoi = 'ok';
let envoiEnCours = null;
let minuterieEnvoi = 0;
let minuterieLocal = 0;
let dernierPointeur = 0;

const stock = {
  async lire() {
    try {
      const v = Reglages ? (await Reglages.get({ key: CLE })).value : localStorage.getItem(CLE);
      return v ? JSON.parse(v) : null;
    } catch { return null; }
  },
  async ecrire() {
    const { code, session, donnees, version, pos, sale, maj, termine, aTerminer, demo } = E;
    const v = JSON.stringify({ code, session, donnees, version, pos, sale, maj, termine, aTerminer, demo });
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
const vide = (v) => v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '');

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
  if (E.demo || corps.code === 'DEMO') return demo(corps);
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

/* Ce que la famille envoie : ses sections, textes nettoyés, rien de vide. */
const CONSEILLER = new Set(['ceremonie.date_ceremonie', 'ceremonie.date_limite', 'ceremonie.contraintes']);
function aEnvoyer() {
  const out = {};
  for (const s of SECTIONS) {
    const src = E.donnees[s.id] || {};
    const sec = {};
    for (const [k, v] of Object.entries(src)) {
      if (CONSEILLER.has(s.id + '.' + k)) continue;
      if (typeof v === 'string') { if (v.trim()) sec[k] = v.trim(); } else if (Array.isArray(v)) { if (v.length) sec[k] = v; } else if (v != null) sec[k] = v;
    }
    out[s.id] = sec;
  }
  return out;
}

function planifierEnvoi(ms = 4000) {
  clearTimeout(minuterieEnvoi);
  minuterieEnvoi = setTimeout(() => { envoyer(); }, ms);
}

async function envoyer({ keepalive = false } = {}) {
  if (!E.code || !E.sale || !E.session || !E.session.modifiable) return true;
  if (envoiEnCours) return envoiEnCours;
  envoiEnCours = (async () => {
    montrerEtat('encours');
    const instant = E.maj;
    const r = await api({ action: 'enregistrer', code: E.code, donnees: aEnvoyer() }, { keepalive });
    if (r.status === 200) {
      E.version = r.json.version || E.version;
      if (E.maj === instant) E.sale = false;
      await stock.ecrire();
      montrerEtat(E.sale ? 'local' : 'ok');
      if (E.sale) planifierEnvoi(1500);
      else if (E.aTerminer) terminer(true);
      return !E.sale;
    }
    if (r.status === 404) { lienPerdu(); return false; }
    if (r.status === 409) { E.session.modifiable = false; await stock.ecrire(); aller('lecture'); return false; }
    montrerEtat('local');
    planifierEnvoi(r.status === 429 ? 60000 : 15000);
    return false;
  })();
  try { return await envoiEnCours; } finally { envoiEnCours = null; }
}

function modifie() {
  E.sale = true;
  E.maj = Date.now();
  sauverBientot();
  montrerEtat('local-attente');
  planifierEnvoi();
  majBoutonPrincipal();
}

async function ouvrir(code, { silencieux = false } = {}) {
  const r = await api({ action: 'ouvrir', code });
  if (r.status === 200) {
    const j = r.json;
    const memeDossier = E.session && E.session.reference === j.reference;
    let rafraichir = false;
    if (!(memeDossier && E.sale)) {
      const serveur = j.donnees && typeof j.donnees === 'object' ? j.donnees : {};
      rafraichir = silencieux && JSON.stringify(serveur) !== JSON.stringify(E.donnees);
      E.donnees = serveur;
      E.sale = false;
      if (!memeDossier) { E.pos = 0; E.aTerminer = false; }
    }
    E.code = code;
    E.demo = code === 'DEMO';
    E.version = j.version || 0;
    E.termine = !!j.termine_le;
    E.session = { agence: j.agence || {}, reference: j.reference || '', prenom: j.prenom || '', modifiable: !!j.modifiable, expire_le: j.expire_le || null };
    await stock.ecrire();
    if (E.sale) envoyer();
    if (!silencieux || vue === 'accueil' || vue === 'perdu') aller(!E.session.modifiable ? 'lecture' : E.termine ? 'merci' : 'bienvenue');
    else if (!E.session.modifiable && vue !== 'lecture') aller('lecture');
    else if (rafraichir) rendre(); // réponses changées par le conseiller entre-temps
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

function lienPerdu() {
  clearTimeout(minuterieEnvoi);
  aller('perdu');
}

async function terminer(silencieux = false) {
  if (!silencieux) { const b = document.querySelector('[data-transmettre]'); if (b) { b.disabled = true; b.textContent = 'Transmission…'; } }
  E.aTerminer = true;
  await stock.ecrire();
  const envoye = await envoyer();
  if (!envoye && E.sale) {
    if (!silencieux) {
      annoncer('Pas de connexion : vos réponses partiront dès le retour du réseau.');
      aller('attente');
    }
    return;
  }
  const r = await api({ action: 'terminer', code: E.code });
  if (r.status === 200) {
    E.termine = true;
    E.aTerminer = false;
    await stock.ecrire();
    reussite();
    aller('merci');
  } else if (r.status === 404) lienPerdu();
  else if (r.status === 409) { E.session.modifiable = false; aller('lecture'); }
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
  if (c.action === 'enregistrer') { DEMO.donnees = JSON.parse(JSON.stringify(c.donnees)); DEMO.version++; return ok({ version: DEMO.version, manquants: [] }); }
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
  if (transition && !reduit && document.startViewTransition && app.childElementCount) document.startViewTransition(faire);
  else faire();
}

function rendre() {
  document.body.classList.remove('clavier');
  app.replaceChildren();
  const ecrans = { accueil: vAccueil, bienvenue: vBienvenue, parcours: vParcours, recap: vRecap, merci: vMerci, lecture: vLecture, perdu: vPerdu, attente: vAttente, confidentialite: vConfidentialite };
  (ecrans[vue] || vAccueil)();
  window.scrollTo(0, 0);
  const titre = app.querySelector('h1');
  if (titre) { titre.setAttribute('tabindex', '-1'); requestAnimationFrame(() => titre.focus({ preventScroll: true })); }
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

function montrerEtat(e) {
  if (e !== 'local-attente') etatEnvoi = e;
  const el = document.getElementById('etat');
  if (!el) return;
  el.className = 'etat';
  el.replaceChildren();
  if (e === 'encours' || e === 'local-attente') { el.append(h('span', { class: 'pt' }), 'Enregistrement'); return; }
  if (e === 'local') { el.append(icone('nuage'), 'Gardé sur cet appareil'); return; }
  if (!E.sale) { el.classList.add('ok'); el.append(icone('ok'), 'Enregistré'); }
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
      if (E.code && E.code !== code && E.sale) await envoyer();
      await ouvrir(code);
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
  app.append(tete(), h('div', { class: 'page bienvenue entre' },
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
        return h('li', { class: e === 'fait' ? 'fait' : '' },
          h('span', { class: 'n', 'aria-hidden': 'true' }, e === 'fait' ? icone('ok') : String(s.n)),
          h('div', {}, h('b', {}, s.titre), h('small', {}, e === 'fait' ? 'Complète' : e === 'entame' ? 'Commencée' : A(s.sous).split('.')[0] + '.')));
      })
    )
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
  return etape.ecran.champs.some((c) => visible(c, d) && !vide(d[c.cle]) && d[c.cle] !== false);
}

function majBoutonPrincipal() {
  const b = document.querySelector('[data-principal]');
  const etape = P[E.pos];
  if (!b || !etape || etape.type !== 'question') return;
  const rempli = ecranRempli(etape);
  b.firstChild.textContent = retourRecap ? 'Valider' : rempli ? 'Continuer' : 'Passer';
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
  function majConditions() { for (const [c, el] of conditionnels) el.hidden = !visible(c, d); }
  majConditions();

  app.append(tete(), h('form', { class: 'page entre', novalidate: true, onsubmit: (e) => { e.preventDefault(); avancer(); } },
    filSection(s),
    h('h1', { class: 'q' }, A(ecran.q)),
    ecran.aide ? h('p', { class: 'q-aide' }, A(ecran.aide)) : null,
    ecran.info ? h('div', { class: 'info' }, ecran.info, ecran.lienConfidentialite ? h('div', {}, h('button', { class: 'lien', type: 'button', onclick: () => aller('confidentialite') }, 'En savoir plus')) : null) : null,
    champs,
    h('button', { type: 'submit', class: 'vh', tabindex: '-1' }, 'Continuer')
  ), barre(
    boutonRetour(reculer),
    h('button', { class: 'btn', type: 'button', 'data-principal': true, onclick: avancer }, 'Continuer', icone('suite'))
  ));
  majBoutonPrincipal();
  montrerEtat(etatEnvoi);
}

let idSeq = 0;
function champ(c, s, d, { titre, seulRadio, majConditions }) {
  const id = 'c' + (++idSeq);
  const lab = A(c.lab);
  const aide = c.aide ? h('p', { class: 'aide', id: id + '-a' }, A(c.aide)) : null;
  const changer = (v) => { d[c.cle] = v; modifie(); majConditions(); };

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
    if (c.type === 'energie') grille.querySelectorAll('.barres').forEach((b) => b.querySelectorAll('i').forEach((x, k) => { x.style.height = (6 + k * 4) + 'px'; }));
    fs.append(grille);
    if (aide) fs.append(aide);
    return fs;
  }

  if (c.type === 'case') {
    const input = h('input', { type: 'checkbox', id, checked: d[c.cle] === true, 'aria-describedby': aide ? id + '-a' : null, onchange: (e) => { e.target.parentNode.classList.toggle('choisi', e.target.checked); changer(e.target.checked); vibrer(); } });
    return h('div', { class: 'champ' }, h('label', { class: 'option case' + (d[c.cle] === true ? ' choisi' : ''), for: id }, input, h('span', { class: 'rond', 'aria-hidden': 'true' }), h('span', {}, lab)), aide);
  }

  if (c.type === 'puces') {
    const choisis = new Set(Array.isArray(d[c.cle]) ? d[c.cle] : []);
    const groupe = h('div', { class: 'puces', role: 'group', 'aria-labelledby': id + '-l' });
    const maj = () => {
      groupe.querySelectorAll('.puce').forEach((b) => {
        const on = choisis.has(b.dataset.v);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        b.disabled = !on && c.max && choisis.size >= c.max;
      });
    };
    for (const [v, l] of c.options) {
      groupe.append(h('button', { type: 'button', class: 'puce', 'data-v': v, onclick: () => {
        if (choisis.has(v)) choisis.delete(v); else choisis.add(v);
        if (c.exclut && choisis.has(v)) {
          const autre = d[c.exclut];
          if (Array.isArray(autre) && autre.includes(v)) {
            d[c.exclut] = autre.filter((x) => x !== v);
            const btn = document.querySelector('[data-groupe="' + c.exclut + '"] [data-v="' + CSS.escape(v) + '"]');
            if (btn) btn.setAttribute('aria-pressed', 'false');
          }
        }
        changer([...choisis]);
        vibrer();
        maj();
      } }, l));
    }
    groupe.dataset.groupe = c.cle;
    maj();
    return h('div', { class: 'champ' }, h('p', { class: 'lab', id: id + '-l' }, lab, c.max ? h('span', { class: 'opt' }, ' · ' + c.max + ' au plus') : null), groupe, aide);
  }

  const commun = { id, 'aria-describedby': aide ? id + '-a' : null, 'aria-required': c.req ? 'true' : null };
  let input;
  if (c.type === 'texte') {
    const cpt = h('span', { class: 'cpt', 'aria-hidden': 'true' });
    const majCpt = () => { const n = (input.value || '').length; cpt.textContent = n > c.max * 0.6 ? n + ' / ' + c.max : ''; };
    input = h('textarea', { ...commun, rows: c.lignes || 4, maxlength: c.max, autocapitalize: 'sentences', oninput: (e) => { changer(e.target.value); majCpt(); } });
    input.value = d[c.cle] || '';
    majCpt();
    return h('div', { class: 'champ' }, h('label', { class: titre ? 'vh' : 'lab', for: id }, titre || lab), input, cpt, aide);
  }
  if (c.type === 'liste') {
    input = h('input', { ...commun, type: 'text', autocapitalize: 'words', enterkeyhint: 'next',
      oninput: (e) => changer(e.target.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20)) });
    input.value = Array.isArray(d[c.cle]) ? d[c.cle].join(', ') : '';
  } else {
    const type = c.type === 'date' || c.type === 'datetime-local' ? c.type : 'text';
    input = h('input', { ...commun, type, autocomplete: c.auto || 'off', autocapitalize: type === 'text' ? 'sentences' : null, enterkeyhint: 'next', maxlength: type === 'text' ? 200 : null,
      oninput: (e) => changer(e.target.value) });
    input.value = d[c.cle] || '';
  }
  return h('div', { class: 'champ' }, h('label', { class: titre ? 'vh' : 'lab', for: id }, titre || lab), input, aide);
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
        'Vous pouvez les ajouter, ou transmettre ainsi : votre conseiller les complètera avec vous.')) : null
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
    page.append(h('section', { class: 'recap-s' }, h('h3', {}, h('span', { class: 'n', 'aria-hidden': 'true' }, String(s.n)), A(s.titre)), dl));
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
    ag.email ? h('a', { class: 'btn', href: 'mailto:' + ag.email }, 'Écrire') : null,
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
  if (E.sale) await envoyer();
  if (E.sale && !confirm('Certaines réponses n’ont pas encore été envoyées. Les effacer quand même ?')) return;
  await stock.effacer();
  Object.assign(E, { code: null, session: null, donnees: {}, version: 0, pos: 0, sale: false, maj: 0, termine: false, aTerminer: false, demo: false });
  aller('accueil');
}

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

addEventListener('online', () => envoyer());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { stock.ecrire(); envoyer({ keepalive: true }); } });
setInterval(() => { if (E.sale) envoyer(); }, 30000);

if (Appli) {
  Appli.addListener('backButton', () => {
    if (vue === 'parcours') reculer();
    else if (vue === 'recap') aller('parcours', { pos: P.length - 1 });
    else if (vue === 'confidentialite') aller(E.session ? 'bienvenue' : 'accueil');
    else Appli.minimizeApp();
  });
  Appli.addListener('appUrlOpen', ({ url }) => { const c = codeDepuisAdresse(url); if (c) ouvrirDepuisLien(c); });
  Appli.addListener('resume', () => { if (E.sale) envoyer(); if (E.code) ouvrir(E.code, { silencieux: true }); });
}
if (Reseau) Reseau.addListener('networkStatusChange', (s) => { if (s.connected) envoyer(); });

async function ouvrirDepuisLien(code) {
  if (code === E.code && E.session) { if (vue === 'accueil' || vue === 'perdu') aller(E.termine ? 'merci' : 'bienvenue'); ouvrir(code, { silencieux: true }); return; }
  if (E.code && E.sale) await envoyer();
  await ouvrir(code);
}

/* ───────────── démarrage ───────────── */
(async function demarrer() {
  let code = codeDepuisAdresse(location.href);
  if (!NATIF && code) {
    /* Le code ne reste ni dans l'adresse, ni dans l'historique. */
    const base = location.pathname.replace(/\/q\/.*$/, '/q/');
    history.replaceState(null, '', base);
  }
  if (Appli && !code) {
    try { const l = await Appli.getLaunchUrl(); if (l && l.url) code = codeDepuisAdresse(l.url); } catch { /* lancé sans lien */ }
  }
  const garde = await stock.lire();
  if (garde && garde.code) Object.assign(E, garde);

  if (code && code !== E.code) await ouvrir(code);
  else if (E.code && E.session) {
    aller(!E.session.modifiable ? 'lecture' : E.aTerminer ? 'attente' : E.termine ? 'merci' : 'bienvenue', { transition: false });
    ouvrir(E.code, { silencieux: true });
    if (E.sale) envoyer();
  } else aller('accueil', { transition: false });

  try { Ecran && Ecran.hide({ fadeOutDuration: 250 }); } catch { /* pas d'écran de lancement */ }
})();
