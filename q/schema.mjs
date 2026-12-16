/* Questionnaire famille — Melodia Funèbre.
   Mêmes sections et mêmes clés JSON que la console Pro
   (assets/js/pro/vues/questionnaire.js → pro_questionnaires.donnees) et que le
   PDF manuscrit (documents/melodia-questionnaire-famille.pdf, numéros n).
   Règles « indispensable » : celles du noyau Rust (melodia-pro-wasm/src/questionnaire.rs).

   Un écran = une chose à dire (GOV.UK « one thing per page ») : une question,
   parfois deux champs qui vont ensemble (prénom et nom, dates…).

   Jetons d'accord, remplacés quand la famille a répondu :
     {prenom} / {Prenom}  le prénom, sinon « la personne » / « La personne »
     {il} / {Il}          il, elle, iel — sinon « elle ou il »
     {e}                  accord : '', 'e', '·e', sinon '(e)'                   */

const TRAITS = ['généreux·se', 'drôle', 'discret·e', 'courageux·se', 'tendre', 'têtu·e', 'rieur·se', 'curieux·se', 'bricoleur·se', 'voyageur·se', 'fidèle', 'solaire'];
const INSTRUMENTS = ['piano', 'guitare', 'violon', 'violoncelle', 'cordes', 'accordéon', 'harpe', 'orgue', 'flûte', 'cornemuse', 'saxophone', 'batterie'];
const STYLES = ['Chanson française', 'Variété', 'Folk acoustique', 'Piano classique', 'Jazz doux', 'Gospel', 'Pop douce', 'Celtique', 'Bossa nova', 'Country', 'Orientale', 'Sacré / liturgique', 'Instrumental'];
const paires = (a) => a.map((x) => [x, x]);

export const ENERGIE = [[0, 'Très doux'], [25, 'Doux'], [50, 'Modéré'], [75, 'Allant'], [100, 'Entraînant']];

