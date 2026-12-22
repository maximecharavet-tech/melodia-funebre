/* ═══════════════════════════════════════════════════════════════
   MELODIA — Tunnel de commande
   Six étapes, récapitulatif vivant, brouillon sauvegardé.
   Remplace le formulaire monobloc : on ne demande jamais plus de
   quatre informations à la fois à une famille en deuil.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var wizard = document.querySelector('.wizard');
  if (!wizard) return;

  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };

  var OFFERS = {
    'Essentiel': { price: 149 },
    'Prestige': { price: 299 },
    'Mémorial': { price: 499 }
  };
  var DRAFT = 'melodia_order_draft';

  /* ─── Les options payantes ───
     Les libellés et les prix ne sont pas écrits ici : ils sont lus
     dans le DOM, où le gabarit les a posés depuis build/data.js. Un
     tarif changé à la source l'est donc partout, et il n'existe pas
     de version de ce fichier qui affiche 80 € et en facture 40. */
  var OPTIONS = $$('.opt-case', wizard).map(function (c) {
    return {
      id: c.dataset.opt,
      prix: Number(c.dataset.prix) || 0,
      titre: (c.parentElement.querySelector('.opt-titre') || {}).textContent || c.dataset.opt,
      inclus: (c.dataset.inclus || '').split(',').filter(Boolean),
      case: c
    };
  });

  /* Une option comprise dans l'offre choisie ne se facture pas. */
  function comprise(o) { return o.inclus.indexOf(state.offer) !== -1; }
  function retenues() {
    return OPTIONS.filter(function (o) { return o.case.checked; });
  }
  function facturees() {
    return retenues().filter(function (o) { return !comprise(o); });
  }

  var state = {
    offer: 'Prestige', urgence: false, options: [],
    defunt: '', age: '', lien: '',
    traits: '', metier: '', habitude: '', anecdote: '',
    style: 'Chanson française', ambiance: 'Douce et lumineuse', voix: 'Peu importe',
    rite: '', texte: '',
    name: '', email: '', tel: '', consent: false
  };

  var steps = $$('.wz-step', wizard);
  var nodes = $$('.wz-node', wizard);
  var idx = 0;

  /* ═══ Prix ═══ */
  function priceOf() {
    return facturees().reduce(function (t, o) { return t + o.prix; }, OFFERS[state.offer].price);
  }
  function euro(n) { return n.toLocaleString('fr-FR') + ' €'; }

  /* ═══ Récapitulatif ═══ */
  function paintRecap() {
    var set = function (id, val) { var el = $('#' + id); if (el) el.textContent = val || '—'; };
    set('rc-offer', state.offer);
    set('rc-defunt', state.defunt);
    set('rc-style', state.style);
    /* Une ligne par option retenue, et « Comprise » plutôt qu'un prix
       quand l'offre la couvre déjà : voir « + 199 € » sur une offre
       Mémorial qui l'inclut ferait croire à une double facturation. */
    var zone = $('#rc-options');
    if (zone) {
      zone.innerHTML = retenues().map(function (o) {
        return '<div class="wz-line"><span>' + o.titre.replace(/ —.*$/, '') + '</span><b>' +
          (comprise(o) ? 'Comprise' : '+ ' + o.prix + ' €') + '</b></div>';
      }).join('');
    }
    /* Le prix affiché sur la case suit l'offre : ce qui est compris
       ne doit pas continuer d'annoncer un supplément. */
    OPTIONS.forEach(function (o) {
      var e = document.querySelector('[data-prix-affiche="' + o.id + '"]');
      if (e) {
        e.textContent = comprise(o) ? 'Comprise' : '+ ' + o.prix + ' €';
        e.classList.toggle('opt-comprise', comprise(o));
      }
      /* La mise en évidence de l'option retenue reposait sur « :has() »
         en CSS, que ne connaissent ni Safari d'avant 2022 ni les
         navigateurs Chromium anciens encore courants sur Huawei et sur
         les Android d'entrée de gamme. Une famille y cochait un
         supplément à 80 € sans le moindre retour visuel. La classe est
         posée ici, donc sur tous les appareils. */
      var etiquette = o.case.closest ? o.case.closest('.opt') : null;
      if (etiquette) etiquette.classList.toggle('opt-choisie', o.case.checked);
    });
    set('rc-total', euro(priceOf()));
  }

  /* ═══ Navigation entre étapes ═══ */
  function show(n) {
    idx = Math.min(Math.max(n, 0), steps.length - 1);
    steps.forEach(function (s, i) { s.classList.toggle('active', i === idx); });
    nodes.forEach(function (nd, i) {
      nd.classList.toggle('active', i === idx);
      nd.classList.toggle('done', i < idx);
    });
    paintRecap();
    /* Le focus posé pendant le défilement le faisait dépasser sa cible :
       sur téléphone, on arrivait sous le premier champ, celui qui est
       obligatoire. Le focus ne déplace donc plus la page, et la position
       est revérifiée une fois le mouvement fini. */
    var calme = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var monter = function (doux) {
      window.scrollTo({ top: wizard.getBoundingClientRect().top + window.scrollY - 90, behavior: doux && !calme ? 'smooth' : 'instant' });
    };
    var etape = idx;
    monter(true);
    var first = steps[idx].querySelector('input:not([type=hidden]):not([type=checkbox]), textarea, select, .choice');
    setTimeout(function () {
      if (idx !== etape) return;
      if (Math.abs(wizard.getBoundingClientRect().top - 90) > 12) monter(false);
      /* Au doigt, donner le focus ouvrirait le clavier par-dessus les
         questions avant qu'on les ait lues. */
      if (first && matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
    }, calme ? 60 : 900);
  }

  /* ═══ Validation ═══ */
  function fail(el, msg) {
    if (!el) return;
    el.classList.add('invalid');
    var err = el.parentNode.querySelector('.field-err');
    if (err && msg) err.textContent = msg;
    el.addEventListener('input', function () { el.classList.remove('invalid'); }, { once: true });
  }

  function validate(n) {
    var ok = true;
    $$('.invalid', steps[n]).forEach(function (e) { e.classList.remove('invalid'); });

    if (n === 1) {
      if (!state.defunt.trim()) { fail($('#o-defunt'), 'Ce prénom nous sert à écrire la chanson.'); ok = false; }
    }
    if (n === 2) {
      if (!state.traits.trim()) { fail($('#o-traits'), 'Trois mots suffisent.'); ok = false; }
    }
    if (n === 4) {
      if (!state.name.trim()) { fail($('#o-name'), 'Indiquez votre nom.'); ok = false; }
      if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(state.email.trim())) { fail($('#o-email'), 'Adresse email invalide.'); ok = false; }
      if (!state.consent) {
        var box = $('#o-consent');
        if (box) {
          box.parentNode.classList.add('manque');
          box.addEventListener('change', function () { box.parentNode.classList.remove('manque'); }, { once: true });
        }
        ok = false;
      }
    }
    if (!ok) {
      var faute = steps[n].querySelector('.invalid') || $('#o-consent');
      if (faute) {
        faute.focus({ preventScroll: true });
        faute.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
    return ok;
  }

  /* ═══ Liaison des champs ═══ */
  function bind(id, key, transform) {
    var el = $('#' + id);
    if (!el) return;
    var ev = (el.type === 'checkbox') ? 'change' : 'input';
    el.addEventListener(ev, function () {
      state[key] = el.type === 'checkbox' ? el.checked : (transform ? transform(el.value) : el.value);
      paintRecap();
      saveDraft();
    });
  }
  ['defunt', 'age', 'lien', 'traits', 'metier', 'habitude', 'anecdote', 'texte', 'name', 'email', 'tel'].forEach(function (k) {
    bind('o-' + k, k);
  });
  bind('o-consent', 'consent');
  /* Les cases d'option repeignent le récapitulatif et le total. La
     livraison sous six heures alimente aussi « urgence », dont
     dépendent les délais annoncés dans les courriels. */
  OPTIONS.forEach(function (o) {
    o.case.addEventListener('change', function () {
      state.options = retenues().map(function (x) { return x.titre; });
      state.urgence = OPTIONS.some(function (x) { return x.id === 'urgence' && x.case.checked; });
      paintRecap(); saveDraft();
    });
  });
  ['style', 'ambiance', 'voix', 'rite'].forEach(function (k) { bind('o-' + k, k); });

  /* Cartes de choix (offre) */
  $$('[data-offer]', wizard).forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.offer = btn.getAttribute('data-offer');
      $$('[data-offer]', wizard).forEach(function (b) { b.classList.toggle('selected', b === btn); });
      paintRecap();
      saveDraft();
    });
  });

  /* ═══ Brouillon ═══ */
  var saveTimer = null;
  function saveDraft() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () {
      try { localStorage.setItem(DRAFT, JSON.stringify(state)); } catch (e) {}
    }, 400);
  }
  function loadDraft() {
    var raw;
    try { raw = localStorage.getItem(DRAFT); } catch (e) { return; }
    if (!raw) return;
    var d;
    try { d = JSON.parse(raw); } catch (e) { return; }
    if (!d || (!d.defunt && !d.name)) return;
    Object.keys(state).forEach(function (k) { if (d[k] !== undefined) state[k] = d[k]; });
    Object.keys(state).forEach(function (k) {
      var el = $('#o-' + k);
      if (!el) return;
      if (el.type === 'checkbox') el.checked = !!state[k];
      else el.value = state[k];
    });
    $$('[data-offer]', wizard).forEach(function (b) {
      b.classList.toggle('selected', b.getAttribute('data-offer') === state.offer);
    });
    /* Les cases d'option ne portent pas d'identifiant « o-<clé> » :
       la boucle générique ci-dessus les a manquées. On les recoche
       depuis les libellés retenus, sinon un brouillon repris affiche
       un total qui ne correspond à aucune case. */
    if (Array.isArray(state.options)) {
      OPTIONS.forEach(function (o) { o.case.checked = state.options.indexOf(o.titre) !== -1; });
      state.urgence = OPTIONS.some(function (x) { return x.id === 'urgence' && x.case.checked; });
    }
    var note = $('#o-draft-note');
    if (note) note.classList.add('show');
  }

  var clearBtn = $('#o-draft-clear');
  if (clearBtn) clearBtn.addEventListener('click', function () {
    try { localStorage.removeItem(DRAFT); } catch (e) {}
    location.reload();
  });

  /* ═══ Boutons suivant / précédent ═══ */
  $$('[data-wz-next]', wizard).forEach(function (b) {
    b.addEventListener('click', function () { if (validate(idx)) show(idx + 1); });
  });
  $$('[data-wz-prev]', wizard).forEach(function (b) {
    b.addEventListener('click', function () { show(idx - 1); });
  });
  /* Entrée passe à l'étape suivante, sauf dans les zones de texte long */
  wizard.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.target.tagName === 'TEXTAREA') return;
    var next = steps[idx].querySelector('[data-wz-next]');
    if (next) { e.preventDefault(); next.click(); }
  });

  /* ═══ Entrée directe depuis la grille tarifaire ═══ */
  window.openOrder = function (offer) {
    if (OFFERS[offer]) {
      state.offer = offer;
      $$('[data-offer]', wizard).forEach(function (b) {
        b.classList.toggle('selected', b.getAttribute('data-offer') === offer);
      });
    }
    wizard.closest('section').style.display = '';
    paintRecap();
    show(1); /* On saute la sélection d'offre : elle vient d'être faite */
  };

  /* ═══ Envoi ═══ */
  function briefComplet() {
    /* Tout ce que la base ne stocke pas en colonne propre est consigné ici,
       pour que le compositeur dispose du brief entier. */
    var lignes = [];
    if (state.anecdote) lignes.push(state.anecdote);
    var extra = [];
    if (state.age) extra.push('Âge : ' + state.age);
    if (state.lien) extra.push('Lien avec la famille : ' + state.lien);
    if (state.ambiance) extra.push('Ambiance souhaitée : ' + state.ambiance);
    if (state.voix) extra.push('Voix : ' + state.voix);
    /* Le rite conditionne ce qui est composable : il doit remonter en
       tête du brief, pas se perdre au milieu des préférences. */
    if (state.rite) lignes.unshift('RITE : cérémonie ' + state.rite.toLowerCase() +
      '. Vérifier ce que la tradition admet avant de composer.');
    if (state.texte) lignes.push('Texte confié par la famille : ' + state.texte +
      '\n(à soumettre au célébrant avant toute mise en musique)');
    if (state.tel) extra.push('Téléphone : ' + state.tel);
    if (extra.length) lignes.push('— ' + extra.join(' · '));
    return lignes.join('\n\n');
  }

  window.sendOrder = async function (paid, pid, moyen) {
    if (!validate(4)) { show(4); return; }
    var btn = $('#o-submit');
    if (btn) { btn.classList.add('is-loading'); btn.disabled = true; }
    var msg = $('#o-msg');
    try {
      var order = await window.MelodiaDB.create({
        offer: state.offer, price: priceOf(),
        defunt: state.defunt, name: state.name, email: state.email,
        traits: state.traits, metier: state.metier, habitude: state.habitude,
        anecdote: briefComplet(), style: state.style,
        urgence: !!state.urgence, paid: !!paid,
        /* Le prix total est déjà dans « price » ; les options y sont
           listées pour que l'atelier sache quoi composer et que la
           facture puisse être détaillée. */
        options: facturees().map(function (o) { return { id: o.id, titre: o.titre, prix: o.prix }; }),
        /* « paypalme » signale un règlement parti sur un lien : PayPal ne
           nous en dit rien en retour, il est à pointer à la main. */
        paypal_id: pid || (moyen === 'paypalme' ? 'paypalme' : '')
      });
      /* Prévenir la maison : sans cet appel, la commande resterait dans le
         navigateur du client et personne ne la verrait. On n'attend pas la
         réponse — la confirmation ne doit pas dépendre du courriel. */
      fetch('/api/lead', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'commande', ref: order.ref,
          nom: state.name, email: state.email, tel: state.tel,
          defunt: state.defunt,
          offre: state.offer + ' · ' + euro(priceOf()) +
                 (facturees().length ? ' · ' + facturees().map(function (o) { return o.titre; }).join(' · ') : ''),
          urgent: !!state.urgence,
          message: briefComplet(), page: location.pathname,
          parrain: (function () {
            try { return localStorage.getItem('melodia_parrain') || ''; } catch (e) { return ''; }
          })(),
          paiement: pid || ''
        })
      }).catch(function () {});

      /* Prévenir la famille : sans cet accusé, elle vient de payer et
         n'a plus rien — ni référence, ni délai, ni interlocuteur.
         L'envoi n'est pas attendu : la confirmation à l'écran ne doit
         pas dépendre d'un service de messagerie. */
      if (window.MelodiaCourrier) {
        window.MelodiaCourrier.confirmation({
          email: state.email, nom: state.name, defunt: state.defunt,
          ref: order.ref, offre: state.offer + ' · ' + euro(priceOf()),
          urgence: !!state.urgence
        });
      }

      try { localStorage.removeItem(DRAFT); } catch (e) {}
      var ref = $('#confirm-ref');
      if (ref) ref.textContent = order.ref;
      var sum = $('#confirm-summary');
      if (sum) sum.textContent = state.offer + ' · ' + euro(priceOf()) +
        (facturees().length ? ' · ' + facturees().map(function (o) { return o.titre.replace(/ —.*$/, ''); }).join(' · ') : '');
      var notePaie = $('#confirm-paiement');
      if (notePaie) notePaie.hidden = (moyen !== 'paypalme');
      wizard.closest('section').style.display = 'none';
      var conf = $('#confirm');
      if (conf) { conf.style.display = 'block'; conf.scrollIntoView({ behavior: 'smooth' }); }
    } catch (err) {
      if (msg) { msg.className = 'form-msg err'; msg.textContent = 'Envoi impossible : ' + err.message; }
      if (window.melodiaToast) window.melodiaToast('L\'envoi a échoué. Écrivez-nous à contact@melodia-funebre.fr, nous reprenons la commande avec vous.');
    } finally {
      if (btn) { btn.classList.remove('is-loading'); btn.disabled = false; }
    }
  };

  /* Lu par le bouton PayPal pour connaître le montant à encaisser */
  window.melodiaOrderInfo = function () { return { offer: state.offer, price: priceOf(), urgence: !!state.urgence }; };

  /* Le règlement par lien PayPal.me ouvre une fenêtre, et un navigateur
     ne l'autorise que dans le geste même du clic — pas après un « await ».
     Il faut donc pouvoir valider le formulaire de façon synchrone, avant
     d'ouvrir quoi que ce soit : sans cela, une commande incomplète
     enverrait la famille payer pour rien. */
  window.melodiaOrderPret = function () {
    if (validate(4)) return true;
    show(4);
    return false;
  };

  loadDraft();
  paintRecap();
})();
