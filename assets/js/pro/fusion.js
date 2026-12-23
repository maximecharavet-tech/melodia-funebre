// ═══════════════════════════════════════════════════════════════
// Le conseiller et la famille remplissent le même questionnaire, parfois
// en même temps. Fusion à trois côtés, champ par champ :
//   base    — ce que la console avait lu ;
//   mien    — ce que le conseiller a saisi depuis ;
//   serveur — ce qui est arrivé entre-temps.
// Un champ changé d'un seul côté est pris tel quel. Changé des deux côtés
// et différemment, la valeur du serveur reste et le conseiller choisit.
// Module pur : aucun DOM, aucun réseau.
// ═══════════════════════════════════════════════════════════════

export function vierge() {
  return { defunt: {}, vie: { traits: [] }, musique: { energie: 35, instruments: [], instruments_eviter: [], artistes: [] }, ceremonie: {}, message: {}, consentements: {}, offre: {} };
}

export const copier = (x) => JSON.parse(JSON.stringify(x == null ? {} : x));
const objet = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const vide = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
/** Une réponse vide, absente ou en liste vide, c'est la même chose. */
const net = (v) => (vide(v) ? '' : JSON.stringify(typeof v === 'string' ? v.trim() : v));
const cles = (...o) => [...new Set(o.flatMap((x) => Object.keys(objet(x))))];

/** Même réponse, aux espaces et aux vides près. */
export const pareil = (a, b) => net(a) === net(b);

/** `envoyes` : saisies d'ici parties sans confirmation. Les retrouver au serveur n'est pas « changé ailleurs ». */
export function fusion3(base, mien, serveur, envoyes = []) {
  const donnees = {};
  const conflits = []; // [{ section, cle, mien, serveur }]
  for (const section of cles(base, mien, serveur)) {
    const b = objet(objet(base)[section]), m = objet(objet(mien)[section]), s = objet(objet(serveur)[section]);
    const out = (donnees[section] = {});
    for (const cle of cles(b, m, s)) {
      const change = net(m[cle]) !== net(b[cle]);
      const ailleurs = net(s[cle]) !== net(b[cle]) && !envoyes.some((x) => net(s[cle]) === net(objet(objet(x)[section])[cle]));
      const garde = change && !ailleurs ? m[cle] : s[cle];
      if (change && ailleurs && net(m[cle]) !== net(s[cle])) conflits.push({ section, cle, mien: m[cle] === undefined ? null : dup(m[cle]), serveur: s[cle] === undefined ? null : dup(s[cle]) });
      if (garde !== undefined) out[cle] = dup(garde);
    }
  }
  return { donnees, conflits };
}
const dup = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/** Mêmes réponses, aux vides près. */
export function memes(a, b) {
  return !ecarts(a, b).length;
}

/** Réponses de `a` qui ne sont pas dans `b`. */
export function ecarts(a, b) {
  return cles(a, b).flatMap((section) => cles(objet(a)[section], objet(b)[section])
    .filter((cle) => net(objet(objet(a)[section])[cle]) !== net(objet(objet(b)[section])[cle]))
    .map((cle) => ({ section, cle, valeur: objet(objet(a)[section])[cle] })));
}

export const LIBELLES = {
  defunt: { prenom: 'Prénom d’usage', nom: 'Nom de famille', surnom: 'Surnom affectueux', prononciation: 'Prononciation du prénom', genre: 'Accord grammatical', naissance: 'Date de naissance', deces: 'Date du décès', lieux: 'Lieux de sa vie', langues: 'Langues parlées', langue_refrain: 'Langue du refrain' },
  vie: { metier: 'Métier', passion: 'Passion', traits: 'Traits de caractère', traits_libre: 'Autres traits', habitude: 'Habitude', anecdote: 'Anecdote', phrase: 'Phrase qu’il ou elle répétait', aimait: 'Ce qu’il ou elle aimait', proches: 'Proches à nommer', proches_consentement: 'Accord des proches nommés', eviter: 'Sujets à éviter' },
  musique: { style: 'Style musical', artistes: 'Artistes aimés', energie: 'Énergie', voix: 'Voix', instruments: 'Instruments souhaités', instruments_eviter: 'Instruments à éviter', duree: 'Durée' },
  ceremonie: { rite: 'Rite', texte: 'Texte à intégrer', moment: 'Moment de diffusion', contraintes: 'Contraintes du lieu', date_ceremonie: 'Date de la cérémonie', date_limite: 'Chanson attendue le' },
  message: { ton: 'Ton', refrain: 'Mot du refrain', titre: 'Titre', adresse: 'À qui parle la chanson' },
  consentements: { rgpd: 'Accord sur les données', relecture_famille: 'Relecture par la famille', droit_image: 'Droit à l’image', visibilite: 'Page mémorial' },
  offre: { mode: 'Mode de composition', offre_id: 'Offre' }
};
export const libelle = (section, cle) => (LIBELLES[section] || {})[cle] || cle;

const VALEURS = {
  'musique.voix': { homme: 'Voix d’homme', femme: 'Voix de femme', choeur: 'Chœur', instrumental: 'Instrumental' },
  'musique.duree': { courte: 'Environ 2 min 30', standard: 'Environ 3 min 30', longue: 'Environ 4 min 30' },
  'message.adresse': { tu: 'À lui ou à elle (tu)', il_elle: 'De lui ou d’elle (il, elle)', nous: 'La famille (nous)' },
  'consentements.visibilite': { lien: 'Lien privé', code: 'Protégée par un code', public: 'Publique', non: 'Pas de page' }
};
export function valeurLisible(section, cle, v) {
  if (vide(v)) return 'sans réponse';
  if (typeof v === 'boolean') return v ? 'Oui' : 'Non';
  if (cle === 'energie') return v + ' sur 100';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(8, 10) + '/' + v.slice(5, 7) + '/' + v.slice(0, 4) + (v[10] === 'T' ? ' à ' + v.slice(11, 16) : '');
  return (VALEURS[section + '.' + cle] || {})[v] || String(v);
}
