// Liste des champs que la famille peut écrire, tirée de q/schema.mjs.
// Le serveur (lib/pro/famille.cjs) la lit pour refuser clés et types inconnus.
//   node scripts/famille-champs.mjs          écrit lib/pro/famille-champs.json
//   tests/pro/questionnaire-web.test.mjs     vérifie qu'elle est à jour
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SECTIONS, ENERGIE } from '../q/schema.mjs';

export function champsFamille() {
  const out = {};
  for (const s of SECTIONS) {
    const sec = (out[s.id] = {});
    for (const e of s.ecrans) {
      if (e.conseiller) continue;
      for (const c of e.champs) {
        const t = c.type || 'ligne';
        if (t === 'texte') sec[c.cle] = { t, max: c.max };
        else if (t === 'ligne') sec[c.cle] = { t, max: 200 };
        else if (t === 'liste') sec[c.cle] = { t, max: 20, long: 120 };
        else if (t === 'radio') sec[c.cle] = { t, options: c.options.map((o) => o[0]) };
        else if (t === 'puces') sec[c.cle] = { t, options: c.options.map((o) => o[0]), ...(c.max ? { max: c.max } : {}) };
        else if (t === 'energie') sec[c.cle] = { t, min: ENERGIE[0][0], max: ENERGIE[ENERGIE.length - 1][0] };
        else if (t === 'case' || t === 'date') sec[c.cle] = { t };
        else throw new Error('Type de champ inconnu : ' + t);
      }
    }
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cible = new URL('../lib/pro/famille-champs.json', import.meta.url);
  writeFileSync(cible, JSON.stringify(champsFamille(), null, 1) + '\n');
  console.log('écrit', fileURLToPath(cible));
}
