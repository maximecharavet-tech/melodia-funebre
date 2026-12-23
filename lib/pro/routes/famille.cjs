// /api/pro/famille — PUBLIC, sans compte. La famille remplit le questionnaire
// avec le code que l'agence lui a remis (lien /q/f#<code>, QR, ou saisie).
//
//   POST { action: 'ouvrir',      code }            en-tête agence + réponses déjà données
//   POST { action: 'enregistrer', code, donnees, touches }
//                                                   sauvegarde champ par champ (famille seulement)
//   POST { action: 'terminer',    code }            « J'ai terminé » : l'agence est prévenue
//
// Garde-fous :
//   - code cherché par empreinte salée, jamais en clair ;
//   - réponse identique pour un code inconnu, expiré ou révoqué (pas d'oracle) ;
//   - 10 codes faux par quart d'heure et par adresse, puis refus ;
//   - la famille n'écrit que ses champs, au bon type (famille-champs.json) :
//     ni l'offre, ni les dates et contraintes du conseiller ;
//   - chaque sauvegarde fait monter la version : la console qui a lu une
//     version plus ancienne est arrêtée (409) au lieu d'écraser la famille ;
//   - plus d'écriture une fois le dossier commandé (comme la console).
'use strict';
const { erreur, ok, auditer, transition } = require('../socle.cjs');
const { noyau } = require('../noyau.cjs');
const F = require('../famille.cjs');

const EDITABLE = ['brouillon', 'complet'];
const INCONNU = () => erreur(404, 'CODE_INCONNU', 'Ce code n’est pas reconnu, ou il a expiré. Demandez-en un nouveau à votre conseiller.');

async function trouver(rq, ctx) {
  const code = F.normaliserCode((rq.corps || {}).code);
  const cleEchec = 'famille-echec:' + (rq.ip || 'inconnue');
  const echouer = async () => {
    if (await ctx.limite(cleEchec, 10, 15 * 60_000)) {
      return { erreur: erreur(429, 'TROP_SOUVENT', 'Trop d’essais. Patientez quelques minutes, puis vérifiez le code auprès de votre conseiller.') };
    }
    return { erreur: INCONNU() };
  };
  if (!code) return echouer();
  const lien = (await ctx.depot.select('pro_liens_famille', { empreinte: F.empreinteCode(code, ctx.env) }, { limite: 1 }))[0];
  const maintenant = ctx.maintenant();
  if (!lien || lien.revoque || new Date(lien.expire_le) <= maintenant) return echouer();
  const dossier = (await ctx.depot.select('pro_dossiers', { id: lien.dossier_id }, { limite: 1 }))[0];
  if (!dossier || ['annule', 'rembourse'].includes(dossier.status)) return echouer();
  return { lien, dossier, maintenant };
}

async function derniere(ctx, dossierId) {
  return (await ctx.depot.select('pro_questionnaires', { dossier_id: dossierId }, { ordre: 'version.desc', limite: 1 }))[0] || null;
}

