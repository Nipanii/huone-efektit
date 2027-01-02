// node tyokalut/testi-1381-skannaus.js : ammuttu näytetään punaisena ennen uusintaansa, katse kulkee 1-3 vihreän kautta, kaikki samalla kertaa
const path = require('path'), test = require('node:test'), assert = require('node:assert');
const tv = require(path.join(__dirname, '../huoneet/1381-tv.js'));

const vis = (asento = 'std') => ({
  _figure: 'hr-100', _gender: 'M', _data: null, _posture: asento, _postureOffset: 0, _expression: 0, _dance: 0, _sign: null,
  _avatarImage: { _actions: [], _mainDirection: 0, _headDirection: 0, _frameCounter: 0, isPlaceholder: () => false },
});

// Pelaajat seisovat; liikkujat ottavat yhden askeleen hetkellä alku; ammutut makaavat hetkestä ammuttu ja heidän uusintansa menee jonoon.
const aja = (pelaajat, kesto = 14000) => {
  const toisto = tv.luoLiikeToisto(), silmat = tv.luoNukkeSilmat();
  const jono = tv.luoKillCamJono((m) => toisto.odottaaPunaista(m.kohdeId));
  const nahty = new Map(), uusinnat = new Map(), lisatty = new Set(), palasi = [];
  for (let t = 0; t <= kesto; t += 50) {
    const raaka = pelaajat.map((p) => {
      const u = p.alku === undefined ? 0 : Math.max(0, Math.min(1, (t - p.alku) / 500));
      const kuollut = p.ammuttu !== undefined && t >= p.ammuttu;
      return { id: p.id, x: p.x, y: p.y - u, z: 0, vis: vis(kuollut ? 'lay' : 'std') };
    });
    for (const p of pelaajat) if (p.ammuttu !== undefined && t >= p.ammuttu && !lisatty.has(p.id)) { lisatty.add(p.id); jono.lisaa({ kohdeId: p.id, ampuja: 'npc', x: p.x, y: p.y }, t); }
    const odottavat = jono.odottavat().filter(toisto.odottaaPunaista);
    if (odottavat.length) toisto.nosta(odottavat[0]);
    const h = toisto.elavana(raaka, odottavat);
    const st = silmat.paivita(h, t, true);
    toisto.syota(h, t, true, st.liikkujat);
    const kc = jono.hae(t);
    if (kc) { if (!uusinnat.has(kc.kohdeId)) uusinnat.set(kc.kohdeId, t); toisto.keskeyta(); continue; }
    const r = toisto.paivitaToisto(h, t, true);
    for (const id of r.punaiset) if (!nahty.has(id)) nahty.set(id, t);
    for (const q of h) if (nahty.has(q.id) && tv.onkoNukenKentalla(q) && !r.punaiset.includes(q.id)) palasi.push([q.id, t]);
  }
  return { nahty, uusinnat, palasi };
};

test('uhrin uusinta alkaa vasta, kun hänet on näytetty punaisena, vaikka hänet ammuttaisiin heti', () => {
  const { nahty, uusinnat } = aja([{ id: 1, x: 10, y: 30, alku: 700, ammuttu: 1000 }, { id: 2, x: 20, y: 30 }]);
  assert.ok(nahty.has(1), 'näkyi punaisena');
  assert.ok(uusinnat.has(1), 'uusinta näkyi');
  assert.ok(uusinnat.get(1) > nahty.get(1) + 300, `punainen ${nahty.get(1)}, uusinta ${uusinnat.get(1)}`);
});

test('kaukana toisistaan olevat uhrit: jokainen punaisena ennen omaa uusintaansa, kaikki uusinnat näytetään', () => {
  const uhrit = [[6, 50], [34, 50], [5, 16], [35, 16], [15, 33], [22, 24]].map(([x, y], i) => ({ id: i + 1, x, y, alku: 700 + i * 60, ammuttu: 1100 + i * 1000 }));
  const { nahty, uusinnat } = aja([...uhrit, { id: 9, x: 12, y: 40 }], 40000);
  for (const u of uhrit) {
    assert.ok(nahty.has(u.id) && uusinnat.has(u.id), 'uhri ' + u.id + ' näkyi');
    assert.ok(nahty.get(u.id) < uusinnat.get(u.id), `uhri ${u.id}: punainen ${nahty.get(u.id)}, uusinta ${uusinnat.get(u.id)}`);
  }
});

