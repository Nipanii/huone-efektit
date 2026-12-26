// @peili  (mobiilipeili nitro/mobiili-peili.html)
// Huone 1161 (Robon Catwalk): valkokankaalla suora "kameran kuva" muotinäytöksestä. Kuvassa ovat lavan malli ja kaikki huoneen pelaajat samoissa
// asuissa, asennoissa ja paikoissa, kolmesta kamerasta nähtynä. Vain katsojan ruudulla, ei paketteja palvelimelle.
// Tausta on valmis kuva tyhjästä huoneesta (kuvat/1161-tv-e<n>.webp), ja hahmot piirretään sen päälle kameran samalla kuvauksella (KAMERAT[n].pv).
// Kalusteet peittävät takanaan olevat hahmot: kuvat/1161-tv-e<n>-syvyys.webp kertoo, kuinka kaukana kamerasta kukin taustan piste on.
// Malli tulee pelin omasta huoneoliosta, joten näytöksen kävelijät (1161-naytos.js) ja lavalla olevat pelaajat toimivat samalla tavalla.
// Näytöksen asusta otetaan sen lava-aikana laaja kuva, lähikuvia, selkäkuva, yleisökuva ja lisäotos (otokset alempana). Laajassa kuvassa
// kamera vaihtuu mallin paikan mukaan: verholta tullessa 1, lavalla kävellessä 2, lavan päässä 3 (suoraan edestä). Tyhjä lava näkyy kamerasta 1.
// Kuva on oma elementtinsä kankaan päällä. Se piirretään uudelleen vain, kun jokin kuvassa muuttuu; kameran raahaus vain siirtää sitä.
// Toimii moottorissa: palauttaa siivousfunktion. Konsolissa: tv1161.pois() · tv1161.tila (kamera, malli, piirtokerrat)

const HUONE = 1161;
const KANGAS = 'cine_screen';
// Kankaan oma ruutu suunnassa 0, pikseleinä esineen paikasta (esineen kuvakerrokset i-n, 64 px:n ruutu). Yläreuna laskee 1:2.
const RUUTU = { x: -32, y: -170, w: 192, h: 138 };
const W = 480, H = 345;            // piirtokuvan koko: ruutu 2,5-kertaisena, jotta se on tarkka myös lähellä
const KUVAT = 'https://nipanii.github.io/huone-efektit/kuvat/1161-tv-e';   // uudet kuvat aina uudella nimellä: selain muistaa vanhan vielä julkaisun jälkeen
// pv = kameran projektio x näkymä (sarakkeittain, akselit x, korkeus, y), polttoväli kuvapisteinä, kierto = montako kahdeksasosaa mallia käännetään
//   verrattuna pelin omaan kulmaan, syvyys = syvyyskuvan sävyjen 0 ja 254 etäisyydet ruutuina (255 = tyhjää). Laskettu samassa ajossa kuin kuvat,
//   joten ne vaihdetaan aina yhdessä.
const KAMERAT = [
  { w: 640, h: 420, kierto: -2, fov: 52.9, syvyys: [-1.4132, 11.3909], pv: [0.9327554, 0.4739991, 0.6667764, 0.6666282, 0, 1.895013, -0.3335612, -0.3334871, 0.9327554, -0.4739991, -0.6667764, -0.6666282, -16.7896, -5.496521, 5.268305, 5.467113] },
  { w: 640, h: 420, kierto: 2, fov: 48.2, syvyys: [-3.5347, 15.1421], pv: [-1.037372, -0.7017741, -0.6337456, -0.6336048, 0, 2.00315, -0.4440468, -0.4439481, -1.037372, 0.7017741, 0.6337456, 0.6336048, 23.85955, -4.10713, 8.523023, 8.721107] },
  { w: 960, h: 420, kierto: -1, fov: 48.4, syvyys: [-18.4993, -0.9995], pv: [0.9734816, 0, 0, 0, 0, 2.031715, -0.4078511, -0.4077605, 0, -0.9073082, -0.9132919, -0.9130889, -10.7083, 9.157668, 21.68997, 21.88513] },
];
const KORKEUS = 110;               // seisovan hahmon korkeus kuvassaan, px
const PIKSELI = 1 / 39;            // hahmokuvan pikseli ruutuina, sama kuin taustojen piirrossa (1167-3d-nakyma.js SC)
const KAVELIJAT = [-19161161, -19161162, -19161163, -19161164];   // näytöksen mallien tunnukset (1161-naytos.js IDT)
const TYHJA = { x: 10.5, y: 5.5, z: 0.8 };   // mihin kamera 1 katsoo, kun lavalla ei ole ketään: verhon edusta
// Catwalk: verhon etupuoli, varsi ja poikki, samat ruudut kuin 1161.js:n seurantaspotilla. Verhon takaa ei näytetä mitään.
const CATWALK = [{ x: [6, 15], y: [5, 5] }, { x: [10, 11], y: [6, 13] }, { x: [7, 14], y: [14, 15] }];
const catwalkilla = L => { const x = Math.round(L.x), y = Math.round(L.y); return CATWALK.some(c => x >= c.x[0] && x <= c.x[1] && y >= c.y[0] && y <= c.y[1]); };
const kameraKohdalle = y => (y < 9 ? 0 : y < 13.5 ? 1 : 2);

if (window.tv1161) window.tv1161.pois();   // uudelleenlataus korvaa vanhan
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) { console.warn('tv1161: toimii vain huoneessa ' + HUONE + ' (nyt ' + huone + ')'); return () => {}; }

let paalla = true, raf = 0;
const tila = { kamera: 0, malli: null, nimi: '', mallit: [], piirrot: 0, osia: 0, luettu: 0, muistista: 0, virhe: null };   // luettu = hahmon kuvia näytönohjaimelta, muistista = sama kuva löytyi jo

// ---- ruutu: huoneen valojen (z 1) päällä, puhekuplien (z 20) alla ----
const kerros = document.createElement('div');
kerros.id = 'tv1161';
kerros.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;z-index:2;display:none';
const kuva = document.createElement('canvas');
kuva.width = W; kuva.height = H;
kuva.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0';
kerros.append(kuva);
document.body.append(kerros);
const cx = kuva.getContext('2d', { alpha: false });   // peittävä: kankaan läpikuultava ruutu ei näy läpi

for (const [i, k] of KAMERAT.entries()) {
  k.poltto = k.h / 2 / Math.tan(k.fov * Math.PI / 360);
  // Vaakasuunta poispäin kamerasta (nx, ny) ja kuvauksen osat sitä pitkin: hahmot ja kalustekuvat ovat pystyssä kohtisuoraan tätä vastaan,
  // joten koko kuvalla on yksi etäisyys.
  const m = k.pv; k.n = Math.hypot(m[3], m[11]); k.nx = m[3] / k.n; k.ny = m[11] / k.n; k.p = m[1] * k.nx + m[9] * k.ny;
  const hae = (nimi, valmis) => { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { if (paalla) { valmis(im); viimeksi = null; } }; im.src = KUVAT + (i + 1) + nimi + '.webp'; return im; };
  const pisteet = im => { const c = document.createElement('canvas'); c.width = k.w; c.height = k.h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0); return new Uint32Array(g.getImageData(0, 0, k.w, k.h).data.buffer); };
  k.tausta = hae('', im => { k.vari = pisteet(im); });
  k.etaisyydet = hae('-syvyys', im => { k.savy = Uint8Array.from(pisteet(im), v => v & 255); paikanna(k); k.etaisyydet = null; });   // kuvaa ei tarvita enää
  // Työtila pisteiden laskuun: sisältö viedään heti kankaalle, joten samankokoiset kamerat käyttävät samaa.
  k.pala = (KAMERAT.slice(0, i).find(q => q.w === k.w && q.h === k.h) || { pala: new ImageData(k.w, k.h) }).pala; k.palaVari = new Uint32Array(k.pala.data.buffer);
}
let viimeksi = null;               // viimeksi piirretyn kuvan avain; null = piirrä uudelleen
let viimeAlat = [];                // tuulettimien paikat avaimessa ja kuvassa

const kuvaan = (k, x, y, z) => { const m = k.pv, a = x + 0.5, b = y + 0.5, w = m[3] * a + m[7] * z + m[11] * b + m[15];
  return { x: ((m[0] * a + m[4] * z + m[8] * b + m[12]) / w + 1) / 2 * k.w, y: (1 - (m[1] * a + m[5] * z + m[9] * b + m[13]) / w) / 2 * k.h, w, koko: k.poltto / w * PIKSELI, etaisyys: k.nx * a + k.ny * b }; };
// Istuva on puoli ruutua katseensa suunnassa tuolin keskeltä (jalat istuimen edessä) ja 0,1 irti tuolin kuvasta, vain kameran suunnassa:
// selkänoja peittää takaa, edestä istuja on tuolin päällä. Sama sääntö kuin 3D-näkymässä (1167-3d-nakyma.js istujanSiirto).
const RAKO = 0.1, ILMA = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
const paikka = (k, o, L, istuu) => { if (!istuu) return kuvaan(k, L.x, L.y, L.z);
  const [a, b] = ILMA[(Math.round(o.getDirection().x / 45) % 8 + 8) % 8], s = (a * k.nx + b * k.ny) / Math.hypot(a, b) * 0.5 - RAKO;
  return kuvaan(k, L.x + k.nx * s, L.y + k.ny * s, L.z); };
// Kuvarivin j raja syvyyskuvan sävynä: tätä pienempi sävy on hahmon edessä ja sen jalkojen tason yläpuolella.
const peitonRaja = (k, etaisyys, jalat, j) => { const q = k.pv, z = jalat + RAKO, [s0, s1] = k.syvyys, Y = 1 - (j + 0.5) / k.h * 2, taso = (Y * (q[7] * z + q[15]) - q[5] * z - q[13]) / (k.p - Y * k.n);   // missä rivi kohtaa jalkojen tason
  return (Math.min(etaisyys - RAKO / 2, k.n * taso + q[7] * z + q[15] > 0 ? taso : Infinity) - s0) / (s1 - s0) * 254; };
// Hahmon eteen jäävät taustan pisteet omaksi kuvakseen (null = mitään ei ole edessä). Piste on edessä, kun se on lähempänä kuin hahmo ja jalkojen
// tasoa ylempänä: lattia ja lava hahmon edessä eivät peitä jalkoja. Lasketaan uudestaan vain, kun hahmo tai kamera on siirtynyt.
const peitto = (m, k, x, y, w, h, etaisyys, jalat) => {
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(k.w, x + w), y1 = Math.min(k.h, y + h);
  if (!k.savy || !k.vari || x1 <= x0 || y1 <= y0) return null;
  const v = m.peitto;
  if (v && v.k === k && v.x === x && v.y === y && v.w === w && v.h === h && v.etaisyys === etaisyys && v.jalat === jalat) return v.kuva;
  const { savy, vari, palaVari: ulos } = k; let osui = false;
  for (let j = y0; j < y1; j++) {
    const raja = peitonRaja(k, etaisyys, jalat, j);
    for (let i = j * k.w + x0, loppu = j * k.w + x1; i < loppu; i++) if (savy[i] < raja) { ulos[i] = vari[i]; osui = true; } else ulos[i] = 0;
  }
  let kuva = null;
  if (osui) {
    if (!m.peite) m.peite = document.createElement('canvas');
    if (m.peite.width < x1 - x0 || m.peite.height < y1 - y0) { m.peite.width = Math.max(m.peite.width, x1 - x0); m.peite.height = Math.max(m.peite.height, y1 - y0); }
    m.peite.getContext('2d').putImageData(k.pala, -x0, -y0, x0, y0, x1 - x0, y1 - y0);
    kuva = { c: m.peite, x: x0, y: y0, w: x1 - x0, h: y1 - y0, nro: ++laskuri };
  }
  m.peitto = { k, x, y, w, h, etaisyys, jalat, kuva };
  return kuva;
};

// ---- valot ----
// Sama valaistus kuin huoneessa (kp 25.12.2026 09:10 "muista tv:seen kans ne valo-efektit"). Arvot, lamput, säteet ja kohdevalon tila luetaan huoneen
// valoskriptistä (1161.js, window.valot1161) joka kuvassa, joten TV seuraa sen säätöjä. Taustakuva on otettu ilman valoja. Syvyyskuvasta tiedetään jokaisen
// pisteen paikka huoneessa, joten lamppujen valo ja salin pimeys lasketaan siihen oikeasta kohdasta. Kun valoskripti ei ole päällä, kuva on kuten ennen.
const huoneenValot = () => { const v = window.valot1161; return v && v.muodot && v.paalla() && v.valmis !== false ? v : null; };
const korkealla = z => z * 32 * PIKSELI;   // esineen kuvan korkeus taustassa: pelin yksikkö on 32 kuvapikseliä
const kangas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// Kameran kuvapisteiden paikat, kun syvyyskuva on ladattu: ruutu = kohta valokartassa, z = korkeus 1/32-osina, lavalla = lavan pinta (verhon edessä liukuen).
const KARTTA = { x: -4, y: -4, w: 30, h: 34, T: 4 }, KW = KARTTA.w * KARTTA.T, KH = KARTTA.h * KARTTA.T;   // T = pistettä ruutua kohti
const kartalla = (x, y) => Math.max(0, Math.min(KH - 1, Math.floor((y - KARTTA.y) * KARTTA.T))) * KW + Math.max(0, Math.min(KW - 1, Math.floor((x - KARTTA.x) * KARTTA.T)));
const paikanna = k => { const { w, h, pv: m, savy, n, nx, ny, p } = k, [s0, s1] = k.syvyys, ruutu = k.ruutu = new Uint16Array(w * h), zz = k.z = new Uint8Array(w * h), lavalla = k.lavalla = new Uint8Array(w * h);
  k.lavaKuva = kangas(w, h); const g = k.lavaKuva.getContext('2d'), kuva = g.createImageData(w, h), sx = m[0] * nx + m[8] * ny, tx = m[8] * nx - m[0] * ny;
  for (let j = 0, i = 0; j < h; j++) { const Y = 1 - (j + 0.5) / h * 2; for (let x = 0; x < w; x++, i++) { if (savy[i] === 255) { ruutu[i] = 65535; continue; }
    const d = s0 + savy[i] / 254 * (s1 - s0), z = (p * d + m[13] - Y * (n * d + m[15])) / (Y * m[7] - m[5]), t = (((x + 0.5) / w * 2 - 1) * (n * d + m[7] * z + m[15]) - m[4] * z - m[12] - d * sx) / tx, a = d * nx - t * ny - 0.5, b = d * ny + t * nx - 0.5;
    ruutu[i] = kartalla(a, b); zz[i] = Math.max(0, Math.min(255, z * 32));
    if (Math.abs(z - 0.8) < 0.1) { const c = CATWALK.findIndex(c => a >= c.x[0] - 0.5 && a <= c.x[1] + 0.5 && b >= c.y[0] - 0.5 && b <= c.y[1] + 0.5); if (c >= 0) { lavalla[i] = c ? 255 : 255 * Math.max(0, Math.min(1, b - CATWALK[0].y[0] + 0.5)); kuva.data[i * 4 + 3] = 255; } } } }
  g.putImageData(kuva, 0, 0); };

