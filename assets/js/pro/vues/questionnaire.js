// ═══════════════════════════════════════════════════════════════
// Le questionnaire en sept étapes.
//
// Sauvegarde à chaque frappe sur l'appareil (IndexedDB), puis sur le
// serveur (versionnée) quelques secondes plus tard ; hors ligne, la
// sauvegarde serveur attend le retour du réseau. Mode « avec la famille » :
// gros caractères, aucune note interne, aucun prix. Dictée vocale si le
// navigateur la propose. Les coordonnées repérées (téléphone, e-mail,
// IBAN, adresse) sont signalées : elles ne partent jamais vers la
// composition, le noyau Rust les retire du prompt.
// ═══════════════════════════════════════════════════════════════

import { h, titre, vider, toast, debounce, annoncer } from '../ui.js';
import { t, prix } from '../i18n.js';
import { lire, ecrire, effacer, lireConflits, noterConflits, leverConflit, effacerConflits } from '../memoire.js';
import { noyau } from '../noyau.js';
import { vierge, copier, fusion3, memes, ecarts, pareil, libelle, valeurLisible } from '../fusion.js';

const TRAITS = ['généreux·se', 'drôle', 'discret·e', 'courageux·se', 'tendre', 'têtu·e', 'rieur·se', 'curieux·se', 'bricoleur·se', 'voyageur·se', 'fidèle', 'solaire'];
const INSTRUMENTS = ['piano', 'guitare', 'violon', 'violoncelle', 'cordes', 'accordéon', 'harpe', 'orgue', 'flûte', 'cornemuse', 'saxophone', 'batterie'];
const STYLES = ['Chanson française', 'Variété', 'Folk acoustique', 'Piano classique', 'Jazz doux', 'Gospel', 'Pop douce', 'Celtique', 'Bossa nova', 'Country', 'Orientale', 'Sacré / liturgique', 'Instrumental'];
const RITES = [['civil', 'Civil ou laïque'], ['catholique', 'Catholique'], ['protestant', 'Protestant'], ['orthodoxe', 'Orthodoxe'], ['juif', 'Juif'], ['musulman', 'Musulman'], ['bouddhiste', 'Bouddhiste'], ['hindou', 'Hindou'], ['autre', 'Autre']];
const MOMENTS = ['Entrée', 'Recueillement', 'Hommage', 'Sortie', 'Crémation', 'Inhumation', 'Après la cérémonie'];
const TONS = [['lumineux', 'Lumineux'], ['recueilli', 'Recueilli'], ['nostalgique', 'Nostalgique'], ['joyeux', 'Joyeux, une fête de la vie'], ['serein', 'Serein']];

/* Dernière sauvegarde de l'écran précédent : on la laisse finir avant de relire
   (sinon la saisie serait vue comme celle d'un autre, ou un dossier créé deux fois). */
let sortie = Promise.resolve();

