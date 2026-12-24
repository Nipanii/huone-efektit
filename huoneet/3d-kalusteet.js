// 3D-kappale mistä tahansa kalusteesta sen omista isometrisistä kuvista. Puhtaat funktiot (ei DOMia, ei hotellia), testataan nodella.
//
// kappale(kuvat, mitat) -> { laatikot, pinnat, muoto, kierto, sama, iou, ero, suunnittain } tai null
//   kuvat = { suunta (0, 2, 4, 6): { w, h, data (RGBA), l, t } }, l ja t = kuvan vasen ylänurkka kalusteen ankkuriin nähden 64 px:n mittakaavassa.
//   mitat = { x, y } = kalusteen koko ruutuina suunnassa 0 (hotellin logic.model.dimensions).
//
// Hotellin kuvakulma: ruudun (x, y) ja korkeuden h piste on kuvassa kohdassa X = (x - y) * 32, Y = (x + y) * 16 - h * 32 (ankkuri =
//   alkuruudun keskikohta). Katsesäde kohti kameraa on siis suunta (1, 1, 1).
// Mallin koordinaatisto ("oma"): suunnan 0 asento, origo jalanjäljen keskellä, h kalusteen pohjasta. Suunta d kiertää sitä d * 45 astetta.
//
// Muoto etsitään sovittamalla: laatta (korkeus, jalat, sisennys) ja neljä reunaosaa (selkänoja, käsinojat, päädyt, levyt), joiden
//   korkeudet ja paksuudet valitaan niin, että varjokuva vastaa hotellin kuvia kaikista suunnista. Pinnat saadaan käänteisellä
//   isometriamuunnoksella suoraan kuvista; piiloon jäävät kohdat toisen suunnan kuvasta tai vastakkaisen sivun peilikuvana.
'use strict';

const ASKEL = 1 / 16;   // sovituksen tarkkuus: 2 kuvapikseliä korkeudessa ja sivulla (ruutu = 32 px reunaa pitkin)
const PEITTAA = 128;    // varjokuvaan kuuluva pikseli: alfa vähintään puolet 255:stä

const PORRAS = 2;        // isometrisen kuvan viisto reuna kulkee 2 pikselin portain: näin leveä läpinäkyvä kaista pinnan reunassa on porras, ei aukko

const kierra = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
const siisti = v => Math.round(v * 1e9) / 1e9;
// Näkymä suunnassa d: kierto ja jalanjäljen keskikohdan paikka ankkuriin nähden.
const nakyma = (d, mitat) => {
  const a = d * Math.PI / 4, poikki = d === 2 || d === 6, sx = poikki ? mitat.y : mitat.x, sy = poikki ? mitat.x : mitat.y;
  return { c: siisti(Math.cos(a)), s: siisti(Math.sin(a)), cx: (sx - 1) / 2, cy: (sy - 1) / 2 };
};

// ---- muoto ----------------------------------------------------------------------------------------------------------------------
// Parametreista laatikot [x0, y0, h0, x1, y1, h1] omassa koordinaatistossa.
//   z = laatan yläpinta, g = laatan alapinta (> 0: jalat), j = jalan leveys, m = sisennys, a0..a3 = reunaosan korkeus, b0..b3 = sen paksuus.
//   Reunat: 0 = -x, 1 = +x, 2 = -y, 3 = +y.
//   osat annettu (nojatuolit: selkänoja, siivet, käsinojat ja istuin erikseen) = laatikot sellaisinaan, [x0, y0, h0, x1, y1, h1, jalka].
function laatikot(p, mitat) {
  if (p.osat) return p.osat.map(b => (b[6] ? Object.assign(b.slice(0, 6), { jalka: true }) : b.slice(0, 6)));
  const X = mitat.x / 2 - p.m, Y = mitat.y / 2 - p.m, ulos = [];
  if (X <= 0 || Y <= 0) return ulos;
  if (p.z > p.g) ulos.push([-X, -Y, p.g, X, Y, p.z]);
  if (p.g > 0 && p.j > 0 && p.z > p.g) {
    const u = Math.min(p.j, X), v = Math.min(p.j, Y);
    for (const x of [-X, X - u]) for (const y of [-Y, Y - v]) ulos.push(Object.assign([x, y, 0, x + u, y + v, p.g], { jalka: true }));
  }
  const pohja = p.z > p.g ? p.z : 0;
  for (let s = 0; s < 4; s++) {
    const a = p['a' + s], b = Math.min(p['b' + s], s < 2 ? 2 * X : 2 * Y);
    if (a <= pohja || b <= 0) continue;
    ulos.push(s === 0 ? [-X, -Y, pohja, -X + b, Y, a] : s === 1 ? [X - b, -Y, pohja, X, Y, a]
      : s === 2 ? [-X, -Y, pohja, X, -Y + b, a] : [-X, Y - b, pohja, X, Y, a]);
  }
  return ulos;
}
const tilavuus = ls => ls.reduce((t, b) => t + (b[3] - b[0]) * (b[4] - b[1]) * (b[5] - b[2]), 0);

// Laatikon kierto näkymän maailmaan (vain neljänneskierrokset): [x0, y0, h0, x1, y1, h1] ankkurin ruudun keskikohdasta.
const maailmaLaatikko = (b, n) => {
  const x0 = b[0] * n.c - b[1] * n.s, y0 = b[0] * n.s + b[1] * n.c, x1 = b[3] * n.c - b[4] * n.s, y1 = b[3] * n.s + b[4] * n.c;
  return [Math.min(x0, x1) + n.cx, Math.min(y0, y1) + n.cy, b[2], Math.max(x0, x1) + n.cx, Math.max(y0, y1) + n.cy, b[5]];
};

// Laatikoiden varjokuva sarake kerrallaan: sarakkeessa a = x - y laatikko kattaa yhtenäisen pystyvälin, joten leikkaus kuvan maskin
//   kanssa saadaan välien yhdisteestä ja maskin sarakesummista (summa[i * (h + 1) + j] = maskin pikselit sarakkeessa i riveillä < j).
function peitto(ls, n, v) {
  const { k, summa, valit, maaria, vali } = v, H = k.h + 1;   // vali = joka mones kuvasarake lasketaan
  maaria.fill(0);
  let ala_ = 0, yli = 0;   // kuvan alueen ulkopuolelle jäävät pikselit
  for (const b of ls) {
    const [x0, y0, h0, x1, y1, h1] = maailmaLaatikko(b, n);
    const i0 = Math.ceil(Math.ceil((x0 - y1) * 32 - k.l - 0.5) / vali) * vali, i1 = Math.floor((x1 - y0) * 32 - k.l - 0.5);
    for (let i = i0; i <= i1; i += vali) {
      const a = (k.l + i + 0.5) / 32, lahi = Math.max(x0 - a / 2, y0 + a / 2), kauko = Math.min(x1 - a / 2, y1 + a / 2);
      if (lahi > kauko) continue;
      let j0 = Math.ceil((lahi - h1) * 32 - k.t - 0.5), j1 = Math.floor((kauko - h0) * 32 - k.t - 0.5) + 1;   // [j0, j1)
      if (j1 <= j0) continue;
      if (i < 0 || i >= k.w) { yli += j1 - j0; continue; }
      if (j0 < 0) { yli += Math.min(-j0, j1 - j0); j0 = 0; }
      if (j1 > k.h) { yli += Math.min(j1 - k.h, j1 - j0); j1 = k.h; }
      if (j1 <= j0) continue;
      // lisäys sarakkeen välilistaan alkukohdan järjestyksessä
      const pohja = i * ls.length * 2;
      let q = maaria[i]++;
      while (q > 0 && valit[pohja + 2 * q - 2] > j0) { valit[pohja + 2 * q] = valit[pohja + 2 * q - 2]; valit[pohja + 2 * q + 1] = valit[pohja + 2 * q - 1]; q--; }
      valit[pohja + 2 * q] = j0; valit[pohja + 2 * q + 1] = j1;
    }
  }
  let malli = yli, leikkaus = 0;
  for (let i = 0; i < k.w; i += vali) {
    const m = maaria[i]; if (!m) continue;
    const pohja = i * ls.length * 2;
    let a = valit[pohja], b = valit[pohja + 1];
    for (let q = 1; q <= m; q++) {
      if (q < m && valit[pohja + 2 * q] <= b) { b = Math.max(b, valit[pohja + 2 * q + 1]); continue; }
      malli += b - a; leikkaus += summa[i * H + b] - summa[i * H + a];
      if (q < m) { a = valit[pohja + 2 * q]; b = valit[pohja + 2 * q + 1]; }
    }
  }
  const yhdiste = v.alat[vali] + malli - leikkaus;
  return yhdiste ? leikkaus / yhdiste : 0;
}

// Sovituksen hyvyys: varjokuvien leikkaus / yhdiste suunnittain, keskiarvo. Tasatilanteessa pienempi kappale voittaa.
function hyvyys(p, mitat, nakymat) {
  const ls = laatikot(p, mitat);
  let summa = 0;
  for (const v of nakymat) summa += peitto(ls, v.n, v);
  return summa / nakymat.length - 1e-5 * tilavuus(ls);
}

const sarja = (a, b) => { const q = []; for (let i = Math.round(a / ASKEL); i <= Math.round(b / ASKEL); i++) q.push(i * ASKEL); return q; };

function sovita(mitat, nakymat) {
  // suurin mahdollinen korkeus kuvan yläreunasta: alkuruudun takakulma on kohdassa Y = -16
  const H = Math.ceil(Math.max(...nakymat.map(v => (-v.k.t - 16) / 32)) / ASKEL) * ASKEL;
  if (!(H > 0)) return null;
  const lyhyt = Math.min(mitat.x, mitat.y);
  const arvot = {
    z: () => sarja(0, H), g: p => sarja(0, p.z), j: () => sarja(ASKEL, lyhyt / 2), m: () => sarja(0, lyhyt / 2 - ASKEL),
  };
  for (let s = 0; s < 4; s++) { arvot['a' + s] = () => sarja(0, H); arvot['b' + s] = () => sarja(ASKEL, s < 2 ? mitat.x : mitat.y); }
  const tyhja = { z: H, g: 0, j: 2 * ASKEL, m: 0, a0: 0, a1: 0, a2: 0, a3: 0, b0: 3 * ASKEL, b1: 3 * ASKEL, b2: 3 * ASKEL, b3: 3 * ASKEL };
  const puoli = Math.round(H / 2 / ASKEL) * ASKEL;
  // lähtömuodot: umpilaatikko, pöytä (ohut kansi jaloilla), istuin + selkänoja ja pelkkä reunaosa (seinää vasten oleva hylly) neljällä reunalla
  const alut = [tyhja, Object.assign({}, tyhja, { g: Math.max(0, H - 3 * ASKEL) })];
  for (let s = 0; s < 4; s++) alut.push(Object.assign({}, tyhja, { z: puoli, ['a' + s]: H }), Object.assign({}, tyhja, { z: 0, ['a' + s]: H, ['b' + s]: Math.round(lyhyt / 2 / ASKEL) * ASKEL, reuna: s }));   // reuna: myös niin, että sen mitat haetaan ensin (muuten laatta täyttää koko ruudun)
  const tarkkuus = vali => { for (const v of nakymat) v.vali = vali; };
  const kiipea = (alku, nimet = Object.keys(arvot)) => {
    let p = alku, q = hyvyys(p, mitat, nakymat), parani = true;
    while (parani) {   // päättyy: jokainen kierros parantaa hyvyyttä aidosti ja vaihtoehtoja on äärellinen määrä
      parani = false;
      for (const nimi of nimet) for (const v of arvot[nimi](p)) {
        if (v === p[nimi]) continue;
        const e = Object.assign({}, p, { [nimi]: v });
        if (e.g > e.z) e.g = e.z;
        const h = hyvyys(e, mitat, nakymat);
        if (h > q + 1e-7) { p = e; q = h; parani = true; }
      }
    }
    return { p, q };
  };
  // haku joka toisella kuvasarakkeella (sovituksen askel on 2 kuvapikseliä), viimeistely parhaasta kaikilla sarakkeilla
  let paras = null;
  tarkkuus(2);
  for (const alku of alut) for (const a of alku.reuna === undefined ? [alku] : [alku, kiipea(alku, ['b' + alku.reuna, 'a' + alku.reuna]).p]) {
    const r = kiipea(a); if (!paras || r.q > paras.q) paras = r;
  }
  tarkkuus(1);
  return kiipea(paras.p);
}

// ---- säde ja pinnat -------------------------------------------------------------------------------------------------------------
// Säde o + t * s laatikoiden läpi. Palauttaa kohdat, joissa säde tulee kameran puoleisesta pinnasta ulos (kameraa lähin ensin).
function osumat(ls, o, s) {
  const q = [];
  for (let n = 0; n < ls.length; n++) {
    const b = ls[n];
    let t0 = -Infinity, t1 = Infinity, akseli = -1;
    for (let a = 0; a < 3; a++) {
      if (!s[a]) { if (o[a] < b[a] || o[a] > b[a + 3]) { t1 = -Infinity; break; } continue; }
      const p = (b[a] - o[a]) / s[a], r = (b[a + 3] - o[a]) / s[a], lahi = Math.min(p, r), kauko = Math.max(p, r);
      if (lahi > t0) t0 = lahi;
      if (kauko < t1) { t1 = kauko; akseli = a; }
    }
    if (t0 < t1) q.push({ t: t1, n, akseli, plus: s[akseli] > 0 });
  }
  return q.sort((a, b) => b.t - a.t);
}

// Pinnat: akseli ja puoli, u- ja v-akselit. Sivuilla v kulkee ylhäältä alas, yläpinnalla +y:n suuntaan.
const TAHOT = [
  { akseli: 0, plus: false, u: 1, v: 2 }, { akseli: 0, plus: true, u: 1, v: 2 },
  { akseli: 1, plus: false, u: 0, v: 2 }, { akseli: 1, plus: true, u: 0, v: 2 },
  { akseli: 2, plus: true, u: 0, v: 1 },
];
const tahoNro = (akseli, plus) => akseli === 2 ? (plus ? 4 : -1) : akseli * 2 + (plus ? 1 : 0);
const tahonPiste = (b, t, fu, fv) => {
  const P = [0, 0, 0];
  P[t.akseli] = t.plus ? b[t.akseli + 3] : b[t.akseli];
  P[t.u] = b[t.u] + fu * (b[t.u + 3] - b[t.u]);
  P[t.v] = t.v === 2 ? b[5] - fv * (b[5] - b[2]) : b[t.v] + fv * (b[t.v + 3] - b[t.v]);
  return P;
};

