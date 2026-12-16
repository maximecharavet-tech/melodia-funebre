// /api/pro/famille — PUBLIC, sans compte. La famille remplit le questionnaire
// avec le code que l'agence lui a remis (lien /q/<code>, QR, ou saisie).
//
//   POST { action: 'ouvrir',      code }            en-tête agence + réponses déjà données
//   POST { action: 'enregistrer', code, donnees }   sauvegarde (sections famille seulement)
//   POST { action: 'terminer',    code }            « J'ai terminé » : l'agence est prévenue
//
// Garde-fous :
//   - code cherché par empreinte salée, jamais en clair ;
//   - réponse identique pour un code inconnu, expiré ou révoqué (pas d'oracle) ;
//   - 10 codes faux par quart d'heure et par adresse, puis refus ;
//   - la famille n'écrit ni l'offre, ni les dates et contraintes du conseiller ;
//   - plus d'écriture une fois le dossier commandé (comme la console).
'use strict';
const { erreur, ok, auditer } = require('../socle.cjs');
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
    return ok({
      agence: { nom: String(org.nom || ''), telephone: String(org.telephone || ''), email: String(org.email || '') },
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
    const donnees = F.fusionner(donneesServeur, c.donnees);
    if (JSON.stringify(donnees).length > 60_000) return erreur(413, 'TROP_LONG', 'Le questionnaire est trop long.');
    const v0 = dossier.questionnaire_version || 0;
    if (q && v0 === q.version && JSON.stringify(q.donnees) === JSON.stringify(donnees)) {
      return ok({ version: v0, manquants: F.manquantsFamille(k.questionnaireValider(donnees)) });
    }
    // Sauvegarde automatique : les envois rapprochés de la famille complètent
    // sa dernière version au lieu d'en créer une par frappe. Une version
    // écrite par le conseiller (auteur non nul) n'est jamais réécrite.
    const recente = q && q.auteur == null && v0 === q.version &&
      maintenant - new Date(q.created_at || 0) >= 0 && maintenant - new Date(q.created_at || 0) < F.FENETRE_VERSION_MS;
    const version = recente ? v0 : v0 + 1;
    if (recente) await ctx.depot.update('pro_questionnaires', { id: q.id }, { donnees });
    else await ctx.depot.insert('pro_questionnaires', { dossier_id: dossier.id, version, donnees, auteur: null, created_at: maintenant.toISOString() });
    const def = donnees.defunt || {};
    await ctx.depot.update('pro_dossiers', { id: dossier.id }, {
      questionnaire_version: version, updated_at: maintenant.toISOString(),
      prenom_affiche: String(def.prenom || '').slice(0, 80),
      titre: String((donnees.message || {}).titre || '').slice(0, 120)
    });
    const v = k.questionnaireValider(donnees);
    return ok({ version, manquants: F.manquantsFamille(v) });
  }

  // terminer
  const v = k.questionnaireValider(donneesServeur || {});
  const manquants = F.manquantsFamille(v);
  const premiere = !lien.termine_le;
  if (premiere) {
    await ctx.depot.update('pro_liens_famille', { id: lien.id }, { termine_le: maintenant.toISOString() });
    await auditer(ctx, 'famille', 'famille_questionnaire_termine', dossier.id, { manquants: manquants.length });
    if (ctx.prevenirAgence) {
      const org = (await ctx.depot.select('pro_orgs', { id: dossier.org_id }, { limite: 1 }))[0] || {};
      try {
        await ctx.prevenirAgence({
          email: org.email || '', agence: org.nom || '', reference: dossier.reference,
          prenom: (donneesServeur.defunt || {}).prenom || dossier.prenom_affiche || '',
          manquants, dossierId: dossier.id
        });
      } catch (e) {
        console.error('[pro] famille: courriel agence', e && e.message);
      }
    }
  }
  return ok({ termine_le: lien.termine_le || maintenant.toISOString(), manquants });
}
famille.nom = 'famille';

module.exports = famille;