async function famille(rq, ctx) {
  const c = rq.corps || {};
  if (!['ouvrir', 'enregistrer', 'terminer'].includes(c.action)) return erreur(400, 'ACTION_INCONNUE', 'Action inconnue.');
  const t = await trouver(rq, ctx);
  if (t.erreur) return t.erreur;
  const { lien, dossier, maintenant } = t;
  const k = await noyau();
  const modifiable = EDITABLE.includes(dossier.status);
  const q = await derniere(ctx, dossier.id);
  const donneesServeur = q ? q.donnees : {};

  await ctx.depot.update('pro_liens_famille', { id: lien.id }, {
    derniere_utilisation: maintenant.toISOString(),
    utilisations: (lien.utilisations || 0) + 1,
    ...(lien.ouvert_le ? {} : { ouvert_le: maintenant.toISOString() })
  });

  if (c.action === 'ouvrir') {
    const org = (await ctx.depot.select('pro_orgs', { id: dossier.org_id }, { limite: 1 }))[0] || {};
    const v = k.questionnaireValider(donneesServeur || {});
    // Logo de l'agence (cobranding) : lien signé d'une heure, jamais le chemin du stockage.
    let logo = null;
    if (org.cobranding !== false && org.logo_path && ctx.depot.urlSignee) {
      try { logo = await ctx.depot.urlSignee('pro-pieces', org.logo_path, 3600); } catch (e) { logo = null; }
    }
    return ok({
      agence: { nom: String(org.nom || ''), telephone: String(org.telephone || ''), email: String(org.email || ''), logo },
      reference: dossier.reference,
      prenom: dossier.prenom_affiche || '',
      donnees: F.vueFamille(donneesServeur),
      version: dossier.questionnaire_version || 0,
      modifiable,
      termine_le: lien.termine_le || null,
      manquants: F.manquantsFamille(v),
      expire_le: lien.expire_le
    });
  }

  if (!modifiable) {
    return erreur(409, 'NON_MODIFIABLE', 'Votre conseiller a déjà transmis ce questionnaire. Pour une modification, appelez-le.');
  }

  if (c.action === 'enregistrer') {
    if (!c.donnees || typeof c.donnees !== 'object' || Array.isArray(c.donnees)) return erreur(400, 'DONNEES', 'Questionnaire manquant.');
    const touches = Array.isArray(c.touches) ? c.touches : undefined;
    const refuses = [];
    const differes = []; // réponse arrivée entre-temps, jamais vue par cette personne : gardée, l'appli lui demande
    const donnees = F.fusionner(donneesServeur, c.donnees, touches, refuses, c.avant, differes);
    if (JSON.stringify(donnees).length > 60_000) return erreur(413, 'TROP_LONG', 'Le questionnaire est trop long.');
    // La dernière ligne fait foi : si une écriture du dossier a manqué, la
    // version repart de la plus haute des deux (jamais de blocage durable).
    const v0 = Math.max(dossier.questionnaire_version || 0, q ? q.version || 0 : 0);
    const v = k.questionnaireValider(donnees);
    // refuses : champs hors type (appli d'une autre version), gardés tels quels
    // au serveur ; l'appli les signale au lieu d'afficher « Enregistré ».
    const reponse = (version) => ok({ version, manquants: F.manquantsFamille(v), donnees: F.vueFamille(donnees), ...(refuses.length ? { refuses } : {}), ...(differes.length ? { differes } : {}) });
    if (q && v0 === q.version && JSON.stringify(q.donnees) === JSON.stringify(donnees)) return reponse(v0);
    // Sauvegarde automatique : les envois rapprochés de la famille complètent
    // sa dernière ligne au lieu d'en créer une par frappe, mais la version
    // monte à chaque fois. Une version du conseiller (auteur non nul) n'est
    // jamais réécrite.
    const age = q ? maintenant - new Date(q.created_at || 0) : -1;
    const recente = q && q.auteur == null && age >= 0 && age < F.FENETRE_VERSION_MS;
    const version = v0 + 1;
    let ecrit = false;
    if (recente) ecrit = (await ctx.depot.update('pro_questionnaires', { id: q.id, version: q.version }, { donnees, version })).length > 0;
    if (!ecrit) {
      try {
        await ctx.depot.insert('pro_questionnaires', { dossier_id: dossier.id, version, donnees, auteur: null, created_at: maintenant.toISOString() });
      } catch (e) {
        if (e && e.doublon) return erreur(409, 'VERSION', 'Une autre sauvegarde vient d’arriver. Nouvel essai dans un instant.');
        throw e;
      }
    }
    const def = donnees.defunt || {};
    // Jamais en arrière : une requête lente n'écrase pas une version plus récente.
    await ctx.depot.update('pro_dossiers', { id: dossier.id, questionnaire_version: { op: 'lt', v: version } }, {
      questionnaire_version: version, updated_at: maintenant.toISOString(),
      prenom_affiche: String(def.prenom || '').slice(0, 80),
      titre: String((donnees.message || {}).titre || '').slice(0, 120)
    });
    // Une réponse indispensable retirée après la validation : le dossier
    // repasse en brouillon, la commande attend qu'elle soit redonnée.
    if (dossier.status === 'complet' && !v.complet) {
      await transition(ctx, dossier, 'brouillon', 'agence', 'famille');
    }
    // Date de la dernière réponse : utile, pas indispensable (la réponse est déjà écrite).
    try {
      await ctx.depot.update('pro_liens_famille', { id: lien.id }, { modifie_le: maintenant.toISOString() });
    } catch (e) {
      console.error('[pro] famille: modifie_le', e && e.message);
    }
    return reponse(version);
  }

  // terminer — une seule fois par envoi : l'écriture de termine_le est
  // conditionnelle, deux appels simultanés ne préviennent l'agence qu'une fois.
  const v = k.questionnaireValider(donneesServeur || {});
  const manquants = F.manquantsFamille(v);
  const instant = maintenant.toISOString();
  let prevenir = null;
  if (!lien.termine_le) {
    const pris = await ctx.depot.update('pro_liens_famille', { id: lien.id, termine_le: { op: 'is', v: null } }, { termine_le: instant });
    if (pris.length) prevenir = 'premiere';
  } else if (lien.modifie_le && new Date(lien.modifie_le) > new Date(lien.termine_le)) {
    // « Transmettre la mise à jour » après des changements : l'agence le sait.
    const pris = await ctx.depot.update('pro_liens_famille', { id: lien.id, termine_le: lien.termine_le }, { termine_le: instant });
    if (pris.length) prevenir = 'mise_a_jour';
  }
  if (prevenir) {
    // L'agence doit être prévenue. Si le journal ou le courriel tombe (panne
    // passagère), termine_le reprend sa valeur : le prochain essai de l'appli
    // recommence, et la clé d'idempotence évite un second courriel.
    let rate = null;
    try {
      await auditer(ctx, 'famille', prevenir === 'premiere' ? 'famille_questionnaire_termine' : 'famille_questionnaire_mis_a_jour', dossier.id, { manquants: manquants.length });
      if (ctx.prevenirAgence) {
        const org = (await ctx.depot.select('pro_orgs', { id: dossier.org_id }, { limite: 1 }))[0] || {};
        const r = await ctx.prevenirAgence({
          email: org.email || '', agence: org.nom || '', reference: dossier.reference,
          prenom: (donneesServeur.defunt || {}).prenom || dossier.prenom_affiche || '',
          manquants, dossierId: dossier.id, miseAJour: prevenir === 'mise_a_jour', depuis: lien.termine_le || null
        });
        if (F.envoiPassager(r)) rate = new Error('courriel ' + (r.status || '') + ' ' + (r.code || ''));
      }
    } catch (e) { rate = e; }
    if (rate) {
      console.error('[pro] famille: agence non prévenue', rate && rate.message);
      try {
        await ctx.depot.update('pro_liens_famille', { id: lien.id, termine_le: instant }, { termine_le: lien.termine_le || null });
      } catch (e) { console.error('[pro] famille: retour de termine_le', e && e.message); }
      return erreur(503, 'INDISPONIBLE', 'La transmission n’a pas abouti. Nouvel essai dans un instant.');
    }
  }
  return ok({ termine_le: prevenir ? instant : lien.termine_le, manquants });
}
famille.nom = 'famille';

module.exports = famille;