// Pintojen värilähde. Hotellin kuvassa kappaletta kiertää 1 pikselin musta ääriviiva: kappaleen pinnalla se näkyisi mustina raitoina,
//   joten reunapikseli saa viereisen sisäpikselin värin (jos sellainen on PORRAS askeleen päässä, muuten se jää ennalleen).
//   Sen jälkeen väri jatkuu PORRAS pikseliä kuvan ulkopuolelle, jolloin viistojen reunojen portaat eivät tee pintaan reikiä.
function varilahde(k) {
  const { w, h } = k, data = new Uint8ClampedArray(k.data), N = w * h, L = PORRAS, W = w + 2 * L, H = h + 2 * L;
  const ulos = new Uint8ClampedArray(W * H * 4), tila = new Uint8Array(W * H);   // 0 = tyhjä, 1 = reuna (oma väri), 2 = valmis väri
  const peittaa = (x, y) => x >= 0 && y >= 0 && x < w && y < h && data[(y * w + x) * 4 + 3] >= PEITTAA;
  for (let i = 0; i < N; i++) {
    const x = i % w, y = (i - x) / w; if (!peittaa(x, y)) continue;
    const m = (y + L) * W + x + L;
    ulos.set(data.subarray(i * 4, i * 4 + 3), m * 4); ulos[m * 4 + 3] = 255;
    tila[m] = peittaa(x - 1, y) && peittaa(x + 1, y) && peittaa(x, y - 1) && peittaa(x, y + 1) ? 2 : 1;
  }
  const levita = mihin => {
    for (let kerta = 0; kerta < PORRAS; kerta++) {
      const lisaa = [];
      for (let m = 0; m < W * H; m++) {
        if (tila[m] !== mihin) continue;
        const x = m % W;
        for (const q of [m - W, m + W, x > 0 ? m - 1 : -1, x < W - 1 ? m + 1 : -1]) if (q >= 0 && q < W * H && tila[q] === 2) { lisaa.push(m, q); break; }
      }
      for (let q = 0; q < lisaa.length; q += 2) { ulos.copyWithin(lisaa[q] * 4, lisaa[q + 1] * 4, lisaa[q + 1] * 4 + 4); tila[lisaa[q]] = 2; }
    }
  };
  levita(1);
  for (let m = 0; m < W * H; m++) if (tila[m] === 1) tila[m] = 2;
  // vertailukuva: sama väritys hotellin alkuperäisellä varjokuvalla
  const verrattava = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) { const x = i % w, y = (i - x) / w; if (peittaa(x, y)) verrattava.set(ulos.subarray(((y + L) * W + x + L) * 4, ((y + L) * W + x + L) * 4 + 4), i * 4); }
  levita(0);
  return { vari: { w: W, h: H, l: k.l - L, t: k.t - L, data: ulos }, verrattava: { w, h, l: k.l, t: k.t, data: verrattava } };
}

// Onko pinta kokonaan toista osaa vasten (jalan yläpää kannen alla, selkänojan alaosa istuinta vasten)?
function piilossa(ls, n, t) {
  const b = ls[n], a = t.akseli, taso = t.plus ? b[a + 3] : b[a], muut = [0, 1, 2].filter(q => q !== a);
  return ls.some((o, i) => i !== n && Math.abs((t.plus ? o[a] : o[a + 3]) - taso) < 1e-9 && muut.every(q => o[q] <= b[q] + 1e-9 && o[q + 3] >= b[q + 3] - 1e-9));
}

// umpi: osista tehty kappale on muotoinen ilman läpinäkyviä kohtia; kohta, joka osuu kuvan ulkopuolelle, saa värin kuten piiloon jäänyt kohta.
function teePinnat(ls, mitat, nakymat, umpi) {
  const pinnat = [];
  for (let n = 0; n < ls.length; n++) for (let f = 0; f < 5; f++) {
    const b = ls[n], t = TAHOT[f];
    if (piilossa(ls, n, t)) continue;
    const w = Math.max(1, Math.round((b[t.u + 3] - b[t.u]) * 32)), h = Math.max(1, Math.round((b[t.v + 3] - b[t.v]) * 32));
    const N = [0, 0, 0]; N[t.akseli] = t.plus ? 1 : -1;
    // suunnat, joista tämä pinta näkyy, ja niistä jokaisesta saatavat pikselit
    const lahteet = [];
    for (const v of nakymat) {
      const c = v.n.c, s = v.n.s, sade = [c + s, c - s, 1];   // kohti kameraa omassa koordinaatistossa
      if (!(sade[t.akseli] * (t.plus ? 1 : -1) > 1e-9)) continue;
      const data = new Uint8ClampedArray(w * h * 4), on = new Uint8Array(w * h);
      let maara = 0;
      // Jalat ovat keskenään samanlaisia: kuva luetaan suunnan etummaisesta jalasta, jota mikään ei peitä (muut jäävät kannen alle).
      const e = b.jalka ? ls.filter(q => q.jalka).reduce((a, q) => (q[0] + q[3]) * (c + s) + (q[1] + q[4]) * (c - s) > (a[0] + a[3]) * (c + s) + (a[1] + a[4]) * (c - s) ? q : a) : b;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const P = tahonPiste(e, t, (i + 0.5) / w, (j + 0.5) / h);
        const Q = [P[0] + 1e-4 * N[0], P[1] + 1e-4 * N[1], P[2] + 1e-4 * N[2]];
        if (osumat(ls, Q, sade).some(o => o.t > 1e-6)) continue;   // toinen osa on edessä
        const x = P[0] * c - P[1] * s + v.n.cx, y = P[0] * s + P[1] * c + v.n.cy;
        const px = Math.floor((x - y) * 32 - v.vari.l), py = Math.floor((x + y) * 16 - P[2] * 32 - v.vari.t);
        const k = j * w + i; if (umpi && !(px >= 0 && py >= 0 && px < v.vari.w && py < v.vari.h && v.vari.data[(py * v.vari.w + px) * 4 + 3])) continue;
        on[k] = 1; maara++;
        if (px >= 0 && py >= 0 && px < v.vari.w && py < v.vari.h) data.set(v.vari.data.subarray((py * v.vari.w + px) * 4, (py * v.vari.w + px) * 4 + 4), k * 4);
      }
      if (maara) lahteet.push({ data, on, maara });
    }
    lahteet.sort((p, q) => q.maara - p.maara);
    const data = new Uint8ClampedArray(w * h * 4), on = new Uint8Array(w * h);
    for (const l of lahteet) for (let k = 0; k < w * h; k++) if (!on[k] && l.on[k]) { on[k] = 1; data.set(l.data.subarray(k * 4, k * 4 + 4), k * 4); }
    pinnat.push({ laatikko: n, taho: f, w, h, data, on });
  }
  // piiloon jääneet kohdat: saman osan vastakkaisen sivun peilikuva, sitten pinnan lähin näkynyt kohta, viimeksi kappaleen keskiväri
  const kopio = pinnat.map(p => ({ data: p.data.slice(), on: p.on.slice() }));
  const mista = new Map(pinnat.map((p, i) => [p.laatikko * 5 + p.taho, i]));
  const nakyi = k => k.on.reduce((t, v) => t + v, 0);
  const summa = [0, 0, 0]; let maara = 0;
  for (const p of kopio) for (let k = 0; k < p.on.length; k++) if (p.on[k] && p.data[k * 4 + 3] >= PEITTAA) { maara++; for (let c = 0; c < 3; c++) summa[c] += p.data[k * 4 + c]; }
  const keski = [...summa.map(v => maara ? v / maara : 128), 255];
  for (let i = 0; i < pinnat.length; i++) {
    const p = pinnat[i], haku = f => { const q = mista.get(p.laatikko * 5 + f); return q === undefined ? null : q; };
    // sivu, jota mikään kuva ei näytä, on huonekalun takasivu: se saa kyljen kuvan (etupuolen peilikuva toisi hyllyt ja ovet taakse)
    if (p.taho < 4 && !nakyi(kopio[i])) {
      const kyljet = [haku(p.taho ^ 2), haku(p.taho ^ 3)].filter(q => q !== null && nakyi(kopio[q])).sort((a, b) => nakyi(kopio[b]) - nakyi(kopio[a]));
      if (kyljet.length) {
        const o = pinnat[kyljet[0]], ko = kopio[kyljet[0]];
        for (let j = 0; j < p.h; j++) for (let k = 0; k < p.w; k++) {
          const m = Math.min(o.h - 1, Math.floor((j + 0.5) * o.h / p.h)) * o.w + Math.floor((k + 0.5) * o.w / p.w);
          if (ko.on[m]) { p.on[j * p.w + k] = 1; p.data.set(ko.data.subarray(m * 4, m * 4 + 4), (j * p.w + k) * 4); }
        }
      }
    }
    const vastaNro = p.taho < 4 ? haku(p.taho ^ 1) : null, vasta = vastaNro === null ? null : kopio[vastaNro];
    if (vasta) for (let k = 0; k < p.w * p.h; k++) if (!p.on[k] && vasta.on[k]) { p.on[k] = 1; p.data.set(vasta.data.subarray(k * 4, k * 4 + 4), k * 4); }
    // piilossa olevalle osalle (takajalka) sama pinta samankokoiselta näkyvältä osalta
    let kaksonen = -1, eniten = 0;
    for (let q = 0; q < pinnat.length; q++) {
      const o = pinnat[q];
      if (q !== i && o.taho === p.taho && o.w === p.w && o.h === p.h && nakyi(kopio[q]) > eniten) { kaksonen = q; eniten = nakyi(kopio[q]); }
    }
    if (kaksonen >= 0) for (let k = 0; k < p.w * p.h; k++) if (!p.on[k] && kopio[kaksonen].on[k]) { p.on[k] = 1; p.data.set(kopio[kaksonen].data.subarray(k * 4, k * 4 + 4), k * 4); }
    // levitys näkyneistä kohdista (leveyshaku)
    const jono = [];
    for (let k = 0; k < p.w * p.h; k++) if (p.on[k]) jono.push(k);
    for (let q = 0; q < jono.length; q++) {
      const k = jono[q], x = k % p.w;
      for (const m of [x > 0 ? k - 1 : -1, x < p.w - 1 ? k + 1 : -1, k - p.w, k + p.w]) {
        if (m < 0 || m >= p.w * p.h || p.on[m]) continue;
        p.on[m] = 1; p.data.set(p.data.subarray(k * 4, k * 4 + 4), m * 4); jono.push(m);
      }
    }
    if (!jono.length) for (let k = 0; k < p.w * p.h; k++) p.data.set(keski, k * 4);
    delete p.on;
  }
  return pinnat;
}

// ---- piirto omasta kulmasta (luotettavuuden mittaus ja testikuvat) ------------------------------------------------------------------
// Piirtää kappaleen kameran kuvaan suunnasta d (0..7, myös väliilmansuunnat). kehys = { l, t, w, h } kuten lähdekuvassa.
function piirra(kpl, mitat, d, kehys) {
  const n = d % 2 === 0 ? nakyma(d, mitat) : { c: Math.cos(d * Math.PI / 4), s: Math.sin(d * Math.PI / 4), cx: (mitat.x - 1) / 2, cy: (mitat.y - 1) / 2 };
  const { c, s } = n, data = new Uint8ClampedArray(kehys.w * kehys.h * 4);
  const sade = [c + s, c - s, 1];
  const kartta = new Map(kpl.pinnat.map(p => [p.laatikko * 5 + p.taho, p]));
  for (let j = 0; j < kehys.h; j++) for (let i = 0; i < kehys.w; i++) {
    const X = kehys.l + i + 0.5, Y = kehys.t + j + 0.5;
    const x = X / 64 - n.cx, y = -X / 64 - n.cy, h = -Y / 32;   // säteen alkupiste maailmassa keskikohtaan nähden
    const o = [x * c + y * s, -x * s + y * c, h];
    for (const osuma of osumat(kpl.laatikot, o, sade)) {
      const f = tahoNro(osuma.akseli, osuma.plus); if (f < 0) continue;
      const b = kpl.laatikot[osuma.n], t = TAHOT[f], p = kartta.get(osuma.n * 5 + f);
      if (!p) continue;
      const P = [0, 1, 2].map(a => o[a] + sade[a] * osuma.t);
      const fu = (P[t.u] - b[t.u]) / (b[t.u + 3] - b[t.u]), fv = t.v === 2 ? (b[5] - P[2]) / (b[5] - b[2]) : (P[t.v] - b[t.v]) / (b[t.v + 3] - b[t.v]);
      const k = (Math.min(p.h - 1, Math.max(0, Math.floor(fv * p.h))) * p.w + Math.min(p.w - 1, Math.max(0, Math.floor(fu * p.w)))) * 4;
      if (p.data[k + 3] < PEITTAA) continue;   // läpinäkyvä kohta: taaempi osa näkyy
      data.set(p.data.subarray(k, k + 4), (j * kehys.w + i) * 4);
      break;
    }
  }
  return { w: kehys.w, h: kehys.h, l: kehys.l, t: kehys.t, data };
}

// Kuinka hyvin kappale näyttää hotellin omalta kuvalta: varjokuvien leikkaus / yhdiste ja yhteisten pikselien keskimääräinen väriero (0..255).
function vertaa(a, b) {
  let leikkaus = 0, yhdiste = 0, ero = 0;
  for (let i = 0; i < a.data.length; i += 4) {
    const p = a.data[i + 3] >= PEITTAA, q = b.data[i + 3] >= PEITTAA;
    if (p || q) yhdiste++;
    if (p && q) { leikkaus++; ero += (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])) / 3; }
  }
  return { iou: yhdiste ? leikkaus / yhdiste : 0, ero: leikkaus ? ero / leikkaus : 255 };
}

