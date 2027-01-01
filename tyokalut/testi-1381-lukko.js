// node tyokalut/testi-1381-lukko.js : kuolleen kävelylukko menee klikkauspakettina (443), chat vain varareittinä
const fs = require('fs'), path = require('path'), test = require('node:test'), assert = require('node:assert');
const lahde = fs.readFileSync(path.join(__dirname, '../huoneet/1381-peli.js'), 'utf8').split('\r\n').join('\n');
const a = lahde.indexOf('const haeYhteys = '), b = lahde.indexOf('const paivitaMakaavat = ');
assert.ok(a > 0 && b > a);

const tee = ({ lukko = { kiinni: 11, auki: 22 }, yhteys = true, huoneNyt = 1381, kaatuu = false } = {}) => {
  const paketit = [], chatit = [];
  const c = { _cryptoState: 1, sendRawPacket: (...x) => { if (kaatuu) throw Error('poikki'); paketit.push(x); } };
  const e = { activeRoomId: huoneNyt, _roomSessionManager: { _communication: yhteys ? { _connection: c } : {} } };
  const f = new Function('e', 'huone', 'AS', 'loki', 'lahetaPiiloKomento', 'PIILO_KAADU', 'PIILO_NOUSE',
    'let omaJaa = false;\n' + lahde.slice(a, b) + '\nreturn asetaOmaJaa;');
  const aseta = f(e, 1381, { lukko }, [], (t) => { chatit.push(t); return true; }, 'squid-kaadu', 'squid-nouse');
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
  for (const o of [{ lukko: null }, { yhteys: false }, { huoneNyt: 1369 }, { kaatuu: true }]) {
    const t = tee(o);
    t.aseta(true); t.aseta(false);
    assert.deepStrictEqual(t.paketit, []);
    assert.deepStrictEqual(t.chatit, ['squid-kaadu', 'squid-nouse']);
  }
});
