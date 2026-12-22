// ═══════════════════════════════════════════════════════════════
// /api/lead — Prévient la maison qu'une demande est arrivée
//
// Sans ce relais, une demande déposée sur le site reste dans le
// navigateur du visiteur : personne ne la voit jamais. Cette fonction
// envoie l'alerte par courriel.
//
// Variables d'environnement (Vercel → Settings → Environment Variables) :
//   RESEND_API_KEY    clé Resend (resend.com) — offre gratuite suffisante
//   LEAD_TO           destinataire, ex. contact@melodia-funebre.fr
//   COURRIER_FROM     expéditeur transactionnel vérifié chez Resend
//                     ex. Melodia <bonjour@envoi.melodia-funebre.fr>
//                     à défaut, LEAD_FROM est utilisé
//   CONTACT_TO        qui reçoit le formulaire de la page Contact
//                     (facultatif : Julie par défaut)
// ═══════════════════════════════════════════════════════════════

import { envoyer, expediteurCourrier, boiteMaison, entetesOrigine, origineAutorisee, valideEmail, carteVisite } from './_courrier.js';

/* Le formulaire de la page Contact arrive chez Julie. La boîte de la
   maison en reçoit une copie cachée : si sa messagerie tombe en panne,
   le message d'une famille n'est pas perdu. */
const JULIE = {
  nom: 'Julie Serve',
  role: 'Directrice marketing & commerciale',
  email: 'julie@melodia-funebre.fr',
  photo: '/assets/img/equipe/julie-serve.jpg'
};
export function destinatairesContact(maison = boiteMaison()) {
  const a = String(process.env.CONTACT_TO || JULIE.email).split(',').map((s) => s.trim()).filter(Boolean);
  const vus = a.map((x) => x.toLowerCase());
  return { a, copie: maison.filter((x) => !vus.includes(x.toLowerCase())) };
}

/* L'accusé de réception part vers une adresse tapée par un inconnu : le
   prénom n'y est repris que s'il ressemble à un prénom, jamais à un lien
   ni à une phrase. */
