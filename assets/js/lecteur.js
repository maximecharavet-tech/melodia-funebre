/* ═══════════════════════════════════════════════════════════════
   lecteur.js — Le disque d'or de la page d'une œuvre

   La page qu'on partage sur un réseau s'ouvrait sur le lecteur blanc du
   navigateur. Il est remplacé par la platine de la maison : on touche le
   disque, il tourne. La balise <audio> d'origine reste en place et fait
   tout le travail (mesure d'écoute, écran verrouillé du téléphone) ;
   sans JavaScript, c'est elle qui s'affiche.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var hote = document.querySelector('[data-lecteur]');
  if (!hote) return;
  var son = hote.querySelector('audio');
  var disque = document.querySelector('[data-disque]');
  var barre = hote.querySelector('.lec-barre');
  var ici = hote.querySelector('[data-ici]');
  var total = hote.querySelector('[data-total]');
  var jouer = hote.querySelector('.lec-jouer');
  var mot = hote.querySelector('[data-mot]');
  var etat = hote.querySelector('[data-etat]');
  var titre = hote.getAttribute('data-lecteur');
  var glisse = false;

  var temps = function (s) {
    if (!isFinite(s) || s < 0) return '–:––';
    return Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2);
  };
  function peindre() {
    var d = son.duration, t = glisse ? barre.value * d / 1000 : son.currentTime;
    var p = d ? t / d : 0;
    if (!glisse) barre.value = Math.round(p * 1000);
    barre.style.setProperty('--p', (p * 100).toFixed(2) + '%');
    barre.setAttribute('aria-valuetext', temps(t) + ' sur ' + temps(d));
    ici.textContent = temps(t);
    total.textContent = temps(d);
  }
  function basculer() {
    if (son.paused) {
      var p = son.play();
      if (p && p.catch) p.catch(function () { etat.textContent = 'La lecture n’a pas démarré. Touchez à nouveau pour réessayer.'; });
    } else son.pause();
  }
  function allure() {
    var joue = !son.paused && !son.ended;
    hote.classList.toggle('joue', joue);
    if (disque) { disque.classList.toggle('joue', joue); disque.setAttribute('aria-label', (joue ? 'Mettre en pause ' : 'Écouter ') + titre); }
    mot.textContent = joue ? 'Pause' : (son.currentTime > 0 && !son.ended ? 'Reprendre' : 'Écouter');
    jouer.setAttribute('aria-label', mot.textContent + ' ' + titre);
  }

  son.removeAttribute('controls');
  hote.classList.add('pret');
  jouer.addEventListener('click', basculer);
  if (disque) { disque.disabled = false; disque.addEventListener('click', basculer); }
  barre.addEventListener('input', function () { glisse = true; peindre(); });
  barre.addEventListener('change', function () {
    if (son.duration) son.currentTime = barre.value * son.duration / 1000;
    glisse = false; peindre();
  });
  ['loadedmetadata', 'durationchange', 'timeupdate', 'seeked'].forEach(function (e) { son.addEventListener(e, peindre); });
  ['play', 'pause', 'ended'].forEach(function (e) { son.addEventListener(e, allure); });
  son.addEventListener('playing', function () { etat.textContent = ''; });
  son.addEventListener('error', function () { etat.textContent = 'Cet enregistrement ne se charge pas. Vérifiez votre connexion, puis rechargez la page.'; });
  /* La chanson finie, c'est le moment où l'on pense à quelqu'un. */
  son.addEventListener('ended', function () { hote.classList.add('finie'); });
  peindre(); allure();
})();
