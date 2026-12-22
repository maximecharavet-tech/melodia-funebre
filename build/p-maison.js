const { ICON, MAIL } = require('./gen.js');
const P = require('./parts.js');

/* ═══════════════════════════════════════════════════════════════
   QUI SOMMES-NOUS

   Le fondateur voulait une page qui dise « ce sont de vrais gens
   qu'on peut rencontrer, pas des I.A. ». La formule ne pouvait pas
   être reprise telle quelle, pour une raison qui tient en une ligne :
   les questions fréquentes du site disent, depuis toujours, que « la
   composition s'appuie sur des outils de création musicale assistée ».
   Une page qui proclamerait « aucune intelligence artificielle ici »
   contredirait la maison sur son propre site, et le premier visiteur
   qui ouvre la FAQ le verrait.

   La page dit donc la chose vraie, qui est plus forte : l'outil ne
   décroche pas le téléphone, ne relit pas les paroles, ne dit pas non,
   et ne rappelle personne. Ce sont des gens qui le font, et on peut
   leur parler.

   Et la preuve n'est pas portée par les images — une photographie ne
   prouve plus rien à personne. Elle est portée par ce qu'un visiteur
   peut FAIRE ou VÉRIFIER : demander un rappel, écrire au fondateur à son
   adresse en clair, retrouver sa signature au pied de chaque page,
   écouter les œuvres sans rien remplir. Que des faits déjà vrais
   ailleurs sur le site — aucune promesse créée pour l'occasion.
   ═══════════════════════════════════════════════════════════════ */

/* Ce qu'aucun outil ne fait à notre place. Chaque ligne renvoie à un
   engagement déjà écrit ailleurs sur le site — la relecture humaine du
   processus, le « ce n'est peut-être pas le moment » de la page « De
   son vivant », la reprise des conditions de vente. Une promesse qui
   n'existe qu'ici serait une promesse de circonstance. */
const HUMAIN = [
  ['Quelqu’un vous rappelle',
   'Une demande de rappel est reprise par une personne de la maison, pas par un serveur vocal. Quand les obsèques sont dans trois jours, c’est la seule chose qui compte.'],
  ['Quelqu’un écoute l’œuvre en entier',
   'Avant chaque envoi, l’hommage est écouté du début à la fin par la maison. Ce contrôle n’est jamais sauté, même dans l’urgence — c’est écrit noir sur blanc dans notre processus.'],
  ['Quelqu’un dit non',
   'Il nous arrive de déconseiller une commande : quand la personne est trop malade, quand le rite ne l’admet pas, quand ce n’est simplement pas le moment. Un logiciel ne refuse jamais une vente.'],
  ['Quelqu’un recommence',
   'Si l’œuvre ne ressemble pas à la personne, nous la reprenons. Ce n’est pas un geste commercial : c’est quelqu’un qui réécrit, parce que le texte était faux.']
];

const { MAISONS } = require('./groupe.js');