// Valokartta ylhäältä katsottuna: samat säteet, liukumat ja sumennus kuin huoneen verholla. Lasketaan, kun valoskripti on laskenut omansa uudelleen.
const KARTAN_VIIVE = 500;           // ms valoskriptin viimeisestä laskusta, sama väli kuin sen omalla korkeuskartalla: lamppua kääntäessä TV ei laske valoja joka askeleella
let kartanLahde = null, kartanPiirto = -1, uusiPiirto = -1, uudenAika = 0, karttaNro = 0, kirkkaus = null, savy = null;
const paivitaKartta = v => { if (kartanLahde === v && kartanPiirto === v.piirrot) return; const nyt = performance.now();
  if (kartanLahde === v) { if (uusiPiirto !== v.piirrot) { uusiPiirto = v.piirrot; uudenAika = nyt; } if (nyt - uudenAika < KARTAN_VIIVE) return; } else if (!v.lahteet.length) return;
  kartanLahde = v; kartanPiirto = v.piirrot;
  const { LIUKUMA, liuku, sateile } = v.muodot, T = KARTTA.T;
  const kerros = (sumu, piirra) => { const a = kangas(KW, KH), b = kangas(KW, KH), g = a.getContext('2d', { willReadFrequently: true }), q = b.getContext('2d', { willReadFrequently: true }); g.setTransform(T, 0, 0, T, -KARTTA.x * T, -KARTTA.y * T); g.globalCompositeOperation = 'lighter';
    piirra((l, a0, a1, n, r, voima, kalusteet, vari) => { const taysi = a1 - a0 >= Math.PI * 2 - 1e-6; g.beginPath(); if (!taysi) g.moveTo(l.x, l.y); for (const o of sateile(l, a0, a1, n, r, kalusteet && !l.v.ylhaalta)) g.lineTo(o.x, o.y); g.closePath();
      g.fillStyle = liuku(g.createRadialGradient(l.x, l.y, 0, l.x, l.y, r), LIUKUMA, vari, voima); g.fill(); });
    q.filter = 'blur(' + (sumu / 32 * T).toFixed(2) + 'px)'; q.drawImage(a, 0, 0); return q.getImageData(0, 0, KW, KH).data; };
  const valo = kerros(v.pehmeys, valaise => { for (const l of v.lahteet) { const o = l.v, th = (l.suunta || 0) * Math.PI / 180, kesk = Math.atan2(-Math.cos(th), Math.sin(th)), k = o.kulma * Math.PI / 180;
    if (o.ymparys > 0) valaise(l, 0, Math.PI * 2, v.sateet, o.ymparys, 1, true, '255,255,255');
    if (o.keila > 0) valaise(l, kesk - k, kesk + k, Math.round(v.sateet / 4), o.keila, v.keilaVoima, true, '255,255,255');
    if (o.ymparys > 0 && v.heijastus > 0) valaise(l, 0, Math.PI * 2, v.sateet, o.ymparys * v.heijastusSade, v.heijastus, false, '255,255,255'); } });
  const vari = kerros(v.savyPehmeys, valaise => { for (const l of v.lahteet) for (const o of l.v.savyt || []) valaise(l, 0, Math.PI * 2, v.sateet, o.sade, o.voima, true, o.vari); });
  if (kirkkaus && valo.every((q, i) => i % 4 < 3 || q === kirkkaus[i >> 2]) && vari.every((q, i) => q === savy[i])) return;   // sama valo: esimerkiksi zoomaus
  kirkkaus = Uint8Array.from({ length: KW * KH }, (_, i) => valo[i * 4 + 3]); savy = vari; karttaNro++; };
const korkeudet = v => Uint8Array.from({ length: 256 }, (_, i) => { const d = Math.max(0, i / 32 - v.kupoli) / (v.pehmeys / 32); return 255 * Math.exp(-d * d / 2); });   // kuinka ylös lattian lampun valo yltää

// Kameran osuus: valo = lamppujen valo pisteessä (palava lamppu itse ei tummu), hehku = värillinen valo, tuubien kajo ja kattolamppujen keilat.
const valmistele = (k, v) => { const { w, h, ruutu, z, savy: syvyys } = k, [s0, s1] = k.syvyys, n = w * h, ylos = korkeudet(v), valo = k.valo = new Uint8Array(n), hehku = kangas(w, h), g = hehku.getContext('2d', { willReadFrequently: true }), kuva = g.createImageData(w, h), d = kuva.data;
  for (let i = 0; i < n; i++) { const r = ruutu[i]; if (r === 65535) continue; const y = ylos[z[i]]; valo[i] = kirkkaus[r] * y / 255; const a = savy[r * 4 + 3]; if (a) { d[i * 4] = savy[r * 4]; d[i * 4 + 1] = savy[r * 4 + 1]; d[i * 4 + 2] = savy[r * 4 + 2]; d[i * 4 + 3] = a * y / 255; } }
  g.putImageData(kuva, 0, 0);
  const { LIUKUMA, liuku } = v.muodot, savyna = e => (e - s0) / (s1 - s0) * 254;
  for (const l of v.lahteet) { const S = l.v.sytty, c = kuvaan(k, l.x, l.y, l.z + korkealla(S ? S.z : 0)); if (c.w <= 0) continue; const m = c.koko, e = savyna(c.etaisyys), rajaa = (x0, y0, x1, y1) => { const x = Math.max(0, Math.floor(x0)), y = Math.max(0, Math.floor(y0)); return { x, y, w: Math.min(w, Math.ceil(x1)) - x, h: Math.min(h, Math.ceil(y1)) - y }; };
    const o = S ? rajaa(c.x - S.w / 2 * m, c.y - S.h / 2 * m, c.x + S.w / 2 * m, c.y + S.h / 2 * m) : rajaa(c.x - 45 * m, c.y - 200 * m, c.x + 45 * m, c.y - 2 * m); let nakyy = 0; if (o.w <= 0 || o.h <= 0) continue;   // muu lamppu: jalustan leveydeltä ylös asti, syvyys rajaa lampun
    for (let j = o.y; j < o.y + o.h; j++) for (let i = j * w + o.x, loppu = i + o.w; i < loppu; i++) if (Math.abs(syvyys[i] - e) < 1.6) { valo[i] = 255; nakyy++; }
    const K = l.v.keilaAlas; if (!l.v.halo && !K || nakyy < 0.2 * o.w * o.h) continue;   // kameran vieressä oleva tuubi ei ole kuvassa, joten sen kajokaan ei
    const b = kuvaan(k, l.x, l.y, l.z), a = K && kuvaan(k, l.x, l.y, l.z + korkealla(K.z)), A = K ? K.alas * b.koko : 0, r = K ? rajaa(b.x - 1.5 * A, a.y - A / 2, b.x + 1.5 * A, b.y + A) : l.v.halo.map(q => rajaa(c.x + (q.dx - q.w / 2) * m, c.y - q.h / 2 * m, c.x + (q.dx + q.w / 2) * m, c.y + q.h / 2 * m)).reduce((p, q) => { const x = Math.min(p.x, q.x), y = Math.min(p.y, q.y); return { x, y, w: Math.max(p.x + p.w, q.x + q.w) - x, h: Math.max(p.y + p.h, q.y + q.h) - y }; });
    if (r.w <= 0 || r.h <= 0 || b.w <= 0) continue; const oma = kangas(r.w, r.h), u = oma.getContext('2d', { willReadFrequently: true }); u.translate(-r.x, -r.y);
    for (const q of l.v.halo || []) { u.save(); u.translate(c.x + q.dx * m, c.y); u.scale(q.w / 2 * m, q.h / 2 * m); u.fillStyle = liuku(u.createRadialGradient(0, 0, 0, 0, 0, 1), LIUKUMA, q.vari, q.voima); u.fillRect(-1, -1, 2, 2); u.restore(); }
    if (l.v.halo) u.clearRect(c.x - (S.w / 2 - 2) * m, c.y - S.h / 2 * m, (S.w - 4) * m, S.h * m);   // tuubin oma kuvio pysyy terävänä
    if (K) { u.beginPath(); u.moveTo(a.x - K.ylos * a.koko, a.y); u.lineTo(a.x + K.ylos * a.koko, a.y); u.lineTo(b.x + A, b.y); u.ellipse(b.x, b.y, A, A / 3, 0, 0, Math.PI); u.closePath();
      u.filter = 'blur(' + (10 * b.koko).toFixed(2) + 'px)'; u.fillStyle = liuku(u.createLinearGradient(0, a.y, 0, b.y + A / 3), [[0, 1], [0.5, 0.5], [1, 0.12]], K.vari, K.voima); u.fill(); }
    const q = u.getImageData(0, 0, r.w, r.h); for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) if (syvyys[(r.y + j) * w + r.x + i] < e - 3) q.data[(j * r.w + i) * 4 + 3] = 0; u.putImageData(q, 0, 0); g.drawImage(oma, r.x, r.y); }   // lampun edessä olevat esineet eivät hehku
  k.hehku = g.getImageData(0, 0, w, h).data; };

// Salin pimeys, kuten huoneen verho: kerroin lampun valosta (0-255). Lavan tila liukuu hitaasti, joten se on portaina, joiden ero ei näy (alle prosentin).
const PORTAITA = 32, lavanTila = v => v.muodot.pehmea(Math.round((v.lava || 0) * PORTAITA) / PORTAITA);
const pimeys = v => { const h = lavanTila(v), musta = (v.lavaTyhja + (1 - v.lavaTyhja) * h) * v.tummuus, himmeys = 1 - v.lavaHimmennys * h; return q => (1 - musta * (1 - q / 255)) * himmeys; };
const valaistus = k => { const v = huoneenValot(); if (!v || !k.ruutu || !k.vari) { if (k.valaistu) { k.valaistu = null; k.valoAvain = null; k.valoNro = ++laskuri; } return null; }
  paivitaKartta(v); if (!kirkkaus) return null; const avain = [karttaNro, lavanTila(v), v.tummuus, v.lavaTyhja, v.lavaHimmennys, v.lavaVarjo, v.kupoli, v.pehmeys].join(); if (k.valoAvain === avain) return v;
  if (k.karttaNro !== karttaNro || k.korkeusAvain !== v.kupoli + '/' + v.pehmeys) { valmistele(k, v); k.karttaNro = karttaNro; k.korkeusAvain = v.kupoli + '/' + v.pehmeys; }
  const { w, h, vari, valo, hehku, lavalla } = k, n = w * h, f = pimeys(v), kerroin = Float32Array.from({ length: 256 }, (_, q) => f(q)), varjo = v.lavaVarjo * lavanTila(v) / 255;
  if (!k.valoKangas) k.valoKangas = kangas(w, h); const ulos = k.palaVari;
  for (let i = 0; i < n; i++) { const c = vari[i], o = 1 - varjo * lavalla[i], a = hehku[i * 4 + 3] / 255 * o, m = kerroin[valo[i]] * o * (1 - a);
    ulos[i] = 0xff000000 | (c >> 16 & 255) * m + hehku[i * 4 + 2] * a << 16 | (c >> 8 & 255) * m + hehku[i * 4 + 1] * a << 8 | (c & 255) * m + hehku[i * 4] * a; }
  k.valoKangas.getContext('2d').putImageData(k.pala, 0, 0); k.valaistu = k.valoKangas; k.valoAvain = avain; k.valoNro = ++laskuri;
  return v; };

