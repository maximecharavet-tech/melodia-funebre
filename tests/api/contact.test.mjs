// Le formulaire de la page Contact : il arrive chez Julie, le visiteur
// reçoit un accusé, et les robots n'obtiennent rien.
import test from 'node:test';
import assert from 'node:assert/strict';
import lead, { nomPourAccuse, destinatairesContact } from '../../api/lead.js';

process.env.RESEND_API_KEY = 'cle-de-test';
process.env.LEAD_TO = 'contact@melodia-funebre.fr';
process.env.COURRIER_FROM = 'Melodia <bonjour@envoi.melodia-funebre.fr>';
delete process.env.CONTACT_TO;

let ip = 0;
async function poster(body) {
  const envois = [];
  const vrai = globalThis.fetch;
  globalThis.fetch = async (url, o) => {
    envois.push(JSON.parse(o.body));
    return new Response(JSON.stringify({ id: 'e' + envois.length }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const res = { code: 0, corps: null, setHeader() {}, status(c) { this.code = c; return this; }, json(j) { this.corps = j; return this; }, end() { return this; } };
  try {
    await lead({ method: 'POST', headers: { origin: 'https://melodia-funebre.fr', 'x-real-ip': '198.51.100.' + (++ip) }, body }, res);
  } finally { globalThis.fetch = vrai; }
  return { res, envois };
}
const message = { type: 'contact', nom: 'Anne Martin', email: 'anne@exemple.fr', objet: 'Commander un hommage', message: 'Pour mon père.' };

test('contact : le message part chez Julie, copie cachée à la maison, réponse au visiteur', async () => {
  const { res, envois } = await poster({ ...message, urgent: true });
  assert.equal(res.code, 200);
  assert.equal(envois.length, 2);
  assert.deepEqual(envois[0].to, ['julie@melodia-funebre.fr']);
  assert.deepEqual(envois[0].bcc, ['contact@melodia-funebre.fr']);
  assert.equal(envois[0].reply_to, 'anne@exemple.fr');
  assert.match(envois[0].subject, /^\[URGENT\] Message depuis le site — Anne Martin/);
  assert.match(envois[0].html, /Pour mon père\./);
  assert.deepEqual(envois[1].to, ['anne@exemple.fr']);
  assert.equal(envois[1].reply_to, 'julie@melodia-funebre.fr');
  assert.match(envois[1].html, /Bonjour Anne Martin/);
  assert.match(envois[1].html, /Serve/);
});

test('contact : un message incomplet est refusé, sans aucun envoi', async () => {
  for (const manque of ['nom', 'email', 'message']) {
    const { res, envois } = await poster({ ...message, [manque]: '' });
    assert.equal(res.code, 400, manque);
    assert.equal(envois.length, 0);
  }
  const { res } = await poster({ ...message, email: 'pas-une-adresse' });
  assert.equal(res.code, 400);
});

test('contact : le champ piège rempli, rien ne part', async () => {
  const { res, envois } = await poster({ ...message, site_web: 'http://spam.example' });
  assert.equal(res.code, 200);
  assert.equal(envois.length, 0);
});

test('contact : l’accusé ne sert pas à relayer un lien', () => {
  assert.equal(nomPourAccuse('Jean-Noël d’Aubigné'), 'Jean-Noël d’Aubigné');
  assert.equal(nomPourAccuse('Gagnez sur https://x.example'), '');
  assert.equal(nomPourAccuse('visitez spam.example'), '');
  assert.equal(nomPourAccuse('<b>x</b>'), '');
});

test('les autres demandes restent à la maison', async () => {
  const { envois } = await poster({ type: 'rappel', nom: 'Paul', tel: '0612345678' });
  assert.deepEqual(envois[0].to, ['contact@melodia-funebre.fr']);
  assert.equal(envois.length, 1);
  process.env.CONTACT_TO = 'contact@melodia-funebre.fr';
  assert.deepEqual(destinatairesContact().copie, []);
  delete process.env.CONTACT_TO;
});