export const SECTIONS = [
  { id: 'defunt', n: 1, titre: 'La personne', sous: 'Commençons par son nom : pour la nommer juste, et la chanter juste.', ecrans: [
    { q: 'Comment s’appelait {prenom_ou_la_personne} ?', champs: [
      { n: '1.1', cle: 'prenom', lab: 'Prénom d’usage', req: true, aide: 'Le prénom par lequel on l’appelait.', auto: 'given-name', mots: true },
      { n: '1.2', cle: 'nom', lab: 'Nom de famille', auto: 'family-name', mots: true }
    ] },
    { q: 'Dans la chanson, on dira…', aide: 'Pour accorder les paroles.', champs: [
      { n: '1.5', cle: 'genre', lab: 'Accord', type: 'radio', req: true, options: [['elle', '« elle »'], ['il', '« il »'], ['iel', '« iel »']] }
    ] },
    { q: 'Comment l’appeliez-vous ?', champs: [
      { n: '1.3', cle: 'surnom', lab: 'Surnom affectueux', aide: 'Celui qu’employaient les proches.' },
      { n: '1.4', cle: 'prononciation', lab: 'Prononciation du prénom', aide: 'Si le prénom ne se dit pas comme il s’écrit : « Siobhan » se dit « Chivonne ».' }
    ] },
    { q: 'Ses dates', aide: 'Si vous le souhaitez.', champs: [
      { n: '1.6', cle: 'naissance', lab: 'Date de naissance', type: 'date', passe: true },
      { n: '1.7', cle: 'deces', lab: 'Date du décès', type: 'date', passe: true }
    ] },
    { q: 'Les lieux de sa vie', champs: [
      { n: '1.8', cle: 'lieux', lab: 'Lieux', type: 'texte', max: 600, lignes: 3, aide: 'Une ville, un village, une maison, un pays, la mer.', exemple: 'Ex. : Brest, la maison de Plougastel, la mer d’Iroise' }
    ] },
    { q: 'Les langues de sa vie', champs: [
      { n: '1.9', cle: 'langues', lab: 'Langue(s) parlée(s)', exemple: 'Ex. : Français, breton' },
      { n: '1.10', cle: 'langue_refrain', lab: 'Un refrain dans une autre langue ?', aide: 'Par exemple en breton, en italien, en arabe.' }
    ] }
  ] },
  { id: 'vie', n: 2, titre: 'Sa vie', sous: 'Les souvenirs qu’on raconte encore. C’est d’eux que naît le texte.', ecrans: [
    { q: '{Prenom}, dans la vie, c’était…', aide: 'Un métier, ou la passion qui disait le mieux qui {il} était.', champs: [
      { n: '2.1', cle: 'metier', lab: 'Métier', req: 'metier|passion', exemple: 'Ex. : Institutrice, marin pêcheur, boulanger…' },
      { n: '2.2', cle: 'passion', lab: 'Passion', exemple: 'Ex. : Le jardin, la pêche, la danse…' }
    ] },
    { q: 'Trois mots pour décrire {prenom}', champs: [
      { n: '2.3', cle: 'traits', lab: 'Traits de caractère', type: 'puces', options: paires(TRAITS), max: 3, req: 'traits|traits_libre', aide: 'Touchez-en trois, ou écrivez les vôtres.' },
      { n: '', cle: 'traits_libre', lab: 'Avec vos mots', exemple: 'Ex. : Un cœur d’or, une tête de mule' }
    ] },
    { q: 'Un souvenir que l’on raconte encore', champs: [
      { n: '2.5', cle: 'anecdote', lab: 'Une anecdote', type: 'texte', max: 1500, lignes: 7, aide: 'Avec ses détails : un lieu, une saison, un geste. Vous pouvez aussi la dicter avec le micro du clavier.', exemple: 'Je me souviens du jour où…' }
    ] },
    { q: 'Une habitude qui lui ressemblait', champs: [
      { n: '2.4', cle: 'habitude', lab: 'Habitude', type: 'texte', max: 600, lignes: 3 }
    ] },
    { q: 'Une phrase qu’{il} répétait', champs: [
      { n: '2.6', cle: 'phrase', lab: 'Phrase', aide: 'Avec ses mots à {lui}, même s’ils ne sont pas « beaux ».', exemple: 'Ex. : « On n’est pas venus pour souffrir »' }
    ] },
    { q: 'Ce que {prenom} aimait', champs: [
      { n: '2.7', cle: 'aimait', lab: 'Ce qu’{il} aimait', type: 'texte', max: 600, lignes: 3, aide: 'Un plat, un lieu, une saison, une équipe, un animal, une chanson…' }
    ] },
    { q: 'Des proches à nommer dans la chanson ?', champs: [
      { n: '2.8', cle: 'proches', lab: 'Prénoms', type: 'liste', aide: 'Séparés par des virgules.', exemple: 'Ex. : Paul, Marie, les petits-enfants' },
      { n: '', cle: 'proches_consentement', lab: 'Les proches nommés sont d’accord pour apparaître dans la chanson.', type: 'case', si: 'proches' }
    ] },
    { q: 'Ce qu’il vaut mieux ne pas aborder', champs: [
      { n: '2.9', cle: 'eviter', lab: 'Sujets à éviter', type: 'texte', max: 600, lignes: 3, aide: 'La maladie, un conflit, un mot qui blesse : rien de ce qui est écrit ici ne sera abordé.' }
    ] }
  ] },
  { id: 'musique', n: 3, titre: 'La musique', sous: 'Pour retrouver l’ambiance qu’{il} aurait aimée.', ecrans: [
    { q: 'Quelle musique lui ressemble ?', champs: [
      { n: '3.1', cle: 'style', lab: 'Style musical', type: 'radio', req: true, options: paires(STYLES) }
    ] },
    { q: 'Les artistes qu’{il} aimait', champs: [
      { n: '3.2', cle: 'artistes', lab: 'Artistes', type: 'liste', aide: 'Pour l’ambiance seulement : aucun artiste n’est imité ni nommé dans la composition.' }
    ] },
    { q: 'Plutôt douce, ou plutôt entraînante ?', champs: [
      { n: '3.3', cle: 'energie', lab: 'Énergie', type: 'energie' }
    ] },
    { q: 'Quelle voix pour chanter ?', champs: [
      { n: '3.4', cle: 'voix', lab: 'Voix', type: 'radio', req: true, options: [['femme', 'Une voix de femme'], ['homme', 'Une voix d’homme'], ['choeur', 'Un chœur'], ['instrumental', 'Sans paroles, instrumental']] }
    ] },
    { q: 'Des instruments à entendre ?', champs: [
      { n: '3.5', cle: 'instruments', lab: 'Souhaités', type: 'puces', options: paires(INSTRUMENTS), exclut: 'instruments_eviter' },
      { n: '', cle: 'instruments_eviter', lab: 'À éviter', type: 'puces', options: paires(INSTRUMENTS), exclut: 'instruments' }
    ] },
    { q: 'Quelle durée ?', champs: [
      { n: '3.6', cle: 'duree', lab: 'Durée', type: 'radio', options: [['courte', 'Environ 2 min 30'], ['standard', 'Environ 3 min 30'], ['longue', 'Environ 4 min 30']] }
    ] }
  ] },
  { id: 'ceremonie', n: 4, titre: 'La cérémonie', sous: 'Pour que la chanson trouve sa place le jour venu.', ecrans: [
    { q: 'La cérémonie sera…', champs: [
      { n: '4.1', cle: 'rite', lab: 'Rite', type: 'radio', options: [['civil', 'Civile ou laïque'], ['catholique', 'Catholique'], ['protestant', 'Protestante'], ['orthodoxe', 'Orthodoxe'], ['juif', 'Juive'], ['musulman', 'Musulmane'], ['bouddhiste', 'Bouddhiste'], ['hindou', 'Hindoue'], ['autre', 'Autre']] }
    ] },
    { q: 'Un texte à faire entendre ?', champs: [
      { n: '4.2', cle: 'texte', lab: 'Prière, poème ou verset', type: 'texte', max: 600, lignes: 4 }
    ] },
    { q: 'À quel moment sera-t-elle diffusée ?', champs: [
      { n: '4.3', cle: 'moment', lab: 'Moment', type: 'radio', options: paires(['Entrée', 'Recueillement', 'Hommage', 'Sortie', 'Crémation', 'Inhumation', 'Après la cérémonie']) }
    ] },
    { q: 'Réservé au conseiller', conseiller: true, champs: [
      { n: '4.4', cle: 'date_ceremonie', lab: 'Date et heure de la cérémonie', type: 'datetime-local' },
      { n: '4.5', cle: 'date_limite', lab: 'Chanson attendue au plus tard le', type: 'datetime-local', req: true },
      { n: '4.6', cle: 'contraintes', lab: 'Contraintes techniques du lieu', type: 'texte', max: 600, lignes: 2, aide: 'Sonorisation, clé USB, durée maximale…' }
    ] }
  ] },
  { id: 'message', n: 5, titre: 'Le message', sous: 'Ce que la chanson doit dire, et à qui.', ecrans: [
    { q: 'Quel ton pour la chanson ?', champs: [
      { n: '5.1', cle: 'ton', lab: 'Ton', type: 'radio', req: true, options: [['lumineux', 'Lumineux'], ['recueilli', 'Recueilli'], ['nostalgique', 'Nostalgique'], ['serein', 'Serein'], ['joyeux', 'Joyeux, une fête de la vie']] }
    ] },
    { q: 'À qui parle la chanson ?', champs: [
      { n: '5.4', cle: 'adresse', lab: 'Adresse', type: 'radio', options: [['tu', 'En s’adressant à {prenom} : « tu »'], ['il_elle', 'En parlant de {prenom} : « {il} »'], ['nous', 'La famille, d’une seule voix : « nous »']] }
    ] },
    { q: 'Des mots pour le refrain ?', champs: [
      { n: '5.2', cle: 'refrain', lab: 'Un mot ou une phrase pour le refrain', exemple: 'Ex. : Tu restes avec nous' },
      { n: '5.3', cle: 'titre', lab: 'Un titre, si vous en avez un' }
    ] }
  ] },
  { id: 'consentements', n: 6, titre: 'Vos accords', sous: 'Trois choix, et c’est terminé.', ecrans: [
    { q: 'L’usage de vos réponses', info: 'Vos réponses servent uniquement à composer la chanson et à vous la remettre. Elles sont conservées le temps nécessaire, jamais revendues, et vous pouvez demander leur effacement à tout moment. Les numéros de téléphone, adresses ou e-mails écrits dans vos réponses ne sont jamais transmis à la composition.', lienConfidentialite: true, champs: [
      { n: '6.1', cle: 'rgpd', lab: 'J’ai lu ces informations et je les accepte.', type: 'case', req: true }
    ] },
    { q: 'Relire les paroles avant la musique ?', champs: [
      { n: '6.2', cle: 'relecture_famille', lab: 'Relecture', type: 'radio', req: true, options: [[true, 'Oui, nous souhaitons les relire'], [false, 'Non, notre conseiller s’en charge']] }
    ] },
    { q: 'Une page en souvenir ?', aide: 'Une page où écouter la chanson, ouverte par un QR code. Elle n’est jamais indexée par les moteurs de recherche.', champs: [
      { n: '6.4', cle: 'visibilite', lab: 'Page mémorial', type: 'radio', req: true, options: [['lien', 'Oui, accessible par lien privé (recommandé)'], ['code', 'Oui, protégée par un code'], ['public', 'Oui, publique'], ['non', 'Non, pas de page']] },
      { n: '6.3', cle: 'droit_image', lab: 'Une photo pourra figurer sur cette page.', type: 'case', si: 'visibilite!=non' }
    ] }
  ] }
];