// Mihin asentoon (d) kukin kuva kuuluu. Suunta d = d * 45 astetta, kun kuvia on neljä. Kun kuvia on kaksi vierekkäistä (0 ja 2 tai 2 ja 4),
//   hotellin piirtäjä näyttää molemmissa saman etupuolen, yleensä toisen kuvan peilikuvana. Etupuoli on kalusteen leveä sivu, sängyssä jalkopää.
//   Sänky tunnistetaan pituudesta: hotellin kaikki 77 pitkittäistä kahden suunnan sänkyä ovat 3 ruutua pitkiä (mitattu 23.12. nimistä).
//   Siitä seuraa, onko kierto +90 vai -90 astetta. Kuvien vertailu ei erota vaihtoehtoja: peilikuva sopii myös väärään
//   kiertoon, ja silloin kirjat tulivat hyllyn kylkeen (otos 23.12.).
//   Jos hotelli näyttää kahdesta suunnasta täsmälleen saman kuvan (monet hyllyt: 4 = 0 ja 6 = 2), ne ovat sama asento.
const samaKuva = (a, b) => a.w === b.w && a.h === b.h && a.l === b.l && a.t === b.t && a.data.every((v, i) => v === b.data[i]);
function kierrot(kuvat, mitat) {
  const eri = [], sama = {}, kierto = {};
  for (const d of [0, 2, 4, 6]) if (kuvat[d]) { const e = eri.find(q => samaKuva(kuvat[q], kuvat[d])); if (e === undefined) eri.push(d); else sama[d] = e; }
  for (const d of eri) kierto[d] = d;
  const pitkittain = mitat.x < mitat.y && mitat.y !== 3;
  if (eri.join() === '0,2' && !pitkittain) kierto[2] = 6;
  if (eri.join() === '2,4' && pitkittain) kierto[4] = 0;
  for (const d in sama) kierto[d] = kierto[sama[d]];
  return { eri, kierto };
}

// Yksi luku 0..1: samat pikselit ja samat värit. Yhdisteen jokainen pikseli antaa 1 - väriero / 255, puuttuva tai ylimääräinen 0.
const samuus = v => v.iou * (1 - v.ero / 255);

function teeNakymat(kuvat, suunnat, kierto, mitat) {
  return suunnat.map(d => {
    const k = kuvat[d], summa = new Int32Array(k.w * (k.h + 1));
    const alat = { 1: 0, 2: 0 };
    for (let i = 0; i < k.w; i++) for (let j = 0; j < k.h; j++) {
      const on = k.data[(j * k.w + i) * 4 + 3] >= PEITTAA ? 1 : 0; alat[1] += on; if (i % 2 === 0) alat[2] += on;
      summa[i * (k.h + 1) + j + 1] = summa[i * (k.h + 1) + j] + on;
    }
    // laatikoita on enintään 9 (laatta, 4 jalkaa, 4 reunaa)
    return { d, k, summa, alat, vali: 1, valit: new Int32Array(k.w * 9 * 2), maaria: new Int32Array(k.w), n: nakyma(kierto[d], mitat), ...varilahde(k) };
  });
}

// Vastaavuus hotellin kuviin jokaisesta kuvatusta suunnasta; huonoin suunta ratkaisee.
function arvioi(kpl, nakymat) {
  kpl.suunnittain = {};
  for (const v of nakymat) kpl.suunnittain[v.d] = vertaa(v.verrattava, piirra(kpl, kpl.mitat, kpl.kierto[v.d], v.k));
  const arvot = Object.values(kpl.suunnittain);
  kpl.iou = Math.min(...arvot.map(v => v.iou));
  kpl.ero = Math.max(...arvot.map(v => v.ero));
  kpl.sama = Math.min(...arvot.map(samuus));
  return kpl;
}

// Yltääkö laatikko sovitusaskeleen tarkkuudella jalanjäljen joka reunaan
const tayttaa = (b, mitat) => b[0] <= ASKEL - mitat.x / 2 && b[3] >= mitat.x / 2 - ASKEL && b[1] <= ASKEL - mitat.y / 2 && b[4] >= mitat.y / 2 - ASKEL;

// rakennus = laji on rakennuspalikka (3d-kalusteet-muodot.json rakennus)
function kappale(kuvat, mitat, rakennus) {
  const suunnat = [0, 2, 4, 6].filter(d => kuvat[d]);
  if (!suunnat.length || !(mitat.x > 0 && mitat.y > 0)) return null;
  const { eri, kierto } = kierrot(kuvat, mitat), yrita = kierto => { const nakymat = teeNakymat(kuvat, eri, kierto, mitat), s = sovita(mitat, nakymat), kpl = s && kokoa(kuvat, mitat, s.p, kierto, nakymat); return kpl ? arvioi(kpl, nakymat) : null; };
  const kpl = yrita(kierto), pari = eri.join();
  // Neliön muotoisella jalanjäljellä mitat eivät kerro, kiertääkö toinen kuva +90 vai -90 astetta. Jos oletus antaa pelkän laatikon, joka täyttää jalanjäljen, kokeillaan toista:
  //   porras (kivi, jonka takapuolisko on korkeampi) sopii vain siihen. Kelpaa vain, kun muoto on oikeasti porras (korkein osa jää yli sovitusaskeleen vajaaksi
  //   jalanjäljestä) ja sekä ääriviiva että vastaavuus paranevat.
  if (!rakennus || !kpl || mitat.x !== mitat.y || (pari !== '0,2' && pari !== '2,4') || kpl.laatikot.length !== 1 || !tayttaa(kpl.laatikot[0], mitat)) return kpl;
  const d = pari === '0,2' ? 0 : 4, v = kierto[d === 0 ? 2 : 4], toinen = yrita(Object.assign({}, kierto, d === 0 ? { 2: (v + 4) % 8 } : { 4: (v + 4) % 8 }));
  return toinen && toinen.laatikot.length > 1 && !tayttaa(toinen.laatikot.reduce((a, b) => (b[5] > a[5] ? b : a)), mitat) && toinen.iou > kpl.iou && toinen.sama > kpl.sama ? toinen : kpl;
}

// Kappale valmiiksi lasketusta muodosta (sovitus ohitetaan): laatikot ja pinnat.
function kokoa(kuvat, mitat, muoto, kierto, nakymat) {
  const ls = laatikot(muoto, mitat);
  if (!ls.length) return null;
  const q = nakymat || teeNakymat(kuvat, [0, 2, 4, 6].filter(d => kuvat[d] && kierto[d] !== undefined), kierto, mitat);
  return { mitat: { x: mitat.x, y: mitat.y }, muoto, kierto, laatikot: ls, pinnat: teePinnat(ls, mitat, q, !!muoto.osat) };
}

// ---- näkymää varten ----------------------------------------------------------------------------------------------------------------
// Muotorivi (valmiiksi laskettu taulukko ja selaimen muisti): [vastaavuus tuhannesosina, suuntien 0 2 4 6 asennot numeroina (9 = ei kuvaa), muoto 1/16 ruutuina].
//   Osista tehty: muodon tilalla -2, sitten seitsemän lukua laatikkoa kohti (kulmat ruudun sadasosina, jalka 0 tai 1).
//   Pystylevy: muodon tilalla -3, paksuus D ja joka suunnalle akseli (0 = pitkin x:ää, 1 = pitkin y:tä, 9 = ei kuvaa) ja etupinnan paikka, 1/32 ruutuina.
//   Pyöreä: muodon tilalla -1, poikkileikkauksen e, hs ja m; profiili luetaan aina kuvista.
const OSAT = ['z', 'g', 'j', 'm', 'a0', 'a1', 'a2', 'a3', 'b0', 'b1', 'b2', 'b3'];
const pakkaa = k => k.valinta ? ['pinta', Math.round(k.sama * 1000), ...k.valinta] : [Math.round(k.sama * 1000), [0, 2, 4, 6].reduce((t, d) => t * 10 + (k.kierto[d] === undefined ? 9 : k.kierto[d]), 0), ...(k.muoto.levy ? [-3, k.muoto.D, ...[0, 2, 4, 6].flatMap(d => k.muoto.levy[d] || [9, 0])] : k.muoto.pyora ? [-1, k.muoto.e, Math.round(k.muoto.hs / ASKEL), Math.round(k.muoto.m / ASKEL)] : k.muoto.osat ? [-2, ...k.muoto.osat.flatMap(b => [...b.slice(0, 6).map(v => Math.round(v * 100)), b[6] ? 1 : 0])] : OSAT.map(o => Math.round(k.muoto[o] / ASKEL)))];
const pura = r => {
  if (r[0] === 'pinta') return { sama: r[1] / 1000, pinta: { valinta: r.slice(2), muodosta: r[2] === 'muoto' } };
  if (typeof r === 'number') return { sama: r / 1000 };   // hylätty laji: vain vastaavuus
  const kierto = {}; String(r[1]).padStart(4, '0').split('').forEach((g, i) => { if (g !== '9') kierto[i * 2] = +g; });
  if (r[2] === -1) return { sama: r[0] / 1000, kierto, muoto: { pyora: 1, e: r[3], hs: r[4] * ASKEL, m: r[5] * ASKEL } };
  if (r[2] === -3) return { sama: r[0] / 1000, kierto, muoto: { D: r[3], levy: Object.fromEntries([0, 2, 4, 6].map((d, i) => [d, [r[4 + i * 2], r[5 + i * 2]]]).filter(([, q]) => q[0] !== 9)) } };
  if (r[2] === -2) { const osat = []; for (let i = 3; i < r.length; i += 7) osat.push([...r.slice(i, i + 6).map(v => v / 100), r[i + 6]]); return { sama: r[0] / 1000, kierto, muoto: { osat } }; }
  return { sama: r[0] / 1000, kierto, muoto: Object.fromEntries(OSAT.map((o, i) => [o, r[i + 2] * ASKEL])) };
};

// Näyttääkö valmis kappale (arkin data mukana) samalta kuin kalusteen kuva k suunnasta g: 0..1, laskettu kuten kappaleen oma vastaavuus.
const vastaako = (kpl, k, g) => samuus(vertaa(varilahde(k).verrattava, piirraVerkko(kpl, g, k)));

// Valmiin kappaleen tiedosto: { sama, mitat, kierto, laatikot, tahot, pyora?, arkki: { w, h, paikat }, png (base64) }. Tähti (värin numero) ei kelpaa tiedoston nimeen.
const tiedosto = (nimi, tila) => 'kappaleet/' + String(nimi).replace('*', '.') + '~' + tila + '.json';

// Kaikki pinnat yhteen kuvaan: rivit korkeuden mukaan, joka pinnan ympärillä REUNA pikseliä reunan toistoa (mipmap ei vuoda naapurista).
const REUNA = 4;   // sama kuin näkymän atlaksessa (1167-3d-nakyma.js piirraAtlasiin)
function arkiksi(pinnat) {
  const jarj = pinnat.map((_, i) => i).sort((a, b) => pinnat[b].h - pinnat[a].h || pinnat[b].w - pinnat[a].w);
  const ala = pinnat.reduce((t, p) => t + (p.w + 2 * REUNA) * (p.h + 2 * REUNA), 0), W = Math.max(Math.ceil(Math.sqrt(ala)), ...pinnat.map(p => p.w + 2 * REUNA));
  const paikat = []; let x = 0, y = 0, rivi = 0;
  for (const i of jarj) {
    const p = pinnat[i], w = p.w + 2 * REUNA, h = p.h + 2 * REUNA;
    if (x + w > W) { x = 0; y += rivi; rivi = 0; }
    paikat[i] = [x + REUNA, y + REUNA]; x += w; rivi = Math.max(rivi, h);
  }
  const H = y + rivi, data = new Uint8ClampedArray(W * H * 4), raja = (v, n) => Math.min(n - 1, Math.max(0, v));
  pinnat.forEach((p, i) => {
    for (let b = -REUNA; b < p.h + REUNA; b++) for (let a = -REUNA; a < p.w + REUNA; a++) {
      const k = (raja(b, p.h) * p.w + raja(a, p.w)) * 4;
      data.set(p.data.subarray(k, k + 4), ((paikat[i][1] + b) * W + paikat[i][0] + a) * 4);
    }
  });
  return { w: W, h: H, data, paikat };
}

// Kappaleen laskenta. q = { kuvat, mitat, kynnys, muoto?, kierto? }. Valmis muoto tarkistetaan aina näistä kuvista (toinen tila tai väri voi
//   poiketa); jos se ei riitä, muoto sovitetaan. Tulos ilman arkkia = kaluste jää pystykuvaksi.
function laskeKappale(q) {
  let k = null, laskettu = false;
  if (q.muoto && q.muoto.levy) {   // levyksi hyväksytty laji on levy tai kuva, ei laatikoita
    k = levyKappale(q.kuvat, q.mitat, q.muoto); if (!k) return { sama: 0, laskettu, kierto: {}, muoto: q.muoto };
    const r = { sama: k.sama, laskettu, muoto: k.muoto, kierto: k.kierto, mitat: k.mitat };
    return k.sama < q.kynnys ? r : Object.assign(r, { laatikot: [], tahot: [], levy: k.levy, arkki: k.arkki });
  }
  if (q.muoto && q.muoto.pyora) {
    k = pyoreaKappale(q.kuvat, q.mitat, q.muoto);
    if (k && k.sama >= q.kynnys) return { sama: k.sama, laskettu, muoto: k.muoto, kierto: k.kierto, mitat: k.mitat, laatikot: k.laatikot, tahot: k.tahot, pyora: k.pyora, arkki: k.arkki };
    k = null;
  } else if (q.muoto && [0, 2, 4, 6].every(d => !q.kuvat[d] || q.kierto[d] !== undefined)) {
    const suunnat = [0, 2, 4, 6].filter(d => q.kuvat[d] && q.kierto[d] !== undefined), nakymat = teeNakymat(q.kuvat, suunnat, q.kierto, q.mitat);
    k = kokoa(q.kuvat, q.mitat, q.muoto, Object.fromEntries(suunnat.map(d => [d, q.kierto[d]])), nakymat); if (k) arvioi(k, nakymat);
  }
  if (!k || k.sama < q.kynnys) { k = kappale(q.kuvat, q.mitat, q.rakennus); laskettu = true; }
  if (!k) return { sama: 0, laskettu, kierto: {}, muoto: pura(new Array(14).fill(0)).muoto };
  const r = { sama: k.sama, laskettu, muoto: k.muoto, kierto: k.kierto, mitat: k.mitat };
  if (k.sama < q.kynnys) return r;
  return Object.assign(r, { laatikot: k.laatikot, tahot: k.pinnat.map(p => ({ laatikko: p.laatikko, taho: p.taho, w: p.w, h: p.h })), arkki: arkiksi(k.pinnat) });
}