module.exports = {
  file: 'qui-sommes-nous.html',
  title: 'Qui sommes-nous — la maison Melodia Funèbre',
  desc: "La maison Melodia Funèbre : ce qu'aucun outil ne fait à notre place, et cinq façons de vérifier qu'il y a quelqu'un au bout du téléphone.",
  jsonld: [P.jsonldFil('Qui sommes-nous', '/qui-sommes-nous')],
  scripts: ['assets/js/vendor/motion-mini-14.12.min.js', 'assets/js/recueil.js'],
  body: `
  <section class="page-head">
    <div class="wrap">
      <div class="eyebrow reveal in">La maison</div>
      <h1 class="h-xl reveal in reveal-d1" style="margin-top:.8rem;">Derrière les outils,<br><em>des gens.</em></h1>
      <p class="lead reveal in reveal-d2" style="margin-top:1.4rem;max-width:64ch;">
        Melodia Funèbre est une maison française de composition. Derrière chaque
        hommage, il y a des personnes qui lisent, écoutent et répondent.
        Cette page est là pour que vous puissiez nous parler avant de nous confier
        quoi que ce soit.
      </p>
      <div class="hero-actions reveal in reveal-d3" style="margin-top:2.2rem;">
        <button type="button" class="btn btn-gold btn-lg" data-rappel>${ICON.phone} Demander à être rappelé</button>
        <a href="/demos" class="btn btn-outline btn-lg">${ICON.note} Écouter ce que nous faisons</a>
      </div>
    </div>
  </section>

  <!-- ═══ CE QUE L'OUTIL NE FAIT PAS ═══
       La partie qui porte la demande du fondateur, dite d'une façon
       qui ne contredit pas les questions fréquentes. -->
  <section class="section section-light">
    <div class="wrap wrap-tight">
      <div class="reveal">
        <div class="eyebrow">Ce qu’aucun outil ne fait</div>
        <h2 class="h-xl" style="margin-top:.8rem;">La machine ne vous<br><em>rappelle pas.</em></h2>
        <span class="filet-or" data-filet aria-hidden="true"></span>
        <p class="lead" style="margin-top:1.4rem;">
          Nous n’allons pas vous raconter que tout se fait à la plume et à la guitare :
          la composition s’appuie sur des outils de création musicale assistée, et nous
          l’écrivons dans nos questions fréquentes depuis le premier jour. Ce que nous
          disons est autre chose, et c’est vérifiable.
        </p>
      </div>
      <div class="grid-2" style="margin-top:2.6rem;">
${HUMAIN.map(([t, p], i) => `        <div class="carte reveal reveal-d${(i % 3) + 1}">
          <h3 class="h-sm">${t}</h3>
          <p style="margin-top:.7rem;">${p}</p>
        </div>`).join('\n')}
      </div>
      <p class="reveal" style="margin:2.2rem auto 0;max-width:60ch;text-align:center;">
        Aucune famille ne reçoit un hommage que personne n’a écouté.
        C’est la seule promesse que nous tenons à répéter.
      </p>
    </div>
  </section>

  <!-- ═══ L'ATELIER ═══
       Placé juste après ce qu'aucun outil ne fait, et avant les noms :
       on lit ce que des gens font, on les voit le faire, puis on
       apprend comment ils s'appellent.

       Ces trois images sont les seules du site à montrer la maison au
       travail plutôt qu'une mise en scène. C'est pour cette page-ci
       qu'elles comptent le plus : elles ne prouvent rien à elles
       seules, mais elles montrent des écrans, des câbles et des tasses
       — pas un décor. -->
  <section class="section" id="atelier">
    <div class="wrap">
      <div class="center reveal" style="margin-bottom:2.6rem;">
        <div class="eyebrow">La production</div>
        <h2 class="h-xl">Ceux qui règlent<br><em>le son.</em></h2>
        <span class="filet-or" data-filet="centre" aria-hidden="true"></span>
        <p class="lead" style="margin:1.6rem auto 0;max-width:52rem;">
          Entre l’entretien de cinq minutes et le fichier que reçoit la famille, il y a
          des gens devant des écrans : ceux qui écrivent les paroles, ceux qui composent
          et qui mixent, et celui qui écoute l’œuvre en entier avant qu’elle parte.
          C’est le métier le moins visible de la maison, et c’est celui qui sépare
          un hommage juste d’un hommage à peu près.
        </p>
      </div>

      <!-- La vidéo prend la place de la photographie large : c'était le
           même plan, et le montrer deux fois n'apportait rien. Elle est
           muette et dure dix secondes ; elle se lance quand elle entre
           dans l'écran, se met en pause quand elle en sort, et ne se
           lance pas du tout si la personne a demandé moins
           d'animations — l'image d'attente montre alors la même chose,
           immobile. Deux encodages : le WebM pèse 1084 Ko, le MP4 1229,
           et le WebM passe en premier. -->
      <figure class="equipe equipe-nue reveal">
        <video class="atelier-film" data-ambiance muted loop playsinline preload="none"
               poster="assets/img/campagne/atelier-poster.webp"
               width="1264" height="720"
               aria-label="L’atelier de Melodia Funèbre : la caméra traverse la salle où plusieurs personnes travaillent devant des stations audio, puis s’arrête sur deux d’entre elles penchées sur un même écran.">
          <source src="assets/img/campagne/atelier.webm" type="video/webm">
          <source src="assets/img/campagne/atelier.mp4" type="video/mp4">
        </video>
        <figcaption>L’atelier, dix secondes. Chaque écran est un hommage en cours, et une famille qui attend.</figcaption>
      </figure>

      <div class="atelier-duo" style="margin-top:1.8rem;">
        <figure class="equipe equipe-nue reveal">
          <img src="assets/img/maison/atelier-clavier-1264.webp"
               srcset="assets/img/maison/atelier-clavier-640.webp 640w, assets/img/maison/atelier-clavier-900.webp 900w, assets/img/maison/atelier-clavier-1264.webp 1264w"
               sizes="(max-width: 860px) 92vw, 520px"
               width="1264" height="720" loading="lazy" decoding="async"
               alt="Un compositeur de la maison, tourné vers un collègue, devant deux claviers maîtres et une console de mixage.">
          <figcaption>La composition et le mixage : chercher le son qui ressemble à quelqu’un.</figcaption>
        </figure>
        <figure class="equipe equipe-nue reveal reveal-d1">
          <img src="assets/img/maison/atelier-ecoute-1264.webp"
               srcset="assets/img/maison/atelier-ecoute-640.webp 640w, assets/img/maison/atelier-ecoute-900.webp 900w, assets/img/maison/atelier-ecoute-1264.webp 1264w"
               sizes="(max-width: 860px) 92vw, 520px"
               width="1264" height="720" loading="lazy" decoding="async"
               alt="Plusieurs membres de la maison réunis autour d’un même écran de montage audio, en train d’écouter ensemble.">
          <figcaption>La relecture. On écoute du début à la fin, ensemble — c’est l’étape que nous ne sautons jamais.</figcaption>
        </figure>
      </div>
    </div>
  </section>

  <!-- ═══ LE FONDATEUR ═══
       Le pied de page de ce site porte « Propulsé par Hyper A.I Engine »
       depuis le premier jour, sans que rien n'explique ce que c'est.
       Cette rubrique le dit, et elle dit du même coup une chose que la
       page a tout intérêt à assumer plutôt qu'à taire : la maison qui
       fabrique les outils de Melodia est la maison du fondateur. C'est
       précisément ce qui permet de promettre quelqu'un à chaque étape —
       on ne dépend de personne pour l'outil.

       Le portrait porte, en bas à gauche, la mention « Contenu généré
       par l'IA ». Elle n'a pas été effacée : retirer une mention de
       provenance pour faire passer une image pour une photographie
       serait exactement ce que cette page reproche au reste du web. Le
       fondateur l'a fournie deux fois en connaissance de cause ; elle
       est donc publiée telle quelle, étiquette comprise. -->
  <section class="section section-alt" id="fondateur">
    <div class="wrap">
      <div class="center reveal" style="margin-bottom:2.8rem;">
        <div class="eyebrow">Le fondateur</div>
        <h2 class="h-xl">Maxime Charavet,<br><em>et quatre autres maisons.</em></h2>
      </div>

      <div class="fondateur-bloc">
        <figure class="fondateur-portrait reveal">
          <img src="assets/img/ventures/maxime-bureau-960.webp"
               srcset="assets/img/ventures/maxime-bureau-480.webp 480w, assets/img/ventures/maxime-bureau-720.webp 720w, assets/img/ventures/maxime-bureau-960.webp 960w"
               sizes="(max-width: 860px) 88vw, 380px"
               width="960" height="1060" loading="lazy" decoding="async"
               alt="Maxime Charavet à son bureau, devant le logo mural de Melodia Funèbre et la devise « Plus qu’une entreprise, une mission de vie ».">
          <figcaption>L’image porte la mention « Contenu généré par l’IA » qui l’accompagnait. Nous ne l’avons pas retirée.</figcaption>
        </figure>
        <div class="fondateur-mots reveal reveal-d1">
          <p>
            Le pied de page de ce site annonce « Propulsé par Hyper A.I Engine » depuis
            le premier jour, sans jamais dire ce que c’est. Le voici : <b>Hyper A.I
            Engine</b> est la maison d’architecture logicielle que Maxime Charavet a
            fondée, et d’où sortent les outils sur lesquels s’appuie la composition
            de Melodia Funèbre.
          </p>
          <p>
            Nous préférons l’écrire que le taire. C’est d’ailleurs ce qui nous permet
            de promettre quelqu’un à chaque étape : la maison ne loue pas son outil à
            un tiers, elle le fabrique, et elle peut donc décider qu’aucun hommage ne
            part sans avoir été écouté par un humain.
          </p>
          <p>
            Melodia Funèbre est l’une des quatre maisons du groupe. Les trois autres
            ne parlent pas de musique, et n’ont rien à voir avec les obsèques —
            elles disent seulement d’où vient la personne qui a monté celle-ci.
          </p>
        </div>
      </div>

      <div class="maisons" style="margin-top:3rem;">
${MAISONS.map((m, i) => `        <div class="maison-carte reveal reveal-d${(i % 3) + 1}">
          <img class="maison-embleme" src="assets/img/ventures/${m.id}-640.webp"
               srcset="assets/img/ventures/${m.id}-320.webp 320w, assets/img/ventures/${m.id}-640.webp 640w"
               sizes="132px" width="640" height="${m.haut}" loading="lazy" decoding="async"
               alt="${m.alt}">
          <h3 class="h-sm">${m.nom}</h3>
          <p>${m.quoi}</p>
        </div>`).join('\n')}
      </div>

      <p class="reveal center" style="margin:2.6rem auto 0;max-width:54ch;color:var(--bone);font-style:italic;">
        « Unir l’intelligence artificielle, la technologie et l’humain pour construire
        un futur sûr, authentique et harmonieux. »
      </p>
    </div>
  </section>

  <!-- ═══ LA PREUVE ═══
       Ce qui distingue vraiment une maison qu'on peut rencontrer d'une
       page de société : des choses que le visiteur peut vérifier
       lui-même, aujourd'hui, sans nous croire sur parole. -->
  <section class="section section-top">
    <div class="wrap wrap-tight">
      <div class="reveal center">
        <div class="eyebrow">Nous rencontrer</div>
        <h2 class="h-xl">Ne nous croyez pas sur parole.<br><em>Écrivez-nous.</em></h2>
        <span class="filet-or" data-filet="centre" aria-hidden="true"></span>
        <p class="lead" style="margin:1.4rem auto 0;max-width:60ch;">
          Une page peut écrire n’importe quoi, et une image ne prouve plus grand-chose
          à personne. Voici cinq choses que vous pouvez vérifier vous-même, maintenant,
          sans nous croire sur parole.
        </p>
      </div>
      <ul class="liste-or" style="margin-top:2.2rem;">
        <li><b>Un appel.</b> Demandez à être rappelé : c’est une personne de la maison qui vous rappelle, et vous pouvez lui demander son prénom.</li>
        <li><b>Une adresse, en clair.</b> Le fondateur s’appelle Maxime Charavet et lit <a href="mailto:${MAIL}">${MAIL}</a>. Écrivez-lui, vous verrez bien.</li>
        <li><b>Une signature au bas de chaque page.</b> Descendez jusqu’au pied de n’importe quelle page de ce site : son nom et son portrait y sont, sur toutes.</li>
        <li><b>Des œuvres qu’on peut écouter en entier.</b> Il y en a {{HOMMAGES}}, chacune avec le récit de la personne pour qui elle a été écrite. <a href="/demos">Ils sont là</a>, sans formulaire à remplir et sans adresse à donner.</li>
        <li><b>Un accompagnement écrit dans l’offre.</b> L’offre Mémorial comprend l’accompagnement du fondateur lui-même — <a href="/offres">c’est inscrit dans nos tarifs</a>, pas dans une promesse commerciale.</li>
      </ul>
      <p class="reveal" style="margin:1.8rem auto 0;max-width:58ch;text-align:center;color:var(--bone);">
        Et si vous préférez un visage à une voix, dites-le en demandant le rappel :
        nous nous arrangerons.
      </p>
      <div class="center reveal" style="margin-top:3rem;">
        <div class="hero-actions" style="justify-content:center;">
          <button type="button" class="btn btn-gold btn-lg" data-rappel>${ICON.phone} Être rappelé</button>
          <a href="/contact" class="btn btn-outline btn-lg">Nous écrire</a>
        </div>
      </div>
    </div>
  </section>

${P.partage('Qui sommes-nous', 'Ce qu’aucun outil ne fait à notre place — et cinq façons de vérifier qu’il y a quelqu’un au bout.')}
`
};