const vide = (v) => v == null || (Array.isArray(v) ? v.length === 0 : String(v).trim() === '');

/** Accorde un texte au prénom et au genre déjà donnés. */
export function accorder(texte, donnees) {
  const def = (donnees && donnees.defunt) || {};
  const prenom = String(def.prenom || '').trim();
  const g = def.genre;
  const il = g === 'il' ? 'il' : g === 'elle' ? 'elle' : g === 'iel' ? 'iel' : 'elle ou il';
  const lui = g === 'il' ? 'lui' : g === 'elle' ? 'elle' : g === 'iel' ? 'iel' : 'elle ou lui';
  const e = g === 'il' ? '' : g === 'elle' ? 'e' : g === 'iel' ? '·e' : '(e)';
  const maj = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  return String(texte)
    .replace(/\{prenom_ou_la_personne\}/g, prenom ? maj(prenom) : 'la personne que vous avez aimée')
    .replace(/\{prenom\}/g, prenom ? maj(prenom) : 'la personne')
    .replace(/\{Prenom\}/g, prenom ? maj(prenom) : 'La personne')
    .replace(/qu’\{il\}/g, il === 'elle ou il' ? 'qu’elle ou il' : (/^[aeiouy]/.test(il) ? 'qu’' + il : 'que ' + il))
    .replace(/\{Il\}/g, maj(il)).replace(/\{il\}/g, il)
    .replace(/\{lui\}/g, lui).replace(/\{e\}/g, e);
}