// Pinnat asennossa g kalusteen alkuruudun kulmasta: kulmat [x, korkeus, y] ylhäältä vasemmalta myötäpäivään ulkoa katsottuna, uv = [x0, y0, x1, y1] arkissa.
//   muoto = vain geometria (arkkia ei vielä ole).
//   Vain levyjen vertailu: d = minkä suunnan levy, s = sen kierto 45 asteen askelina. Muuten levy on siinä suunnassa, jonka kuvasta se on tehty.
function neliot(k, g, muoto, d = g, s = 0) {
  const n = nakyma(g, k.mitat), ulos = [], a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
  const maailma = P => [P[0] * n.c - P[1] * n.s + n.cx + 0.5, P[2], P[0] * n.s + P[1] * n.c + n.cy + 0.5];
  const lisaa = (kulmat, N, uv) => {
    const nm = [siisti(N[0] * n.c - N[1] * n.s), siisti(N[2]), siisti(N[0] * n.s + N[1] * n.c)];
    let q = kulmat.map(maailma); const u = q[1].map((v, m) => v - q[0][m]), v = q[3].map((w, m) => w - q[0][m]);
    const kohti = (u[1] * v[2] - u[2] * v[1]) * nm[0] + (u[2] * v[0] - u[0] * v[2]) * nm[1] + (u[0] * v[1] - u[1] * v[0]) * nm[2];
    if (kohti > 0) { q = [q[1], q[0], q[3], q[2]]; uv = [uv[2], uv[1], uv[0], uv[3]]; }   // näkymän nelio-kutsun kiertosuunta
    for (const p of q) for (let m = 0; m < 3; m++) { a[m] = Math.min(a[m], p[m]); b[m] = Math.max(b[m], p[m]); }
    ulos.push({ kulmat: q, uv, n: nm });
  };
  if (k.levy) { n.c = siisti(Math.cos(s * Math.PI / 4)); n.s = siisti(Math.sin(s * Math.PI / 4)); for (const q of k.levy[d]) { const [x, y] = k.arkki.paikat[q.pinta]; lisaa(q.kulmat, q.n, [x, y, x + q.w, y + q.h]); } return { neliot: ulos, a, b }; }
  if (k.pinta) {   // pinnat hotellin kuvista (tyokalut/3d-pinnat.js): ruutu = [kuvan suunta, i0, j0, i1, j1, 4 x (x, y, korkeus) / 64], taka = samat pinnat myös toisella puolella
    const pinta = lista => (k.pinta.taka ? [1, -1] : [1]).forEach(e => lista.forEach(r => {
      const A = k.pinta.alueet[r[0]], P = i => [e * r[i] / 64, e * r[i + 1] / 64, r[i + 2] / 64]; lisaa([P(5), P(8), P(11), P(14)], [0, 0, 1], [A[4] + r[1], A[5] + r[2], A[4] + r[3], A[5] + r[4]]);
    }));
    pinta(k.pinta.neliot); const m = ulos.length; pinta(k.pinta.hehku); return { neliot: ulos.slice(0, m), hehku: ulos.slice(m), a, b };
  }
  if (muoto) k.laatikot.forEach(l => TAHOT.forEach(t => { const N = [0, 0, 0]; N[t.akseli] = t.plus ? 1 : -1; lisaa([[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => tahonPiste(l, t, u, v)), N, [0, 0, 1, 1]); }));
  k.tahot.forEach((f, i) => {
    const t = TAHOT[f.taho], N = [0, 0, 0], [x, y] = k.arkki.paikat[i]; N[t.akseli] = t.plus ? 1 : -1;
    lisaa([[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => tahonPiste(k.laatikot[f.laatikko], t, u, v)), N, [x, y, x + f.w, y + f.h]);
  });
  if (k.pyora) pyoranNeliot(k.pyora, (kulmat, N, i, [u0, v0, u1, v1]) => {
    if (muoto) return lisaa(kulmat, N, [0, 0, 1, 1]);
    const [x, y] = k.arkki.paikat[k.tahot.length + i], [w, h] = k.pyora.koot[i]; lisaa(kulmat, N, [x + u0 * w, y + v0 * h, x + u1 * w, y + v1 * h]);
  });
  return { neliot: ulos, a, b };
}

// ---- pyörähdyskappale (lamppu, jakkara, pyöreä pöytä, kupu) ----------------------------------------------------------------------------
// Vaakasuora kiekko (säde r, korkeus h) näkyy hotellin kuvassa ellipsinä, jonka puoliakselit ovat r * 32 * √2 ja r * 16 * √2. Profiili r(h) on
//   suurin kiekko, joka mahtuu varjokuvaan sillä korkeudella: pyöreän kappaleen varjokuva on näiden ellipsien yhdiste. Jos alaosa on
//   kulmikas (automaatti, jonka päällä on kupu), sen alle tulee laatikko 0..hs ja kiekot alkavat vasta siitä.
// Kuinka paljon kuvan pitää muistuttaa omaa peilikuvaansa, jotta esine näyttää samalta joka suunnasta. Mitattu 23.12.2026: automaatit, joilla on
//   etupuoli, 0,65 ja 0,79; pyöreät lamput, pöydät ja tynnyrit 0,81-1,00. Pesukonekin saa 0,83, joten luku ei yksin tee esineestä pyöreää.
const SYMMETRIA = 0.8;
const RX = 32 * Math.SQRT2, RY = 16 * Math.SQRT2;   // kiekon puoliakselit kuvapikseleinä, kun r = 1 ruutu

// Varjokuva ilman reikiä (tausta täytetään reunoilta). Reunus 2 pikseliä.
function umpimaski(k) {
  const L = 2, W = k.w + 2 * L, H = k.h + 2 * L, m = new Uint8Array(W * H).fill(1), jono = [0]; m[0] = 0;
  const auki = i => { const x = i % W - L, y = Math.floor(i / W) - L; return !(x >= 0 && y >= 0 && x < k.w && y < k.h && k.data[(y * k.w + x) * 4 + 3] >= PEITTAA); };
  while (jono.length) { const i = jono.pop(), x = i % W; for (const q of [i - W, i + W, x ? i - 1 : -1, x < W - 1 ? i + 1 : -1]) if (q >= 0 && q < W * H && m[q] && auki(q)) { m[q] = 0; jono.push(q); } }
  return { m, W, H, l: k.l - L, t: k.t - L };
}
// Poikkileikkaus |x|^e + |y|^e = r^e: e = 2 ympyrä, 4 pyöristetty neliö, 99 neliö (kulmikas automaatti). Kehän piste kulmassa a, kun r = 1.
const kehalla = (a, e) => { const c = Math.cos(a), s = Math.sin(a), q = e === 2 ? 1 : 1 / Math.pow(Math.pow(Math.abs(c), e) + Math.pow(Math.abs(s), e), 1 / e); return [c * q, s * q]; };
// Sen kuva: puolikas leveys (pikseliä, r = 1) riveittäin; ylin rivi on kohdassa ±Y1.
const KUVAT = new Map();
const kuvassa = e => {
  let q = KUVAT.get(e); if (q) return q;
  const N = 256, t = new Float64Array(N + 1); let Y1 = 0;   // taulukon tarkkuus, ei raja
  const P = []; for (let i = 0; i <= 4096; i++) { const [x, y] = kehalla(-Math.PI / 4 + i * Math.PI / 4096, e); P.push([(x - y) * 32, (x + y) * 16]); Y1 = Math.max(Y1, P[i][1]); }
  for (const [x, y] of P) { const i = Math.round(Math.abs(y) / Y1 * N); t[i] = Math.max(t[i], Math.abs(x)); }
  for (let i = N - 1; i >= 0; i--) if (!t[i]) t[i] = t[i + 1];
  KUVAT.set(e, q = { t, N, Y1, X1: Math.max(...t) }); return q;
};
// Rivi riviltä kiekon kuva: f(rivi, x0, x1) puoliavoin väli maskin koordinaateissa.
function kiekko(u, X, Y, r, e, f) {
  const q = kuvassa(e), b = r * q.Y1, y0 = Math.ceil(Y - b - u.t - 0.5), y1 = Math.floor(Y + b - u.t - 0.5);
  for (let y = y0; y <= y1; y++) { const s = r * q.t[Math.round(Math.abs(y + u.t + 0.5 - Y) / b * q.N)], x0 = Math.ceil(X - s - u.l - 0.5), x1 = Math.floor(X + s - u.l - 0.5) + 1; if (x1 > x0 && f(y, x0, x1) === false) return false; }
  return true;
}

// Akselin paikka omassa koordinaatistossa: varjokuvan symmetria-akseli joka suunnasta. Yhdestä suunnasta syvyyttä ei näe, joten se on 0.
function akseli(nakymat) {
  const s = nakymat.map(v => {
    const { m, W, H, l } = v.umpi, X = (v.n.cx - v.n.cy) * 32; let paras = 0, eniten = -1;
    for (const q of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8, -8]) {   // 8 px = neljännesruutu
      const c = 2 * (X + q - l) - 1; let n = 0;
      for (let i = 0; i < W * H; i++) if (m[i]) { const x = Math.round(c - i % W); if (x >= 0 && x < W && m[i - i % W + x]) n++; }
      if (n > eniten) { eniten = n; paras = q; }
    }
    // siirtymä kuvan x-suunnassa on 32 * (dx - dy) maailmassa; omassa koordinaatistossa suunta e = (c + s, s - c)
    return { q: paras / 32, e: [v.n.c - v.n.s, -v.n.s - v.n.c] };
  });
  let a = 0, b = 0, c = 0, p = 0, q = 0;
  for (const { q: d, e } of s) { a += e[0] * e[0]; b += e[0] * e[1]; c += e[1] * e[1]; p += e[0] * d; q += e[1] * d; }
  const D = a * c - b * b;
  return D > 1e-9 ? [(c * p - b * q) / D, (a * q - b * p) / D] : [p / (a + c), q / (a + c)];
}
const paikka = (v, o) => [((o[0] * v.n.c - o[1] * v.n.s + v.n.cx) - (o[0] * v.n.s + o[1] * v.n.c + v.n.cy)) * 32, ((o[0] * v.n.c - o[1] * v.n.s + v.n.cx) + (o[0] * v.n.s + o[1] * v.n.c + v.n.cy)) * 16];

// Profiili kuvapikselin välein: r[i] korkeudella (i + 0.5) / 32.
function profiili(nakymat, o, muotoE) {
  const N = Math.max(...nakymat.map(v => Math.ceil(paikka(v, o)[1] - v.k.t))), r = [];
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (;;) {
      const e = s + 1 / 64;
      if (!nakymat.every(v => { const [X, Y] = paikka(v, o), u = v.umpi; return kiekko(u, X, Y - i - 0.5, e, muotoE, (y, a, b) => { if (y < 0 || y >= u.H || a < 0 || b > u.W) return false; for (let x = a; x < b; x++) if (!u.m[y * u.W + x] && !(x > 0 && u.m[y * u.W + x - 1]) && !(x < u.W - 1 && u.m[y * u.W + x + 1])) return false; return true; }); })) break;   // yhden pikselin lovi reunassa on porras
      s = e;
    }
    r.push(s);
  }
  return r;
}
// Kiekko, joka jää kokonaan isompien kiekkojen ellipsien sisään (kannen alla tai päällä), ei näy missään kuvassa. Siihen jatkuu suorana
//   kapeampi näkyvistä naapureista: pöydän jalka kanteen asti, lampun varsi jalustaan asti. Päissä sellainen kiekko jää pois.
function piilotPois(r, nakymat, o, e) {
  const katetut = nakymat.map(v => new Uint8Array(v.umpi.W * v.umpi.H)), nakyy = r.map(() => false);
  for (const i of r.map((_, i) => i).filter(i => r[i]).sort((a, b) => r[b] - r[a] || b - a)) {
    nakymat.forEach((v, q) => { const [X, Y] = paikka(v, o); let n = 0; kiekko(v.umpi, X, Y - i - 0.5, r[i], e, (y, a, b) => { for (let x = Math.max(0, a); x < Math.min(v.umpi.W, b); x++) if (y >= 0 && y < v.umpi.H && !katetut[q][y * v.umpi.W + x]) { katetut[q][y * v.umpi.W + x] = 1; n++; } }); if (n > r[i] * kuvassa(e).X1 / 2) nakyy[i] = true; });   // uutta näkyvää vähintään neljännes kiekon leveydestä
  }
  const seuraava = (i, s) => { for (i += s; i >= 0 && i < r.length && r[i]; i += s) if (nakyy[i]) return r[i]; return 0; };
  return r.map((v, i) => (!v || nakyy[i] ? v : Math.min(v, seuraava(i, -1), seuraava(i, 1))));
}

// Profiili murtoviivaksi [[r, h], ...] alhaalta ylös (Douglas-Peucker, poikkeama enintään 1 kuvapikseli); katkot omiksi osikseen.
function murtoviivat(r, alku) {
  const osat = []; let osa = null;
  for (let i = alku; i <= r.length; i++) {
    if (i < r.length && r[i] > 1 / 32) { if (!osa) osat.push(osa = [[r[i], i / 32]]); osa.push([r[i], (i + 0.5) / 32]); }
    else if (osa) { osa.push([osa[osa.length - 1][0], i / 32]); osa = null; }
  }
  const yksinkerta = q => {
    if (q.length < 3) return q;
    const A = q[0], B = q[q.length - 1], dx = (B[0] - A[0]) * RX, dy = (B[1] - A[1]) * 32, L = Math.hypot(dx, dy) || 1; let k = 0, e = 0;
    for (let i = 1; i < q.length - 1; i++) { const p = Math.abs((q[i][0] - A[0]) * RX * dy - (q[i][1] - A[1]) * 32 * dx) / L; if (p > e) { e = p; k = i; } }
    return e <= 1 ? [A, B] : [...yksinkerta(q.slice(0, k + 1)).slice(0, -1), ...yksinkerta(q.slice(k))];
  };
  return osat.map(yksinkerta);
}

