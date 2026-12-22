/* ═══════════════════════════════════════════════════════════════
   contact.js — Le formulaire de la page Contact

   Le message part au serveur (/api/lead), qui le remet à Julie et
   renvoie un accusé de réception au visiteur. L'ancien formulaire
   ouvrait la messagerie du visiteur : sur un téléphone sans compte
   courriel configuré, il ne se passait rien, et la demande était perdue.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var form = document.getElementById('ct-form');
  if (!form) return;
  var MAIL = form.getAttribute('data-mail');
  var bouton = document.getElementById('ct-send');
  var msg = document.getElementById('ct-msg');
  var champ = function (id) { return document.getElementById(id); };
  var val = function (id) { var e = champ(id); return e ? e.value.trim() : ''; };

  var REGLES = [
    ['ct-name', function (v) { return !!v; }, 'Indiquez votre nom.'],
    ['ct-email', function (v) { return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v); }, 'Indiquez un email valide, pour que nous puissions vous répondre.'],
    ['ct-msg-txt', function (v) { return !!v; }, 'Écrivez quelques mots, même très courts.']
  ];

  function marquer(regle) {
    var el = champ(regle[0]), ok = regle[1](el.value.trim());
    el.classList.toggle('invalid', !ok);
    el.setAttribute('aria-invalid', ok ? 'false' : 'true');
    champ(regle[0] + '-err').textContent = ok ? '' : regle[2];
    return ok;
  }
  /* L'erreur s'efface dès que le champ est juste, pas au prochain envoi. */
  REGLES.forEach(function (r) {
    champ(r[0]).addEventListener('input', function () {
      if (this.classList.contains('invalid')) marquer(r);
    });
  });

  function dire(html, type) {
    msg.className = 'form-msg' + (type ? ' ' + type : '');
    msg.innerHTML = html || '';
  }

  function secours(d) {
    var corps = ['Nom : ' + d.nom, 'Email : ' + d.email, d.tel ? 'Téléphone : ' + d.tel : '',
      'Demande : ' + d.objet, '', d.message].filter(function (x, i) { return x || i === 4; }).join('\n');
    return 'mailto:' + MAIL + '?subject=' + encodeURIComponent('[Site] ' + d.objet) +
      '&body=' + encodeURIComponent(corps);
  }

  form.addEventListener('submit', async function (ev) {
    ev.preventDefault();
    dire('');
    var fautes = REGLES.filter(function (r) { return !marquer(r); });
    if (fautes.length) { champ(fautes[0][0]).focus(); return; }

    var choix = form.querySelector('input[name="objet"]:checked');
    var d = {
      type: 'contact',
      nom: val('ct-name'), email: val('ct-email'), tel: val('ct-tel'),
      objet: choix ? choix.value : 'Autre',
      message: val('ct-msg-txt'),
      urgent: champ('ct-urgent').checked,
      site_web: val('ct-site'),
      page: location.pathname
    };

    bouton.disabled = true;
    bouton.classList.add('is-loading');
    try {
      var r = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(d)
      });
      if (r.status === 429) {
        dire('Plusieurs messages viennent déjà de partir. Patientez dix minutes avant d’en envoyer un autre.', 'err');
        return;
      }
      if (!r.ok) throw new Error('relais');
      form.hidden = true;
      var fin = champ('ct-ok');
      champ('ct-ok-email').textContent = d.email;
      fin.hidden = false;
      fin.focus();
    } catch (e) {
      /* Le message n'est jamais perdu : il reste dans le formulaire, et
         un lien le remet tel quel à la messagerie du visiteur. */
      dire('L’envoi n’a pas abouti. Votre message est toujours là : réessayez, ou <a>envoyez-le depuis votre messagerie</a>.', 'err');
      msg.querySelector('a').href = secours(d);
    } finally {
      bouton.disabled = false;
      bouton.classList.remove('is-loading');
    }
  });
})();