// Hahmo saa oman paikkansa valon. Kohdevalossa pimeys poistuu ja asu näkyy omissa väreissään. Läpikuultava osa pysyy läpikuultavana, koska hahmo piirretään
// valaistun taustan päälle ja sävy tulee vain hahmon omiin pisteisiin.
// oma = olio, jonka valaistu kuva pidetään: hahmolla yksi kangas, johon nykyinen kuva valaistaan (25.12.2026: kopio jokaisesta kuvasta vei yhtä paljon muistia kuin
// kuvat itse), tuulettimella yksi jokaista ruutua kohti, koska ruudut toistuvat ja valo pysyy samana.
let hahmonValo = 0;
const valaistuHahmo = (oma, c, v, L, spotti) => { const i = kartalla(L.x, L.y), auki = 1 - (spotti ? v.spottiVoima * spotti.a : 0), musta = Math.round((1 - pimeys(v)(kirkkaus[i])) * auki * 32), a = Math.round(savy[i * 4 + 3] / 255 * auki * 32); hahmonValo = musta * 33 + a; if (!hahmonValo) return c;
  let q = oma.valaistu; if (q && q.lahde === c && q.avain === hahmonValo + '/' + i) return q.kuva; if (!q || q.kuva.width !== c.width || q.kuva.height !== c.height) q = oma.valaistu = { kuva: kangas(c.width, c.height) }; q.lahde = c;
  const g = q.kuva.getContext('2d'); g.globalCompositeOperation = 'copy'; g.drawImage(c, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(0,0,0,' + musta / 32 + ')'; g.fillRect(0, 0, c.width, c.height);
  if (a) { g.fillStyle = `rgba(${savy[i * 4]},${savy[i * 4 + 1]},${savy[i * 4 + 2]},${a / 32})`; g.fillRect(0, 0, c.width, c.height); }
  q.avain = hahmonValo + '/' + i; return q.kuva; };

// Kohdevalot: lavalla olevat hahmot, joille huoneen valoskriptin spotti palaa (a = voima 0-1). Kiekko, hohto ja kiilto piirretään kerran kuviksi, keilan kuva tulee valoskriptiltä,
// ja joka ruudulla niitä vain siirretään ja sekoitetaan: mitään ei lasketa pisteittäin eikä lueta takaisin näytönohjaimelta.
const spotit = (v, hahmot) => hahmot.flatMap(q => { const s = v.muodot.spotit.get(q.id), a = s ? v.muodot.pehmea(s.a) : 0; return a > 0 ? [{ id: q.id, L: q.L, a }] : []; });
// Työarkki: kuvan kaikki kiekot ja leikatut hahmot tehdään ensin omiin kohtiinsa samalle kankaalle, ja vasta sitten ne piirretään TV:hen. Kangasta ei siis muuteta
// sen jälkeen, kun se on piirretty: silloin selain kopioisi sen joka kerta (25.12.2026: noin 4 ms joka hahmosta). Oma kangas jokaiselle maksoi näytönohjaimelle erikseen.
const ARKKI = 1024, arkki = kangas(ARKKI, H), ax = arkki.getContext('2d'); let tyot = [];   // tyot = { w, h, tee } tälle kuvalle, x ja y = kohta arkilla
const arkille = (w, h, tee) => { const t = { w, h, tee, x: 0, y: 0 }; tyot.push(t); return t; };
const teeArkki = () => { if (!tyot.length) return; let x = 0, y = 0, rivi = 0; for (const t of tyot) { if (x + t.w > ARKKI) { x = 0; y += rivi + 1; rivi = 0; } t.x = x; t.y = y; x += t.w + 1; rivi = Math.max(rivi, t.h); }
  if (arkki.height < y + rivi) arkki.height = y + rivi; ax.setTransform(1, 0, 0, 1, 0, 0); ax.clearRect(0, 0, ARKKI, y + rivi);
  for (const t of tyot) { ax.save(); try { ax.setTransform(1, 0, 0, 1, t.x, t.y); ax.beginPath(); ax.rect(0, 0, t.w, t.h); ax.clip(); t.tee(t); } finally { ax.restore(); } } tyot = []; };
const arkilta = (t, x, y) => cx.drawImage(arkki, t.x, t.y, t.w, t.h, x, y, t.w, t.h);
let valokuvat = null;
const haeValokuvat = v => { const M = v.muodot, avain = [v.spottiVari, v.spottiHohto, v.spottiHohde, v.spottiKiilto].join('/'); if (valokuvat && valokuvat.M === M && valokuvat.avain === avain) return valokuvat;
  const ympyra = (...kerrokset) => { const c = kangas(256, 256), g = c.getContext('2d'); for (const [sade, muoto, vari, voima] of kerrokset) { g.fillStyle = M.liuku(g.createRadialGradient(128, 128, 0, 128, 128, 128 * sade), muoto, vari, voima); g.fillRect(0, 0, 256, 256); } return c; };
  return (valokuvat = { M, avain, aukko: ympyra([1, M.AUKKO, '0,0,0', 1]), kiekko: ympyra([1, M.HOHTO, v.spottiVari, v.spottiHohto], [1 / M.HOHDON_SADE, M.KIEKKO, v.spottiVari, v.spottiHohde]), kiilto: ympyra([1, M.HOHTO, '255,255,255', v.spottiKiilto]) }); };
// Kiekko lavan pintaan: lavan varjo ja salin pimeys aukeavat, päälle hohto, kiekko ja kiilto. Lavan pinta leikkaa valon, joten se ei valu reunan yli eikä esineiden päälle.
// Palauttaa piirron, joka ajetaan arkin valmistuttua.
const piirraKiekko = (k, v, { L, a }, vasen, yla, s, osuu) => { const M = v.muodot, q = haeValokuvat(v), r = v.spottiSade, p = (x, y) => { const c = kuvaan(k, L.x + x, L.y + y, M.LAVAN_PINTA); return { x: (c.x - vasen) * s, y: (c.y - yla) * s, w: c.w }; }, D = p(0, 0), X0 = p(-0.5, 0), X1 = p(0.5, 0), Y0 = p(0, -0.5), Y1 = p(0, 0.5);
  if (D.w <= 0.5 || X0.w <= 0 || X1.w <= 0 || Y0.w <= 0 || Y1.w <= 0) return null;
  const ax0 = X1.x - X0.x, ay0 = X1.y - X0.y, bx0 = Y1.x - Y0.x, by0 = Y1.y - Y0.y, R = r * M.HOHDON_SADE, lx = Math.hypot(ax0, bx0), ly = Math.hypot(ay0, by0), x = Math.max(0, Math.floor(D.x - lx * R)), y = Math.max(0, Math.floor(D.y - ly * R)), w = Math.min(W, Math.ceil(D.x + lx * R)) - x, h = Math.min(H, Math.ceil(D.y + ly * R)) - y; if (w <= 0 || h <= 0 || !osuu({ x, y, w, h })) return null;
  const t = arkille(w, h, t => { const ox = t.x - x, oy = t.y - y;
  const pinnalla = (kuva, sade) => { ax.setTransform(ax0, ay0, bx0, by0, D.x + ox, D.y + oy); ax.globalAlpha = a; ax.drawImage(kuva, -sade, -sade, sade * 2, sade * 2); }, samaan = kuva => { ax.setTransform(1, 0, 0, 1, ox, oy); ax.globalAlpha = 1; ax.drawImage(kuva, vasen + x / s, yla + y / s, w / s, h / s, x, y, w, h); };
  pinnalla(q.aukko, r * 1.5); ax.globalCompositeOperation = 'source-in'; samaan(k.tausta);
  ax.globalCompositeOperation = 'source-over'; pinnalla(q.kiekko, R); const kw = lx * r * M.KIILTO.leveys, kh = ly * r * M.KIILTO.korkeus; ax.setTransform(1, 0, 0, 1, ox, oy); ax.drawImage(q.kiilto, D.x - kw, D.y + ly * r * M.KIILTO.alas - kh, kw * 2, kh * 2);
  ax.globalCompositeOperation = 'destination-in'; samaan(k.lavaKuva); }); return () => arkilta(t, x, y); };

// Valokeilat linssistä malliin neljäsosan tarkkuudella (ne ovat pehmeitä). Kaukaisin ensin, ja jokaisen jälkeen pois sitä lähempänä olevien esineiden kohta, joten
// keila kulkee esineiden takana. Lavan edessä olevien heittimien keilat (etu) osuvat mallin rintaan ja ovat kapeampia, eivätkä ne näy tuomarien ja pöydän päällä, kuten ei huoneessakaan. Esineiden maskit tehdään syvyyskuvasta kerran etäisyyttä kohti. Hahmot piirretään keilojen päälle, joten asujen värit eivät muutu.
const RUUTU_K = 4, keilat = kangas(Math.max(...KAMERAT.map(k => k.w)) / RUUTU_K, Math.max(...KAMERAT.map(k => k.h)) / RUUTU_K), lx = keilat.getContext('2d');
// Maskeja on 8 sävyn välein. Kun malli kävelee, väliin jäävät esineet peittävät keilan osittain (osa 0-1), joten keila ei hyppää esineen päälle eikä pois siitä.
const rajalla = (k, e) => { const [s0, s1] = k.syvyys, r = (e - s0) / (s1 - s0) * 254 / 8, i = Math.floor(r); return { r, osa: r - i, varma: lahemmat(k, i * 8), osin: lahemmat(k, i * 8 + 8) }; };
const lahemmat = (k, raja) => { k.maskit ||= new Map(); let c = k.maskit.get(raja); if (c) return c;
  const nw = k.w / RUUTU_K, nh = k.h / RUUTU_K; c = kangas(nw, nh); const g = c.getContext('2d'), d = g.createImageData(nw, nh); for (let j = 0, i = 3; j < nh; j++) for (let x = 0; x < nw; x++, i += 4) if (k.savy[(j * RUUTU_K + 2) * k.w + x * RUUTU_K + 2] < raja) d.data[i] = 255;
  g.putImageData(d, 0, 0); k.maskit.set(raja, c); return c; };
let keiloja = false;   // keilat-kankaalla on viimeksi piirretyn kuvan keilat
const piirraKeilat = (k, v, palavat, vasen, yla, s, valmiina) => { const kuvaan2 = () => { cx.imageSmoothingEnabled = true; cx.drawImage(keilat, vasen / RUUTU_K, yla / RUUTU_K, W / s / RUUTU_K, H / s / RUUTU_K, 0, 0, W, H); }; if (valmiina) { if (keiloja) kuvaan2(); return; }
  keiloja = false; if (!(v.spottiKiila > 0)) return; const M = v.muodot, E = M.ETUKIILA, loppu = M.KIILAN_LOPPU, joukko = [];
  for (const p of palavat) { const L = { x: p.L.x, y: p.L.y, z: M.LAVAN_PINTA }, D0 = kuvaan(k, L.x, L.y, L.z), De = kuvaan(k, L.x, L.y, L.z + korkealla(E.korkeus)); if (D0.w <= 0.3 || De.w <= 0.3) continue; const r = v.spottiSade, sivu = kuvaan(k, L.x - k.ny * r, L.y + k.nx * r, L.z), taka = kuvaan(k, L.x + k.nx * r, L.y + k.ny * r, L.z), sx = Math.abs(sivu.x - D0.x), sy = Math.abs(taka.y - D0.y);
    for (const q of M.heittimet(L)) { const D = q.etu ? De : D0, dz = q.etu ? L.z + korkealla(E.korkeus) : L.z, rx = q.etu ? sx * E.leveys : sx, ry = q.etu ? sx * E.leveys : sy, voima = Math.min(1, (q.etu ? v.spottiEtu : v.spottiKiila) * q.paino * p.a); if (voima < 0.004) continue; const z = q.z - M.LINSSI.z + korkealla(M.LINSSI.z); let A = kuvaan(k, q.x, q.y, z), alku = 0;
      if (A.w < 0.5) { if (q.etu) continue; alku = (0.5 - A.w) / (D.w - A.w); A = kuvaan(k, q.x + (L.x - q.x) * alku, q.y + (L.y - q.y) * alku, z + (dz - z) * alku); }   // linssi on kameran takana: keila alkaa kuvan edestä, etukeila jää pois, koska kameran takaa tuleva valo ei näy keilana vaan utuna
      const e = q.etu ? D.etaisyys : Math.min(A.etaisyys, D.etaisyys), dx = D.x - A.x, dy = D.y - A.y, matka = Math.hypot(dx, dy); if (matka < 1) continue; const ux = dx / matka, uy = dy / matka;
      joukko.push({ kuva: M.haeKiila(!!q.etu), voima, ux, uy, pituus: matka / (1 - alku), leveys: Math.hypot(rx * uy, ry * ux), D, maski: rajalla(k, e - 0.4), e }); } }
  if (!joukko.length) return; keiloja = true; joukko.sort((a, b) => b.e - a.e); lx.setTransform(1, 0, 0, 1, 0, 0); lx.clearRect(0, 0, keilat.width, keilat.height);
  joukko.forEach(({ kuva, voima, ux, uy, pituus, leveys, D, maski }, i) => { const u = 1 / RUUTU_K; lx.setTransform(ux * pituus * u, uy * pituus * u, -uy * leveys * u, ux * leveys * u, (D.x - ux * pituus) * u, (D.y - uy * pituus) * u); lx.globalAlpha = voima; lx.drawImage(kuva, 0, -loppu, loppu, loppu * 2);
    if (i + 1 < joukko.length && joukko[i + 1].maski.r === maski.r) return; lx.setTransform(1, 0, 0, 1, 0, 0); lx.globalAlpha = 1; lx.globalCompositeOperation = 'destination-out'; lx.drawImage(maski.varma, 0, 0); lx.globalAlpha = maski.osa; lx.drawImage(maski.osin, 0, 0); lx.globalCompositeOperation = 'source-over'; });
  kuvaan2(); };

// ---- mallit ----
// Jokaisella kuvassa olevalla on oma avatar-olio samalla asulla. Siihen kopioidaan huoneolion toiminnot ja animaation vaihe, ja vain suunta on
// kameran mukainen. Valmiit kuvat pidetään muistissa niin kauan kuin hahmo on huoneessa (askel on neljä kuvaa suuntaa kohden).
const mallit = new Map();          // huoneolion tunnus -> { nro, asu, avatar, toiminnot, kuvat: Map, kuva }
let laskuri = 0, piirtaja = null;
const renderoija = () => {         // pelin PIXI-renderöijä lattiapinnan tekstuurin kuuntelijasta
  if (piirtaja) return piirtaja;
  const s = e.getRoomInstanceRenderingCanvas(HUONE, 1)._display.children.find(q => /^plane\.floor@/.test(q.tag || '')), k = s && s.texture.source._events.update;
  const c = [].concat(k || []).map(l => l && l.context).find(q => q && q._renderer);
  return (piirtaja = c ? c._renderer : null);
};
const vapauta = m => { if (m.avatar) m.avatar.dispose(); m.avatar = null; };
const poistaMalli = id => { vapauta(mallit.get(id)); mallit.delete(id); };
// Mallin kuva kamerassa: { c (kanvas), x, y (jalkojen kohta kuvassa) } tai null, kun vaatteet vielä latautuvat.
// Lavalla olija animoituu kuten pelissä. Yleisön liikkuvat vaatteet ovat paikallaan ja kävely neljä kuvaa: jokainen uusi kuva luetaan
// näytönohjaimelta, ja täydellä penkkirivillä se veisi pelin ruudunpäivityksestä monta kertaa enemmän kuin koko muu ruutu.
const KAVELY = 4;
// Kuvan avain siitä, mitä kuvassa näkyy: jokaisen osan tekstuuri, paikka, peilaus ja väri. Pelin oma avain (getFrameKey) käyttää osan kuvaolion numeroa, ja peli
// tekee olion uudelleen aina, kun toiminto vaihtuu (silmänräpäys, puhe, ele, pysähdys): vanha kuva jäi muistiin eikä osunut enää koskaan, ja sama kuva luettiin
// näytönohjaimelta uudestaan (25.12.2026: yli 2000 kuvaa muistissa). null = osaa ei voi pitää muistissa, vaate latautuu.
const kuvanAvain = (o, pohja) => { const osat = o.collectBodyPartImages('full'), pelin = o.getFrameKey(pohja, osat), d = o._avatarSpriteData;
  if (!pelin || d && (d.colorTransform || d.paletteIsGrayscale)) return pelin;   // väritehoste muuttaa koko kuvan: pelin avain tuntee sen
  let a = pelin.split('|', 1)[0]; for (const p of osat) if (p.image) { const r = p.regPoint, x = Math.floor(r.x), y = Math.floor(r.y); for (const q of p.image.children) if (q.texture !== q.texture.constructor.EMPTY) a += '|' + [q.texture.uid, x + q.x, y + q.y, q.scale.x, q.tint].join(); }
  return a; };
const mallinKuva = (m, vis, kierto) => {
  const a = vis._avatarImage;
  if (!a || !a._actions || (a.isPlaceholder && a.isPlaceholder())) return null;
  const asu = vis._figure + '|' + vis._gender;
  if (!m.avatar || m.asu !== asu) {
    vapauta(m);
    const uusi = vis._data.createAvatarImage(vis._figure, 64, vis._gender);
    if (!uusi || (uusi.isPlaceholder && uusi.isPlaceholder())) { if (uusi) uusi.dispose(); return null; }
    Object.assign(m, { avatar: uusi, asu, toiminnot: null, avain: '', kuvat: new Map(), kuva: null });
  }
  const o = m.avatar, runko = (a._mainDirection + kierto + 8) % 8, paa = (a._headDirection + kierto + 8) % 8, vaihe = m.lava ? a._frameCounter : vis._posture === 'mv' ? a._frameCounter % KAVELY : 0, avain = runko + '|' + paa + '|' + vaihe;
  if (m.toiminnot === a._actions && m.avain === avain) return m.kuva;
  if (m.toiminnot !== a._actions) {
    o._actions = a._actions.map(t => new t.constructor(t.actionType, t.actionParameter, t.startFrame));
    o._actionsSorted = false; o.endActionAppends(); m.toiminnot = a._actions;
  }
  o.setDirection('full', runko - o._directionOffset); if (paa !== runko) o.setDirection('head', paa - o._directionOffset);   // setDirection lisää toiminnon oman käännön itse
  if (o._frameCounter > vaihe) o.resetAnimationFrameCounter();
  if (o._frameCounter !== vaihe) o.updateAnimationByFrames(vaihe - o._frameCounter);
  m.avain = avain;
  // Jo luettua kuvaa ei piirretä eikä lueta näytönohjaimelta uudestaan.
  const kuvaAvain = kuvanAvain(o, o._structure.getCanvas(o._scale, o._mainAction.definition.geometryType));
  let c = kuvaAvain && m.kuvat.get(kuvaAvain);
  if (!c) { const r = renderoija(), t = r && o.processAsTexture('full', false); if (!t) { m.avain = ''; return null; } c = r.texture.generateCanvas(t); tila.luettu++; if (kuvaAvain) m.kuvat.set(kuvaAvain, c); } else tila.muistista++;
  const [sx = 0, sy = 0] = o.getCanvasOffsets() || [];   // sijoitus kuten AvatarVisualization.ts: kuvan alareuna 16 px ruudun keskikohdan alla
  return (m.kuva = { c, x: c.width / 2 - sx, y: c.height - 16 - sy - (vis._postureOffset || 0) });
};

// ---- tuulettimet ----
// Pyörivät tuulettimet eivät ole taustakuvissa (kp 25.12.2026 09:49 "saisko tuulettimien animaation kans tohon tesuun"). TV piirtää ne kuten hahmot pelin omista
// kuvista: suunta on kameran mukainen, ja kopio lukee animaation ruudun huoneen tuulettimelta, joten tahti on sama. Ritilän raoista näkyy, mitä takana on.
// Jokainen ruutu luetaan näytönohjaimelta kerran.
// PYORII = false pysäyttää tuulettimet yhteen kuvaan. Pyöriminen ei muuttanut fps:ää: 58,6 kummallakin (25.12.2026, 4 kävelevää mallia, 2560x1313, 5 kierrosta vuorotellen).
const PYORII = true, TUULETIN = 'runway_fan', tuulettimet = new Map(), spritet = new WeakMap();   // tuulettimet: tunnus/suunta -> { oma, kopio, kuvat }
const tuulettimenKuva = (o, kierto) => { const vis = o.visualization, r = renderoija(), aste = o.getDirection().x; if (!r || !vis || !vis._data || !vis.sprites) return null;
  const suunta = vis._data.getValidDirection(64, (Math.round(aste / 45) + kierto + 8) % 8 * 45), id = o.id + '/' + suunta; let t = tuulettimet.get(id);
  if (!t || t.oma !== vis) { const c = new vis.constructor(); c.asset = vis.asset; if (!c.initialize(vis._data)) return null; c.object = o;
    c.updateAnimation = () => 0; c.setAnimation = () => {}; c._animationData = { getFrame: i => vis._animationData && vis._animationData.getFrame(i), dispose() {} };
    tuulettimet.set(id, t = { oma: vis, kopio: c, kuvat: new Map(), m: {} }); }
  if (!PYORII && t.kuvat.size) return t.kuvat.values().next().value;
  const avain = vis.sprites.map(q => (q.visible ? q.name + ' ' + q.offsetX + ' ' + q.offsetY + ' ' + q.alpha : '')).join(), vanha = t.kuvat.get(avain); if (vanha) return vanha;
  t.kopio.update({ scale: 64, direction: { x: aste - suunta * 45 - 135 } }, 0, true, true); t.kopio.updateSprites(64, true, 0);
  const osat = t.kopio.sprites.filter(q => q.visible && q.texture && q.alpha > 0 && !/_sd_/.test(q.name || '')).sort((a, b) => b.relativeDepth - a.relativeDepth).map(q => { let c = spritet.get(q.texture); if (!c) spritet.set(q.texture, c = r.extract.canvas(q.texture));
    const v = q.texture.trim || { x: 0, y: 0 }; return { q, c, x: q.flipH ? q.offsetX - v.x - c.width : q.offsetX + v.x, y: q.offsetY + v.y }; }); if (!osat.length) return null;
  const x0 = Math.min(...osat.map(p => p.x)), y0 = Math.min(...osat.map(p => p.y)), w = Math.max(...osat.map(p => p.x + p.c.width)) - x0, h = Math.max(...osat.map(p => p.y + p.c.height)) - y0;
  const kokoa = lista => { if (!lista.length) return null; const c = kangas(w, h), g = c.getContext('2d'); for (const p of lista) { g.save(); g.globalAlpha = p.q.alpha / 255; g.translate(p.x - x0, p.y - y0); if (p.q.flipH) { g.translate(p.c.width, 0); g.scale(-1, 1); } g.drawImage(p.c, 0, 0); g.restore(); } return c; };
  const kuva = { m: t.m, c: kokoa(osat.filter(p => p.q.blendMode !== 'add')) || kangas(w, h), hehku: kokoa(osat.filter(p => p.q.blendMode === 'add')), x: -x0, y: -y0 }; t.kuvat.set(avain, kuva); return kuva; };

// ---- pisteet ----
// Näytöksen virran viestit (1161-naytos.js viestit): lavalla olevan asun sija, keskiarvo, äänet ja tämän kierroksen pisteet. Ne näkyvät aina
// uusimman viestin mukaan. Jokainen uusi ääni nousee kuvaan heti: saman arvon äänet kasvattavat samaa lukua (+5 x4), eri arvot ovat rinnakkain,
// joten mikään ei jonoudu. Luvut kuuluvat yhdelle asulle ja katoavat, kun asu vaihtuu.
const NOUSU = 1800;                // yhden äänen luku näkyvissä, ms viimeisestä saman arvon äänestä
const SAVYT = ['', '#ff6b6b', '#ffa24d', '#ffd84d', '#b7ef6a', '#5df08a'];   // äänten 1-5 värit
const luvut = new Map();           // asun tunnus -> { ka, n, sija, kierros, uusin, alku (sija lavalle tullessa), muutos (sijoja ylös +, alas -) }
let nousut = [], tapahtuma = null, tilattu = null, karki = null;
const otaViesti = d => {
  const lavalla = [d, d.toinen].filter(a => a && a.nyt), uusin = Math.max(0, ...lavalla.map(a => (a.uusin ? a.uusin.n : 0)));
  for (const a of lavalla) {
    const id = a.nyt.asu, v = luvut.get(id), u = v || {};
    if (!u.alku) u.alku = a.sija;   // ensimmäinen tiedossa oleva sija; uusi asu saa sijan vasta ensimmäisestä äänestä
    // Sija liikkuu myös, kun muut asut saavat tai menettävät ääniä. Muutos näytetään vain, kun tämä asu on itse saanut äänen (kp 25.12.2026 06:40).
    u.muutos = u.alku && a.sija && a.kierros && a.kierros.n ? u.alku - a.sija : 0;
    if (tapahtuma !== null && a.uusin && a.uusin.n > tapahtuma) {
      const arvo = a.uusin.arvo, nyt = performance.now(), sama = nousut.find(q => q.asu === id && q.arvo === arvo && nyt - q.alku < NOUSU);
      nousut = nousut.filter(q => nyt - q.alku < NOUSU);
      if (sama) { sama.n++; sama.isku = nyt; sama.alku = Math.max(sama.alku, nyt - NOUSU / 4); } else nousut.push({ asu: id, arvo, n: 1, alku: nyt, isku: nyt });
      tila.aania = (tila.aania || 0) + 1;
    }
    luvut.set(id, Object.assign(u, { ka: a.ka, n: a.n, sija: a.sija, jaettu: a.jaettu, kierros: a.kierros, uusin: a.uusin }));
  }
  tapahtuma = Math.max(tapahtuma || 0, uusin);
  for (const id of luvut.keys()) if (!lavalla.some(a => a.nyt.asu === id)) luvut.delete(id);
  if (karki && karki.elava) haeKarki();   // sijat vaihtuvat samalla hetkellä kuin korokkeella
  viimeksi = null;
};
const tilaa = n => { if (n === tilattu) return; if (tilattu && tilattu.viestit) tilattu.viestit.delete(otaViesti); tilattu = n || null; tapahtuma = null; luvut.clear();
  if (n && n.viestit) { n.viestit.add(otaViesti); if (n.viesti) otaViesti(n.viesti); } };

const teksti = (s, x, y, koko, vari = '#fff', leveys = W, tasaus = 'left') => { cx.font = `bold ${koko}px Ubuntu,sans-serif`; cx.textBaseline = 'middle'; cx.textAlign = tasaus; cx.fillStyle = vari; cx.fillText(s, x, y, leveys); };
const tausta = (x, y, w, h) => { cx.fillStyle = 'rgba(0,0,0,.65)'; cx.fillRect(x, y, w, h); };
const pilkku = v => v.toFixed(1).replace('.', ','), aania = n => n + (n === 1 ? ' ääni' : ' ääntä');
// Taulu on oikeassa reunassa, tai vasemmassa, jos malli ei muuten mahdu sen viereen (kp 25.12.2026 07:50 "scoreboard blockaa hahmon sii laval").
// Puoli päätetään otoksen alussa (kuvaus.vasen) ja koskee kaikkia otoksen tauluja. TAULUT = otokset, joiden levein taulu on muu kuin pistelappu.
const LAPPU = 146, TAULUT = { tulos: 236, top: 250, seuraava: 200 };
const taulunX = w => (kuvaus.vasen ? 8 : W - w - 8);
// Hahmon puolikas leveys, px: LEVEA = koko kuvapohja (90 x 130), siihen mahtuvat levein siipi ja hattu; RUNKO = kolme asua neljästä kokonaan
// (mitattu 4144 asukuvasta). Leveälle varataan tila, kun taustakuva riittää; rungon eteen taulu ei tule koskaan.
const LEVEA = 45, RUNKO = 28;
// Voittajakorokkeen keskikohta (x, y, z). Laajassa kuvassa taulu menee vasemmalle, jos koroke mahtuu mallin oikealle puolelle eikä se vaadi lisää suurennosta.
const KOROKE = [17.5, 12.5, 1];
let nuolet = [];   // näkyvän kuvan nuolten alueet: nuolen reunapehmennys muuttuisi, jos osittaisen piirron raja kulkisi nuolen läpi
const piirraNuoli = (x, y, s, koko) => { const vasen = Math.floor(x - koko) - 1, yla = Math.floor(y - 1.2 * koko) - 1; nuolet.push({ x: vasen, y: yla, w: Math.ceil(x + koko) + 1 - vasen, h: Math.ceil(y + 1.2 * koko) + 1 - yla }); cx.fillStyle = s > 0 ? SAVYT[5] : SAVYT[1]; cx.beginPath(); cx.moveTo(x, y - 1.2 * koko * s); cx.lineTo(x + koko, y + 0.8 * koko * s); cx.lineTo(x - koko, y + 0.8 * koko * s); cx.fill(); };
// Sijan muutos lavalla olon aikana: nuoli ja sijojen määrä (kp 25.12.2026 06:08 "tv:stä ei käy ilmi montako rank asu nous tai laskee").
const piirraMuutos = (m, x, y, koko, leveys) => { piirraNuoli(x + koko * 0.45, y, Math.sign(m), koko * 0.42); teksti(Math.abs(m) + (Math.abs(m) === 1 ? ' sija' : ' sijaa'), x + koko * 1.15, y, koko, m > 0 ? SAVYT[5] : SAVYT[1], leveys - koko * 1.15); };
// Seuraavaksi-laatikon yllä lappu on laatikon levyinen ja rivit pareittain, jotta alinkin rivi mahtuu laatikon yläpuolelle.
const lapunLeveys = () => (kuvaus.laji === 'seuraava' ? TAULUT.seuraava : LAPPU);
const piirraPisteet = p => {
  const w = lapunLeveys(), x = taulunX(w), k = p.kierros, tiivis = w > LAPPU, jaettu = p.jaettu && !tiivis ? 24 : 0, muutos = p.muutos || (tiivis && p.jaettu) ? 28 : 0, ka = 76 + muutos + jaettu, ala = muutos + jaettu - (tiivis ? 29 : 0);
  if (!p.n) { tausta(x, 8, w, 34); return teksti('Ei ääniä', x + 10, 26, 22, '#fff', w - 20); }
  tausta(x, 8, w, (k ? 176 : tiivis ? 124 : 114) + ala);
  if (p.sija) teksti('#' + p.sija, x + 10, 36, 46, '#fff', w - 20);
  if (p.jaettu) teksti('jaettu sija', x + 10, tiivis ? 72 : 68, 20, '#d5d5d5', tiivis && p.muutos ? w / 2 - 14 : w - 20);   // sama keskiarvo ja äänimäärä kuin muilla
  if (p.muutos) { if (tiivis && p.jaettu) piirraMuutos(p.muutos, x + w / 2, 72, 20, w / 2 - 10); else piirraMuutos(p.muutos, x + 10, 72 + jaettu, 24, w - 20); }
  teksti(pilkku(p.ka), x + 10, ka, 34); if (tiivis) teksti(aania(p.n), x + w - 10, ka + 2, 20, '#d5d5d5', w / 2, 'right'); else teksti(aania(p.n), x + 10, 105 + ala, 20, '#d5d5d5', w - 20);
  if (k) { teksti('Kierros', x + 10, 135 + ala, 20, '#d5d5d5', w - 20); teksti('+' + k.summa, x + 10, 163 + ala, 30, SAVYT[3], w / 2 - 22); teksti(aania(k.n), x + w - 10, 165 + ala, 18, '#d5d5d5', w / 2 - 4, 'right'); }
};
// Tulos isona, kun palvelin pitää mallin lavalla ääniä saaneen vuoron lopuksi (viestin naytos.tulos = { asu, alku, loppu }).
const piirraTulos = p => {
  const w = TAULUT.tulos, x = taulunX(w), k = p.kierros; tausta(x, 42, w, H - 50);
  if (p.sija) teksti('#' + p.sija, x + 14, p.muutos ? 80 : 92, p.muutos ? 68 : 84, '#fff', w - 28);
  if (p.muutos) piirraMuutos(p.muutos, x + 14, 130, 36, w - 28);
  if (p.jaettu) teksti('jaettu sija', x + w - 14, p.muutos ? 166 : 160, 24, '#d5d5d5', 110, 'right');
  teksti(p.n ? pilkku(p.ka) : '', x + 14, p.muutos ? 184 : 176, p.muutos ? 60 : 66); teksti(aania(p.n), x + w - 14, p.muutos ? 194 : 188, 24, '#d5d5d5', 110, 'right');
  if (k) { teksti('Tällä kierroksella', x + 14, 238, 24, '#d5d5d5', w - 28); teksti('+' + k.summa, x + 14, 290, 66, SAVYT[3], w - 128); teksti(aania(k.n), x + w - 14, 302, 24, '#d5d5d5', 100, 'right'); }
};
const piirraNousut = nyt => { for (const q of nousut) {
  const p = (nyt - q.alku) / NOUSU, ylos = Math.min(1, p * 4), isku = Math.max(0, 1 - (nyt - q.isku) / 180), koko = Math.round(54 + 14 * isku), x = 44 + (q.arvo - 1) * 64, y = H - 24 - 56 * ylos * (2 - ylos);
  cx.globalAlpha = Math.max(0, Math.min(1, (1 - p) * 3)); cx.lineJoin = 'round'; cx.strokeStyle = '#000'; cx.lineWidth = 8;
  cx.font = `bold ${koko}px Ubuntu,sans-serif`; cx.textBaseline = 'middle'; cx.textAlign = 'center'; cx.strokeText('+' + q.arvo, x, y); cx.fillStyle = SAVYT[q.arvo]; cx.fillText('+' + q.arvo, x, y);
  if (q.n > 1) { cx.font = 'bold 28px Ubuntu,sans-serif'; cx.strokeText('x' + q.n, x, y + 42); cx.fillStyle = '#fff'; cx.fillText('x' + q.n, x, y + 42); }
  cx.globalAlpha = 1; cx.textAlign = 'left';
} };

// ---- otokset ----
// Asun aika lavalla (lähdöstä siihen, kun seuraava lähtee) jaetaan otoksille suhteessa sen oikeaan kestoon: tulo laajana, kolme lähikuvaa asusta
// toiseen vaihtuvassa järjestyksessä, vuorotteleva lisäotos ja lopuksi seuraava asu. Yleisökuva keskeyttää ne kerran asua kohden, ja kesken jääneet
// jaetaan jäljellä olevalle ajalle. Kengistä ei ole omaa lähikuvaa: pää jäi pois ja pöydät täyttivät kuvan (kp 25.12.2026 06:29). Lähikuvassa hahmon pikseli on kokonaisluku kuvapisteitä, joten se pysyy terävänä; tausta pehmenee.
const OSUUDET = [0.2, 0.37, 0.54, 0.71, 0.88, 1];   // otosten loput osuuksina lava-ajasta
const LYHIN = Math.min(...OSUUDET.map((v, i) => v - (OSUUDET[i - 1] || 0)));   // lyhin otos: kun aika loppuu kesken, otoksia jätetään pois eikä niitä lyhennetä tästä, muuten kuva välkkyy
const JARJESTYKSET = (() => { const ulos = [], jatka = (alku, loput) => { if (!loput.length) ulos.push(alku); loput.forEach((v, i) => jatka([...alku, v], loput.filter((_, j) => j !== i))); }; jatka([], ['kasvot', 'koko', 'selka']); return ulos; })();
const ETU = 3, TAKA = 7;           // hahmon suunta kuvassa: 3 = kohti kameraa, 7 = selin
// Lähikuvan rajaus hahmon pikseleinä jaloista ylöspäin (ylä, ala) ja suurennokset, jotka vuorottelevat asusta toiseen.
const LAHI = { kasvot: { osa: [-92, -32], ala: -50, koot: [5, 6] } };   // ala = kuvan alaraja hahmosta: hartiat
let ohjelma = null, kuvaus = { avain: '' }, yleisokuva = null, muoto = null;
// Asun vuoronumero lähtöajasta, sama kaikilla katsojilla. Sekunnit sekoitetaan, koska tasavälein lähtevillä asuilla ne olisivat aina parillisia tai aina parittomia
// ja Top-otos jäisi kokonaan pois.
const vuoronumero = alku => Math.imul(Math.floor(alku / 1000), 0x9E3779B1) >>> 16;
const ohjelmaan = a => {
  const avain = a.asu + '/' + a.alku, tulos = tulosNyt(a.asu), kesto = Math.min(a.jana.verho[2] ? a.jana.verho[2][0] : a.jana.kesto, tulos ? tulos.alku - a.alku : Infinity), vuoro = vuoronumero(a.alku);
  if (ohjelma && ohjelma.avain === avain) {
    const s = ohjelma, i = s.alut.findLastIndex(v => a.t >= v);
    if (kesto < s.kesto && !tulos) {   // asu ohitettiin: loput otokset pois ja laaja kuva poistuvasta mallista
      yleisokuva = null; s.lajit = s.lajit.slice(0, i + 1); s.alut = s.alut.slice(0, i + 1); if (s.lajit[i] !== 'laaja' && !(s.lajit[i] === 'lisa' && s.lisa === 'laaja')) { s.lajit.push('laaja'); s.alut.push(a.t); }
    } else if (kesto !== s.kesto && a.t < Math.min(kesto, s.kesto)) {   // aika muuttui: loput otokset sen mukaan
      const loput = s.lajit.slice(i + 1), sopii = Math.floor((kesto - a.t) / s.lyhin) - 1;
      if (sopii >= loput.length) s.alut = s.alut.map(v => (v > a.t ? a.t + (v - a.t) * (kesto - a.t) / (s.kesto - a.t) : v));
      else { const jaa = sopii > 0 ? [...loput.slice(0, sopii - 1), loput[loput.length - 1]] : []; s.lajit = [...s.lajit.slice(0, i + 1), ...jaa]; s.alut = [...s.alut.slice(0, i + 1), ...jaa.map((_, j) => a.t + (kesto - a.t) * (j + 1) / (jaa.length + 1))]; }
    }
    s.kesto = kesto; return s;
  }
  yleisokuva = null;
  return (ohjelma = { avain, asu: a.asu, kesto, vuoro, lyhin: LYHIN * kesto, yleiso: false, lajit: ['laaja', ...JARJESTYKSET[vuoro % JARJESTYKSET.length], 'lisa', 'seuraava'], alut: [0, ...OSUUDET.slice(0, -1)].map(v => v * kesto) });
};
const tulosNyt = asu => { const n = tilattu && tilattu.viesti && tilattu.viesti.naytos, t = n && n.tulos; return t && t.asu === asu ? t : null; };
// Kamera, josta hahmon haluttu puoli näkyy ja jossa kalusteet peittävät rajattua osaa vähiten. Näytöksen mallin paikat ja suunnat koko otoksen
// ajalta tulevat aikajanasta (hetket), joten kamera ei jää kuvaamaan selkää, kun malli kääntyy. null = hahmo ei ole kokonaan minkään kuvassa.
// Kylttiotos (kp 25.12.2026 11:44 "tän pitäs olla kyltti cam"): kyltti ja pitäjän pää näkyvät kokonaan taulun vieressä, eikä mikään ole niiden edessä. KYLTIT = kyltin
// ala hahmon pikseleinä seisovan jaloista (vasen, ylä, oikea, ala) niissä suunnissa, joissa numero näkyy ja pitäjä katsoo kameraan päin. Muissa suunnissa kyltti on
// syrjittäin tai pään takana. PAA = pään ala ilman hattua, NUMERO = numeron ala kyltin keskeltä (puolikas leveys ja korkeus). Numeroa ja päätä ei saa peittää
// yksikään piste, kyltin valkoinen reuna saa jäädä osin piiloon. null = kyltti ei näy kunnolla mistään kamerasta, undefined = kyltti ei ole vielä hahmon kuvassa.
const KYLTIT = { 2: [3, -112, 31, -69], 3: [2, -106, 38, -77], 4: [9, -108, 37, -65] }, PAA = [-20, -92, 20, -62], NUMERO = [7, 10], YLAPALKKI = 38, peitot = new WeakMap();
// Hylätty kyltti yritetään uudestaan vasta, kun pitäjä tai edessä ollut hahmo on liikkunut, kääntynyt tai lähtenyt (m.esteet: tunnus ja asema hylkäyshetkellä).
const asema = q => [q.x, q.y, q.z, q.vis._posture, q.vis._avatarImage && q.vis._avatarImage._mainDirection].join(), esteLiikkui = (q, hahmot) => !!q.m.esteet && q.m.esteet.some(([id, a]) => { const p = hahmot.find(v => v.id === id); return !p || asema(p) !== a; });
// Hahmon kuva toisesta kamerasta kylttiä varten. Uusi kuva luetaan näytönohjaimelta, ja se voi odottaa pitkään, joten yhdessä piirrossa luetaan enintään yksi
// undefined = jatkuu seuraavassa piirrossa. Kävelyn vaihe ei vaihda kuvaa.
let kuvaLuettu = false;
const kylttikuva = (p, kierto) => { const v = p.vis, a = v._avatarImage; if (!a) return null; const avain = [v._figure, v._gender, v._posture, a._mainDirection, a._headDirection, (a._actions || []).some(t => t.actionType === 'sign')].join('|'), muisti = p.m.sivut ||= new Map(), vanha = muisti.get(kierto);
  if (vanha && vanha.avain === avain) return vanha.h; if (kuvaLuettu) return undefined;
  const h = mallinKuva(p.m, v, kierto); if (!h) return null; kuvaLuettu = true; peittavat(h.c); muisti.set(kierto, { avain, h }); return h; };
const peittavat = c => { let p = peitot.get(c); if (!p) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; peitot.set(c, p = new Uint8Array(d.length / 4)); for (let i = 0; i < p.length; i++) p[i] = d[i * 4 + 3]; } return p; };   // kuvan alfa, yksi tavu pistettä kohti
const kylttiKamera = (q, hahmot, varattu) => { const vis = q.vis, a = vis._avatarImage, nosto = vis._postureOffset || 0, istuu = vis._posture === 'sit', jalat = q.z - nosto * PIKSELI; let paras = null; const ehdokkaat = [], esteet = [[q.id, asema(q)]];
  if (!a || !(a._actions || []).some(t => t.actionType === 'sign')) return undefined;
  // Ensin kaikki tarvittavat kuvat, yksi piirtoa kohden, sitten vasta vertailu
  for (const [i, k] of KAMERAT.entries()) { const suunta = (a._mainDirection + k.kierto + 8) % 8, ky = KYLTIT[suunta], r = paikka(k, q.o, q.L, istuu); if (!ky || r.w <= 0 || r.x < 0 || r.x > k.w || !k.savy || !k.tausta.naturalWidth) continue;
    const h = kylttikuva(q, k.kierto); if (!h) return undefined;
    const edessa = []; for (const p of hahmot) if (p !== q && p.r0[i].w > 0 && p.r0[i].etaisyys < r.etaisyys && Math.abs(p.r0[i].x - r.x) < (p.r0[i].koko + r.koko) * LEVEA && Math.abs(p.r0[i].y - r.y) < (p.r0[i].koko + r.koko) * KORKEUS) { const g = kylttikuva(p, k.kierto); if (g === undefined) return undefined; if (g) edessa.push({ q: p, r: p.r0[i], h: g }); }
    ehdokkaat.push({ i, k, suunta, ky, r, h, edessa }); }
  for (const { i, k, suunta, ky, r, h, edessa } of ehdokkaat) {
    // Rajaukseen mahtuvat koko kyltti ja pää hattuineen
    const kyltti = [ky[0], ky[1] + nosto, ky[2], ky[3] + nosto], paa = [PAA[0], PAA[1] + nosto, PAA[2], PAA[3] + nosto], sisalla = (a, x, y) => x >= a[0] && x < a[2] && y >= a[1] && y < a[3], x0 = Math.min(kyltti[0], paa[0]), x1 = Math.max(kyltti[2], paa[2]), y0 = Math.min(rajat(h).yla, kyltti[1]), y1 = Math.max(kyltti[3], paa[3]);
    // Edessä olevat hahmot ja kalusteet: yksikin peitetty numeron tai pään piste hylkää kameran
    const oma = peittavat(h.c);
    let peitossa = false;
    for (let y = Math.floor(y0); y < y1 && !peitossa; y++) for (let x = x0; x < x1; x++) { const kylttia = sisalla(kyltti, x, y); if (!kylttia && !sisalla(paa, x, y)) continue; const hx = Math.floor(x + h.x), hy = Math.floor(y + h.y), n = hy * h.c.width + hx; if (hx < 0 || hy < 0 || hx >= h.c.width || hy >= h.c.height || !oma[n]) continue;
      if (kylttia && !sisalla(paa, x, y) && (Math.abs(x - (kyltti[0] + kyltti[2]) / 2) > NUMERO[0] || Math.abs(y - (kyltti[1] + kyltti[3]) / 2) > NUMERO[1])) continue;   // kyltin reuna saa jäädä piiloon
      const X = Math.round(r.x + (x + 0.5) * r.koko), Y = Math.round(r.y + (y + 0.5) * r.koko); if (X < 0 || Y < 0 || X >= k.w || Y >= k.h || k.savy[Y * k.w + X] < peitonRaja(k, r.etaisyys, jalat, Y)
        || edessa.some(p => { const px = Math.floor((X - p.r.x) / p.r.koko + p.h.x), py = Math.floor((Y - p.r.y) / p.r.koko + p.h.y), c = p.h.c; if (!(px >= 0 && py >= 0 && px < c.width && py < c.height && peittavat(c)[py * c.width + px])) return false; esteet.push([p.q.id, asema(p.q)]); return true; })) { peitossa = true; break; } }
    if (peitossa) continue;
    // Suurin rajaus, johon ala mahtuu taulun viereen ja yläpalkin alle
    const pienin = Math.max(W / k.w, H / k.h); let otos = null;
    for (let N = Math.max(3, Math.ceil(pienin * r.koko)); N >= pienin * r.koko && !otos; N--) for (const vas of [false, true]) { const s = N / r.koko, l = vas ? varattu : 0, o = vas ? W : W - varattu, valissa = (v, b) => Math.max(0, Math.min(b, v));
      const vasen = valissa(r.x + (x0 + x1) / 2 * r.koko - (l + o) / 2 / s, k.w - W / s), yla = valissa(r.y + (y0 + y1) / 2 * r.koko - (YLAPALKKI + H) / 2 / s, k.h - H / s), px = v => (r.x + v * r.koko - vasen) * s, py = v => (r.y + v * r.koko - yla) * s;
      if (px(x0) >= l && px(x1) <= o && py(y0) >= YLAPALKKI && py(y1) <= H) { otos = { i, N, vas, suunta, dx: vasen - r.x, dy: yla - r.y }; break; } }
    if (otos && (!paras || otos.N > paras.N || otos.N === paras.N && ero(suunta, 3) < ero(paras.suunta, 3))) paras = otos;
  }
  q.m.esteet = esteet; return paras; };
