// node tyokalut/testi-1381-veri-uusinnassa.js : uhrin oma lammikko ei näy tappouusinnan lähikuvassa ennen kaatumista
const fs = require('fs'), path = require('path'), test = require('node:test'), assert = require('node:assert');
const l = fs.readFileSync(path.join(__dirname, '../huoneet/1381-tv.js'), 'utf8').split('\r\n').join('\n');
const a = l.indexOf('const piirraTahrat = '), b = l.indexOf('const tahraAvain = ');

test('kaatumispaikan tahra jää piirtämättä vain pyydettäessä, muut piirtyvät', () => {
  assert.ok(a > 0 && b > a);
  const piirretty = [];
  const cx = { save() {}, restore() {}, drawImage: (k) => piirretty.push(k.n) };
  const tahra = (n, x, y) => ({ x, y, z: 0, ox: 0, oy: 0, kanvas: { n, width: 1, height: 1 } });
  const f = new Function('window', 'cx', 'isoKuvaan', l.slice(a, b) + '\nreturn piirraTahrat;')(
    { squidVeri: { tahrat: () => [tahra('oma', 10.3, 20), tahra('vanha', 14, 20)] } }, cx, () => ({ x: 0, y: 0 }));
  f(0, 0, 1, { x: 10, y: 20 });
  assert.deepStrictEqual(piirretty.splice(0), ['vanha']);
  f(0, 0, 1);
  assert.deepStrictEqual(piirretty, ['oma', 'vanha']);
});

test('uhrin lähikuva pyytää ohituksen', () => {
  assert.ok(l.includes('piirraIsoTausta(keski.fx, keski.fy, sr.zoom, viimPos);'));
});

test('nauhoitettu liike näkyy huoneen suunnassa, ei kameraan käännettynä', () => {
  const m = l.match(/const kierto = (liikeNayte \? .*);/);
  assert.ok(m);
  const kierto = new Function('liikeNayte', 'nyk', 'return ' + m[1]);
  for (let n = 0; n < 8; n++) {
    assert.strictEqual((n + kierto({}, n)) % 8, n);
    assert.strictEqual((n + kierto(null, n)) % 8, 3);
  }
});
