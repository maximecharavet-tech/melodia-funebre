// Copie l'application web partagée (../../q, servie aussi sur melodia-funebre.fr/q/)
// dans www/, embarqué tel quel dans les applications Android et iPhone.
// Seule différence : l'appli est servie à la racine (https://localhost, capacitor://localhost).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const source = path.resolve(ici, '../../../q');
const cible = path.resolve(ici, '../www');
const IGNORE = new Set(['manifest.webmanifest', 'sw.js']); // l'appli embarque déjà tout

fs.rmSync(cible, { recursive: true, force: true });
fs.cpSync(source, cible, { recursive: true, filter: (f) => !IGNORE.has(path.basename(f)) });

const index = path.join(cible, 'index.html');
let html = fs.readFileSync(index, 'utf8');
if (!html.includes('<base href="/q/">')) throw new Error('index.html : <base href="/q/"> introuvable');
html = html.replace('<base href="/q/">', '<base href="/">').replace(/\s*<link rel="manifest"[^>]*>/, '');
fs.writeFileSync(index, html);
console.log('www/ prêt :', fs.readdirSync(cible).join(', '));