export async function rendre(el, ctx, route) {
  const k = await noyau();
  await Promise.race([sortie, new Promise((ok) => setTimeout(ok, 4000))]);
  let id = route.id;
  let version = 0;
  let statut = 'brouillon';
  let q = vierge();
  let base = vierge();      // réponses du serveur telles que lues ou écrites en dernier
  let conflits = [];        // même champ changé des deux côtés : le conseiller choisit
  let affiche = vierge();   // ce que le conseiller a sous les yeux
  let envoyes = [];         // saisies d'ici parties sans confirmation
  const cleLocale = () => 'q-' + (id || 'nouveau-' + ctx.org);

  if (id) {
    const f = await ctx.donnees.dossier(id);
    statut = f.dossier.status;
    if (f.questionnaire) { q = Object.assign(vierge(), f.questionnaire.donnees); base = copier(q); version = f.questionnaire.version; }
  }
  const local = await lire('brouillons', cleLocale()).catch(() => null);
  // Saisie de cet appareil pas encore au serveur (hors ligne, page quittée,
  // console fermée) : reprise, et fusionnée si d'autres réponses sont arrivées.
  const editable = ['brouillon', 'complet'].includes(statut);
  let tardives = [];        // dossier déjà commandé : saisie d'ici qui n'est jamais partie
  if (local && local.q && !id) q = Object.assign(vierge(), local.q);
  else if (local && local.q && local.modifie > 0) reprendre(local.base || (local.version_base === version ? base : vierge()), local.q, local.envoyes);
  const garde = id ? await lireConflits(id).catch(() => null) : null;
  if (garde && garde.donnees) reprendre(garde.base || vierge(), garde.donnees);
  if (garde && Array.isArray(garde.champs)) {
    if (editable) ajouterConflits(garde.champs);
    else ajouterTardives(garde.champs.map((c) => ({ section: c.section, cle: c.cle, valeur: c.mien })));
  }
  actualiserConflits();

  function reprendre(depuis, saisie, parties) {
    const f = fusion3(depuis, saisie, q, parties);
    if (!editable) { // plus rien ne s'enregistre : on montre ce qui manque, sans le mêler aux réponses reçues
      ajouterTardives([...ecarts(f.donnees, q), ...f.conflits.map((c) => ({ section: c.section, cle: c.cle, valeur: c.mien }))]);
      return;
    }
    q = Object.assign(vierge(), f.donnees);
    ajouterConflits(f.conflits);
  }
  function ajouterTardives(liste) {
    for (const x of liste) {
      if (pareil(x.valeur, (q[x.section] || {})[x.cle])) continue; // reçue quand même
      tardives = tardives.filter((y) => y.section !== x.section || y.cle !== x.cle);
      tardives.push(x);
    }
  }
  function ajouterConflits(liste) {
    for (const c of liste) {
      conflits = conflits.filter((x) => x.section !== c.section || x.cle !== c.cle);
      conflits.push(c);
    }
  }
  /** « Reçu » montre toujours la dernière réponse du serveur ; devenue la même que la saisie, il n'y a plus rien à choisir. */
  function actualiserConflits() {
    for (const c of conflits) { const v = (base[c.section] || {})[c.cle]; c.serveur = v === undefined ? null : v; }
    for (const c of conflits.filter((x) => pareil(x.mien, x.serveur))) lever(c);
  }
  function lever(c) {
    conflits = conflits.filter((x) => x !== c);
    if (id) leverConflit(id, c).catch(() => {});
  }

  let etape = Math.min(Math.max(Number(route.params.etape) || 1, 1), 7);
  let famille = localStorage.getItem('melodia_pro_famille') === '1';
  const etat = h('span', { class: 'sauvegarde', role: 'status', 'aria-live': 'polite' }, '');
  const choix = h('div', { class: 'alerte info', style: { marginBottom: '1.2rem' }, role: 'region', 'aria-label': 'Réponses à départager', hidden: true });
  const corps = h('div', { class: 'pile' });
  const navEtapes = h('ol', { class: 'etapes', 'aria-label': 'Étapes du questionnaire' });

  el.append(...[
    h('p', { class: 'surtitre' }, id ? 'Questionnaire' : 'Nouveau dossier'),
    h('div', { class: 'rangee', style: { justifyContent: 'space-between' } },
      titre(1, 'Une vie, une', 'chanson'),
      h('label', { class: 'rangee petit', style: { cursor: 'pointer' } },
        h('input', { type: 'checkbox', checked: famille, onchange: (e) => { famille = e.target.checked; localStorage.setItem('melodia_pro_famille', famille ? '1' : '0'); appliquerFamille(); } }),
        'Remplir avec la famille')),
    h('p', { class: 'discret interne' }, 'Chaque réponse est gardée au fil de la saisie. Rien n’est envoyé à la composition avant votre validation.'),
    editable ? null : h('div', { class: 'alerte info' }, 'Ce dossier est en composition : le questionnaire se consulte, il ne se modifie plus.'),
    choix, navEtapes, corps, h('div', { style: { marginTop: '1rem' } }, etat)].filter(Boolean)); // append(null) écrirait « null »

  function appliquerFamille() { el.classList.toggle('mode-famille', famille); dessiner(); }

  // ─── Réponses à départager ───
  const garderConflits = () => (id ? noterConflits(id, conflits) : Promise.resolve()).catch(() => {});

  function dessinerConflits() {
    vider(choix);
    if (!editable) {
      choix.hidden = !tardives.length;
      if (!tardives.length) return;
      choix.append(
        h('strong', null, tardives.length === 1 ? 'Une réponse saisie ici n’a pas été enregistrée.' : tardives.length + ' réponses saisies ici n’ont pas été enregistrées.'),
        h('p', { class: 'petit' }, 'Le dossier avait déjà été commandé.'),
        ...tardives.map((x) => h('p', { class: 'petit' }, libelle(x.section, x.cle) + ' : ', h('b', null, valeurLisible(x.section, x.cle, x.valeur)))),
        h('button', { type: 'button', class: 'btn btn-petit', onclick: async () => {
          await effacer('brouillons', cleLocale()).catch(() => {});
          await effacerConflits(id).catch(() => {});
          tardives = [];
          dessinerConflits();
        } }, 'J’ai noté, effacer'));
      return;
    }
    choix.hidden = !conflits.length;
    if (!conflits.length) return;
    choix.append(
      h('strong', null, conflits.length === 1 ? 'Une réponse a changé des deux côtés.' : conflits.length + ' réponses ont changé des deux côtés.'),
      h('p', { class: 'petit' }, 'La famille ou un collègue l’a modifiée pendant votre saisie. Tout le reste est réuni et enregistré.'),
      ...conflits.map((c) => h('div', { class: 'champ', role: 'group', 'aria-label': libelle(c.section, c.cle) },
        h('div', { class: 'etiquette' }, libelle(c.section, c.cle)),
        h('p', { class: 'petit', style: { margin: '.2rem 0' } }, 'Reçu : ', h('b', null, valeurLisible(c.section, c.cle, c.serveur))),
        h('p', { class: 'petit', style: { margin: '.2rem 0 .6rem' } }, 'Votre saisie : ', h('b', null, valeurLisible(c.section, c.cle, c.mien))),
        h('div', { class: 'rangee' },
          h('button', { type: 'button', class: 'btn btn-petit', onclick: () => trancher(c, false) }, 'Garder la réponse reçue'),
          h('button', { type: 'button', class: 'btn btn-petit', onclick: () => trancher(c, true) }, 'Garder ma saisie')))));
  }

  function trancher(c, mien) {
    lever(c);
    if (mien) changer(c.section, c.cle, c.mien, { choisi: true });
    dessinerConflits();
    dessiner();
    annoncer(libelle(c.section, c.cle) + (mien ? ' : votre saisie est gardée.' : ' : la réponse reçue est gardée.'));
    const suite = choix.querySelector('button') || corps.querySelector('h2');
    if (suite) suite.focus();
  }

  /** Nouvel affichage après une fusion, jamais pendant une frappe. */
  const SAISIE = 'textarea, select, input:not([type=radio]):not([type=checkbox])';
  let attenteAffichage = false;
  function redessinerDoucement() {
    if (!corps.isConnected || dictee) return; // autre écran, ou dictée en cours : elle rappelle à la fin
    const actif = document.activeElement;
    if (actif && corps.contains(actif) && actif.matches(SAISIE)) {
      if (attenteAffichage) return;
      attenteAffichage = true;
      actif.addEventListener('blur', () => setTimeout(() => {
        attenteAffichage = false;
        const suivant = document.activeElement;
        // Champ suivant : réaffiché avant la première frappe, sinon une ancienne
        // valeur serait complétée. Bouton : on laisse d'abord le clic aboutir.
        if (suivant && corps.contains(suivant) && suivant.matches(SAISIE)) reafficher();
        else setTimeout(redessinerDoucement, 250);
      }, 0), { once: true });
      return;
    }
    reafficher();
  }
  function reafficher() {
    if (!corps.isConnected || dictee) return;
    const sel = 'button, input, select, textarea, h2';
    const actif = document.activeElement;
    const i = actif && corps.contains(actif) ? [...corps.querySelectorAll(sel)].indexOf(actif) : -1;
    for (const c of conflits) c.frappe = false;
    dessiner();
    const cible = i >= 0 ? corps.querySelectorAll(sel)[i] : null;
    if (cible) cible.focus({ preventScroll: true });
  }

  // ─── Sauvegardes ───
  let derniere = Promise.resolve();
  /** Une sauvegarde à la fois : la suivante part de la version que la précédente a obtenue. */
  const enregistrer = () => (derniere = derniere.then(ecrireServeur, ecrireServeur));
  const sauverServeur = debounce(enregistrer, 2200);

  async function ecrireServeur() {
    if (!editable) return;
    try {
      if (!id) {
        if (!(q.defunt.prenom || '').trim()) return; // on n'ouvre pas de dossier vide
        const c = await ctx.donnees.creerDossier(ctx.org);
        const ancien = cleLocale();
        id = c.dossier.id;
        if (await garderLocal()) await effacer('brouillons', ancien).catch(() => {});
        if (corps.isConnected) history.replaceState(null, '', '#/dossiers/' + id + '/questionnaire?etape=' + etape);
        else toast('Le dossier de ' + q.defunt.prenom.trim() + ' est enregistré dans vos dossiers.');
      }
      etat.textContent = t('commun.enregistrement');
      for (let essai = 0; essai < 4; essai++) {
        const envoi = copier(q);
        try {
          envoyes = [...envoyes.slice(-9), envoi];
          const r = await ctx.donnees.sauverQuestionnaire(id, envoi, version, base, envoyes);
          if (r.hors_ligne) {
            await garderLocal();
            etat.textContent = r.session ? 'Gardé sur cet appareil. Reconnectez-vous pour l’envoyer.' : 'Gardé sur cet appareil — envoi ' + (navigator.onLine ? 'dès que possible' : 'au retour du réseau');
            return;
          }
          version = r.version;
          base = envoi;
          envoyes = [];
          break;
        } catch (e) {
          if (e.code !== 'VERSION') throw e;
          // La famille (ou un collègue) a répondu depuis la lecture : on réunit
          // les deux, champ par champ, puis on enregistre de nouveau.
          await reunir(await ctx.donnees.dossier(id));
          if (memes(q, base)) break;
          if (essai === 3) throw e;
        }
      }
      await garderLocal();
      etat.textContent = !memes(q, base) ? '…' : conflits.length ? A_CHOISIR : t('commun.enregistre') + ' · ' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      majEtapes();
      majLancer();
    } catch (e) {
      etat.textContent = await garderLocal() ? 'Gardé sur cet appareil' : 'Non enregistré : gardez cette page ouverte';
      toast(e.message, { erreur: true });
    }
  }

  /** Réunit la saisie et ce que le serveur a reçu entre-temps. */
  async function reunir(f) {
    const recu = Object.assign(vierge(), f.questionnaire ? f.questionnaire.donnees : {});
    const u = fusion3(base, q, recu, envoyes);
    q = Object.assign(vierge(), u.donnees);
    base = copier(recu);
    version = f.questionnaire ? f.questionnaire.version : 0;
    actualiserConflits();
    ajouterConflits(u.conflits.map((c) => Object.assign(c, { frappe: enFrappe() })));
    await garderConflits();
    dessinerConflits();
    redessinerDoucement();
    if (u.conflits.length) signalerConflit();
  }
  const enFrappe = () => !!dictee || (!!document.activeElement && corps.contains(document.activeElement) && document.activeElement.matches(SAISIE));
  const A_CHOISIR = 'Une réponse reste à départager, en haut de la page';
  const signalerConflit = () => { if (!corps.isConnected) return; etat.textContent = A_CHOISIR; toast('Une même réponse a été changée par la famille et par vous : choisissez en haut de la page.', { erreur: true }); };

  /** Avant une commande : tout est au serveur, et rien ne reste à départager. */
  async function toutEnregistrer() {
    await sauverServeur.flush();
    await derniere;
    if (!memes(q, base)) await enregistrer();
    if (!memes(q, base)) throw new Error('Vos dernières réponses ne sont pas encore enregistrées. Vérifiez le réseau, puis réessayez.');
    if (conflits.length) { choix.scrollIntoView({ block: 'center' }); throw new Error('Une réponse a changé des deux côtés : choisissez celle à garder avant de commander.'); }
  }

  const garderLocal = () => ecrire('brouillons', cleLocale(), { q, base, envoyes, version_base: version, modifie: memes(q, base) ? 0 : Date.now() }).then(() => true, () => false);
  const sauverLocal = debounce(garderLocal, 400);

  let boutonLancer = null;
  let resteLancer = null;
  function majLancer() {
    if (!boutonLancer) return;
    const v = k.questionnaireValider(q);
    boutonLancer.disabled = !v.complet || !editable || !id;
    if (resteLancer) resteLancer.textContent = v.complet ? (id ? 'Tout est prêt.' : 'Enregistrement du dossier…') : `${v.pourcentage} % complété`;
  }

  /** `choisi` : décidé dans le bandeau ; `ajout` : une puce s'ajoute à la réponse actuelle, elle ne la remplace pas. */
  function changer(section, cle, valeur, { choisi = false, ajout = false } = {}) {
    const actuelle = (q[section] || {})[cle];
    let c = conflits.find((x) => x.section === section && x.cle === cle);
    if (!c && !choisi && !ajout && !pareil(actuelle, (affiche[section] || {})[cle]) && !pareil(actuelle, valeur)) {
      // Une réponse est arrivée dans ce champ sans que le conseiller l'ait vue : elle reste, il choisira.
      c = { section, cle, mien: valeur, serveur: actuelle === undefined ? null : actuelle, frappe: true };
      ajouterConflits([c]);
      signalerConflit();
      if (!enFrappe()) setTimeout(redessinerDoucement, 250);
    }
    if (c && c.frappe) { c.mien = valeur; if (pareil(valeur, c.serveur)) lever(c); else garderConflits(); dessinerConflits(); return; } // frappe en cours quand l'autre réponse est arrivée
    if (c) { lever(c); dessinerConflits(); } // réécrite en connaissance de cause
    affiche[section] = Object.assign({}, affiche[section], { [cle]: copier({ v: valeur }).v });
    q[section] = q[section] || {};
    q[section][cle] = valeur;
    sauverLocal();
    sauverServeur();
    etat.textContent = '…';
    if (section === 'offre' && cle === 'mode') dessiner(); else majLancer();
  }

  // ─── Champs ───
  let n = 0;
  let dictee = null;        // { rec, cle, montrer } pendant une dictée
  const zones = new Map();  // « section.cle » → champ de texte à l'écran
  const idc = () => 'qc-' + (++n);

  function champ(section, cle, etiquette, opts = {}) {
    const i = idc();
    const v = (q[section] || {})[cle];
    let input;
    if (opts.type === 'textarea') {
      input = h('textarea', { id: i, maxlength: opts.max || 600, rows: opts.lignes || 4, disabled: !editable });
      input.value = v || '';
    } else if (opts.type === 'select') {
      input = h('select', { id: i, disabled: !editable }, h('option', { value: '' }, '—'),
        opts.options.map(([val, lib]) => h('option', { value: val, selected: v === val }, lib)));
    } else {
      input = h('input', { id: i, type: opts.type || 'text', value: v || '', maxlength: opts.max || 200, autocomplete: 'off', disabled: !editable,
        inputmode: opts.inputmode || null });
    }
    const compteur = opts.max && opts.type === 'textarea' ? h('div', { class: 'compteur', 'aria-live': 'off' }, `${(v || '').length} / ${opts.max}`) : null;
    const signal = h('div', { class: 'aide', hidden: true, role: 'note' });
    input.addEventListener('input', () => {
      changer(section, cle, input.value);
      if (compteur) compteur.textContent = `${input.value.length} / ${opts.max}`;
    });
    if (opts.type === 'textarea' || !opts.type) {
      input.addEventListener('blur', () => {
        const r = k.questionnaireNettoyer({ texte: input.value || '' });
        signal.hidden = !r.retraits.length;
        signal.textContent = r.retraits.length ? 'Des coordonnées ont été repérées ici. Elles restent dans le dossier mais ne seront jamais transmises à la composition.' : '';
      });
    }
    const dictee = opts.type === 'textarea' && editable ? boutonDictee(input, section + '.' + cle) : null;
    zones.set(section + '.' + cle, input);
    return h('div', { class: 'champ' + (opts.interne ? ' interne' : '') },
      h('label', { for: i }, etiquette, opts.requis ? h('span', { class: 'requis', 'aria-hidden': 'true' }, ' *') : null, opts.requis ? h('span', { class: 'sr' }, ' (obligatoire)') : null),
      opts.aide ? h('div', { class: 'aide' }, opts.aide) : null,
      input, h('div', { class: 'rangee', style: { justifyContent: 'space-between' } }, dictee || h('span'), compteur || h('span')), signal);
  }

  function radios(section, cle, etiquette, options, opts = {}) {
    const nom = idc();
    const v = (q[section] || {})[cle];
    return h('fieldset', { class: 'champ', style: { border: 0, padding: 0, margin: 0 } },
      h('legend', { class: 'etiquette' }, etiquette, opts.requis ? h('span', { class: 'requis' }, ' *') : null),
      opts.aide ? h('div', { class: 'aide' }, opts.aide) : null,
      h('div', { class: 'choix' }, options.map(([val, lib]) => h('label', null,
        h('input', { type: 'radio', name: nom, value: String(val), checked: v === val, disabled: !editable,
          onchange: () => changer(section, cle, val) }), h('span', null, lib)))));
  }

  function puces(section, cle, etiquette, choix, aide) {
    const v = new Set((q[section] || {})[cle] || []);
    return h('fieldset', { class: 'champ', style: { border: 0, padding: 0, margin: 0 } },
      h('legend', { class: 'etiquette' }, etiquette), aide ? h('div', { class: 'aide' }, aide) : null,
      h('div', { class: 'puces' }, choix.map((c) => h('button', { type: 'button', class: 'puce', 'aria-pressed': String(v.has(c)), disabled: !editable,
        onclick: (e) => {
          // Le geste suit ce qui est affiché, et s'applique à la réponse actuelle (d'autres choix ont pu arriver).
          const mettre = e.currentTarget.getAttribute('aria-pressed') !== 'true';
          const v = new Set((q[section] || {})[cle] || []);
          if (mettre) v.add(c); else v.delete(c);
          e.currentTarget.setAttribute('aria-pressed', String(mettre));
          changer(section, cle, [...v], { ajout: true });
        } }, c))));
  }

  function liste(section, cle, etiquette, aide) {
    const i = idc();
    const input = h('input', { id: i, type: 'text', value: ((q[section] || {})[cle] || []).join(', '), disabled: !editable, autocomplete: 'off' });
    input.addEventListener('input', () => changer(section, cle, input.value.split(',').map((x) => x.trim()).filter(Boolean)));
    return h('div', { class: 'champ' }, h('label', { for: i }, etiquette), aide ? h('div', { class: 'aide' }, aide) : null, input);
  }

  function case_(section, cle, etiquette, aide, requis) {
    const i = idc();
    return h('div', { class: 'champ' }, h('label', { for: i, class: 'rangee', style: { alignItems: 'flex-start', flexWrap: 'nowrap' } },
      h('input', { id: i, type: 'checkbox', checked: !!(q[section] || {})[cle], disabled: !editable, onchange: (e) => changer(section, cle, e.target.checked) }),
      h('span', null, etiquette, requis ? h('span', { class: 'requis' }, ' *') : null)), aide ? h('div', { class: 'aide' }, aide) : null);
  }

  /* La dictée survit à un nouvel affichage : elle écrit dans le champ présent à
     l'écran, et son bouton l'arrête toujours. */
  function boutonDictee(cible, cle) {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return null;
    const b = h('button', { type: 'button', class: 'btn btn-petit', 'aria-pressed': 'false' }, '🎙 Dicter');
    const montrer = (active) => { b.setAttribute('aria-pressed', String(active)); b.textContent = active ? '■ Arrêter la dictée' : '🎙 Dicter'; };
    if (dictee && dictee.cle === cle) { dictee.montrer = montrer; montrer(true); }
    b.addEventListener('click', () => {
      if (dictee) { const meme = dictee.cle === cle; dictee.rec.stop(); if (meme) return; }
      const rec = new SR();
      const moi = { rec, cle, montrer };
      rec.lang = 'fr-FR'; rec.interimResults = false; rec.continuous = true;
      rec.onresult = (e) => {
        const zone = zones.get(cle) || cible;
        for (let j = e.resultIndex; j < e.results.length; j++) if (e.results[j].isFinal) {
          zone.value = (zone.value ? zone.value.trimEnd() + ' ' : '') + e.results[j][0].transcript.trim();
          zone.dispatchEvent(new Event('input'));
        }
      };
      rec.onend = () => {
        moi.montrer(false);
        if (dictee === moi) { dictee = null; redessinerDoucement(); }
      };
      dictee = moi;
      rec.start();
      montrer(true);
    });
    return b;
  }

  // ─── Étapes ───
  const ETAPES = [
    () => [
      h('div', { class: 'deux' },
        champ('defunt', 'prenom', 'Prénom d’usage', { requis: true, aide: 'Le prénom par lequel on l’appelait.' }),
        champ('defunt', 'nom', 'Nom de famille')),
      h('div', { class: 'deux' },
        champ('defunt', 'surnom', 'Surnom affectueux'),
        champ('defunt', 'prononciation', 'Prononciation du prénom', { aide: 'Écrivez-le comme il se dit : « Siobhan » → « Chivonne ». Seule la voix l’utilise.' })),
      radios('defunt', 'genre', 'Accord grammatical', [['il', 'il'], ['elle', 'elle'], ['iel', 'iel']], { requis: true, aide: 'Pour accorder les paroles.' }),
      h('div', { class: 'deux' },
        champ('defunt', 'naissance', 'Date de naissance', { type: 'date' }),
        champ('defunt', 'deces', 'Date du décès', { type: 'date' })),
      champ('defunt', 'lieux', 'Lieux de sa vie', { aide: 'Une ville, un village, une maison, un pays.' }),
      h('div', { class: 'deux' },
        champ('defunt', 'langues', 'Langue(s) parlée(s)'),
        champ('defunt', 'langue_refrain', 'Refrain dans une autre langue ?', { aide: 'Par exemple : en breton, en italien.' }))
    ],
    () => [
      h('div', { class: 'deux' }, champ('vie', 'metier', 'Métier', { requis: true, aide: 'Ou sa passion, si elle disait mieux qui il ou elle était.' }), champ('vie', 'passion', 'Passion')),
      puces('vie', 'traits', 'Trois traits de caractère', TRAITS, 'Choisissez, ou écrivez les vôtres juste en dessous.'),
      champ('vie', 'traits_libre', 'Autres traits, avec vos mots'),
      champ('vie', 'habitude', 'Une habitude qui lui ressemblait'),
      champ('vie', 'anecdote', 'Une anecdote', { type: 'textarea', max: 1500, lignes: 6, aide: 'Le souvenir qu’on raconte encore en famille.' }),
      champ('vie', 'phrase', 'Une phrase qu’il ou elle répétait'),
      champ('vie', 'aimait', 'Ce qu’il ou elle aimait'),
      liste('vie', 'proches', 'Proches à nommer dans la chanson', 'Séparés par des virgules. Ne les nommez qu’avec leur accord.'),
      case_('vie', 'proches_consentement', 'Les proches nommés ont donné leur accord.'),
      champ('vie', 'eviter', 'Sujets à éviter', { type: 'textarea', max: 600, lignes: 3, aide: 'La maladie, un conflit, un mot qui blesse : rien de ce qui est écrit ici ne sera abordé.' })
    ],
    () => [
      champ('musique', 'style', 'Style musical', { type: 'select', options: STYLES.map((s) => [s, s]), requis: true }),
      liste('musique', 'artistes', 'Artistes qu’il ou elle aimait', 'Pour comprendre l’ambiance seulement : aucun artiste n’est imité ni nommé dans la composition.'),
      (() => {
        const i = idc();
        const r = h('input', { id: i, type: 'range', min: 0, max: 100, step: 5, value: q.musique.energie == null ? 35 : q.musique.energie, disabled: !editable, 'aria-valuetext': '' });
        const lib = () => { const v = Number(r.value); return v < 30 ? 'Lente, intime' : v < 60 ? 'Modérée' : 'Élan, lumière'; };
        r.setAttribute('aria-valuetext', lib());
        const sortie = h('output', { for: i, class: 'petit' }, lib());
        r.addEventListener('input', () => { sortie.textContent = lib(); r.setAttribute('aria-valuetext', lib()); changer('musique', 'energie', Number(r.value)); });
        return h('div', { class: 'champ' }, h('label', { for: i }, 'Énergie'), r, sortie);
      })(),
      radios('musique', 'voix', 'Voix', [['homme', 'Voix d’homme'], ['femme', 'Voix de femme'], ['choeur', 'Chœur'], ['instrumental', 'Instrumental']], { requis: true }),
      puces('musique', 'instruments', 'Instruments souhaités', INSTRUMENTS),
      puces('musique', 'instruments_eviter', 'Instruments à éviter', INSTRUMENTS),
      radios('musique', 'duree', 'Durée', [['courte', 'Environ 2 min 30'], ['standard', 'Environ 3 min 30'], ['longue', 'Environ 4 min 30']]),
      h('p', { class: 'petit' }, 'Pour se faire une idée : ', h('a', { href: '/demos', target: '_blank', rel: 'noopener' }, 'écouter des compositions de la maison'), '.')
    ],
    () => [
      champ('ceremonie', 'rite', 'Rite', { type: 'select', options: RITES, aide: 'Les rites et textes sacrés possibles sont détaillés sur la page « Rites ».' }),
      champ('ceremonie', 'texte', 'Texte à intégrer (prière, poème, verset)', { type: 'textarea', max: 600, lignes: 3 }),
      champ('ceremonie', 'moment', 'Moment de diffusion', { type: 'select', options: MOMENTS.map((m) => [m, m]) }),
      champ('ceremonie', 'contraintes', 'Contraintes techniques du lieu', { type: 'textarea', max: 600, lignes: 2, interne: true, aide: 'Sonorisation, clé USB, durée maximale…' }),
      h('div', { class: 'deux' },
        champ('ceremonie', 'date_ceremonie', 'Date et heure de la cérémonie', { type: 'datetime-local' }),
        champ('ceremonie', 'date_limite', 'Chanson attendue au plus tard le', { type: 'datetime-local', requis: true }))
    ],
    () => [
      radios('message', 'ton', 'Le ton', TONS, { requis: true }),
      champ('message', 'refrain', 'Un mot ou une phrase pour le refrain'),
      champ('message', 'titre', 'Un titre, si la famille en a un'),
      radios('message', 'adresse', 'À qui parle la chanson ?', [['tu', 'À lui ou à elle (tu)'], ['il_elle', 'De lui ou d’elle (il, elle)'], ['nous', 'La famille, d’une seule voix (nous)']])
    ],
    () => [
      h('div', { class: 'alerte info' },
        'Les informations de ce dossier servent uniquement à composer la chanson et à la remettre à la famille (exécution du service demandé). ',
        'Elles sont conservées le temps nécessaire, jamais revendues, et la famille peut demander leur effacement à tout moment. ',
        h('a', { href: '/confidentialite', target: '_blank', rel: 'noopener' }, 'Politique de confidentialité'), '.'),
      case_('consentements', 'rgpd', 'La famille a été informée de l’usage de ces données et l’accepte.', null, true),
      radios('consentements', 'relecture_famille', 'La famille souhaite-t-elle relire les paroles ?', [[true, 'Oui'], [false, 'Non, le conseiller relit']], { requis: true }),
      case_('consentements', 'droit_image', 'Une photo pourra figurer sur la page mémorial (droit à l’image accordé).'),
      radios('consentements', 'visibilite', 'Page mémorial', [['lien', 'Lien privé (recommandé)'], ['code', 'Protégée par un code'], ['public', 'Publique'], ['non', 'Pas de page']], { requis: true,
        aide: 'La page n’est jamais indexée par les moteurs de recherche.' }),
      h('div', { class: 'rangee' }, h('button', { class: 'btn', type: 'button', onclick: recapPdf }, 'Récapitulatif (PDF)'))
    ],
    () => etapeOffre()
  ];

  function etapeOffre() {
    if (famille) {
      return [h('div', { class: 'carte filet-or' }, h('h3', null, 'Merci.'),
        h('p', { class: 'discret' }, 'Le questionnaire est rempli. Votre conseiller s’occupe de la suite et vous tiendra informés.'))];
    }
    const v = k.questionnaireValider(q);
    const s = ctx.me.services || {};
    const offres = ctx.me.offres || [];
    const codeIn = h('input', { type: 'text', id: 'code-promo', autocomplete: 'off', placeholder: 'Code promo', 'aria-describedby': 'code-retour', maxlength: 40 });
    const retour = h('div', { id: 'code-retour', class: 'aide', 'aria-live': 'polite' });
    let codeValide = null;
    const verifier = debounce(async () => {
      const c = codeIn.value.trim();
      codeValide = null;
      if (!c) { retour.textContent = ''; return; }
      try {
        const r = await ctx.donnees.promo(c);
        retour.textContent = r.message;
        codeValide = r.valide ? c : null;
      } catch (e) { retour.textContent = e.message; }
    }, 600);
    codeIn.addEventListener('input', verifier);

    const manquants = v.etapes.filter((e) => !e.complete);
    const bloc = [
      radios('offre', 'mode', 'Comment lancer la composition ?', [['payant', 'Composition réglée par l’agence'], ['essai', 'Composition d’essai offerte']], { requis: true,
        aide: s.essais_ouverts ? 'Une seule composition d’essai par agence, d’environ 2 min 30, écoutée par la maison avant livraison.' : 'Les compositions d’essai ne sont pas encore ouvertes.' }),
      q.offre.mode === 'payant' ? h('fieldset', { class: 'champ', style: { border: 0, padding: 0 } }, h('legend', { class: 'etiquette' }, 'Offre'),
        h('div', { class: 'grille' }, offres.map((o) => h('label', { class: 'carte', style: { cursor: 'pointer' } },
          h('input', { type: 'radio', name: 'offre', value: o.id, checked: q.offre.offre_id === o.id, disabled: !editable, onchange: () => { changer('offre', 'offre_id', o.id); dessiner(); } }),
          h('h3', null, o.nom), h('p', { class: 'petit' }, o.description), h('p', { class: 'mono' }, prix(o.prix_cents)))))) : null,
      q.offre.mode === 'payant' ? h('div', { class: 'champ' }, h('label', { for: 'code-promo' }, 'Code promo'), codeIn, retour) : null,
      s.mention_tva ? h('p', { class: 'petit' }, s.mention_tva) : null,
      manquants.length ? h('div', { class: 'alerte' }, h('strong', null, 'Il reste à compléter : '),
        manquants.map((e) => t('etapes')[e.n - 1]).join(', ')) : null,
      h('div', { class: 'rangee', style: { marginTop: '1rem' } },
        boutonLancer = h('button', { class: 'btn btn-or', type: 'button', id: 'btn-lancer', disabled: !v.complet || !editable || !id, onclick: async () => {
          try {
            await toutEnregistrer();
            // La famille a pu répondre depuis, ou remettre le dossier en brouillon en retirant une réponse.
            const f = await ctx.donnees.dossier(id);
            statut = f.dossier.status;
            if (f.questionnaire && f.questionnaire.version !== version) { await reunir(f); await toutEnregistrer(); }
            if (statut === 'brouillon') { await ctx.donnees.changerStatut(id, 'complet'); statut = 'complet'; }
            if (q.offre.mode === 'essai') {
              await ctx.donnees.essai(id, empreinteAppareil());
              toast('Composition d’essai accordée. La maison s’en occupe.');
            } else {
              const r = await ctx.donnees.checkout(id, codeValide || '');
              if (r.url) { location.href = r.url; return; }
              if (r.gratuit) toast('Code appliqué : composition offerte.');
            }
            ctx.aller('dossiers/' + id);
          } catch (e) { toast(e.message, { erreur: true }); }
        } }, q.offre.mode === 'essai' ? 'Demander la composition d’essai' : 'Valider et régler'),
        resteLancer = h('span', { class: 'petit' }, v.complet ? (id ? 'Tout est prêt.' : 'Enregistrement du dossier…') : `${v.pourcentage} % complété`))
    ];
    return bloc;
  }

  function empreinteAppareil() {
    let e = localStorage.getItem('melodia_pro_appareil');
    if (!e) { e = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join(''); localStorage.setItem('melodia_pro_appareil', e); }
    return e;
  }

  async function recapPdf() {
    const { recapitulatif } = await import('../pdf.js');
    recapitulatif(q, { famille, reference: id || 'brouillon' });
  }

  function majEtapes() {
    const v = k.questionnaireValider(q);
    vider(navEtapes);
    t('etapes').forEach((nom, i) => {
      const fait = v.etapes[i] && v.etapes[i].complete;
      navEtapes.append(h('li', null, h('button', { type: 'button', class: fait ? 'fait' : '', 'aria-current': etape === i + 1 ? 'step' : null,
        onclick: () => { etape = i + 1; dessiner(true); } }, h('span', { class: 'mono' }, String(i + 1)), ' ', nom, fait ? h('span', { class: 'sr' }, ' (complète)') : null)));
    });
  }

  function dessiner(focus) {
    n = 0;
    boutonLancer = null; resteLancer = null;
    majEtapes();
    vider(corps);
    zones.clear();
    affiche = copier(q);
    const h2 = h('h2', { tabindex: '-1' }, h('span', { class: 'mono discret' }, etape + ' / 7 · '), t('etapes')[etape - 1]);
    corps.append(h2, ...ETAPES[etape - 1]().filter(Boolean), // un bloc absent (null) n'écrit rien
      h('div', { class: 'rangee', style: { justifyContent: 'space-between', marginTop: '1.4rem' } },
        h('button', { class: 'btn', type: 'button', disabled: etape === 1, onclick: () => { etape--; dessiner(true); } }, '← ' + t('commun.precedent')),
        etape < 7 ? h('button', { class: 'btn btn-or', type: 'button', onclick: () => { etape++; dessiner(true); } }, t('commun.suivant') + ' →') : h('span')));
    if (dictee && !zones.has(dictee.cle)) dictee.rec.stop(); // étape suivante
    if (id) history.replaceState(null, '', '#/dossiers/' + id + '/questionnaire?etape=' + etape);
    if (focus) { h2.focus(); annoncer('Étape ' + etape + ' : ' + t('etapes')[etape - 1]); }
  }

  appliquerFamille();
  dessinerConflits();
  if (id && editable) {
    // L'appareil repart de l'état réuni : un choix déjà fait n'est pas reposé.
    if (garde && garde.donnees) await effacerConflits(id).catch(() => {}); // ancien format, repris ci-dessus
    await garderConflits();
    await garderLocal();
  }
  if (id && editable && !memes(q, base)) sauverServeur(); // saisie reprise de l'appareil

  // La file vient de partir : l'écran ouvert repart de ce que le serveur a reçu.
  const fileEnvoyee = (e) => { if (id && e.detail.includes(String(id))) enregistrer(); };
  window.addEventListener('melodia-file-envoyee', fileEnvoyee);
  return () => {
    window.removeEventListener('melodia-file-envoyee', fileEnvoyee);
    if (dictee) dictee.rec.stop();
    sortie = (async () => { await sauverLocal.flush(); await sauverServeur.flush(); await derniere; })().catch(() => {});
  };
}