// Vaipat (kartion osat) ja kannet (vaakasuorat kiekot) murtoviivoista. Loiva osa on kansi: kiekon kuva luetaan tasona, ei säteittäin.
function vaipat(osat) {
  const vaippa = [], kansi = [];
  for (const q of osat) {
    let [r0, h0] = q[0]; if (h0 > 0) kansi.push({ h: h0, r: r0, plus: false });
    for (const [r1, h1] of q.slice(1)) {
      if (Math.abs(r1 - r0) * RY > 2 * (h1 - h0) * 32) { if (r1 < r0) { kansi.push({ h: h0, r: r0, plus: true }); vaippa.push({ r0: r1, h0, r1, h1 }); } else { vaippa.push({ r0, h0, r1: r0, h1 }); kansi.push({ h: h1, r: r1, plus: false }); } }
      else vaippa.push({ r0, h0, r1, h1 });
      r0 = r1; h0 = h1;
    }
    kansi.push({ h: h0, r: r0, plus: true });
  }
  return { vaippa: vaippa.filter(v => v.h1 - v.h0 > 1e-9), kansi };
}
// Sivujen määrä: monikulmion ja ympyrän ero alle 1 kuvapikseli; kahdeksalla jaollinen, jotta peilattava neljännes osuu sivujen rajoille.
const sivuja = r => Math.max(8, Math.ceil(Math.PI / Math.acos(1 - 1 / Math.max(2, r * RX)) / 8) * 8);

// Piirtää neliöt (neliot-funktion muoto) hotellin kuvakulmasta. joka(pikseli, neliö, u, v, syvyys) saa lähimmän pinnan vasta lopuksi; lapi = onko kohta läpinäkyvä.
function rasteri(neliot, kehys, lapi) {
  const { w, h, l, t } = kehys, z = new Float32Array(w * h).fill(-Infinity), nro = new Int32Array(w * h).fill(-1), U = new Float32Array(w * h), V = new Float32Array(w * h);
  neliot.forEach((q, i) => {
    const P = q.kulmat.map(p => [(p[0] - p[2]) * 32 - l - 0.5, (p[0] + p[2] - 1) * 16 - p[1] * 32 - t - 0.5, p[0] + p[2] + p[1]]), T = [[0, 0], [1, 0], [1, 1], [0, 1]];
    for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
      const A = P[a], B = P[b], C = P[c], D = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]);
      if (D <= 1e-9) continue;   // takapinta tai suora
      for (let y = Math.max(0, Math.ceil(Math.min(A[1], B[1], C[1]))); y <= Math.min(h - 1, Math.floor(Math.max(A[1], B[1], C[1]))); y++) for (let x = Math.max(0, Math.ceil(Math.min(A[0], B[0], C[0]))); x <= Math.min(w - 1, Math.floor(Math.max(A[0], B[0], C[0]))); x++) {
        const wb = ((x - A[0]) * (C[1] - A[1]) - (y - A[1]) * (C[0] - A[0])) / D, wc = ((B[0] - A[0]) * (y - A[1]) - (B[1] - A[1]) * (x - A[0])) / D, wa = 1 - wb - wc;
        if (wa < -1e-6 || wb < -1e-6 || wc < -1e-6) continue;
        const k = y * w + x, s = wa * A[2] + wb * B[2] + wc * C[2]; if (s <= z[k]) continue;
        const u = wa * T[a][0] + wb * T[b][0] + wc * T[c][0], v = wa * T[a][1] + wb * T[b][1] + wc * T[c][1]; if (lapi && lapi(q, u, v)) continue;
        z[k] = s; nro[k] = i; U[k] = u; V[k] = v;
      }
    }
  });
  return { z, nro, U, V };
}
const arkinPikseli = (arkki, q, u, v) => { const [a, b, c, d] = q.uv, x = Math.floor(Math.min(Math.max(a, c) - 0.01, Math.max(Math.min(a, c), a + (c - a) * u))), y = Math.floor(Math.min(Math.max(b, d) - 0.01, Math.max(Math.min(b, d), b + (d - b) * v))); return (y * arkki.w + x) * 4; };
// Kuva valmiista kappaleesta (sama rakenne kuin tiedostossa) suunnasta g (0..7).
function piirraVerkko(k, g, kehys, d, s) {
  const q = neliot(k, g, false, d, s).neliot, D = k.arkki.data, r = rasteri(q, kehys, (n, u, v) => D[arkinPikseli(k.arkki, n, u, v) + 3] < PEITTAA), data = new Uint8ClampedArray(kehys.w * kehys.h * 4);
  for (let i = 0; i < r.nro.length; i++) if (r.nro[i] >= 0) { const p = arkinPikseli(k.arkki, q[r.nro[i]], r.U[i], r.V[i]); data.set(D.subarray(p, p + 4), i * 4); }
  return { w: kehys.w, h: kehys.h, l: kehys.l, t: kehys.t, data };
}

// Kehän piste murtoviivalla: s = sivun numero, kohta 0..1 sivulla (suora sivu, sama kuin verkossa).
const kehaPiste = (p, r, s, k, h) => {
  const [x0, y0] = kehalla(p.a0 + s * 2 * Math.PI / p.n, p.e), [x1, y1] = kehalla(p.a0 + (s + 1) * 2 * Math.PI / p.n, p.e);
  return [p.o[0] + r * (x0 + (x1 - x0) * k), p.o[1] + r * (y0 + (y1 - y0) * k), h];
};
// Verkko omassa koordinaatistossa: joka vaipan sivu ja kansi neliönä. f(kulmat, normaali, pinta, [u0, v0, u1, v1] osuuksina)
function pyoranNeliot(p, f) {
  p.vaippa.forEach((v, i) => {
    const N = p.n;
    for (let s = 0; s < N; s++) {
      const q = [kehaPiste(p, v.r1, s, 0, v.h1), kehaPiste(p, v.r1, s, 1, v.h1), kehaPiste(p, v.r0, s, 1, v.h0), kehaPiste(p, v.r0, s, 0, v.h0)];
      const [A, B] = v.r1 > v.r0 ? [q[0], q[1]] : [q[3], q[2]], nx = B[1] - A[1], ny = A[0] - B[0], L = Math.hypot(nx, ny), m = kehaPiste(p, 1, s, 0.5, 0), et = ((m[0] - p.o[0]) * nx + (m[1] - p.o[1]) * ny) / L;   // et = sivun etäisyys akselista, kun r = 1
      const z = (v.r0 - v.r1) * et, dh = v.h1 - v.h0, M = Math.hypot(z, dh), n = [nx / L * dh / M, ny / L * dh / M, z / M];
      let u0 = s / N, u1 = (s + 1) / N;
      if (p.peili && !v.helma) { const n4 = N / 4, x = s % (2 * n4), y = x < n4 ? x : 2 * n4 - x; u0 = y / n4; u1 = (x < n4 ? y + 1 : y - 1) / n4; }   // neljännes ja sen peilikuva vuorotellen
      f(q, n, i, [u0, 0, u1, 1]);
    }
  });
  p.kansi.forEach((k, i) => { const [x, y] = p.o, r = k.r; f([[x - r, y - r, k.h], [x + r, y - r, k.h], [x + r, y + r, k.h], [x - r, y + r, k.h]], [0, 0, k.plus ? 1 : -1], p.vaippa.length + i, [0, 0, 1, 1]); });
}

// Pintojen kuvat. Väri luetaan siitä suunnasta, jonka kamera on lähinnä kohdan edessä. Kun kuvia on vain yksi (tai kaikki ovat samoja), kameraa
//   lähin neljännes toistuu peilattuna, joten saumoja ei tule. Peittyneet kohdat saavat värin saman renkaan toiselta puolelta tai naapurista.
function pyoranPinnat(p, nakymat, mitat, ls) {
  const kpl = { mitat, laatikot: ls, tahot: [], pyora: p, arkki: { paikat: [] } };
  const syvyys = nakymat.map(v => rasteri(neliot(kpl, v.g, true).neliot, v.vari));
  const kamera = nakymat.map(v => Math.atan2(v.n.c - v.n.s, v.n.c + v.n.s)), kierto2 = a => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
  const lue = (q, P) => {   // väri suunnan q kuvasta tai null, jos kohta on piilossa
    const v = nakymat[q], x = P[0] * v.n.c - P[1] * v.n.s + v.n.cx, y = P[0] * v.n.s + P[1] * v.n.c + v.n.cy, i = Math.floor((x - y) * 32 - v.vari.l), j = Math.floor((x + y) * 16 - P[2] * 32 - v.vari.t);
    if (i < 0 || j < 0 || i >= v.vari.w || j >= v.vari.h) return null;
    const k = j * v.vari.w + i; if (syvyys[q].z[k] > x + y + 1 + P[2] + 0.12) return null;   // 0.12: 2 kuvapikseliä syvyydessä (x + y + h kasvaa 1/16 / pikseli)
    return v.vari.data[k * 4 + 3] >= PEITTAA ? k * 4 : null;
  };
  const taita = x => { x = kierto2(x); if (x > Math.PI / 2) x = Math.PI - x; if (x < -Math.PI / 2) x = -Math.PI - x; return x; };   // takapuoli = etupuolen peilikuva
  const piste = (r, a, h) => { const [x, y] = kehalla(a, p.e), q = r / Math.hypot(x, y); return [p.o[0] + x * q, p.o[1] + y * q, h]; };   // r = etäisyys akselista
  const hae = (P, helma, kansi) => {   // kansi näkyy kuvassa kokonaan, joten se luetaan suoraan eikä peilaten
    const dx = P[0] - p.o[0], dy = P[1] - p.o[1], r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    const jarj = p.peili ? [0] : nakymat.map((_, q) => q).sort((s, t) => Math.abs(kierto2(a - kamera[s])) - Math.abs(kierto2(a - kamera[t])));
    for (const q of jarj) {
      const e = kierto2(a - kamera[q]), t = taita(e), n = t > Math.PI / 4 ? Math.PI / 2 - t : t < -Math.PI / 4 ? -Math.PI / 2 - t : t;
      for (const x of helma ? [t] : p.peili && !kansi ? [n, -n] : [e, -e, t, -t, n, -n]) { const k = lue(q, piste(r, kamera[q] + x, P[2])); if (k !== null) return [nakymat[q].vari.data, k]; }
    }
    return null;
  };
  const pinnat = [];
  const tee = (w, h, kohta, alfa, helma) => {
    const data = new Uint8ClampedArray(w * h * 4), on = new Uint8Array(w * h), jono = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = hae(kohta((i + 0.5) / w, (j + 0.5) / h), helma, alfa), k = j * w + i; if (q) { data.set(q[0].subarray(q[1], q[1] + 3), k * 4); on[k] = 1; jono.push(k); } }
    pinnat.push({ w, h, data, tyhja: !jono.length });
    if (helma) { for (let k = 0; k < w * h; k++) data[k * 4 + 3] = on[k] ? 255 : 0; return; }   // aukot jäävät auki
    for (let q = 0; q < jono.length; q++) { const k = jono[q], x = k % w; for (const m of [x ? k - 1 : -1, x < w - 1 ? k + 1 : -1, k - w, k + w]) if (m >= 0 && m < w * h && !on[m]) { on[m] = 1; data.copyWithin(m * 4, k * 4, k * 4 + 3); jono.push(m); } }
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) data[(j * w + i) * 4 + 3] = !alfa || Math.pow(Math.abs((i + 0.5) / w - 0.5) * 2, p.e) + Math.pow(Math.abs((j + 0.5) / h - 0.5) * 2, p.e) <= 1 ? 255 : 0;
  };
  for (const v of p.vaippa) {
    const osa = p.peili && !v.helma ? 4 : 1, N = p.n / osa;
    tee(Math.max(N, Math.ceil(Math.max(v.r0, v.r1) * 2 * Math.PI * RX / osa)), Math.max(1, Math.ceil(Math.hypot((v.r1 - v.r0) * RY, (v.h1 - v.h0) * 32))),
      (a, b) => { const s = Math.min(N - 1, Math.floor(a * N)); return kehaPiste(p, v.r1 + (v.r0 - v.r1) * b, s, a * N - s, v.h1 + (v.h0 - v.h1) * b); }, false, v.helma);
  }
  for (const k of p.kansi) { const n = Math.max(2, Math.ceil(k.r * 64)); tee(n, n, (a, b) => [p.o[0] + (2 * a - 1) * k.r, p.o[1] + (2 * b - 1) * k.r, k.h], true); }
  // pinta, joka ei näy yhdessäkään kuvassa (kannen alapuoli): viereisen vaipan keskiväri
  pinnat.forEach((q, i) => {
    if (!q.tyhja || (p.vaippa[i] || {}).helma) return;
    const o = pinnat.map((x, j) => [x, Math.abs(j - i)]).filter(([x]) => !x.tyhja).sort((a, b) => a[1] - b[1])[0]; const s = [0, 0, 0]; if (o) for (let k = 0; k < o[0].data.length; k += 4) for (let c = 0; c < 3; c++) s[c] += o[0].data[k + c] / (o[0].data.length / 4);
    for (let k = 0; k < q.data.length; k += 4) q.data.set(s, k);
  });
  return pinnat.map(({ w, h, data }) => ({ w, h, data }));
}

