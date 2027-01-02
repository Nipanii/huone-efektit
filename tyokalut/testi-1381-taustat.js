// node tyokalut/testi-1381-taustat.js : telkkarin taustat haetaan heti huoneeseen tultaessa, ja keskeneräisen kameran sijaan pidetään edellinen kuva
const fs = require('fs'), path = require('path'), vm = require('vm'), test = require('node:test'), assert = require('node:assert');
const lahde = fs.readFileSync(path.join(__dirname, 'testi-1369-tv.js'), 'utf8');
const a = lahde.indexOf('function luoSelainMock('), b = lahde.indexOf('test(', a);
const TV_KOODI = fs.readFileSync(path.join(__dirname, '../huoneet/1381-tv.js'), 'utf8');
const luoSelainMock = new Function('vm', 'TV_KOODI', lahde.slice(a, lahde.lastIndexOf('}', b) + 1).replace('if (v && this.onload)', 'if (false)') + '; return luoSelainMock;')(vm, TV_KOODI);
const TV = { id: 1034154, type: 'tv_flat', getLocation: () => ({ x: 10, y: 10, z: 2 }) };
const KAMERAT = ['a1', 'a2', 'a3', 'a4', 'a5', 'maali_sivu', 'nukke_etu', 'lahto_etu', 'nukke_taka', 'iso'];

// Kuvat latautuvat täällä vasta lataa()-kutsulla.
const valmistele = (env) => {
  const luo = env.doc.createElement;
  env.doc.createElement = (t) => {
    const el = luo(t), g = el.getContext();
    g.getImageData = (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
    return el;
  };
};
const lataa = (env) => { for (const im of env.createdImages) if (im.onload) { im.width = im.height = 8; im.onload(); } };

test('ensimmäinen päivitys hakee jokaisen kameran kuvan ja syvyyden kerran, vaikka telkkari ei näy', () => {
  const env = luoSelainMock({ kalusteet: [TV], geo: () => ({ scale: 64, getScreenPoint: () => ({ x: 99999, y: 99999 }) }) });
  env.win.tv1369.paivita();
  env.win.tv1369.paivita();
  const osoitteet = env.createdImages.map((i) => i.src);
  for (const k of KAMERAT) for (const p of ['', '-syvyys']) {
    assert.strictEqual(osoitteet.filter((o) => o.includes('-' + k + p + '.webp')).length, 1, k + p);
  }
  assert.strictEqual(osoitteet.filter((o) => o.includes('nukke_kohti.webp')).length, 1);
  assert.ok(osoitteet.some((o) => o.endsWith('hiekka.webp')));
  env.stop();
});

test('kamera piirtyy vasta, kun tausta on latautunut, sitä ennen edellinen kuva jää', () => {
  const env = luoSelainMock({ kalusteet: [TV] });
  valmistele(env);
  const t = env.win.tv1369;
  t.paivita();
  t.paivita();
  assert.strictEqual(t.tila.virhe || null, null);
  assert.strictEqual(t.tila.piirrot, 0);
  assert.ok(t.tila.odotti >= 2);
  lataa(env);
  t.paivita();
  assert.strictEqual(t.tila.virhe || null, null);
  assert.ok(t.tila.piirrot > 0);
  env.stop();
});
