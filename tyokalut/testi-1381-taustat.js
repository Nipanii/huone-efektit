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

test('taustaa ei kuvata, kun huone täyttyy tai jokin kuva latautuu vielä, ja se kuvataan heti kun kaikki on valmista', async () => {
  let kuvat = { seinat: {}, kesken: true }, kuvauksia = 0;
  const env = luoSelainMock({
    kalusteet: [TV],
    peli: { kaukoputki: false, taustaKuvat: () => kuvat, putki3dOhjain: () => ({
      onValmis: () => true, onAuki: () => false, esikata: () => {},
      kuvaaTaustat: async (kamerat, opt) => { kuvauksia++; return kamerat.map((k) => { const r = { nimi: k.nimi, kanvas: { width: 8, height: 6 } }; opt.onKuva(r); return r; }); },
    }) },
  });
  const nyt = Date.now; let eteen = 0;
  const kierros = async () => { eteen += 6000; Date.now = () => nyt() + eteen; try { env.win.tv1369.paivita(); } finally { Date.now = nyt; } await new Promise((r) => setTimeout(r, 10)); };
  await kierros(); await kierros();
  assert.strictEqual(kuvauksia, 0);
  kuvat = { seinat: null, kesken: false }; // seinän pala puuttuu
  await kierros();
  assert.strictEqual(kuvauksia, 0);
  kuvat = { seinat: {}, kesken: false };
  await kierros();
  assert.strictEqual(kuvauksia, 1);
  assert.strictEqual(env.win.tv1369.tila.taustat.lahde, 'huone');
  env.stop();
});

test('seinä luetaan vain palan omista kerroksista, ei sauman peitteestä eikä paikkamerkistä', () => {
  const p = require('../huoneet/1381-peli.js');
  assert.strictEqual(p.onSeinanKerros('SG_Hohenheim_MurBle_64_a_2_0'), true);
  assert.strictEqual(p.onSeinanKerros(''), false); // sauman peite
  assert.strictEqual(p.onSeinanKerros('place_holder_64_a_0_0'), false);
});

test('esineen kuva on valmis vasta, kun jokainen nimetty kerros on latautunut', () => {
  const { onKuvaValmis } = require('../huoneet/1381-peli.js'), texture = {};
  assert.strictEqual(onKuvaValmis([]), false);
  assert.strictEqual(onKuvaValmis([{ name: 'place_holder_64_a_0_0', texture }, { name: '', texture: null }]), false);
  assert.strictEqual(onKuvaValmis([{ name: 'puu_64_a_0_0', texture }, { name: 'puu_64_b_0_0', texture: null }]), false);
  assert.strictEqual(onKuvaValmis([{ name: 'puu_64_a_0_0', texture }, { name: '', texture: null }, null]), true);
});
