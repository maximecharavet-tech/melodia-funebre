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

/** Champs que la famille peut écrire, avec leur type (tiré de q/schema.mjs). */
const CHAMPS = require('./famille-champs.json');

/**
 * Valeur acceptée pour un champ de la famille, nettoyée ; `undefined` si la
 * valeur ne correspond pas au type (elle est alors ignorée, jamais écrite).
 */
function valeurPermise(spec, v) {
  if (!spec || v == null) return undefined;
  switch (spec.t) {
    case 'ligne': case 'texte':
      return typeof v === 'string' && v.trim() && v.length <= spec.max ? v.trim() : undefined;
    case 'liste':
      if (!Array.isArray(v) || v.length > spec.max) return undefined;
      if (!v.every((x) => typeof x === 'string' && x.trim() && x.length <= spec.long)) return undefined;
      return v.length ? v.map((x) => x.trim()) : undefined;
    case 'radio':
      return spec.options.includes(v) ? v : undefined;
    case 'puces': {
      if (!Array.isArray(v)) return undefined;
      const ok = [...new Set(v.filter((x) => spec.options.includes(x)))];
      if (!ok.length || (spec.max && ok.length > spec.max)) return undefined;
      return ok;
    }
    case 'energie':
      return Number.isInteger(v) && v >= spec.min && v <= spec.max ? v : undefined;
    case 'case':
      return typeof v === 'boolean' ? v : undefined;
    case 'date':
      return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) ? v : undefined;
    default:
      return undefined;
  }
}

/**
 * Fusionne ce qu'envoie la famille avec la dernière version du serveur.
 * La famille n'écrit que les champs de CHAMPS ; l'offre, les champs du
 * conseiller et toute autre clé restent ceux du serveur.
 *
 * Avec `touches` (liste « section.cle »), seuls ces champs changent : posés
 * s'ils sont dans l'envoi, retirés sinon. Deux appareils qui remplissent des
 * questions différentes, ou le conseiller qui corrige un prénom, ne s'écrasent
 * plus. Sans `touches` (ancien client), chaque section envoyée remplace les
 * champs famille de la section.
 *
 * Avec `avant` (« section.cle » → réponses que la personne a vues dans ce
 * champ, ou déjà envoyées), une réponse arrivée entre-temps et jamais vue
 * n'est pas écrasée : le champ est nommé dans `differes`, l'appli demande.
 */
function fusionner(serveur, envoi, touches, refuses, avant, differes) {
  const base = estObjet(serveur) ? JSON.parse(JSON.stringify(serveur)) : {};
  const e = estObjet(envoi) ? envoi : {};
  // Absent de l'envoi : retiré. Présent mais hors type : ignoré, la valeur du
  // serveur reste (une saisie douteuse n'efface jamais une réponse).
  const poser = (s, k) => {
    const spec = (CHAMPS[s] || {})[k];
    if (!spec) return;
    const sec = estObjet(base[s]) ? base[s] : (base[s] = {});
    const brut = estObjet(e[s]) ? e[s][k] : undefined;
    const vus = estObjet(avant) && Object.prototype.hasOwnProperty.call(avant, s + '.' + k) ? avant[s + '.' + k] : null;
    if (Array.isArray(vus) && Array.isArray(differes)) {
      const net = (v) => {
        if (v == null || (v === false && spec.t === 'case') || (Array.isArray(v) && !v.length) || (typeof v === 'string' && !v.trim())) return '';
        const p = valeurPermise(spec, v);
        return JSON.stringify(p === undefined ? v : p); // réponse du conseiller hors du choix proposé : comparée telle quelle
      };
      const actuelle = net(sec[k]);
      if (actuelle !== net(brut) && !vus.slice(0, 12).some((v) => net(v) === actuelle)) { differes.push(s + '.' + k); return; }
    }
    const vide = brut == null || brut === '' || (Array.isArray(brut) && !brut.length);
    if (vide) { delete sec[k]; return; }
    // Le conseiller a coché plus de choix que le maximum : en retirer un reste permis.
    const allege = spec.t === 'puces' && Array.isArray(brut) && Array.isArray(sec[k]) && brut.length < sec[k].length && brut.every((x) => sec[k].includes(x));
    const v = valeurPermise(allege ? Object.assign({}, spec, { max: 0 }) : spec, brut);
    if (v !== undefined) sec[k] = v;
    // Refusé, ou gardé en partie (option inconnue d'une puce) : on le dit.
    const partiel = v !== undefined && spec.t === 'puces' && Array.isArray(brut) && v.length < new Set(brut).size;
    if ((v === undefined || partiel) && Array.isArray(refuses)) refuses.push(s + '.' + k);
  };
  if (Array.isArray(touches)) {
    for (const t of touches.slice(0, 200)) {
      const [s, k] = String(t).split('.');
      if (SECTIONS.includes(s) && Object.prototype.hasOwnProperty.call(CHAMPS[s] || {}, k)) poser(s, k);
    }
    return base;
  }
  for (const s of SECTIONS) {
    if (!estObjet(e[s])) continue;
    for (const k of Object.keys(CHAMPS[s] || {})) poser(s, k);
  }
  return base;
}

/**
 * Le courriel à l'agence a-t-il échoué pour une raison passagère (réseau,
 * 5xx, 429) ? Faux pour « non configuré » ou une adresse refusée : réessayer
 * n'y changerait rien.
 */
function envoiPassager(r) {
  if (!r || r.ok !== false) return false;
  if (r.code === 'NOT_CONFIGURED') return false;
  if (r.status == null) return !!r.error;
  return r.status === 0 || r.status === 429 || r.status >= 500;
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
  LONGUEUR, DUREE_JOURS, SECTIONS, CONSEILLER, CHAMPS,
  valeurPermise, normaliserCode, genererCode, afficherCode, empreinteCode, vueFamille, fusionner, manquantsFamille, envoiPassager
};
