// node tyokalut/testi-1381-lukko.js : kuolleen kävelylukko menee klikkauspakettina (443), chat vain varareittinä
const fs = require('fs'), path = require('path'), test = require('node:test'), assert = require('node:assert');
const lahde = fs.readFileSync(path.join(__dirname, '../huoneet/1381-peli.js'), 'utf8').split('\r\n').join('\n');
const a = lahde.indexOf('const haeYhteys = '), b = lahde.indexOf('const paivitaMakaavat = ');
assert.ok(a > 0 && b > a);

const tee = ({ klikit = { kiinni: 11, auki: 22 }, yhteys = true, huoneNyt = 1381, kaatuu = false } = {}) => {
  const paketit = [], chatit = [];
  const c = { _cryptoState: 1, sendRawPacket: (...x) => { if (kaatuu) throw Error('poikki'); paketit.push(x); } };
  const e = { activeRoomId: huoneNyt, _roomSessionManager: { _communication: yhteys ? { _connection: c } : {} } };
  const f = new Function('e', 'huone', 'AS', 'loki', 'lahetaPiiloKomento', 'PIILO_KAADU', 'PIILO_NOUSE',
    'let omaJaa = false;\n' + lahde.slice(a, b) + '\nreturn asetaOmaJaa;');
  const aseta = f(e, 1381, { klikit }, [], (t) => { chatit.push(t); return true; }, 'squid-kaadu', 'squid-nouse');
  return { aseta, paketit, chatit };
};

test('lukko ja vapautus pakettina, ei chattia, ei toistoa samassa tilassa', () => {
  const t = tee();
  t.aseta(true); t.aseta(true); t.aseta(false); t.aseta(false);
  assert.deepStrictEqual(t.paketit.map((p) => p.slice(0, 2)), [[443, [11, 0]], [443, [22, 0]]]);
  assert.deepStrictEqual(t.chatit, []);
  t.aseta(false, true);
  assert.strictEqual(t.paketit.length, 3);
});

test('chat-varareitti: ei asetusta, ei yhteyttä, toinen huone tai lähetysvirhe', () => {
  for (const o of [{ klikit: null }, { yhteys: false }, { huoneNyt: 1369 }, { kaatuu: true }]) {
    const t = tee(o);
    t.aseta(true); t.aseta(false);
    assert.deepStrictEqual(t.paketit, []);
    assert.deepStrictEqual(t.chatit, ['squid-kaadu', 'squid-nouse']);
  }
});

test('siirrot pakettina: lahto, paluu ja pudotus samaan laatikkoon, lounge omaansa; chat vain ilman asetusta', () => {
  const i = lahde.indexOf('const suoritaSiirry = '), j = lahde.indexOf('const kasittelePalvelinViesti = ');
  assert.ok(i > 0 && j > i);
  const aja = (klikit) => {
    const ulos = [];
    const f = new Function('e', 'huone', 'AS', 'loki', 'istunto', 'asennaKoukku', 'ON_LOUNGE', 'UUSINTA_MS',
      "const PIILO_LOUNGE='squid-lounge',PIILO_PALUU='squid-paluu',PIILO_KOMENTO='squid-43',PIILO_KAADU='',PIILO_NOUSE='';const lahetaPiiloKomento=()=>true;let omaJaa=false;let edellinenSiirry={kohde:null,at:0};\n"
      + lahde.slice(a, b) + lahde.slice(i, j) + '\nreturn suoritaSiirry;');
    const c = { _cryptoState: 1, sendRawPacket: (n, p) => ulos.push(p[0]) };
    const siirry = f({ activeRoomId: 1381, _roomSessionManager: { c } }, 1381, { klikit }, [], () => ({ sendChatMessage: (x) => ulos.push(x) }), () => {}, true, 1500);
    for (const k of ['lahto', 'lahto', 'lounge', 'paluu', 'pudotus']) siirry(k);
    return ulos;
  };
  assert.deepStrictEqual(aja({ lahto: 1, lounge: 2 }), [1, 2, 1, 1]);
  assert.deepStrictEqual(aja(null), ['squid-43', 'squid-lounge', 'squid-paluu', 'squid-43']);
});

test('porttikäsky pakettina, chat varareittinä', () => {
  const i = lahde.indexOf("if (m.t === 'portti_komento') {"), j = lahde.indexOf("if (m.t === 'etulahto') {");
  assert.ok(i > 0 && j > i);
  const aja = (onnistuu) => {
    const ulos = [];
    const f = new Function('m', 'lahetaKlikki', 'lahetaPiiloKomento', 'loki', "const PIILO_PORTTI_AUKI='squid-auki',PIILO_PORTTI_KIINNI='squid-kiinni';" + lahde.slice(i, j));
    for (const tila of [1, 0]) f({ t: 'portti_komento', tila }, (n) => { if (onnistuu) ulos.push(n); return onnistuu; }, (x) => ulos.push(x), []);
    return ulos;
  };
  assert.deepStrictEqual(aja(true), ['porttiAuki', 'porttiKiinni']);
  assert.deepStrictEqual(aja(false), ['squid-auki', 'squid-kiinni']);
});

test('kuolleen kävelypyyntö pysähtyy, elävän ei', () => {
  const p = require('../huoneet/1381-peli.js');
  assert.strictEqual(p.estetaankoKuolleenKavely(3320, true), true);
  assert.strictEqual(p.estetaankoKuolleenKavely(3320, false), false);
  assert.strictEqual(p.estetaankoKuolleenKavely(1314, true), false);
});

test('hiekkalaattaa ei voi käyttää, muita esineitä voi', () => {
  const p = require('../huoneet/1381-peli.js'), tyypit = { 1: 'xmas14_sand', 2: 'kupla_poker_table', 3: 'wf_glassdoor' };
  const estetaan = (otsake, arvot) => p.onkoHiekanKaytto(otsake, arvot, (id) => tyypit[id]);
  assert.strictEqual(estetaan(99, [1, 0]), true);
  assert.strictEqual(estetaan(99, [2, 0]), false);
  assert.strictEqual(estetaan(99, [3, 0]), false);
  assert.strictEqual(estetaan(99, [4, 0]), false); // tuntematon esine
  assert.strictEqual(estetaan(99, undefined), false);
  assert.strictEqual(estetaan(3320, [1, 0]), false);
});

test('hotellille lähtevät vain klikkaukset esineisiin, joilla on sääntö', () => {
  const p = require('../huoneet/1381-peli.js'), klikit = { kiinni: 928258, auki: 629662 };
  const turha = (otsake, arvot) => p.onkoTurhaKlikki(otsake, arvot, klikit);
  assert.strictEqual(turha(443, [1, 0]), true);
  assert.strictEqual(turha(443, [-5, 0]), true);
  assert.strictEqual(p.onkoTurhaKlikki(443, [1, 0], null), false); // ei asetuksia tai toinen huone: kaikki läpi
  assert.strictEqual(turha(443, [928258, 0]), false);
  assert.strictEqual(turha(3320, [1, 0]), false);
});