export function nomPourAccuse(nom) {
  const n = String(nom || '').trim();
  return n.length <= 60 && /^[\p{L}\p{M}' ’.-]+$/u.test(n) && !/www|\.[a-z]{2,}/i.test(n) ? n : '';
}

const TITRES = {
  rappel: 'Demande de rappel',
  commande: 'Nouvelle commande',
  contact: 'Message depuis le site',
  prospect: 'Réponse de prospection',
  /* La demande d'une pompe funèbre : c'est le courriel qu'il ne faut
     pas manquer, d'où son titre explicite en objet. */
  partenariat: 'DEMANDE DE PARTENARIAT'
};

function ligne(cle, valeur) {
  if (valeur === undefined || valeur === null || valeur === '') return '';
  return '<tr><td style="padding:6px 14px 6px 0;color:#8e8878;white-space:nowrap;vertical-align:top;">' +
    echapper(cle) + '</td><td style="padding:6px 0;color:#17150f;">' + echapper(String(valeur)).replace(/\n/g, '<br>') + '</td></tr>';
}

function echapper(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* Cette route est publique : sans frein, un robot pouvait remplir la
   boîte de la maison et vider le quota d'envoi. Compteur en mémoire de
   l'instance — il n'arrête pas une attaque répartie, mais il arrête le
   robot ordinaire. Une famille n'envoie jamais huit demandes en dix
   minutes. */
const passages = new Map();
const FENETRE_MS = 10 * 60 * 1000;
const PASSAGES_MAX = 8;
export function tropDeDemandes(ip, t = Date.now()) {
  if (!ip) return false;
  if (passages.size > 2000) for (const [k, v] of passages) if (t > v.fin) passages.delete(k);
  const e = passages.get(ip);
  if (!e || t > e.fin) { passages.set(ip, { n: 1, fin: t + FENETRE_MS }); return false; }
  e.n += 1;
  return e.n > PASSAGES_MAX;
}

const borne = (v, n) => String(v === undefined || v === null ? '' : v).slice(0, n);

export default async function handler(req, res) {
  entetesOrigine(req, res, 'POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(origineAutorisee(req) ? 204 : 403).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST uniquement' });

  const d = req.body || {};
  const type = TITRES[d.type] ? d.type : 'contact';
  const contact = type === 'contact' ? destinatairesContact() : null;
  const dest = contact ? contact.a : boiteMaison();
  const exp = expediteurCourrier();
  if (!process.env.RESEND_API_KEY || !dest.length || !exp) {
    return res.status(503).json({
      error: 'La notification par courriel n\'est pas configurée.',
      code: 'NOT_CONFIGURED',
      hint: 'Renseignez RESEND_API_KEY, LEAD_TO et COURRIER_FROM dans Vercel, puis redéployez.'
    });
  }

  const ip = String((req.headers && (req.headers['x-real-ip'] || req.headers['x-forwarded-for'])) || '').split(',')[0].trim();
  if (tropDeDemandes(ip)) {
    res.setHeader('Retry-After', '600');
    return res.status(429).json({ error: 'Trop de demandes en peu de temps. Réessayez dans dix minutes, ou écrivez-nous.', code: 'TROP_DE_DEMANDES' });
  }

  /* Le champ piège : invisible à l'écran, un robot le remplit. On lui
     répond que tout va bien, et rien ne part. */
  if (borne(d.site_web, 10)) return res.status(200).json({ ok: true });

  /* La demande d'une pompe funèbre porte d'autres noms de champs que
     celle d'une famille : « contact » pour la personne, « societe »
     pour la maison. Cette fonction lisait « nom » et rien d'autre —
     le courriel de la demande la plus précieuse du site arrivait donc
     sans le nom de l'entreprise, sans celui du dirigeant, sans la
     ville et sans ce qu'il demandait. Il ne restait qu'un téléphone
     et un message. */
  const nom = String(d.nom || d.contact || '').slice(0, 120).trim();
  const societe = String(d.societe || '').slice(0, 160).trim();
  const ville = String(d.ville || '').slice(0, 120).trim();
  const objet = String(d.objet || '').slice(0, 160).trim();
  const email = String(d.email || '').slice(0, 160).trim();
  const tel = String(d.tel || '').slice(0, 40).trim();
  if (!nom && !email && !tel) {
    return res.status(400).json({ error: 'Demande vide.' });
  }
  if (type === 'contact' && (!nom || !valideEmail(email) || !borne(d.message, 5000).trim())) {
    return res.status(400).json({ error: 'Merci d’indiquer votre nom, un email valide et votre message.', code: 'INCOMPLET' });
  }

  const urgent = !!d.urgent;
  /* L'objet doit suffire à décider si on rappelle tout de suite :
     « DEMANDE DE PARTENARIAT — Pompes Funèbres Roblot · Villeurbanne »
     se lit d'un coup d'œil sur un téléphone. */
  const enTete = societe || nom;
  const sujet = (urgent ? '[URGENT] ' : '') + TITRES[type] +
    (enTete ? ' — ' + enTete : '') +
    (ville ? ' · ' + ville : '') +
    (d.defunt ? ' · ' + borne(d.defunt, 80) : '');

  const corps =
    '<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;">' +
      '<div style="background:#040407;color:#c9a84c;padding:18px 22px;border-radius:6px 6px 0 0;">' +
        '<div style="font-size:11px;letter-spacing:.24em;text-transform:uppercase;">Melodia Funèbre</div>' +
        '<div style="font-size:20px;color:#f2efe8;margin-top:6px;">' + echapper(TITRES[type]) + '</div>' +
        (urgent ? '<div style="margin-top:10px;display:inline-block;background:#f87171;color:#2a0a0a;font-size:11px;letter-spacing:.14em;text-transform:uppercase;padding:4px 10px;border-radius:100px;">Cérémonie imminente</div>' : '') +
      '</div>' +
      '<div style="border:1px solid #e7e2d6;border-top:0;border-radius:0 0 6px 6px;padding:20px 22px;background:#fff;">' +
        '<table style="border-collapse:collapse;font-size:14px;width:100%;">' +
          ligne('Entreprise', societe) +
          ligne(societe ? 'Contact' : 'Nom', nom) +
          ligne('Ville', ville) +
          ligne('Demande', objet) +
          ligne('Téléphone', tel) +
          ligne('Email', email) +
          ligne('Meilleur moment', borne(d.moment, 120)) +
          ligne('Défunt', borne(d.defunt, 160)) +
          ligne('Offre', borne(d.offre, 120)) +
          ligne('Référence', borne(d.ref, 80)) +
          ligne('Parrain', String(d.parrain || '').toLowerCase().slice(0, 40)) +
          ligne('Paiement signalé', String(d.paiement || '').slice(0, 80)) +
          ligne('Message', borne(d.message, 5000)) +
          ligne('Page', borne(d.page, 300)) +
        '</table>' +
        (tel ? '<p style="margin-top:18px;"><a href="tel:' + echapper(tel.replace(/[^+0-9]/g, '')) +
          '" style="background:#c9a84c;color:#120e04;text-decoration:none;padding:10px 18px;border-radius:4px;font-weight:600;">Rappeler ' + echapper(nom || societe || '') + '</a></p>' : '') +
      '</div>' +
    '</div>';

  const r = await envoyer({
    from: exp,
    to: dest,
    ...(contact && contact.copie.length ? { bcc: contact.copie } : {}),
    subject: sujet,
    html: corps,
    // La famille peut être jointe d'un simple « Répondre »
    reply_to: email || undefined
  });

  if (!r.ok) return res.status(r.status).json({ error: r.error, code: r.code, motif: r.motif });

  /* Un dirigeant qui dépose sa demande à vingt-deux heures n'a, jusque
     là, rien reçu : seulement une phrase à l'écran, disparue dès qu'il
     ferme l'onglet. Le doute — « est-ce parti ? » — se règle par un
     accusé de réception court. Il n'est envoyé qu'aux professionnels :
     une famille en deuil qui demande un rappel n'a pas besoin d'un
     courriel de plus dans sa boîte.

     Son échec ne fait pas échouer la demande : l'essentiel, l'alerte à
     la maison, est déjà parti. */
  if (type === 'partenariat' && email) {
    const bonjour = nom ? 'Bonjour ' + echapper(nom) + ',' : 'Bonjour,';
    const accuse =
      '<div style="font-family:system-ui,-apple-system,sans-serif;max-width:520px;color:#17150f;">' +
        '<div style="background:#040407;color:#c9a84c;padding:18px 22px;border-radius:6px 6px 0 0;">' +
          '<div style="font-size:11px;letter-spacing:.24em;text-transform:uppercase;">Melodia Funèbre</div>' +
          '<div style="font-size:19px;color:#f2efe8;margin-top:6px;">Votre demande est bien arrivée</div>' +
        '</div>' +
        '<div style="border:1px solid #e7e2d6;border-top:0;border-radius:0 0 6px 6px;padding:20px 22px;background:#fff;line-height:1.7;font-size:14px;">' +
          '<p style="margin:0 0 14px;">' + bonjour + '</p>' +
          '<p style="margin:0 0 14px;">Nous avons bien reçu votre demande' +
            (societe ? ' pour <b>' + echapper(societe) + '</b>' : '') +
            '. Je vous rappelle sous un jour ouvré, au ' + echapper(tel || 'numéro indiqué') + ', ' +
            'ou par courriel si vous préférez — dites-le-moi en répondant à ce message.</p>' +
          '<p style="margin:0 0 14px;">D&rsquo;ici là, vous pouvez écouter des hommages déjà composés : ' +
            '<a href="https://melodia-funebre.fr/demos" style="color:#8a6f26;">melodia-funebre.fr/demos</a>. ' +
            'C&rsquo;est ce que vous ferez écouter à une famille, et c&rsquo;est ce qui décide.</p>' +
          '<p style="margin:0;color:#55503f;">Maxime Charavet<br>' +
            '<span style="font-size:12px;">Fondateur — Melodia Funèbre</span></p>' +
        '</div>' +
      '</div>';
    try {
      await envoyer({ from: exp, to: [email], subject: 'Votre demande de partenariat — Melodia Funèbre',
                      html: accuse, reply_to: dest[0] });
    } catch (e) { /* l'alerte à la maison est partie : c'est elle qui compte */ }
  }

  /* Le visiteur qui écrit reçoit la preuve que son message est arrivé,
     signée par la personne qui va lui répondre. Un échec ici ne fait pas
     échouer l'envoi : le message, lui, est déjà chez Julie. */
  if (type === 'contact') {
    const prenom = nomPourAccuse(nom);
    const accuse =
      '<div style="font-family:Helvetica,Arial,sans-serif;max-width:560px;color:#17150f;line-height:1.7;font-size:15px;">' +
        '<p style="margin:0 0 14px;">Bonjour' + (prenom ? ' ' + echapper(prenom) : '') + ',</p>' +
        '<p style="margin:0 0 14px;">Votre message est bien arrivé. Je le lis moi-même et je vous réponds sous deux heures ouvrées.</p>' +
        (urgent ? '<p style="margin:0 0 14px;">Vous nous avez signalé une cérémonie dans moins de 72 heures : votre demande passe en priorité.</p>' : '') +
        '<p style="margin:0 0 22px;">Si vous souhaitez ajouter une précision, répondez simplement à ce courriel.</p>' +
        carteVisite(JULIE) +
      '</div>';
    try {
      await envoyer({ from: exp, to: [email], subject: 'Votre message est bien arrivé — Melodia Funèbre',
                      html: accuse, reply_to: dest[0] });
    } catch (e) { /* le message est chez Julie : c'est lui qui compte */ }
  }

  return res.status(200).json({ ok: true, id: r.id });
}