// Pyöreä kappale kuvista: { ...sama rakenne kuin laske(), muoto: { pyora: 1, e, hs, m } } tai null. muoto annettu = hakua ei tehdä.
function pyoreaKappale(kuvat, mitat, muoto) {
  const suunnat = [0, 2, 4, 6].filter(d => kuvat[d]); if (!suunnat.length) return null;
  const { eri, kierto } = kierrot(kuvat, mitat), nakymat = teeNakymat(kuvat, eri, kierto, mitat);
  for (const v of nakymat) { v.umpi = umpimaski(v.k); v.g = kierto[v.d]; }
  const o = akseli(nakymat), raa = new Map(), raaka = e => { if (!raa.has(e)) raa.set(e, profiili(nakymat, o, e)); return raa.get(e); };
  const lyhyt = Math.min(mitat.x, mitat.y);
  const pohja = m => m.hs > 0 ? [[-mitat.x / 2 + m.m, -mitat.y / 2 + m.m, 0, mitat.x / 2 - m.m, mitat.y / 2 - m.m, m.hs]] : [];
  const kokonaan = m => {   // varjokuvien leikkaus / yhdiste, keskiarvo
    let s = 0; const r = raaka(m.e);
    for (const v of nakymat) {
      const u = v.umpi, on = new Uint8Array(u.W * u.H), [X, Y] = paikka(v, o); let ulkona = 0, L = 0, A = 0;
      const pane = (y, a, b) => { for (let x = a; x < b; x++) if (x < 0 || y < 0 || x >= u.W || y >= u.H) ulkona++; else on[y * u.W + x] = 1; };
      for (let i = Math.round(m.hs * 32); i < r.length; i++) if (r[i]) kiekko(u, X, Y - i - 0.5, r[i], m.e, pane);
      for (const b of pohja(m)) { const [x0, y0, h0, x1, y1, h1] = maailmaLaatikko(b, v.n); for (let i = Math.ceil((x0 - y1) * 32 - u.l - 0.5); i <= (x1 - y0) * 32 - u.l - 0.5; i++) { const a = (u.l + i + 0.5) / 32, c = Math.max(x0 - a / 2, y0 + a / 2), d = Math.min(x1 - a / 2, y1 + a / 2); if (c <= d) for (let j = Math.ceil((c - h1) * 32 - u.t - 0.5); j <= (d - h0) * 32 - u.t - 0.5; j++) pane(j, i, i + 1); } }
      for (let i = 0; i < on.length; i++) { if (on[i] && u.m[i]) L++; if (on[i] || u.m[i]) A++; }
      s += L / (A + ulkona);
    }
    return s / nakymat.length;
  };
  const symmetria = Math.min(...nakymat.map(v => {   // 1 = kuva on oma peilikuvansa: esine näyttää samalta joka suunnasta
    const k = v.verrattava, X = paikka(v, o)[0], c = Math.round(2 * (X - k.l)) - 1, data = new Uint8ClampedArray(k.data.length);
    for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) if (c - x >= 0 && c - x < k.w) data.set(k.data.subarray((y * k.w + c - x) * 4, (y * k.w + c - x) * 4 + 4), (y * k.w + x) * 4);
    return samuus(vertaa(k, { data }));
  }));
  const sama = eri.length === 1 || symmetria >= SYMMETRIA;   // näyttää samalta joka suunnasta
  let paras = muoto;
  if (!paras) {
    // varjokuva ei erota ympyrää neliöstä (ero 0,1 % automaatilla), symmetria erottaa: samalta joka suunnasta = ympyrä, muuten neliö tai pyöristetty neliö
    let q = -1; const kokeile = (e, etu) => { const k = kokonaan(e); if (k > q + etu) { q = k; paras = e; } };
    for (const e of sama || mitat.x !== mitat.y ? [2] : [99, 4]) kokeile({ pyora: 1, e, hs: 0, m: 0 }, 0);
    if (paras.e === 2) { const H = raaka(2).length / 32; q += 0.01; for (const hs of sarja(ASKEL, H)) for (const m of sarja(0, lyhyt / 2 - ASKEL)) kokeile({ pyora: 1, e: 2, hs, m }, 0); }   // laatikko alle vain, kun se parantaa varjokuvaa yli prosentin
  }
  if (!raaka(paras.e).some(r => r > 0)) return null;
  const r = piilotPois(raaka(paras.e), nakymat, o, paras.e), osat = murtoviivat(r, Math.round(paras.hs * 32)), { vaippa, kansi } = vaipat(osat), ls = pohja(paras); if (!vaippa.length) return null;
  // jalat: jos alin kiekko on ilmassa, jalat piirretään helmaan, jonka säde tulee kuvan alimman rivin uloimmasta pisteestä (jalan kärki lattiassa) ja jonka tyhjät kohdat ovat läpinäkyviä
  const alin = Math.min(...vaippa.map(v => v.h0)), leveys = Math.max(...r);
  if (!ls.length && alin > 2 / 32) { const R = Math.min(leveys, ...nakymat.map(v => {
    const [X, Y] = paikka(v, o), u = v.umpi; let y = u.H - 1, q = 0; while (y > 0 && !u.m.subarray(y * u.W, (y + 1) * u.W).includes(1)) y--;
    for (let x = 0; x < u.W; x++) if (u.m[y * u.W + x]) q = Math.max(q, Math.hypot((x + 0.5 + u.l - X) / RX, (y + 0.5 + u.t - Y) / RY));
    return q;
  })); if (R > 1 / 32) vaippa.push({ r0: R, h0: 0, r1: R, h1: alin, helma: 1 }); }
  const luku = v => Math.round(v * 1e4) / 1e4, peili = sama ? 1 : 0, n = paras.e === 99 ? 8 : sivuja(leveys);
  const kam = Math.atan2(nakymat[0].n.c - nakymat[0].n.s, nakymat[0].n.c + nakymat[0].n.s);
  const p = { o: o.map(luku), e: paras.e, n, a0: kam - Math.PI / 4, peili, vaippa: vaippa.map(v => ({ r0: luku(v.r0), h0: luku(v.h0), r1: luku(v.r1), h1: luku(v.h1), helma: v.helma })), kansi: kansi.map(k => ({ ...k, h: luku(k.h), r: luku(k.r) })) };
  const mm = { x: mitat.x, y: mitat.y }, lp = ls.length ? teePinnat(ls, mitat, nakymat) : [], pinnat = [...lp, ...pyoranPinnat(p, nakymat, mm, ls)];
  const kpl = { muoto: paras, symmetria, kierto, mitat: mm, laatikot: ls, tahot: lp.map(q => ({ laatikko: q.laatikko, taho: q.taho, w: q.w, h: q.h })), pyora: { ...p, koot: pinnat.slice(lp.length).map(q => [q.w, q.h]) }, arkki: arkiksi(pinnat) };
  kpl.suunnittain = {}; for (const v of nakymat) kpl.suunnittain[v.d] = vertaa(v.verrattava, piirraVerkko(kpl, v.g, v.k));
  kpl.iou = Math.min(...Object.values(kpl.suunnittain).map(v => v.iou)); kpl.sama = Math.min(...Object.values(kpl.suunnittain).map(samuus));
  return kpl;
}

// ---- pystylevy (aita, kaide, kirjain, tikkaat) --------------------------------------------------------------------------------------------
// Jokainen suunta omana levynään sen omasta kuvasta, joten alkuperäisestä kulmasta se näyttää hotellin kuvalta. Akseli 0 = levy pitkin x:ää, etupinta
//   +y:hyn; akseli 1 = pitkin y:tä, etupinta +x:ään, eli sama asia peilikuvasta. Etupinta on kohdassa p (1/32 ruutua jalanjäljen keskeltä) ja paksuus D
//   (1/32 ruutua) jatkuu siitä taakse. Kuvassa yksi 1/32 taakse on (+1, -1/2) pikseliä. Kun rivit oikaistaan (V = Y - X/2), se on (+1, -1), joten
//   etupinta on se osa varjokuvasta, josta D askelta taakse pysyy varjokuvassa. Loput pikselit ovat levyn reunoja (kirjaimen kullattu kylki).
//   Takapinta on etupinta takaa katsottuna: aukot osuvat kohdakkain. Hotellin oma takakuva on aidassa sama kuin etukuva, eikä sen läpi näkisi.
const peilaaKuva = k => { const data = new Uint8ClampedArray(k.data.length); for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) data.set(k.data.subarray((y * k.w + x) * 4, (y * k.w + x) * 4 + 4), (y * k.w + k.w - 1 - x) * 4); return { w: k.w, h: k.h, l: -(k.l + k.w), t: k.t, data }; };
function oikaise(k) {   // rivit suoriksi; portaiden vaihe se, jolla ylä- ja alareunat ovat suorimmat
  let paras = null;
  for (const vaihe of [0, 1]) {
    const V0 = k.t - Math.floor((k.l + k.w) / 2) - 1, H = k.t + k.h - Math.floor(k.l / 2) + 1 - V0, on = new Uint8Array(k.w * H), mista = new Int32Array(k.w * H).fill(-1); let reunaa = 0;
    for (let i = 0; i < k.w; i++) for (let j = 0; j < k.h; j++) { const o = (j * k.w + i) * 4; if (k.data[o + 3] < PEITTAA) continue; const v = (k.t + j - Math.floor((k.l + i + vaihe) / 2) - V0) * k.w + i; on[v] = 1; mista[v] = o; }
    for (let v = 0; v < H; v++) for (let i = 1; i < k.w; i++) if (on[v * k.w + i] !== on[v * k.w + i - 1]) reunaa++;
    if (!paras || reunaa < paras.reunaa) paras = { w: k.w, h: H, on, mista, V0, vaihe, reunaa };
  }
  return paras;
}
// Yhden suunnan levy: { neliot: [{ kulmat, n, pinta, w, h }], pinnat: [{ w, h, data }] } omassa koordinaatistossa (jalanjäljen keskeltä), tai null.
function teeLevy(k0, akseli, p, D, keski) {
  const k = akseli ? peilaaKuva(k0) : k0, o = oikaise(k), F = new Uint8Array(o.w * o.h); let i0 = o.w, i1 = -1, v0 = o.h, v1 = -1;
  for (let v = 0; v < o.h; v++) for (let i = 0; i < o.w; i++) {
    let on = 1; for (let s = 0; s <= D && on; s++) on = i + s < o.w && v - s >= 0 && o.on[(v - s) * o.w + i + s];
    if (on) { F[v * o.w + i] = 1; i0 = Math.min(i0, i); i1 = Math.max(i1, i); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  }
  if (i1 < 0) return null;
  const w = i1 - i0 + 1, h = v1 - v0 + 1, on = (i, v) => i >= 0 && v >= 0 && i < w && v < h && F[(v + v0) * o.w + i + i0] === 1, vari = varilahde(k).vari;
  const etu = new Uint8ClampedArray(w * h * 4); for (let v = 0; v < h; v++) for (let i = 0; i < w; i++) if (on(i, v)) { const m = o.mista[(v + v0) * o.w + i + i0]; etu.set(k.data.subarray(m, m + 3), (v * w + i) * 4); etu[(v * w + i) * 4 + 3] = 255; }
  // pikselin (X, Y) paikka tasossa, jonka etäisyys keskeltä on q: a = X / 32 + q, korkeus = q - (V + vaihe / 2) / 32 (c = jalanjäljen keskikohta ankkurista)
  const c = akseli ? [keski.cy, keski.cx] : [keski.cx, keski.cy], q = p / 32 + c[1], A = i => (k.l + i0 + i) / 32 + q - c[0], Z = v => q - (o.V0 + v0 + v - 0.5 + o.vaihe / 2) / 32;
  const P = (a, b, z) => (akseli ? [b, a, z] : [a, b, z]), N = (a, b, z) => (akseli ? [b, a, z] : [a, b, z]), e = p / 32, t = (p - D) / 32;
  const neliot = [{ kulmat: [P(A(0), e, Z(0)), P(A(w), e, Z(0)), P(A(w), e, Z(h)), P(A(0), e, Z(h))], n: N(0, 1, 0), pinta: 0, w, h }, { kulmat: [P(A(0), t, Z(0)), P(A(w), t, Z(0)), P(A(w), t, Z(h)), P(A(0), t, Z(h))], n: N(0, -1, 0), pinta: 0, w, h }];
  const pinnat = [{ w, h, data: etu }];
  // reunat: peräkkäiset reunapikselit yhdeksi nauhaksi. Nauhan kuva on pituus x D: u nauhaa pitkin, v etupinnasta taakse.
  const kylki = (n, kulmat, norm) => { neliot.push({ kulmat, n: norm, pinta: pinnat.length, w: n, h: D }); pinnat.push({ w: n, h: D, data: new Uint8ClampedArray(n * D * 4) }); };
  for (const [dv, z] of [[-1, 1], [1, -1]]) for (let v = 0; v < h; v++) for (let i = 0; i < w; i++) {
    if (!on(i, v) || on(i, v + dv)) continue; const a = i; while (on(i + 1, v) && !on(i + 1, v + dv)) i++;
    const y = Z(dv < 0 ? v : v + 1); kylki(i + 1 - a, [P(A(a), e, y), P(A(i + 1), e, y), P(A(i + 1), t, y), P(A(a), t, y)], N(0, 0, z));
  }
  for (const di of [-1, 1]) for (let i = 0; i < w; i++) for (let v = 0; v < h; v++) {
    if (!on(i, v) || on(i + di, v)) continue; const a = v; while (on(i, v + 1) && !on(i + di, v + 1)) v++;
    const x = A(di < 0 ? i : i + 1); kylki(v + 1 - a, [P(x, e, Z(a)), P(x, e, Z(v + 1)), P(x, t, Z(v + 1)), P(x, t, Z(a))], N(di, 0, 0));
  }
  // kylkien värit: hotellin kuvan jokainen pikseli sille kyljelle, joka siinä näkyy. Muu osa lähimmästä nähdystä, ja kylki, joka ei näy, saa kylkien keskivärin.
  const kpl = { mitat: null, levy: { 0: neliot }, arkki: { paikat: [] } }; let y = 0; for (const r of pinnat) { kpl.arkki.paikat.push([0, y]); y += r.h; }
  const omat = neliot.map(r => levynNelio(r, kpl.arkki.paikat, keski)), kuva = rasteri(omat, k0, (r, u, v) => { if (r.pinta) return false; const [x, z] = kohta(r, u, v); return !etu[(z * w + x) * 4 + 3]; });
  const varit = akseli ? peilaaKuva(vari) : vari, summa = [0, 0, 0]; let maara = 0;
  for (let m = 0; m < kuva.nro.length; m++) {
    const r = omat[kuva.nro[m]]; if (!r || !r.pinta || k0.data[m * 4 + 3] < PEITTAA) continue;
    const [x, z] = kohta(r, kuva.U[m], kuva.V[m]), b = pinnat[r.pinta], X = m % k0.w + k0.l - varit.l, Y = (m - m % k0.w) / k0.w + k0.t - varit.t;
    b.data.set(k0.data.subarray(m * 4, m * 4 + 3), (z * b.w + x) * 4); b.data[(z * b.w + x) * 4 + 3] = 255; maara++; for (let j = 0; j < 3; j++) summa[j] += varit.data[(Y * varit.w + X) * 4 + j];
  }
  const vali = maara ? summa.map(v => v / maara) : [128, 128, 128];
  pinnat.forEach((b, nro) => {
    if (!nro) return; const jono = []; for (let m = 0; m < b.w * b.h; m++) if (b.data[m * 4 + 3]) jono.push(m);
    if (!jono.length) { for (let m = 0; m < b.w * b.h; m++) b.data.set([...vali, 255], m * 4); return; }
    for (let j = 0; j < jono.length; j++) { const m = jono[j], x = m % b.w; for (const r of [x ? m - 1 : -1, x < b.w - 1 ? m + 1 : -1, m - b.w, m + b.w]) if (r >= 0 && r < b.w * b.h && !b.data[r * 4 + 3]) { b.data.copyWithin(r * 4, m * 4, m * 4 + 4); jono.push(r); } }
  });
  return { neliot, pinnat };
}
const kohta = (r, u, v) => { const raja = (x, n) => Math.min(n - 1, Math.max(0, Math.floor(x))); return [raja((r.uv[0] + (r.uv[2] - r.uv[0]) * u) - r.x, r.w), raja((r.uv[1] + (r.uv[3] - r.uv[1]) * v) - r.y, r.h)]; };
const levynNelio = (r, paikat, keski) => {   // yksi neliö omassa suunnassaan valmiina rasteri-kutsuun (sama kiertosuunta kuin neliot-funktiossa)
  const [x, y] = paikat[r.pinta], k = { mitat: { x: 1, y: 1 }, levy: { 0: [r] }, arkki: { paikat } }, q = neliot(k, 0).neliot[0];
  return Object.assign(q, { kulmat: q.kulmat.map(c => [c[0] + keski.cx, c[1], c[2] + keski.cy]), pinta: r.pinta, w: r.w, h: r.h, x, y });
};
// Koko kappale: joka suunta samaan arkkiin. Vastaavuus lasketaan suunnan omasta kuvasta ja riippumattomasti niistä kuvista, joissa levy on toisella akselilla:
//   levy käännetään 90 astetta kumpaankin suuntaan (näkyviin tulee etu- tai takapinta) ja paras vastaavuus otetaan. Huonoin suunta ratkaisee.
function levyKappale(kuvat, mitat, muoto) {
  const suunnat = [0, 2, 4, 6].filter(d => kuvat[d]); if (!suunnat.length || suunnat.some(d => !muoto.levy[d])) return null;
  const pinnat = [], levy = {};
  for (const d of suunnat) { const q = teeLevy(kuvat[d], muoto.levy[d][0], muoto.levy[d][1], muoto.D, nakyma(d, mitat)); if (!q) return null; levy[d] = q.neliot.map(r => Object.assign(r, { pinta: r.pinta + pinnat.length })); pinnat.push(...q.pinnat); }
  const k = { mitat: { x: mitat.x, y: mitat.y }, muoto, levy, kierto: Object.fromEntries(suunnat.map(d => [d, d])), arkki: arkiksi(pinnat), oma: {}, toinen: {} };
  for (const d of suunnat) {
    k.oma[d] = samuus(vertaa(kuvat[d], piirraVerkko(k, d, kuvat[d]))); k.toinen[d] = 0;
    for (const e of suunnat) if (muoto.levy[e][0] !== muoto.levy[d][0]) for (const s of [-2, 2]) k.toinen[d] = Math.max(k.toinen[d], samuus(vertaa(kuvat[e], piirraVerkko(k, e, kuvat[e], d, s))));
  }
  k.sama = Math.min(...Object.values(k.oma), ...Object.values(k.toinen));
  return k;
}

// ---- pinnat hotellin kuvista: esine, joka ei ole laatikko eikä pyöreä (eläin, laite, kasvi, lentokone), tai jossa on valoa tai liikettä ----
// Jokainen pikseli voi olla missä tahansa omalla katsesäteellään (1, 1, 1), joten hotellin kulmasta pinta näyttää aina hotellin kuvalta. Vain säteen
//   kohta t valitaan:
//   profiili: vierekkäiset kuvat ovat esineen kyljet. Kuvan reuna on esineen symmetriatasossa, sisempi osa pullistuu kameraa kohti.
//     suoristus 0..1 = kuinka paljon vaakaviivoja oikaistaan (1: vaakasuora sivulta, 0: täsmälleen hotellin kuva).
//   risti: kuvat seisovat ristissä keskiakselilla ja pullistuvat, ja samat kuvat ovat myös takana. Samanlainen joka suunnasta.
//   muoto: syvyys valmiista laatikko- tai pyöreästä kappaleesta.
// q.kuvat ja q.hehku = { suunta: { w, h, l, t, data } }, animaatiosta kaikkien ruutujen yhdiste. hehku = lisäävät kerrokset.
const NAKYY = 8;   // alfa: mikään näkyvä (sama kuin näkymän rajaa())
const JAKO = 64;   // kulmat ovat kokonaislukuja: ruutu / 64 = puoli kuvapikseliä

const peilikuva = k => { const data = new Uint8ClampedArray(k.data.length); for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) data.set(k.data.subarray((y * k.w + x) * 4, (y * k.w + x) * 4 + 4), (y * k.w + k.w - 1 - x) * 4); return Object.assign({}, k, { l: -(k.l + k.w), data }); };
// Kaksi kuvaa samaan kehykseen (kerrokset eri kokoisia)
const kehykseen = (k, r) => { const data = new Uint8ClampedArray(r.w * r.h * 4); for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) data.set(k.data.subarray((y * k.w + x) * 4, (y * k.w + x) * 4 + 4), ((y + k.t - r.t) * r.w + x + k.l - r.l) * 4); return Object.assign({}, r, { data }); };
const kehys = ks => { const l = Math.min(...ks.map(k => k.l)), t = Math.min(...ks.map(k => k.t)); return { l, t, w: Math.max(...ks.map(k => k.l + k.w)) - l, h: Math.max(...ks.map(k => k.t + k.h)) - t }; };
const azi = n => Math.atan2(n.c - n.s, n.c + n.s);   // kameran suunta omassa koordinaatistossa