test('ammuttu, jonka liikettä ei nähty: uusinta alkaa heti', () => {
  const { uusinnat } = aja([{ id: 1, x: 10, y: 30, ammuttu: 2000 }, { id: 2, x: 20, y: 30 }]);
  assert.ok(uusinnat.get(1) <= 2100, 'alkoi ' + uusinnat.get(1));
});

test('ryhmän kuva: jokaisen reitti mahtuu ruutuun', () => {
  const k = tv.haeKamera('nukke_taka');
  const patka = (id, x, y) => ({ id, naytteet: [{ t: 0, x, y, z: 0 }, { t: 400, x, y: y - 1, z: 0 }] });
  const kulmat = [patka(3, 5, 16), patka(4, 35, 16)];
  assert.strictEqual(tv.mahtuvatKuvaan(kulmat), false, 'maalin edessä laidat eivät mahdu samaan kuvaan');
  assert.strictEqual(tv.mahtuvatKuvaan([patka(1, 5, 50), patka(2, 35, 50)]), false, 'koko kentän levyinen joukko jäisi liian pieneksi');
  assert.strictEqual(tv.mahtuvatKuvaan([patka(1, 13, 50), patka(2, 25, 50)]), false, 'kaukana toisistaan olevat saavat omat kuvansa');
  const [a, ...muut] = [patka(1, 17, 50), patka(2, 21, 50), patka(3, 18, 32), patka(4, 20, 32)];
  assert.strictEqual(tv.mahtuvatKuvaan([a, ...muut]), true);
  const kam = tv.laskeToistoKamera(k, a, muut), raj = tv.laskeRajaus(k, kam.fx, kam.fy, kam.zoom, true);
  assert.strictEqual(kam.kasvu, 1, 'hahmot ovat tarpeeksi isoja ilman suurennosta');
  for (const p of [a, ...muut]) for (const n of p.naytteet) {
    const j = tv.kuvaan(k, n.x, n.y, n.z), x = (j.x - raj.vasen) * raj.s, y = (j.y - raj.yla) * raj.s;
    assert.ok(x >= 0 && x <= raj.vw * raj.s && y >= 0 && y <= raj.vh * raj.s, `pelaaja ${p.id}: ${x.toFixed(0)},${y.toFixed(0)}`);
  }
});

test('vihreät valitaan edellisen katseen ja punaisen välistä järjestyksessä, muuten lähimmät naapurit', () => {
  const V = [{ id: 'a', x: 100 }, { id: 'b', x: 200 }, { id: 'c', x: 300 }, { id: 'd', x: 600 }];
  assert.deepStrictEqual(tv.valitseVihreat(V, 50, 400, 3), ['a', 'b', 'c']);
  assert.deepStrictEqual(tv.valitseVihreat(V, 50, 400, 2), ['b', 'c']);
  assert.deepStrictEqual(tv.valitseVihreat(V, 700, 400, 3), ['d']);
  assert.deepStrictEqual(tv.valitseVihreat(V, 390, 400, 1), ['c']);
  assert.deepStrictEqual(tv.valitseVihreat([], 0, 400, 3), []);
});

test('reitti: 1-3 vihreää palvelimen luvun mukaan, sitten punainen; myöhässä tullut luku otetaan käyttöön', () => {
  const V = [{ id: 'a', x: 100 }, { id: 'b', x: 200 }, { id: 'c', x: 300 }];
  for (const maara of [1, 2, 3]) {
    const r = tv.luoVihreaReitti(() => 0.5), nahdyt = [];
    let t = 0, loppui = null;
    for (; t < 5000 && loppui === null; t += 20) {
      const q = r.paivita(7, t, V, 0, 400, t < 60 ? null : maara);
      if (q.katseId === null) loppui = t; else if (t >= 60 && nahdyt.at(-1) !== q.katseId) nahdyt.push(q.katseId);
    }
    assert.deepStrictEqual(nahdyt, ['a', 'b', 'c'].slice(3 - maara));
    assert.ok(loppui >= maara * 560 && loppui <= maara * 760 + 200, maara + ' vihreää kesti ' + loppui);
  }
});

test('punaisena näytetty ei palaa vihreäksi ennen kuin hänet on ammuttu', () => {
  const uhrit = [[10, 40], [14, 40], [30, 40], [22, 24]].map(([x, y], i) => ({ id: i + 1, x, y, alku: 1500 + i * 700, ammuttu: 9000 + i * 1500 }));
  const { nahty, palasi } = aja([...uhrit, { id: 9, x: 34, y: 30 }], 30000);
  assert.strictEqual(nahty.size, 4);
  assert.deepStrictEqual(palasi, []);
});
