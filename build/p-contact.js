const { ICON, MAIL } = require('./gen.js');
const P = require('./parts.js');
const { FAQ } = require('./data.js');

/* Le formulaire est la page : il se voit dès l'ouverture, sans défiler.
   Il part chez Julie (api/lead.js, type « contact »). Aucun numéro n'est
   affiché tant que la maison n'en publie pas : la page n'invite donc pas
   à appeler, elle propose d'être rappelé. */
const OBJETS = [
  ['Commander un hommage', 'Un hommage'],
  ['Devenir agence partenaire', 'Un partenariat'],
  ['Question sur une commande en cours', 'Ma commande'],
  ['Autre', 'Autre chose']
];

module.exports = {
  file: 'contact.html',
  title: 'Nous contacter — réponse sous 2 h ouvrées | Melodia Funèbre',
  desc: "Écrivez à Melodia Funèbre : une personne de la maison lit votre message et vous répond sous deux heures ouvrées. Cérémonies imminentes traitées en priorité.",
  jsonld: [P.jsonldFil('Nous joindre', '/contact')],
  scripts: ['assets/js/contact.js'],
  body: `
  <section class="page-head contact-tete">
    <div class="wrap contact-duo">
      <div class="contact-mots">
        <div class="eyebrow reveal in">Nous écrire</div>
        <h1 class="h-hero reveal in reveal-d1">Écrivez-nous.<br><em>Quelqu'un vous répond.</em></h1>
        <p class="lead reveal in reveal-d2">Pas de robot, pas de standard. Votre message arrive directement chez une personne de la maison, qui le lit et vous répond elle-même.</p>
        <ul class="contact-gages reveal in reveal-d3">
          <li>${ICON.clock}<span><b>Réponse sous deux heures ouvrées</b>Les cérémonies imminentes passent en premier, sept jours sur sept.</span></li>
          <li>${ICON.shield}<span><b>Rien à préparer</b>Quelques mots suffisent. Nous vous poserons les bonnes questions.</span></li>
          <li>${ICON.phone}<span><b>Vous préférez parler ?</b><button type="button" class="lien-or" data-rappel>Laissez votre numéro, nous vous rappelons</button></span></li>
        </ul>
      </div>

      <div class="contact-carte">
        <form id="ct-form" data-mail="${MAIL}" novalidate>
          <fieldset class="ct-choix">
            <legend class="field-label">Votre message concerne</legend>
            <div class="ct-puces">
${OBJETS.map(([v, l], i) => `              <label><input type="radio" name="objet" value="${v}"${i ? '' : ' checked'}><span>${l}</span></label>`).join('\n')}
            </div>
          </fieldset>
          <div class="field"><label class="field-label" for="ct-name">Votre nom</label><input class="field-input" id="ct-name" name="nom" autocomplete="name" required aria-describedby="ct-name-err"><div class="field-err" id="ct-name-err"></div></div>
          <div class="field-row">
            <div class="field"><label class="field-label" for="ct-email">Votre email</label><input class="field-input" id="ct-email" name="email" type="email" inputmode="email" autocomplete="email" required aria-describedby="ct-email-err"><div class="field-err" id="ct-email-err"></div></div>
            <div class="field"><label class="field-label" for="ct-tel">Téléphone <i>facultatif</i></label><input class="field-input" id="ct-tel" name="tel" type="tel" inputmode="tel" autocomplete="tel"></div>
          </div>
          <div class="field">
            <label class="field-label" for="ct-msg-txt">Votre message</label>
            <textarea class="field-area" id="ct-msg-txt" name="message" rows="4" required aria-describedby="ct-msg-txt-err" placeholder="De qui s'agit-il, et quand a lieu la cérémonie ?"></textarea>
            <div class="field-err" id="ct-msg-txt-err"></div>
          </div>
          <label class="ct-urgent"><input type="checkbox" id="ct-urgent" name="urgent"><span>La cérémonie a lieu dans moins de 72 heures</span></label>
          <div class="ct-piege" aria-hidden="true"><label for="ct-site">Ne pas remplir</label><input id="ct-site" name="site_web" tabindex="-1" autocomplete="off"></div>
          <div class="form-msg" id="ct-msg" role="alert"></div>
          <button class="btn btn-gold btn-lg btn-block" type="submit" id="ct-send">Envoyer mon message</button>
          <p class="note-inline">Vos coordonnées servent uniquement à vous répondre. <a href="/confidentialite">Confidentialité</a></p>
        </form>
        <div class="ct-ok" id="ct-ok" tabindex="-1" hidden>
          <span class="ct-ok-rond">${ICON.check}</span>
          <h2 class="h-xl">Votre message<br><em>est arrivé.</em></h2>
          <p>Nous vous répondons sous deux heures ouvrées à <b id="ct-ok-email"></b>. Un accusé de réception vient de partir à cette adresse.</p>
          <a href="/demos" class="btn btn-outline">Écouter un hommage en attendant</a>
        </div>
        <noscript><p class="note-inline">Sans JavaScript, écrivez-nous à <a href="mailto:${MAIL}">${MAIL}</a>.</p></noscript>
      </div>
    </div>
  </section>

  <section class="section section-light">
    <div class="wrap-tight">
      <div class="center reveal" style="margin-bottom:2.5rem;">
        <div class="eyebrow">Réponses rapides</div>
        <h2 class="h-xl">Peut-être <em>déjà ici.</em></h2>
      </div>
      <div class="reveal">
${P.faq([FAQ[0], FAQ[1], FAQ[3], FAQ[6]])}
      </div>
    </div>
  </section>

  <section class="section">
    <div class="wrap">
      <div class="contact-pro reveal">
        <div>
          <div class="eyebrow">Pompes funèbres</div>
          <h2 class="h-xl">Vous dirigez <em>une agence ?</em></h2>
          <p class="lead" style="margin-top:1rem;">Les conditions du partenariat, vos revenus estimés et la brochure sont sur une page faite pour vous.</p>
        </div>
        <a href="/professionnels" class="btn btn-gold btn-lg">Voir la page professionnels</a>
      </div>
    </div>
  </section>`
};