// Etäisyyden neliö lähimpään tyhjään pikseliin (kaksi läpikäyntiä: sarakkeet, sitten rivien paraabelien alaverho)
function etaisyydet(on, W, H) {
  const g = new Float64Array(W * H), ulos = new Float64Array(W * H), INF = W * W + H * H, v = new Int32Array(W), z = new Float64Array(W + 1);
  for (let x = 0; x < W; x++) {
    for (let y = 0, e = INF; y < H; y++) { e = on(x, y) ? e + 1 : 0; g[y * W + x] = e; }
    for (let y = H - 1, e = INF; y >= 0; y--) { e = on(x, y) ? e + 1 : 0; const o = y * W + x; g[o] = Math.min(g[o], e); }
  }
  for (let y = 0; y < H; y++) {
    const f = x => g[y * W + x] ** 2, leikkaus = (a, b) => (f(a) + a * a - f(b) - b * b) / (2 * (a - b)); let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let x = 1; x < W; x++) { let s = leikkaus(x, v[k]); while (s <= z[k]) s = leikkaus(x, v[--k]); v[++k] = x; z[k] = s; z[k + 1] = Infinity; }
    for (let x = 0, i = 0; x < W; x++) { while (z[i + 1] < x) i++; ulos[y * W + x] = (x - v[i]) ** 2 + f(v[i]); }
  }
  return ulos;
}

// Pullistus: etäisyys reunasta ja paikallinen paksuus -> ympyrän kaari, ruutuina
//   raja(i, j, t) = suurin sallittu t: pinta ei saa näkyä toisen suunnan siluetin ulkopuolella
function pullistus(v, kerroin, raja) {
  const { k } = v, { w, h } = k, P = 2, W = w + 2 * P, H = h + 2 * P, d = new Float32Array(W * H), R = new Float32Array(W * H), jarj = [];
  const on = (i, j) => i >= 0 && j >= 0 && i < w && j < h && k.data[(j * w + i) * 4 + 3] >= PEITTAA;
  const e2 = etaisyydet((i, j) => on(i - P, j - P), W, H);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (on(i, j)) { const o = (j + P) * W + i + P; d[o] = Math.sqrt(e2[o]); jarj.push(o); }
  jarj.sort((a, b) => d[b] - d[a]);
  for (const m of jarj) {
    if (R[m] >= d[m]) continue; const r = d[m], x = m % W, y = (m - x) / W;
    for (let b = Math.max(0, Math.ceil(y - r)); b <= Math.min(H - 1, y + r); b++) for (let a = Math.max(0, Math.ceil(x - r)); a <= Math.min(W - 1, x + r); a++) if ((a - x) * (a - x) + (b - y) * (b - y) < r * r && R[b * W + a] < r) R[b * W + a] = r;
  }
  let t = new Float32Array(W * H); for (const m of jarj) t[m] = raja(m % W - P + 0.5, Math.floor(m / W) - P + 0.5, kerroin * Math.sqrt(Math.max(0, R[m] * R[m] - (R[m] - d[m]) * (R[m] - d[m]))) / 32);
  for (let kerta = 0; kerta < 3; kerta++) { const q = t.slice(); for (const m of jarj) q[m] = (t[m] * 4 + t[m - 1] + t[m + 1] + t[m - W] + t[m + W]) / 8; t = q; }   // paksuuden portaat sileiksi
  return (i, j) => { const o = (j + P) * W + i + P; return Math.min(t[o], t[o - 1], t[o - W], t[o - W - 1]); };   // pikselin kulma: pienin neljästä, joten kuvan reuna on täsmälleen tasossa
}

// f = esineen etusuunta. Palauttaa funktion: kuvan piste (i, j) -> piste omassa koordinaatistossa.
function pinnanKohta(v, f, q, toinen) {
  const { k, n } = v, s = [n.c + n.s, n.c - n.s], ruudulla = p => { const x = p[0] * n.c - p[1] * n.s, y = p[0] * n.s + p[1] * n.c; return [(x - y) * 32, (x + y) * 16]; }, F = ruudulla(f);
  const l0 = k.l - (n.cx - n.cy) * 32, t0 = k.t - (n.cx + n.cy) * 16, keski = (l0 + k.w / 2) / F[0];
  const o = toinen.k, on = toinen.n, nakyy = (a, z, u) => {   // onko säteen piste toisen suunnan siluetin sisällä
    const p = [a * f[0] + u * s[0], a * f[1] + u * s[1]], x = p[0] * on.c - p[1] * on.s + on.cx, y = p[0] * on.s + p[1] * on.c + on.cy, i = Math.floor((x - y) * 32 - o.l), j = Math.floor((x + y) * 16 - (z + u) * 32 - o.t);
    return i >= 0 && j >= 0 && i < o.w && j < o.h && o.data[(j * o.w + i) * 4 + 3] >= PEITTAA;
  };
  const raja = (i, j, m) => { const a = (l0 + i) / F[0], z = (a * F[1] - t0 - j) / 32, u0 = q.risti ? -a / 2 : 0; let e = 0; while (e < m && nakyy(a, z, u0 + e + 1 / 64)) e += 1 / 64; return Math.min(e, m); }, t = v.t || (v.t = pullistus(v, q.paksuus, raja));   // paksuus ei riipu oikaisusta: sama taulukko kelpaa joka kokeeseen
  return (i, j) => {
    const a = (l0 + i) / F[0], z = (a * F[1] - t0 - j) / 32, u = Math.max(t(i, j) - (q.risti ? a / 2 : 0), -z), kalt = q.risti ? 0 : q.suoristus * (a - keski) * F[1] / 32;   // -z: lattian alle jäävä kohta on lähempänä kameraa
    return [a * f[0] + u * s[0], a * f[1] + u * s[1], Math.max(0, z + u - kalt)];
  };
}

// Verkko kuvan päälle: ruudut, joissa on näkyviä pikseleitä. -> [d, i0, j0, i1, j1, 4 x (x, y, h) * JAKO]
//   runko annettu (hehku): esineen ulkopuolella neljä kertaa isommat ruudut, esineen päällä samat kuin esineellä, jotta hehku ei jää pinnan alle
function ruudut(d, k, G, piste, peilattu, runko) {
  if (runko) {
    const ulos = [], I = 4 * G, tyhja = (x, y) => { for (let b = y; b < Math.min(k.h, y + I); b++) for (let a = x; a < Math.min(k.w, x + I); a++) if (runko.data[(b * k.w + a) * 4 + 3] > NAKYY) return false; return true; };
    const osa = f => Object.assign({}, k, { data: k.data.map((v, o) => { const a = (o >> 2) % k.w, b = ((o >> 2) - a) / k.w; return f(tyhja(a - a % I, b - b % I)) ? v : 0; }) });
    ulos.push(...ruudut(d, osa(e => e), I, piste, peilattu), ...ruudut(d, osa(e => !e), G, piste, peilattu)); return ulos;
  }
  const ulos = [], on = (i, j) => k.data[(j * k.w + i) * 4 + 3] > NAKYY;
  for (let j = 0; j < k.h; j += G) for (let i = 0; i < k.w; i += G) {
    const i1 = Math.min(k.w, i + G), j1 = Math.min(k.h, j + G); let n = 0; for (let b = j; b < j1 && !n; b++) for (let a = i; a < i1 && !n; a++) if (on(a, b)) n = 1; if (!n) continue;
    const P = [piste(i, j), piste(i1, j), piste(i1, j1), piste(i, j1)].flat().map(x => Math.round(x * JAKO));
    ulos.push([d, peilattu ? k.w - i : i, j, peilattu ? k.w - i1 : i1, j1, ...P]);
  }
  return ulos;
}