/** Le champ est-il visible, selon sa condition `si` ? */
export function visible(champ, section) {
  if (!champ.si) return true;
  const [cle, val] = champ.si.split('!=');
  if (val != null) return section[cle] !== val && !vide(section[cle]);
  return !vide(section[cle]);
}

/** Écrans à parcourir : sans ceux du conseiller, sauf en mode conseiller. */
export function parcours(conseiller = false) {
  const out = [];
  for (const s of SECTIONS) {
    out.push({ type: 'section', section: s });
    s.ecrans.forEach((e, i) => { if (conseiller || !e.conseiller) out.push({ type: 'question', section: s, ecran: e, i }); });
  }
  return out;
}

/** Même règle que verifier_etape() du noyau Rust : clés manquantes « section.cle ». */
export function manquants(donnees, { conseiller = false } = {}) {
  const q = donnees || {};
  const m = [];
  const e = (s) => q[s] || {};
  if (vide(e('defunt').prenom)) m.push('defunt.prenom');
  if (vide(e('defunt').genre)) m.push('defunt.genre');
  if (vide(e('vie').metier) && vide(e('vie').passion)) m.push('vie.metier');
  if (vide(e('vie').traits) && vide(e('vie').traits_libre)) m.push('vie.traits');
  if (!vide(e('vie').proches) && e('vie').proches_consentement !== true) m.push('vie.proches_consentement');
  if (vide(e('musique').style)) m.push('musique.style');
  if (vide(e('musique').voix)) m.push('musique.voix');
  if (conseiller && vide(e('ceremonie').date_limite)) m.push('ceremonie.date_limite');
  if (vide(e('message').ton)) m.push('message.ton');
  if (e('consentements').rgpd !== true) m.push('consentements.rgpd');
  if (typeof e('consentements').relecture_famille !== 'boolean') m.push('consentements.relecture_famille');
  if (vide(e('consentements').visibilite)) m.push('consentements.visibilite');
  return m;
}

/** L'écran contient-il une réponse indispensable manquante ? */
export function ecranManque(ecran, section, liste) {
  return ecran.champs.some((c) => liste.includes(section.id + '.' + c.cle));
}

/** Libellé lisible d'une réponse, pour le récapitulatif. */
export function lisible(champ, valeur, donnees) {
  if (vide(valeur) && valeur !== false) return '';
  if (champ.type === 'case') return valeur === true ? 'Oui' : '';
  if (champ.type === 'energie') {
    const p = ENERGIE.reduce((a, b) => (Math.abs(b[0] - valeur) < Math.abs(a[0] - valeur) ? b : a));
    return p[1];
  }
  if (champ.options) {
    const libelle = (v) => { const o = champ.options.find((x) => x[0] === v); return o ? accorder(o[1], donnees) : String(v); };
    return Array.isArray(valeur) ? valeur.map(libelle).join(', ') : libelle(valeur);
  }
  if (Array.isArray(valeur)) return valeur.join(', ');
  if (champ.type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(valeur)) {
    const [a, mo, j] = valeur.split('-');
    return j + '/' + mo + '/' + a;
  }
  return String(valeur);
}

export const NB_SECTIONS = SECTIONS.length;