const HETKIA = 8, ero = (a, b) => { const d = ((a - b) % 8 + 8) % 8; return Math.min(d, 8 - d); };   // ero = suuntien väli kahdeksasosina
const sopivaKamera = (q, puoli, [yla, ala], hetket) => {
  const nyt = q.vis._avatarImage ? q.vis._avatarImage._mainDirection : 0, istuu = q.vis._posture === 'sit', jalat = q.z - (q.vis._postureOffset || 0) * PIKSELI; let paras = null;
  for (const [i, k] of KAMERAT.entries()) {
    if (!k.tausta.naturalWidth || !mahtuu(k, paikka(k, q.o, q.L, istuu))) continue;
    let huonous = 0;
    for (const v of hetket || [null]) {
      const r = v ? kuvaan(k, v.x, v.y, q.z) : paikka(k, q.o, q.L, istuu), suunta = (v ? v.suunta : nyt) + k.kierto; if (!mahtuu(k, r)) { huonous += 8; continue; }
      let osui = 0, kaikki = 0; const x0 = Math.max(0, Math.round(r.x - 20 * r.koko)), x1 = Math.min(k.w, r.x + 20 * r.koko);
      if (k.savy) for (let j = Math.max(0, Math.round(r.y + yla * r.koko)); j < Math.min(k.h, r.y + ala * r.koko); j += 3) { const raja = peitonRaja(k, r.etaisyys, jalat, j); for (let x = x0; x < x1; x += 3) { kaikki++; if (k.savy[j * k.w + x] < raja) osui++; } }
      const osuus = kaikki ? osui / kaikki : 0; huonous += ero(suunta, puoli) / 2 + ero(suunta, puoli === TAKA ? TAKA : ETU) + 8 * osuus;
    }
    if (!paras || huonous < paras.huonous) paras = { i, huonous };
  }
  return paras;
};
const mahtuu = (k, r) => r.w > 0 && r.x > 0 && r.x < k.w && r.y < k.h && r.y - KORKEUS * r.koko > 0;
// Kuvan näkyvät rajat hahmon pikseleinä jaloista (siivet ja hatut mukana)
const rajat = h => { const { width: w, height: hh } = h.c, d = peittavat(h.c); let x0 = w, x1 = 0, y0 = hh, y1 = 0;
  for (let n = 0; n < d.length; n++) if (d[n]) { const x = n % w, y = (n - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { yla: y0 - h.y, ala: y1 + 1 - h.y }; };
// Seuraavan asun hahmokuva omasta avatar-oliosta. null, kunnes vaatteet ovat latautuneet.
const muotokuva = (data, s) => {
  const avain = s.figure + '/' + s.sukupuoli; if (muoto && muoto.avain === avain) return muoto.c;
  const o = data.createAvatarImage(s.figure, 64, s.sukupuoli), r = renderoija(); if (!o) return null;
  try { if (!r || (o.isPlaceholder && o.isPlaceholder())) return null;
    o.initActionAppends(); o.appendAction('posture', 'std'); o.endActionAppends(); o.setDirection('full', ETU - o._directionOffset);
    const t = o.processAsTexture('full', false); if (!t) return null; muoto = { avain, c: r.texture.generateCanvas(t) }; return muoto.c;
  } finally { o.dispose(); }
};
// Top 3 tulee samasta säännöstä kuin voittajakoroke (1161-naytos.js sijat()): sija on selvä, kun se on asun oma. Epäselvällä sijalla on "?" (kp 25.12.2026
// 09:19 "epäselvät sijat ? merkki tai jotai. hoverilla vaikka lisätietoo").
// Top-otos näyttää voittajakorokkeen ja pokaalin (kp 25.12.2026 09:48 "palkintokoroke jos se näkyis kuvissa"): CAM 3:n oikea reuna koko korkeudeltaan. Lista on
// alhaalla vasemmalla, lavan etureunassa kävelevän mallin jalkojen alapuolella. Otos tulee myös, kun koroke on tyhjä.
const KARKI = { kamera: 2, y: 276, vali: 25 };   // kameran numero, ensimmäisen rivin keskikohta ja rivien väli
const haeKarki = () => { const r = tilattu && tilattu.sijat && tilattu.sijat(); if (r) return void (karki = { rivit: r, elava: true });
  karki = { rivit: [] }; const oma = karki, os = tilattu && tilattu.osoite && tilattu.osoite(); if (!os) return;   // vanha palvelin: samat portaat koko tuloslistasta
  fetch(os + '/tulokset').then(r => r.json()).then(t => { const a = t.filter(q => q.n), portaat = [...new Set(a.map(q => q.sija))].map(n => a.filter(q => q.sija === n));
    const r = [1, 2, 3].map(sija => { const p = portaat[sija - 1] || []; return { sija, asu: p.length === 1 && p[0].sija <= 3 ? p[0] : null }; }); oma.rivit = r; viimeksi = null; }).catch(() => {}); };
const piirraKarki = () => { const w = TAULUT.top, x = taulunX(w), n = karki.rivit.length; tausta(x, KARKI.y - 14, w, 3 + KARKI.vali * n);
  karki.rivit.forEach(({ sija, asu }, i) => { const y = KARKI.y + i * KARKI.vali; teksti(sija + '.', x + 8, y, 20, SAVYT[3]); if (!asu) return teksti('?', x + 32, y, 20);
    teksti(asu.nimi, x + 32, y, 20, '#fff', 172); teksti(pilkku(asu.ka), x + w - 8, y, 20, '#fff', 34, 'right'); }); };
const piirraSeuraava = (s, m) => { const w = TAULUT.seuraava, h = 150, x = taulunX(w), y = H - h - 8; tausta(x, y, w, h); teksti('Seuraavaksi', x + w / 2, y + 17, 22, SAVYT[3], w - 16, 'center');
  if (m) { const { c } = m; cx.save(); cx.beginPath(); cx.rect(x, y + 30, w, 90); cx.clip(); cx.imageSmoothingEnabled = false; const b = m.rajat || (m.rajat = rajat({ c, y: 0 })); cx.drawImage(c, Math.round(x + w / 2 - c.width), y + 30 + Math.min(90 - b.ala * 2 + 90, 4 - b.yla * 2), c.width * 2, c.height * 2); cx.restore(); }
  teksti(s.otsikko, x + w / 2, y + h - 16, 22, '#fff', w - 16, 'center'); };

// ---- kuvan sisältö ----
let edellinen;
const paivitaKuva = hetki => {
  const n = window.naytos1161; tilaa(n);
  if (viimeksi && !nousut.length && hetki !== undefined && hetki === edellinen) return true;   // peli ei ole piirtänyt mitään uutta sitten viime kerran
  edellinen = hetki;
  const hahmot = [], lavalla = [];
  for (const o of e.getRoomObjects(HUONE, 100) || []) {
    const L = o && o.getLocation(), vis = o && o.visualization;
    if (!L || !vis || !vis._data || !vis._data.createAvatarImage) continue;   // lemmikeillä ei ole asua
    const lava = catwalkilla(L); if (KAVELIJAT.includes(o.id) && !lava) continue;   // näytöksen malli vaihtaa asua verhon takana
    let m = mallit.get(o.id); if (!m) mallit.set(o.id, m = { nro: 0, lava: false, avatar: null });
    if (lava !== m.lava) { m.lava = lava; if (lava) m.nro = ++laskuri; }
    const q = { id: o.id, o, x: L.x, y: L.y, z: L.z, L, vis, m }; hahmot.push(q); if (lava) lavalla.push(q);
  }
  for (const id of [...mallit.keys()]) if (!hahmot.some(q => q.id === id)) poistaMalli(id);
  // Kamera seuraa viimeksi verhosta tullutta näytöksen mallia. Kun näytöstä ei ole, se seuraa viimeksi lavalle tullutta pelaajaa.
  const asut = n ? n.lavalla().map(t => n.asu(t)).filter(Boolean) : [];
  let kohde = null, nimi = '', asu = null;
  for (const a of asut) { const q = lavalla.find(p => p.id === a.id); if (q) { kohde = q; nimi = a.otsikko; asu = a; } }
  if (!kohde && lavalla.length) {
    kohde = lavalla.reduce((p, q) => (q.m.nro > p.m.nro ? q : p));
    const u = e._roomSessionManager.getSession(HUONE).userDataManager.getUserDataByIndex(kohde.id); nimi = u ? u.name : '';
  }
  const malli = kohde, pisteet = asu && luvut.get(asu.asu);
  if (nousut.length) { const nyt = performance.now(); nousut = nousut.filter(q => asu && q.asu === asu.asu && nyt - q.alku < NOUSU); }

  // Mikä otos on menossa
  let laji = 'laaja', seuraava = null;
  if (asu && asu.jana) {
    const s = ohjelmaan(asu); let i = s.alut.findLastIndex(t => asu.t >= t);
    if (yleisokuva && !hahmot.some(q => q.id === yleisokuva.id && q.o.model.getValue('figure_sign') === 5 && q.vis._avatarImage && q.vis._avatarImage._mainDirection === yleisokuva.suunta)) {   // kyltti laskettiin tai pitäjä kääntyi: kesken jääneet otokset loppuajalle
      let jaljella = s.lajit.slice(yleisokuva.i).filter(v => v !== 'laaja' && v !== 'lisa'); yleisokuva = null;
      const sopii = Math.floor((s.kesto - asu.t) / s.lyhin); if (sopii < jaljella.length) jaljella = sopii > 0 ? [...jaljella.slice(0, sopii - 1), jaljella[jaljella.length - 1]] : ['laaja'];
      if (asu.t < s.kesto && jaljella.length) { s.lajit = jaljella; s.alut = jaljella.map((_, j) => asu.t + (s.kesto - asu.t) * j / jaljella.length); i = 0; }
    }
    kuvaLuettu = false;
    for (const q of hahmot) { const viisi = !KAVELIJAT.includes(q.id) && q.o.model.getValue('figure_sign') === 5;
      if (viisi && (!q.m.viisi || esteLiikkui(q, hahmot)) && !s.yleiso && !yleisokuva && s.kesto - asu.t >= s.lyhin) { for (const p of hahmot) p.r0 = KAMERAT.map(k => paikka(k, p.o, p.L, p.vis._posture === 'sit'));
        const otos = kylttiKamera(q, hahmot, LAPPU + 8); if (otos === undefined) continue; if (otos) { yleisokuva = { id: q.id, i, otos, suunta: q.vis._avatarImage._mainDirection }; s.yleiso = true; } }
      q.m.viisi = viisi; }
    const tulos = tulosNyt(asu.asu), kello = tulos && n.kello(), tulosta = tulos && pisteet && kello >= tulos.alku && kello < tulos.loppu;
    if (tulosta) { laji = 'tulos'; yleisokuva = null; } else if (asu.t < s.kesto) laji = s.lajit[i];
    if (!s.lisa && i >= s.lajit.indexOf('lisa') - 1) { s.lisa = s.vuoro % 2 ? 'top' : 'laaja'; if (s.lisa === 'top') haeKarki(); }   // jo edellisen otoksen aikana, jotta lista ehtii tulla ennen otosta
    if (laji === 'lisa') {
      laji = s.lisa === 'top' && karki.rivit.length ? 'top' : 'laaja';
    }
    if (i >= s.lajit.length - 2 && n.seuraava) { seuraava = n.seuraava(); if (seuraava) muotokuva(kohde.vis._data, seuraava); }   // vaatteet latautuvat ennen otosta
    if (yleisokuva) { laji = 'yleiso'; kohde = hahmot.find(q => q.id === yleisokuva.id); }
    const avain = s.avain + '/' + (yleisokuva ? 'yleiso' : i) + '/' + laji;
    if (kuvaus.avain !== avain) { const jaljella = (tulosta ? tulos.loppu - asu.alku : s.alut[i + 1] || s.kesto) - asu.t;
      const hetket = kpl => (asu.jana && !yleisokuva && n.kohta ? Array.from({ length: kpl }, (_, j) => n.kohta(asu.jana, asu.t + jaljella * j / (kpl - 1))) : null);
      kuvaus = { avain, laji, kamera: null, vuoro: s.vuoro + i, hetket: hetket(HETKIA), matka: hetket(2 + Math.ceil(Math.abs(jaljella) / 50)) }; }   // matka = paikat 50 ms:n välein, kävelyssä 0,1 ruutua
  } else { ohjelma = null; yleisokuva = null; kuvaus = { avain: '', laji }; }

  // Kamera ja rajaus: s = kuvapisteitä taustan pikseliä kohden
  let nro = laji === 'top' ? KARKI.kamera : laji === 'yleiso' ? yleisokuva.otos.i : kohde ? kameraKohdalle(kohde.y) : 0, lahi = null;
  if (['kasvot', 'koko', 'selka', 'tulos'].includes(laji)) {
    const osa = (LAHI[laji] || { osa: [-KORKEUS, 6] }).osa, istuu = kohde.vis._posture === 'sit';
    if (kuvaus.kamera === null || !mahtuu(KAMERAT[kuvaus.kamera], paikka(KAMERAT[kuvaus.kamera], kohde.o, kohde.L, istuu)))
    { const v = sopivaKamera(kohde, laji === 'selka' ? TAKA : ETU + [0, -1, 1][kuvaus.vuoro % 3], osa, kuvaus.hetket); kuvaus.kamera = v && v.i; }
    if (kuvaus.kamera !== null) { nro = kuvaus.kamera; lahi = laji; }
  }
  const k = KAMERAT[nro]; if (!k.tausta.naturalWidth) return false;   // tausta latautuu
  for (const q of hahmot) q.r = paikka(k, q.o, q.L, q.vis._posture === 'sit');
  const kohta = kohde || TYHJA, valissa = (v, a, b) => Math.max(a, Math.min(b, v)), pienin = Math.max(W / k.w, H / k.h);
  let s = 1, vasen, yla, N = 0;
  // Taululle varattu leveys. Taulu mahtuu mallin viereen, kun taustakuvaa on mallin sillä puolella jäljellä taulun ja puolen mallin verran.
  // Muuten kuvaa pitää suurentaa: kerroin lasketaan koko otoksen matkalta, ja taulu menee sille puolelle, jolla se on pienempi.
  const varattu = asu ? (TAULUT[laji] || LAPPU) + 8 : 0;
  const valitsePuoli = paikat => { if (!varattu || kuvaus.vasen !== undefined) return;
    const kerroin = vas => paikat.reduce((a, [k, r, s]) => { const tila = (vas ? r.x : k.w - r.x) - RUNKO * r.koko; return Math.max(a, tila > 0 ? varattu / tila / s : Infinity); }, 1), v = kerroin(true), o = kerroin(false);
    const koroke = !lahi && paikat.some(([k, r, s]) => { const q = kuvaan(k, ...KOROKE); return q.w > 0 && q.x > r.x && q.x < k.w && (q.x - r.x) * s < W - varattu - LEVEA * r.koko * s; });
    kuvaus.vasen = koroke ? v <= o : v < o; kuvaus.kerroin = Number.isFinite(Math.min(v, o)) ? Math.min(v, o) : 1; };
  if (lahi) {
    const h = mallinKuva(kohde.m, kohde.vis, k.kierto), r = kohde.r;
    if (h) {
      if (!kuvaus.osa) {   // rajaus päätetään otoksen alussa, jotta se ei nytkähdä eleen mukana
        const l = LAHI[lahi], b = rajat(h);
        kuvaus.osa = l ? [b.yla, l.ala] : [b.yla, b.ala];
        N = Math.max(1, Math.floor((H - YLAPALKKI) / (kuvaus.osa[1] - kuvaus.osa[0]))); if (l) N = Math.min(N, l.koot[kuvaus.vuoro % l.koot.length], Math.floor((W - varattu) / 2 / RUNKO));   // hattu ja koko pää mahtuvat yläpalkin alle ja taulun viereen
        while (N / r.koko < pienin) N++;
        kuvaus.N = N;
      }
      N = kuvaus.N; while (N / r.koko < pienin) N++;
      s = N / r.koko; const [a, b] = kuvaus.osa;
      valitsePuoli(kuvaus.matka ? kuvaus.matka.map(v => kuvaan(k, v.x, v.y, kohde.z)).map(r => [k, r, N / r.koko]) : [[k, r, s]]);
      const kohdassa = (W - varattu) / 2 + (kuvaus.vasen ? varattu : 0);   // taulun viereen jäävän alueen keskelle
      vasen = valissa(r.x - kohdassa / s, 0, k.w - W / s); yla = valissa(r.y + (a + b) / 2 * r.koko - (YLAPALKKI + H) / 2 / s, 0, k.h - H / s);
    }
  }
  if (laji === 'top') { kuvaus.vasen = true; s = pienin; vasen = k.w - W / s; yla = 0; }
  else if (laji === 'yleiso') { const q = yleisokuva.otos; kuvaus.vasen = q.vas; N = q.N; s = N / kohde.r.koko; vasen = valissa(kohde.r.x + q.dx, 0, k.w - W / s); yla = valissa(kohde.r.y + q.dy, 0, k.h - H / s); }
  else if (!N) {
    // Laaja rajaus: malli on kuvan keskimmäisessä kolmanneksessa, taulun vieressä ja kokonaan näkyvissä, ja sen puitteissa kuva kääntyy yleisöön päin, jotta
    // penkeillä nostetut kyltit näkyvät.
    const t = kuvaan(k, kohta.x, kohta.y, kohta.z), yleiso = hahmot.filter(q => q !== kohde && !q.m.lava && q.r.w > 0 && q.r.x > 0 && q.r.x < k.w && q.r.y > 0 && q.r.y < k.h).map(q => q.r);
    const ka = (f, oletus) => (yleiso.length ? yleiso.reduce((a, r) => a + f(r), 0) / yleiso.length : oletus), keski = r => r.y - KORKEUS / 2 * r.koko;
    valitsePuoli(kuvaus.matka ? kuvaus.matka.map(v => { const k = KAMERAT[kameraKohdalle(v.y)]; return [k, kuvaan(k, v.x, v.y, kohta.z), 1]; }) : [[k, t, 1]]);
    let a = W / 3, b = W * 2 / 3; if (varattu) { s = kuvaus.kerroin; const p = varattu + LEVEA * t.koko * s; if (kuvaus.vasen) { a = Math.max(a, p); b = Math.max(a, b); } else { b = Math.min(b, W - p); a = Math.min(a, b); } }   // mallin jalat välillä a-b
    vasen = Math.round(valissa(valissa(ka(r => r.x, t.x) - W / 2 / s, t.x - b / s, t.x - a / s), 0, k.w - W / s));
    yla = Math.round(valissa(valissa(ka(keski, keski(t)) - H / 2 / s, t.y + (30 - H) / s, t.y - KORKEUS * t.koko - 30 / s), 0, k.h - H / s));   // 30 = tekstilaatan korkeus
  }
  const valo = valaistus(k), palavat = valo ? spotit(valo, hahmot) : [];
  const piirto = [], avain = [k.valoNro, ...palavat.flatMap(p => [p.L.x, p.L.y, p.a]), nro, s, vasen, yla, nimi, k.savy, laji, kuvaus.vasen, seuraava && muoto && muoto.c, nousut.length && performance.now()];
  const lisaa = (q, r, h, jalat, tarkka) => { const m = q.m; const a = alue(r, h);
    const x = Math.floor(r.x - h.x * r.koko), y = Math.floor(r.y - h.y * r.koko), edessa = peitto(m, k, x, y, Math.ceil(h.c.width * r.koko) + 1, Math.ceil(h.c.height * r.koko) + 1, r.etaisyys, jalat);
    const spotti = palavat.find(p => p.id === q.id), c = valo ? valaistuHahmo(h.m ? h : m, h.c, valo, q.L, spotti) : h.c;   // h.m = tuulettimen ruutu
    piirto.push({ c, hehku: h.hehku, a, edessa, etaisyys: r.etaisyys, tarkka, m }); avain.push(h.c, hahmonValo, a.x, a.y, edessa && edessa.nro); };
  const alue = (r, h) => { const x = Math.round((r.x - h.x * r.koko - vasen) * s), y = Math.round((r.y - h.y * r.koko - yla) * s), w = Math.round(h.c.width * r.koko * s), hh = Math.round(h.c.height * r.koko * s);
    return { x, y, w, h: hh, ulkona: x >= W || y >= H || x + w <= 0 || y + hh <= 0 }; };
  for (const q of hahmot) {
    const r = q.r; if (r.w <= 0) continue;   // kameran takana
    // Kuvan ulkopuolella olevaa ei piirretä eikä animoida: riittää, että sen edellinen kuva samassa asennossa on ulkona.
    if (q.m.kuva && q.m.toiminnot === q.vis._avatarImage?._actions && alue(r, q.m.kuva).ulkona) continue;
    const h = mallinKuva(q.m, q.vis, k.kierto); if (!h || alue(r, h).ulkona) continue;
    lisaa(q, r, h, q.z - (q.vis._postureOffset || 0) * PIKSELI, N && q === kohde);
  }
  const alat = [], pyorivat = (e.getRoomObjects(HUONE, 10) || []).filter(o => o && o.type === TUULETIN);
  for (const o of pyorivat) { const L = o.getLocation(), r = kuvaan(k, L.x, L.y, L.z); if (r.w <= 0) continue; const h = tuulettimenKuva(o, k.kierto); if (h && !alue(r, h).ulkona) { const i = avain.length; lisaa({ id: o.id, L, m: h.m }, r, h, L.z, false); alat.push({ i, n: avain.length, a: piirto[piirto.length - 1].a }); } }
  for (const id of tuulettimet.keys()) if (!pyorivat.some(o => id.startsWith(o.id + '/'))) tuulettimet.delete(id);
  Object.assign(tila, { kamera: nro + 1, malli: malli && malli.id, nimi, laji, suurennos: N, mallit: lavalla.map(q => q.id), hahmoja: hahmot.length, kuvassa: piirto.length, luvut: pisteet && { ...pisteet }, nousut: nousut.map(q => '+' + q.arvo + ' x' + q.n) });
  // Kun vain tuulettimen oma ruutu on vaihtunut, piirretään vain sen alue: muu kuva on ennallaan.
  let osat = null;
  if (viimeksi && viimeksi.length === avain.length) { const erot = []; for (let i = 0; i < avain.length; i++) if (avain[i] !== viimeksi[i]) erot.push(i); if (!erot.length) return true;
    if (alat.length === viimeAlat.length && alat.every((q, j) => q.i === viimeAlat[j].i && q.n === viimeAlat[j].n)) { const j = erot.map(i => alat.findIndex(q => i >= q.i && i < q.n)); if (!j.includes(-1)) osat = [...new Set(j)].flatMap(v => [alat[v].a, viimeAlat[v].a]); } }
  viimeksi = avain; viimeAlat = alat; if (osat) tila.osia++; else tila.piirrot++;
  const osuu = a => !osat || osat.some(q => a.x < q.x + q.w && q.x < a.x + a.w && a.y < q.y + q.h && q.y < a.y + a.h);
  if (osat) osat.push(...nuolet.filter(osuu)); nuolet = [];
  // Edessä olevat kalusteet leikataan pois kuvasta itsestään. Jos ne piirrettäisiin sen päälle uudestaan, pala peittäisi myös valokiekon ja keilat.
  const leikattu = (c, a, q, tarkka) => { const x = Math.max(0, a.x), y = Math.max(0, a.y); return { x, y, t: arkille(Math.min(W, a.x + a.w) - x, Math.min(H, a.y + a.h) - y, t => {
    ax.setTransform(1, 0, 0, 1, t.x - x, t.y - y); ax.imageSmoothingEnabled = !tarkka; ax.drawImage(c, a.x, a.y, a.w, a.h); ax.imageSmoothingEnabled = true;
    ax.globalCompositeOperation = 'destination-out'; ax.drawImage(q.c, 0, 0, q.w, q.h, (q.x - vasen) * s, (q.y - yla) * s, q.w * s, q.h * s); }) }; };
  const piirraKuva = (p, c, lahto, tarkka, tapa) => { cx.globalCompositeOperation = tapa; if (lahto) arkilta(lahto.t, lahto.x, lahto.y); else { cx.imageSmoothingEnabled = !tarkka; cx.drawImage(c, p.a.x, p.a.y, p.a.w, p.a.h); cx.imageSmoothingEnabled = true; } cx.globalCompositeOperation = 'source-over'; };
  tyot = []; const lavalle = palavat.map(p => piirraKiekko(k, valo, p, vasen, yla, s, osuu)), kuvassa = piirto.filter(p => osuu(p.a)).sort((a, b) => b.etaisyys - a.etaisyys);   // kaukaisin ensin
  for (const p of kuvassa) if (p.edessa) { p.lahto = leikattu(p.c, p.a, p.edessa, p.tarkka); if (p.hehku) p.hehkuLahto = leikattu(p.hehku, p.a, p.edessa, false); }
  teeArkki();
  cx.save(); try { if (osat) { cx.beginPath(); for (const q of osat) cx.rect(q.x, q.y, q.w, q.h); cx.clip(); }
  cx.imageSmoothingEnabled = true; cx.drawImage(k.valaistu || k.tausta, vasen, yla, W / s, H / s, 0, 0, W, H);
  if (palavat.length) { for (const f of lavalle) if (f) f(); piirraKeilat(k, valo, palavat, vasen, yla, s, !!osat); }
  for (const p of kuvassa) { piirraKuva(p, p.c, p.lahto, p.tarkka, 'source-over'); if (p.hehku) piirraKuva(p, p.hehku, p.hehkuLahto, false, 'lighter'); }
  // Tekstit yläreunassa: alhaalla ovat lähimpien penkkien kyltit.
  const nakyy = pisteet && laji !== 'top' && laji !== 'tulos', vas = nakyy && kuvaus.vasen, oikea = nakyy && !vas ? taulunX(lapunLeveys()) - 8 : W - 8;
  const laatta = (t, x) => { cx.font = 'bold 18px Ubuntu,sans-serif'; const w = Math.min(oikea - x - 14, cx.measureText(t).width); tausta(x, 8, w + 14, 26); teksti(t, x + 7, 22, 18, '#fff', w); return x + w + 20; };
  const x = laatta('CAM ' + (nro + 1), vas ? lapunLeveys() + 16 : 8); if (laji === 'top') laatta('Top 3', x); else if (nimi) laatta(nimi, x);
  if (nakyy) piirraPisteet(pisteet);
  if (laji === 'tulos') piirraTulos(pisteet);
  if (laji === 'top') piirraKarki();
  if (laji === 'seuraava' && seuraava) piirraSeuraava(seuraava, muoto && muoto.avain === seuraava.figure + '/' + seuraava.sukupuoli ? muoto : null);
  piirraNousut(performance.now());
  } finally { cx.restore(); }
  return true;
};

// ---- paikka ----
const PAIKKAMERKIT = new Set(['place_holder', 'place_holder_wall', 'place_holder_pet']);
let huoneValmis = false, valmiitRuudut = new WeakMap();
const nollaaValmius = () => { huoneValmis = false; valmiitRuudut = new WeakMap(); };
const lattiaValmis = rc => {
  const o = e.getRoomObject && e.getRoomObject(HUONE, -1, 0), vis = o && o.visualization;
  if (!vis || typeof vis.getSprite !== 'function') return false;
  for (let i = 0; i < (vis.totalSprites || 0); i++) {
    const sp = vis.getSprite(i);
    if (!sp || !sp.visible || !sp.texture || !(sp.texture.width > 1)) continue;
    if (/^plane\.floor@/.test(sp.tag || '')) return !rc || !rc._displaySprites || rc._displaySprites.has(sp);
  }
  return false;
};
const ruutuValmis = (o, rc) => {
  if (!o || o.isReady === false) return false;
  const vis = o.visualization;
  if (!vis || !vis.asset || !vis.asset.name || PAIKKAMERKIT.has(vis.asset.name) || typeof vis.getSprite !== 'function') return false;
  if (valmiitRuudut.get(o) === vis) return true;
  for (let i = 0; i < (vis.totalSprites || 0); i++) {
    const sp = vis.getSprite(i);
    if (!sp || !sp.visible || !sp.texture || !(sp.texture.width > 1)) continue;
    if (!rc || !rc._displaySprites || rc._displaySprites.has(sp)) { valmiitRuudut.set(o, vis); return true; }
  }
  return false;
};
let kangasMuisti = null, esineId = null, ala = '', muunnos = '', nakyy = false;
const kanvas = () => { if (kangasMuisti && kangasMuisti.isConnected) return kangasMuisti;
  for (const c of document.querySelectorAll('.roomView-background > canvas')) if (typeof c.onmousedown === 'function') return (kangasMuisti = c); return null; };
const esine = () => { const o = esineId !== null && e.getRoomObject(HUONE, esineId, 10); if (o) return o;
  const uusi = (e.getRoomObjects(HUONE, 10) || []).find(q => q && q.type === KANGAS); esineId = uusi ? uusi.id : null; return uusi || null; };
const nayta = v => { if (v !== nakyy) { nakyy = v; kerros.style.display = v ? '' : 'none'; if (!v) vihje.style.display = 'none'; } };

// ---- hiiri Top-ruudun "?"-rivillä: miksi sija on auki ----
const vihje = document.createElement('div');
vihje.style.cssText = 'position:fixed;left:0;top:0;display:none;pointer-events:none;z-index:21;max-width:260px;padding:5px 8px;border-radius:4px;background:rgba(0,0,0,.85);color:#fff;font:13px Ubuntu,sans-serif';
document.body.append(vihje);
let hiiri = null;   // hiiren paikka, kun se on huoneen päällä eikä ikkunan tai valikon
const osoita = t => { hiiri = t.target === kangasMuisti ? { x: t.clientX, y: t.clientY } : null; }, lahti = () => { hiiri = null; };
window.addEventListener('mousemove', osoita, { capture: true, passive: true });
document.documentElement.addEventListener('mouseleave', lahti);
// x, y, w, h = kankaan ruutu näytöllä (yläreuna laskee puolet leveydestään): hiiren paikka lasketaan takaisin TV-kuvan pisteeksi.
const paivitaVihje = (x, y, w, h) => { let rivi = null;
  if (hiiri && kuvaus.laji === 'top') { const u = (hiiri.x - x) / w * W, v = (hiiri.y - y - (hiiri.x - x) / 2) / h * H, x0 = taulunX(TAULUT.top); if (u >= x0 && u < x0 + TAULUT.top) rivi = karki.rivit[Math.floor((v - KARKI.y) / KARKI.vali + 0.5)]; }
  const t = rivi && !rivi.asu && rivi.selitys || ''; if (t !== vihje.textContent) vihje.textContent = t; vihje.style.display = t ? '' : 'none';
  if (t) { vihje.style.left = Math.min(hiiri.x + 14, innerWidth - vihje.offsetWidth - 4) + 'px'; vihje.style.top = Math.min(hiiri.y + 18, innerHeight - vihje.offsetHeight - 4) + 'px'; } };

const paivita = () => {
  if (!paalla) return;
  try {
    if (Number(e.activeRoomId) !== HUONE) { nollaaValmius(); return nayta(false); }
    const c = e._activeRoomActiveCanvas >= 0 ? e._activeRoomActiveCanvas : 1;   // DarkUI:n huonekangas on 1
    const cv = kanvas(), o = esine(), rc = e.getRoomInstanceRenderingCanvas(HUONE, c), geo = e.getRoomInstanceGeometry(HUONE, c);
    if (!cv || !o || !rc || !geo || o.getDirection().x % 360 !== 0) return nayta(false);
    if (!huoneValmis) huoneValmis = lattiaValmis(rc);
    if (!huoneValmis || !ruutuValmis(o, rc)) return nayta(false);
    const r = cv.getBoundingClientRect(), a = r.left + ',' + r.top + ',' + r.width + ',' + r.height;
    if (a !== ala) { ala = a; Object.assign(kerros.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }
    // Sama laskenta kuin 1161.js:n ruudulle(), mutta kameran paikka luetaan siitä, mihin peli viimeksi piirsi huoneen (_display).
    const kx = r.width / (rc.width / rc.scale), ky = r.height / (rc.height / rc.scale), p = geo.getScreenPoint(o.getLocation()), s = rc.scale * geo.scale / 64;
    const x = (p.x * rc.scale + rc.width / 2 + rc._display.x + RUUTU.x * s) * kx, y = (p.y * rc.scale + rc.height / 2 + rc._display.y + RUUTU.y * s) * ky;
    const w = RUUTU.w * s * kx, h = RUUTU.h * s * ky;
    if (x > r.width || x + w < 0 || y > r.height || y + h + w / 2 < 0) return nayta(false);   // kangas ei ole näkyvissä: ei piirretä
    if (!paivitaKuva(rc._renderTimestamp)) return nayta(false);
    const m = 'matrix(' + [w / W, w / 2 / W, 0, h / H, x, y].join() + ')';
    if (m !== muunnos) { muunnos = m; kuva.style.transform = m; }
    nayta(true); paivitaVihje(r.left + x, r.top + y, w, h);
  } catch (x) { nayta(false); if (!tila.virhe) { tila.virhe = String(x && x.stack || x); console.error('tv1161:', x); } }
};
// Päivitys ajetaan samassa kuvassa pelin piirron jälkeen, muuten kuva jää raahatessa kankaasta jälkeen. Piirtovuorojen järjestykseen ei voi luottaa,
// koska peli varaa omansa ajastimella (TickerFramePacing.ts). Selain ajaa koon tarkkailijan aina kaikkien piirtovuorojen jälkeen ja ennen kuin
// kuva näytetään, joten joka kuvalla vaihdetaan yhden näkymättömän elementin leveys ja päivitys tehdään sen tarkkailijassa.
const anturi = document.createElement('div');
anturi.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;contain:strict;visibility:hidden;pointer-events:none';
kerros.before(anturi);
const tarkkailija = new ResizeObserver(paivita);
tarkkailija.observe(anturi);
let leveys = 1;
const vuoro = () => { raf = requestAnimationFrame(vuoro); if (Number(e.activeRoomId) !== HUONE) { nollaaValmius(); return nayta(false); } leveys = 3 - leveys; anturi.style.width = leveys + 'px'; };

function pois() {
  if (!paalla) return;
  paalla = false;
  cancelAnimationFrame(raf); tarkkailija.disconnect(); anturi.remove(); tilaa(null);
  for (const id of [...mallit.keys()]) { try { poistaMalli(id); } catch (x) {} }
  for (const k of KAMERAT) for (const im of [k.tausta, k.etaisyydet]) if (im) { im.onload = null; im.src = ''; }
  window.removeEventListener('mousemove', osoita, { capture: true }); document.documentElement.removeEventListener('mouseleave', lahti);
  kerros.remove(); vihje.remove();
  if (window.tv1161 === api) delete window.tv1161;
}
const api = window.tv1161 = { pois, tila };
raf = requestAnimationFrame(vuoro);
return pois;
