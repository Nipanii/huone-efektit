// Sama pelaaja kahdella yhteydellä (kaksi välilehteä): molemmat seuraavat samaa tilaa, ja pelaaja on pelissä kerran.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
if (!process.env.SQUID_YDIN) throw new Error('Aseta SQUID_YDIN = pelipalvelimen kupla-squid.js:n polku');
const { luoYdin } = require(process.env.SQUID_YDIN);

const alusta = () => {
  let t = 1e12;
  const ydin = luoYdin({ botitAlussa: false, kello: () => t, arpa: () => 0.1 });
  const liity = (vierailu, nimi = 'P') => {
    const c = { viestit: [] };
    c.y = ydin.yhdista((d) => c.viestit.push(JSON.parse(d)));
    c.laheta = (m) => c.y.vastaanota(JSON.stringify(m));
    c.laheta({ t: 'hei', nimi, x: 20, y: 54, d: 0, vierailu, userId: 5 });
    c.uudet = () => c.viestit.splice(0);
    return c;
  };
  const aja = (ms) => { for (let i = 0; i < ms; i += 100) { t += 100; ydin.tikki(); } };
  const pelaaja = () => [...ydin.pelaajat.values()].filter((q) => q.nimi === 'P');
  const oma = (viestit) => { const v = viestit.filter((m) => m.t === 'tila').at(-1); return v ? v.pelaajat.filter((q) => q.nimi === 'P') : null; };
  return { ydin, liity, aja, pelaaja, oma };
};

test('kuolleena ohitettu välilehti saa tiedon heräämisestä', () => {
  const { liity, aja, pelaaja, oma } = alusta();
  const a = liity('A');
  aja(500);
  Object.assign(pelaaja()[0], { makaa: true, ammuttu: true, mukana: true });
  const b = liity('B');
  a.uudet(); b.uudet();
  aja(4000);
  const tilaA = oma(a.uudet()), tilaB = oma(b.uudet());
  assert.ok(tilaA, 'ensimmäinen välilehti saa yhä tilan');
  assert.strictEqual(tilaA.length, 1);
  assert.strictEqual(tilaA[0].makaa, false);
  assert.deepStrictEqual(tilaA, tilaB, 'molemmat näkevät saman');
});

test('kumman tahansa välilehden sulkeminen jättää pelaajan peliin, molempien poistaa', () => {
  for (const ensin of ['a', 'b']) {
    const { liity, aja, pelaaja, oma } = alusta();
    const c = { a: liity('A'), b: liity('B') }, jaa = ensin === 'a' ? 'b' : 'a';
    aja(500);
    const { id, numero } = pelaaja()[0];
    c[ensin].y.sulje();
    c[jaa].uudet();
    aja(3000);
    const tila = oma(c[jaa].uudet());
    assert.ok(tila && tila.length === 1, ensin + ' kiinni: pelaaja on tilassa kerran');
    assert.strictEqual(tila[0].id, id);
    assert.strictEqual(pelaaja().length, 1);
    assert.strictEqual(pelaaja()[0].numero, numero);
    assert.strictEqual(pelaaja()[0].online, true);
    c[jaa].laheta({ t: 'sijainti', x: 21, y: 54, d: 0 });
    assert.strictEqual(pelaaja()[0].x, 21, 'auki oleva välilehti ohjaa pelaajaa');
    c[jaa].laheta({ t: 'hei', nimi: 'P', x: 21, y: 54, d: 0, vierailu: 'uusi', userId: 5 });
    assert.ok(c[jaa].uudet().some((m) => m.t === 'nouse'), 'suorat viestit menevät auki olevalle');
    c[jaa].y.sulje();
    assert.strictEqual(pelaaja()[0].online, false, 'molemmat kiinni: pois pelistä');
  }
});

test('kaksi välilehteä on yksi pelaaja: sama tunniste ja numero, yksi rivi muille', () => {
  const { liity, aja, pelaaja, oma } = alusta();
  const a = liity('A'), toinen = liity('T', 'T'), ennen = pelaaja()[0].id, numero = pelaaja()[0].numero;
  liity('B');
  aja(1000);
  assert.strictEqual(pelaaja().length, 1);
  assert.strictEqual(pelaaja()[0].id, ennen);
  assert.strictEqual(pelaaja()[0].numero, numero);
  assert.strictEqual(oma(toinen.uudet()).length, 1);
  assert.strictEqual(oma(a.uudet()).length, 1);
});
