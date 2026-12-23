// Banc de bout en bout : sert q/, la console et les vraies routes
// /api/pro/famille, /dossiers et /me sur le dépôt mémoire des tests. Aucun réseau, aucune base, aucun courriel.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = fileURLToPath(new URL('../../../', import.meta.url));
const { base, contexte, utilisateur, creerDossier, questionnaireComplet } = await import(path.join(RACINE, 'tests/pro/aide.mjs'));
const dossiers = (await import(path.join(RACINE, 'lib/pro/routes/dossiers.cjs'))).default;
const famille = (await import(path.join(RACINE, 'lib/pro/routes/famille.cjs'))).default;

const me = (await import(path.join(RACINE, 'lib/pro/routes/me.cjs'))).default;
const vercel = JSON.parse(fs.readFileSync(path.join(RACINE, 'vercel.json'), 'utf8'));
/** En-têtes de vercel.json : les essais tournent sous la même CSP qu'en ligne. */
function entetes(chemin) {
  const h = {};
  for (const r of vercel.headers) {
    if (new RegExp('^' + r.source.replace(/\(\.\*\)/g, '.*').replace(/\/:[a-z]+/g, '/[^/]+') + '$').test(chemin)) for (const { key, value } of r.headers) h[key] = value;
  }
  delete h['Strict-Transport-Security'];
  return h;
}

const TYPES = {
  '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.mjs': 'text/javascript', '.js': 'text/javascript',
  '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json'
};

export async function demarrer() {
  const prevenus = [];
  const appels = [];
  const ctx = Object.assign(contexte(base(), { PRO_EMPREINTE_SEL: 'banc' }), {
    prevenirAgence: async (d) => { prevenus.push(d); return { ok: true }; }
  });
  const q = questionnaireComplet();
  delete q.vie; delete q.musique; delete q.message; delete q.consentements;
  q.defunt = { prenom: 'Jeanne', genre: 'elle' };
  const id = await creerDossier(ctx, 'jeton-a', undefined, q);
  const agence = utilisateur(ctx.depot, 'jeton-a');
  const nouveauCode = async () => (await dossiers({ methode: 'POST', corps: { action: 'lien_famille', id }, query: {}, utilisateur: agence }, ctx)).json;
  const premier = await nouveauCode();

  const serveur = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://banc');
    if (u.pathname === '/api/pro/famille' && req.method === 'POST') {
      let b = '';
      for await (const c of req) b += c;
      const corps = JSON.parse(b || '{}');
      appels.push(corps.action);
      const out = await famille({ methode: 'POST', corps, query: {}, ip: '127.0.0.1' }, ctx);
      res.writeHead(out.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out.json));
      return;
    }
    if (u.pathname === '/api/pro/dossiers' || u.pathname === '/api/pro/me') {
      let b = '';
      for await (const c of req) b += c;
      const route = u.pathname.endsWith('/me') ? me : dossiers;
      // La base compare 1 et « 1 » ; le dépôt mémoire non.
      const nombre = (o) => (o.id != null ? { ...o, id: Number(o.id) } : o);
      const out = req.headers.authorization === 'Bearer jeton-a'
        ? await route({ methode: req.method, corps: nombre(JSON.parse(b || '{}')), query: nombre(Object.fromEntries(u.searchParams)), utilisateur: agence }, ctx)
        : { status: 401, json: { ok: false } };
      res.writeHead(out.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out.json));
      return;
    }
    let p = decodeURIComponent(u.pathname);
    if (p === '/pro' || p.startsWith('/assets/') || p === '/pro.webmanifest') {
      const f = path.join(RACINE, p === '/pro' ? 'pro.html' : p);
      if (!f.startsWith(RACINE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, Object.assign(entetes(p), { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }));
      fs.createReadStream(f).pipe(res);
      return;
    }
    // Comme Vercel (trailingSlash: false, cleanUrls) : /q/ et /q/index.html redirigent vers /q.
    if (p === '/q/' || p === '/q/index.html') { res.writeHead(308, { Location: '/q' + u.search }); res.end(); return; }
    if (p === '/q' || p === '/q/f' || /^\/q\/[0-9A-Za-z]{5}-?[0-9A-Za-z]{5}$/.test(p)) p = '/q/index.html';
    else if (p.endsWith('.html')) { res.writeHead(404); res.end(); return; }
    if (!p.startsWith('/q/')) { res.writeHead(404); res.end(); return; }
    const f = path.join(RACINE, p);
    if (!f.startsWith(path.join(RACINE, 'q')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + serveur.address().port;

  return {
    url, id, code: premier.code, prevenus, appels,
    /** Change le statut du dossier, comme une commande passée par l'agence. */
    statut: (v) => { ctx.depot.tables.pro_dossiers.find((d) => d.id === id).status = v; },
    /** Dernière version des réponses dans le dossier. */
    reponses: () => (ctx.depot.tables.pro_questionnaires.filter((l) => l.dossier_id === id).at(-1) || {}).donnees || {},
    /** Écrit comme le ferait un autre appareil (un autre proche). */
    autreAppareil: (touches, donnees) => famille({ methode: 'POST', corps: { action: 'enregistrer', code: premier.code.replace('-', ''), touches, donnees }, query: {}, ip: '127.0.0.2' }, ctx),
    dossiers: () => ctx.depot.tables.pro_dossiers,
    /** Dossier prêt à commander : questionnaire complet, statut « complet ». */
    completer: () => {
      ctx.depot.tables.pro_questionnaires.filter((l) => l.dossier_id === id).at(-1).donnees = questionnaireComplet();
      Object.assign(ctx.depot.tables.pro_dossiers.find((d) => d.id === id), { status: 'complet', offre_id: 'prestige' });
    },
    /** « Renouveler » dans la console : l'ancien code est révoqué. */
    nouveauCode,
    /** Coupe aussi les connexions ouvertes : pour la page, le réseau n'existe plus. */
    fermer: () => new Promise((r) => { serveur.close(r); serveur.closeAllConnections(); })
  };
}
