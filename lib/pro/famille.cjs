// Lien famille — règles communes à /api/pro/dossiers (côté agence) et
// /api/pro/famille (côté famille, sans compte).
//
// Le code : 10 caractères Crockford (≈ 50 bits), affiché « XXXXX-XXXXX ».
// Saisi à la main, il tolère espaces, tirets, minuscules, et les confusions
// O → 0, I/L → 1 (règle Crockford). Il n'est stocké que par empreinte.
'use strict';
const { jetonAleatoire, empreinte } = require('./socle.cjs');

const LONGUEUR = 10;
const DUREE_JOURS = 30;
// Envois de la famille regroupés dans une même version pendant ce délai.
const FENETRE_VERSION_MS = 15 * 60_000;

/** Sections que la famille peut écrire. `offre` (prix, paiement) n'y est jamais. */
const SECTIONS = ['defunt', 'vie', 'musique', 'ceremonie', 'message', 'consentements'];

/** Champs tenus par le conseiller : jamais montrés ni écrits par la famille. */
const CONSEILLER = { ceremonie: ['date_ceremonie', 'date_limite', 'contraintes'] };

function normaliserCode(brut) {
  const s = String(brut || '').toUpperCase().replace(/[\s-]/g, '')
    .replace(/O/g, '0').replace(/[IL]/g, '1');
  return /^[0-9A-HJKMNP-TV-Z]{10}$/.test(s) ? s : null;
}

function genererCode() {
  return jetonAleatoire(LONGUEUR);
}

function afficherCode(code) {
  return code.slice(0, 5) + '-' + code.slice(5);
}

function empreinteCode(code, env = process.env) {
  return empreinte('famille|' + code, env.PRO_EMPREINTE_SEL || '');
}

function estObjet(v) {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/** Ce que la famille voit : ses sections, sans les champs du conseiller. */
function vueFamille(donnees) {
  const d = estObjet(donnees) ? donnees : {};
  const out = {};
  for (const s of SECTIONS) {
    const sec = estObjet(d[s]) ? Object.assign({}, d[s]) : {};
    for (const k of CONSEILLER[s] || []) delete sec[k];
    out[s] = sec;
  }
  return out;
}

/**
 * Fusionne ce qu'envoie la famille avec la dernière version du serveur :
 * la famille remplace ses sections ; l'offre et les champs du conseiller
 * restent ceux du serveur, quoi que contienne l'envoi.
 */
function fusionner(serveur, envoi) {
  const base = estObjet(serveur) ? JSON.parse(JSON.stringify(serveur)) : {};
  const e = estObjet(envoi) ? envoi : {};
  for (const s of SECTIONS) {
    if (!estObjet(e[s])) continue;
    const garde = {};
    for (const k of CONSEILLER[s] || []) {
      if (estObjet(base[s]) && base[s][k] !== undefined) garde[k] = base[s][k];
    }
    const sec = Object.assign({}, e[s]);
    for (const k of CONSEILLER[s] || []) delete sec[k];
    base[s] = Object.assign(sec, garde);
  }
  return base;
}

/** Manquants côté famille : ceux du noyau, moins les champs du conseiller. */
function manquantsFamille(validation) {
  const conseiller = new Set();
  for (const [s, ks] of Object.entries(CONSEILLER)) for (const k of ks) conseiller.add(s + '.' + k);
  const out = [];
  for (const e of (validation && validation.etapes) || []) {
    if (!SECTIONS.includes(e.nom)) continue;
    for (const m of e.manquants || []) if (!conseiller.has(m)) out.push(m);
  }
  return out;
}

module.exports = {
  FENETRE_VERSION_MS,
  LONGUEUR, DUREE_JOURS, SECTIONS, CONSEILLER,
  normaliserCode, genererCode, afficherCode, empreinteCode, vueFamille, fusionner, manquantsFamille
};