function pintojenKehys({ kuvat, hehku, mitat }, vaihto = 0) {   // vaihto: neljän kuvan esineen toinen pariutus
  hehku = hehku || {};   // null = kalusteessa ei ole lisäävää kerrosta
  const { eri, kierto } = kierrot(kuvat, mitat);
  let nak = eri.map(d => { const r = kehys([kuvat[d], hehku[d]].filter(Boolean)); return { d, g: kierto[d], n: nakyma(kierto[d], mitat), r, k: kehykseen(kuvat[d], r), h: hehku[d] && kehykseen(hehku[d], r) }; });
  if (nak.length === 1) { const v = nak[0], g = (v.g + 2) % 8, n = nakyma(g, mitat), p = k => k && Object.assign(peilikuva(k), { l: -(k.l + k.w) + (v.n.cx - v.n.cy + n.cx - n.cy) * 32, t: k.t + (n.cx + n.cy - v.n.cx - v.n.cy) * 16 }); nak.push({ d: v.d, g, n, r: v.r, k: p(v.k), h: p(v.h), peilattu: true }); }
  const ero = (a, b) => Math.abs(Math.atan2(Math.sin(azi(a.n) - azi(b.n)), Math.cos(azi(a.n) - azi(b.n)))), B = nak.slice(1).find(v => Math.abs(ero(nak[0], v) - Math.PI / 2) < 0.01); if (!B) throw new Error('ei kahta vierekkäistä suuntaa');
  if (nak.length !== 4) nak = [nak[0], B];   // neljän kuvan esineellä takana ovat sen omat kuvat
  const vieressa = nak.slice(1).filter(v => Math.abs(ero(nak[0], v) - Math.PI / 2) < 0.01), P = vieressa[vaihto] || B; nak[0].pari = P; P.pari = nak[0];
  if (nak.length === 4) { const [C, D] = nak.filter(v => !v.pari); C.pari = D; D.pari = C; }   // etupari ja takapari samaan symmetriatasoon
  return { nak, kierto, mitat, kuvat };
}
// q = { tapa: 'profiili' | 'risti' | 'muoto', paksuus, suoristus, ruutu, muoto }
function pinnat(alku, q) {
  const { kierto, mitat, kuvat } = alku, risti = q.tapa === 'risti', neljalla = alku.nak.length === 4, nak = neljalla && risti ? [alku.nak[0], alku.nak[0].pari] : alku.nak;
  const alueet = {}, pinta = { taka: risti || !neljalla && q.tapa === 'muoto' ? 1 : 0, alueet, neliot: [], hehku: [] };
  let x = 4; for (const v of nak) if (!alueet[v.d]) { alueet[v.d] = [v.r.l, v.r.t, v.r.w, v.r.h, x, 4]; x += v.r.w + 8; }   // 4 = reunan toisto näkymän atlaksessa
  for (const v of nak) {
    const o = v.pari, b = Math.atan2(Math.sin(azi(v.n)) + Math.sin(azi(o.n)), Math.cos(azi(v.n)) + Math.cos(azi(o.n))), f = [Math.round(Math.cos(b)), Math.round(Math.sin(b))];
    const piste = q.tapa === 'muoto' ? muodosta(v, q.muoto) : q.tapa === 'veisto' ? muodosta(v, null, nak) : pinnanKohta(v, f, Object.assign({ risti }, q), o);
    pinta.neliot.push(...ruudut(v.d, v.k, q.ruutu, piste, v.peilattu)); if (v.h) pinta.hehku.push(...ruudut(v.d, v.h, q.ruutu, piste, v.peilattu, v.k));
  }
  const kpl = { mitat: { x: mitat.x, y: mitat.y }, kierto, laatikot: [], tahot: [], pinta, arkki: { w: x - 4, h: Math.max(...Object.values(alueet).map(a => a[3])) + 8 } };
  kpl.sama = pintojenSama(kpl, kuvat); return kpl;
}

// Syvyys siluettien leikkauksesta: pikselin säteen ensimmäinen kohta, joka on jokaisen kuvan siluetin sisällä. Oma kuva pysyy täsmälleen omana, eikä
//   pinta näy minkään muun kuvan ulkopuolella. Säteet, jotka eivät osu mihinkään, saavat lähimmän osuneen pikselin syvyyden.
function veistosta(v, nak) {
  const { k, n } = v, { w, h } = k, z = new Float32Array(w * h), on = new Uint8Array(w * h), jono = [], muut = nak.filter(o => o !== v).map(o => ({ k: o.k, c: n.c * o.n.c + n.s * o.n.s, s: n.c * o.n.s - n.s * o.n.c, cx: o.n.cx, cy: o.n.cy }));
  const pituus = 3 * (Math.max(...nak.map(o => o.k.h)) + Math.max(...nak.map(o => o.k.w))) / 32;   // säde ei voi olla kuvien sisällä tätä kauempana
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (k.data[(j * w + i) * 4 + 3] < PEITTAA) continue;
    const X = (k.l + i + 0.5) / 32, Y = (k.t + j + 0.5) / 32, S0 = 2 * Y + 1;   // S0 = säteen kohta lattiassa (korkeus 0)
    for (let e = Math.floor(pituus * 32); e >= 0; e--) {
      const S = S0 + e / 32, xy = (S + Y + 0.5) * 2 / 3, a = (xy + X) / 2 - 0.5 - n.cx, b = (xy - X) / 2 - 0.5 - n.cy, korkeus = S - xy; let sisalla = true;
      for (const o of muut) {
        const x = a * o.c - b * o.s + o.cx, y = a * o.s + b * o.c + o.cy, p = Math.floor((x - y) * 32 - o.k.l), q = Math.floor((x + y) * 16 - korkeus * 32 - o.k.t);
        if (p < 0 || q < 0 || p >= o.k.w || q >= o.k.h || o.k.data[(q * o.k.w + p) * 4 + 3] < PEITTAA) { sisalla = false; break; }
      }
      if (sisalla) { const m = j * w + i; z[m] = S; on[m] = 1; jono.push(m); break; }
    }
  }
  return { z, on, jono };
}
// Syvyys muodosta: pikselin lähin pinta; muodon ulkopuolella lähimmän osuneen pikselin syvyys.
function muodosta(v, muoto, nak) {   // muoto puuttuu = siluettien leikkaus
  const { k, n } = v, { w, h } = k; let z, on, jono;
  if (muoto) { const r = rasteri(neliot(muoto, v.g, true).neliot, k); z = Float32Array.from(r.z); on = Uint8Array.from(r.nro, x => (x >= 0 ? 1 : 0)); jono = []; for (let i = 0; i < w * h; i++) if (on[i]) jono.push(i); }
  else ({ z, on, jono } = veistosta(v, nak));
  for (let a = 0; a < jono.length; a++) { const i = jono[a], x = i % w; for (const m of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (m >= 0 && m < w * h && !on[m]) { on[m] = 1; z[m] = z[i]; jono.push(m); } }
  return (i, j) => {
    const m = Math.min(h - 1, j) * w + Math.min(w - 1, i), S = z[m], X = (k.l + i) / 32, xy = (S + (k.t + j) / 32 + 0.5) * 2 / 3, x = (xy + X) / 2 - 0.5 - n.cx, y = (xy - X) / 2 - 0.5 - n.cy;   // S = x + y + korkeus alkuruudun kulmasta
    return [x * n.c + y * n.s, -x * n.s + y * n.c, Math.max(0, S - xy)];
  };
}

// Sama mitta kuin muilla kappaleilla: huonoin suunta, varjokuvien leikkaus / yhdiste x (1 - väriero / 255).
function pintojenSama(kpl, kuvat) {
  const A = kpl.arkki, data = new Uint8ClampedArray(A.w * A.h * 4); let huonoin = 1;
  for (const [d, [l, t, , , x0, y0]] of Object.entries(kpl.pinta.alueet)) { const k = kuvat[d]; for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) data.set(k.data.subarray((y * k.w + x) * 4, (y * k.w + x) * 4 + 4), ((y + y0 + k.t - t) * A.w + x + x0 + k.l - l) * 4); }
  for (const d in kpl.kierto) huonoin = Math.min(huonoin, samuus(vertaa(kuvat[d], piirraPinnat(kpl, data, kpl.kierto[d], kuvat[d]))));
  return huonoin;
}
// Kuva hotellin kulmasta suunnasta g; pinta näkyy molemmin puolin.
function piirraPinnat(kpl, data, g, kehys) {
  const A = kpl.arkki, q = neliot(kpl, g).neliot, kaikki = [...q, ...q.map(n => { const [a, b, c, d] = n.kulmat, [u0, v0, u1, v1] = n.uv; return { kulmat: [b, a, d, c], uv: [u1, v0, u0, v1], n: n.n }; })];
  const kohta = (n, u, v) => (Math.min(A.h - 1, Math.floor(Math.min(n.uv[3] - 0.01, n.uv[1] + (n.uv[3] - n.uv[1]) * v))) * A.w + Math.floor(Math.min(Math.max(n.uv[0], n.uv[2]) - 0.01, Math.max(Math.min(n.uv[0], n.uv[2]), n.uv[0] + (n.uv[2] - n.uv[0]) * u)))) * 4;
  const r = rasteri(kaikki, kehys, (n, u, v) => data[kohta(n, u, v) + 3] < PEITTAA), ulos = new Uint8ClampedArray(kehys.w * kehys.h * 4);
  for (let i = 0; i < r.nro.length; i++) if (r.nro[i] >= 0) { const p = kohta(kaikki[r.nro[i]], r.U[i], r.V[i]); ulos.set(data.subarray(p, p + 4), i * 4); }
  return { w: kehys.w, h: kehys.h, l: kehys.l, t: kehys.t, data: ulos };
}

// Pintojen valinta mille tahansa lajille: laatikko- tai pyöreä muoto antaa syvyyden, jos se kelpasi; peilisymmetrinen varjokuva (kasvi, jakkara, valaisin) ristiin;
//   neljän kuvan esine saa syvyyden parhaasta laatikosta, vaikka laatikko ei itse kelpaisi (kuvat ovat silti hotellin omat);
//   muuten profiili suurimmalla oikaisulla, jolla vastaavuus on vielä kynnyksessä. Tulos ilman pintaa = kaluste jää pystykuvaksi.
const RUUTU = 4, OIKAISUJA = 20;   // kuvapikseliä verkon ruutua kohti; oikaisun askel on 1/20
const SAATO = { risti: { tapa: 'risti', paksuus: 0.3, suoristus: 0 }, profiili: { tapa: 'profiili', paksuus: 0.9, suoristus: 0 } };
function laskePinnat(q, muoto) {
  if (!Object.values(q.kuvat).some(k => { for (let i = 3; i < k.data.length; i += 4) if (k.data[i] >= PEITTAA) return true; return false; })) return null;   // pelkkä valo tai savu
  const alut = [pintojenKehys(q)]; if (alut[0].nak.length === 4) alut.push(pintojenKehys(q, 1));
  const ruutu = q.pinta && q.pinta.ruutu || RUUTU, kelpaa = k => k && k.sama >= q.kynnys;
  if (!muoto && alut[1]) { const m = laskeKappale({ kuvat: q.kuvat, mitat: q.mitat, kynnys: 0 }); if (m.arkki) muoto = m; }
  const tee = s => { const k = pinnat(alut[s.vaihto || 0], Object.assign({ ruutu, muoto }, s)); k.valinta = [s.tapa, s.paksuus || 0, s.suoristus || 0, s.vaihto || 0]; return k; };
  const profiiliksi = s => {
    let ala = 0, paras = tee(s); if (alut[1]) { const s1 = Object.assign({}, s, { vaihto: 1 }), k = tee(s1); if (k.sama > paras.sama) { paras = k; s = s1; } } if (!kelpaa(paras)) return paras;
    for (let yla = OIKAISUJA + 1; yla - ala > 1;) { const i = (ala + yla) >> 1, k = tee(Object.assign({}, s, { suoristus: i / OIKAISUJA })); if (kelpaa(k)) { ala = i; paras = k; } else yla = i; }
    return paras;
  };
  const w = q.pinta && q.pinta.valinta;
  if (w && (w[0] !== 'muoto' || muoto)) { const s = { tapa: w[0], paksuus: w[1], suoristus: w[2], vaihto: w[3] || 0 }, k = s.suoristus === null ? profiiliksi(s) : tee(s); if (kelpaa(k) || s.tapa === 'veisto') return k; }
  if (muoto) { const k = tee({ tapa: 'muoto' }); if (kelpaa(k)) return k; }
  if (Object.values(q.kuvat).every(k => vertaa(k, Object.assign(peilikuva(k), { l: k.l })).iou >= q.kynnys)) { const k = tee(SAATO.risti); if (kelpaa(k)) return k; }
  const k = profiiliksi(SAATO.profiili); if (kelpaa(k)) return k;
  const veisto = tee({ tapa: 'veisto' }); return veisto.sama > k.sama ? veisto : k;   // varamuoto: karkea, mutta pysyy paikallaan ja näyttää hotellin kulmasta hotellin kuvalta
}
// Taustasäikeen kutsu: ensin laatikot, pyöreä tai levy, sitten pinnat. q.hehku = lisäävät kerrokset, q.pinta = suoraan pinnoiksi (hylätty tai liikkuva laji).
function laske(q) {
  const vainPinta = q.pinta && !q.pinta.muodosta, r = vainPinta ? { sama: 0, laskettu: false } : laskeKappale(q);
  if (r.arkki && !q.hehku && !q.pinta) return r;
  const k = laskePinnat(q, r.arkki && !r.levy ? r : null); if (!k || !k.sama) return { sama: 0, laskettu: true, kierto: {}, valinta: ['ei'] };
  return Object.assign(k, { laskettu: true, laatikot: [], tahot: [] });
}

const api = { kappale, laskePinnat, piirraPinnat, rasteri, levyKappale, teeLevy, nakyma, samuus, kokoa, teeNakymat, arvioi, kierrot, laske, pakkaa, pura, tiedosto, neliot, pyoreaKappale, piirraVerkko, vastaako, piirra, vertaa, laatikot, tayttaa, TAHOT, tahonPiste, ASKEL };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
return api;
