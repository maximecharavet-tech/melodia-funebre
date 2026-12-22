/* ═══════════════════════════════════════════════════════════════
   L'image d'ouverture de chaque page.

   Hors de l'accueil, les pages s'ouvraient sur un écran noir et un
   titre. Chacune a désormais sa scène, tirée du film d'accueil ou des
   illustrations de la maison : aucun visage de face, aucun texte
   incrusté. L'image est une vraie balise <img>, pas un fond CSS : le
   navigateur la découvre tout de suite et la charge en priorité.

   Fichiers : assets/img/tetes/<nom>-1280.webp (large) et -760.webp
   (cadrage 4:3 pour le téléphone).
   ═══════════════════════════════════════════════════════════════ */
const SCENES = {
  'offres.html': 'partition',
  'processus.html': 'carnet',
  'contact.html': 'bureau',
  'demos.html': 'vinyles',
  'rites.html': 'seuil',
  'qui-sommes-nous.html': 'mains',
  'rejoindre.html': 'piano',
  'professionnels.html': 'agence',
  'de-son-vivant.html': 'fenetre',
  'qr-code-memorial.html': 'stele',
  'chanson-hommage.html': 'piano',
  'musique-obseques.html': 'seuil',
  'musique-cremation.html': 'vinyles',
  'musique-sacem-obseques.html': 'partition',
  'musique-obseques-instrumentale.html': 'mains',
  'musique-ceremonie-civile.html': 'carnet',
  'chanson-pour-grand-parent-decede.html': 'fenetre',
  'chanson-pour-frere-soeur-decede.html': 'vinyles',
  'chanson-pour-mari-epouse-decede.html': 'bureau',
  'chanson-pour-ami-decede.html': 'mains'
};

function image(nom) {
  return `<div class="tete-scene" aria-hidden="true"><picture>` +
    `<source media="(max-width: 760px)" srcset="assets/img/tetes/${nom}-760.webp" width="760" height="570">` +
    `<img src="assets/img/tetes/${nom}-1280.webp" alt="" width="1280" height="720" fetchpriority="high" decoding="async">` +
    `</picture></div>`;
}

/* La scène se glisse dans la première section de la page. */
function habiller(fichier, corps) {
  const nom = SCENES[fichier];
  if (!nom) return corps;
  return corps.replace(/<section class="([^"]*)"([^>]*)>/, (_, classes, reste) =>
    `<section class="${classes} tete-image tete-${nom}"${reste}>${image(nom)}`);
}

module.exports = { habiller, SCENES };
