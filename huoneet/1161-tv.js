// Huone 1161 (Robon Catwalk): valkokankaalla suora "kameran kuva" muotinäytöksestä. Kuvassa ovat lavan malli ja kaikki huoneen pelaajat samoissa
// asuissa, asennoissa ja paikoissa, kolmesta kamerasta nähtynä. Vain katsojan ruudulla, ei paketteja palvelimelle.
// Tausta on valmis kuva tyhjästä huoneesta (kuvat/1161-tv-c<n>.webp), ja hahmot piirretään sen päälle kameran samalla kuvauksella (KAMERAT[n].pv).
// Kalusteet peittävät takanaan olevat hahmot: kuvat/1161-tv-c<n>-syvyys.webp kertoo, kuinka kaukana kamerasta kukin taustan piste on.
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
const KUVAT = 'https://nipanii.github.io/huone-efektit/kuvat/1161-tv-c';   // uudet kuvat aina uudella nimellä: selain muistaa vanhan vielä julkaisun jälkeen
// pv = kameran projektio x näkymä (sarakkeittain, akselit x, korkeus, y), polttoväli kuvapisteinä, kierto = montako kahdeksasosaa mallia käännetään
//   verrattuna pelin omaan kulmaan, syvyys = syvyyskuvan sävyjen 0 ja 254 etäisyydet ruutuina (255 = tyhjää). Laskettu samassa ajossa kuin kuvat,
//   joten ne vaihdetaan aina yhdessä.
const KAMERAT = [
  { w: 640, h: 420, kierto: -2, fov: 52.9, syvyys: [-1.4132, 11.8116], pv: [0.9327554, 0.4739991, 0.6667764, 0.6666282, 0, 1.895013, -0.3335612, -0.3334871, 0.9327554, -0.4739991, -0.6667764, -0.6666282, -16.7896, -5.496521, 5.268305, 5.467113] },
  { w: 640, h: 420, kierto: 2, fov: 48.2, syvyys: [-3.5347, 15.1421], pv: [-1.037372, -0.7017741, -0.6337456, -0.6336048, 0, 2.00315, -0.4440468, -0.4439481, -1.037372, 0.7017741, 0.6337456, 0.6336048, 23.85955, -4.10713, 8.523023, 8.721107] },
  { w: 640, h: 420, kierto: -1, fov: 48.4, syvyys: [-18.4993, -0.9995], pv: [1.460222, 0, 0, 0, 0, 2.031715, -0.4078511, -0.4077605, 0, -0.9073082, -0.9132919, -0.9130889, -16.06245, 9.157668, 21.68997, 21.88513] },
];
const KORKEUS = 110;               // seisovan hahmon korkeus kuvassaan, px
const PIKSELI = 1 / 39;            // hahmokuvan pikseli ruutuina, sama kuin taustojen piirrossa (1167-3d-nakyma.js SC)
// Tuomarinpöydän pokaali, mikit ja samppanja-astia peittävät lavan mallia: silloin ne piirretään sen päälle läpikuultavina (kp 25.12.2026 08:20 "tehää siit
// semi-transparent" · "sama mikin kaa"). Esineen ruutu, pöydän korkeus ja kuvan mitat pikseleinä samasta kalustuksesta kuin taustakuvat.
const LAPIKUULTAVAT = [{ x: 9, y: 16, z: 1, w: 26, h: 45 }, { x: 10, y: 16, z: 1, w: 26, h: 63 }, { x: 11, y: 16, z: 1, w: 26, h: 35 }, { x: 12, y: 16, z: 1, w: 24, h: 40 }], PEITTAVYYS = 0.3;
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
const tila = { kamera: 0, malli: null, nimi: '', mallit: [], piirrot: 0, virhe: null };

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
  k.etaisyydet = hae('-syvyys', im => { k.savy = Uint8Array.from(pisteet(im), v => v & 255); k.lapi = lapikuultavat(k); });
  k.pala = new ImageData(k.w, k.h); k.palaVari = new Uint32Array(k.pala.data.buffer);
}
let viimeksi = null;               // viimeksi piirretyn kuvan avain; null = piirrä uudelleen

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
// Taustan pisteet, joissa näkyy läpikuultava esine: esineen kuvan alalla ja samalla etäisyydellä kuin esineen ruutu.
const lapikuultavat = k => { const ulos = new Uint8Array(k.w * k.h), [s0, s1] = k.syvyys;
  for (const { x, y, z, w, h } of LAPIKUULTAVAT) { const r = kuvaan(k, x, y, z); if (r.w <= 0) continue;
    const savy = (r.etaisyys - s0) / (s1 - s0) * 254, vara = 2 * RAKO / (s1 - s0) * 254, x0 = Math.max(0, Math.floor(r.x - w / 2 * r.koko)), x1 = Math.min(k.w, r.x + w / 2 * r.koko + 1);
    for (let j = Math.max(0, Math.floor(r.y - h * r.koko)); j < Math.min(k.h, r.y + 1); j++) for (let i = x0; i < x1; i++) if (Math.abs(k.savy[j * k.w + i] - savy) <= vara) ulos[j * k.w + i] = 1; }
  return ulos; };
// Hahmon eteen jäävät taustan pisteet omaksi kuvakseen (null = mitään ei ole edessä). Piste on edessä, kun se on lähempänä kuin hahmo ja jalkojen
// tasoa ylempänä: lattia ja lava hahmon edessä eivät peitä jalkoja. Lasketaan uudestaan vain, kun hahmo tai kamera on siirtynyt.
const peitto = (m, k, x, y, w, h, etaisyys, jalat) => {
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(k.w, x + w), y1 = Math.min(k.h, y + h);
  if (!k.savy || !k.vari || x1 <= x0 || y1 <= y0) return null;
  const v = m.peitto;
  if (v && v.k === k && v.x === x && v.y === y && v.w === w && v.h === h && v.etaisyys === etaisyys && v.jalat === jalat) return v.kuva;
  const { savy, vari, palaVari: ulos } = k, lapi = m.lava ? k.lapi : null, alfa = Math.round(PEITTAVYYS * 255) << 24; let osui = false;
  for (let j = y0; j < y1; j++) {
    const raja = peitonRaja(k, etaisyys, jalat, j);
    for (let i = j * k.w + x0, loppu = j * k.w + x1; i < loppu; i++) if (savy[i] < raja) { ulos[i] = lapi && lapi[i] ? vari[i] & 0xffffff | alfa : vari[i]; osui = true; } else ulos[i] = 0;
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
  // Sama avain kuin pelin omassa kuvamuistissa: jo piirrettyä vaihetta ei piirretä eikä lueta näytönohjaimelta uudestaan.
  const pohja = o._structure.getCanvas(o._scale, o._mainAction.definition.geometryType), kuvaAvain = o.getFrameKey(pohja, o.collectBodyPartImages('full'));
  let c = kuvaAvain && m.kuvat.get(kuvaAvain);
  if (!c) { const r = renderoija(), t = r && o.processAsTexture('full', false); if (!t) { m.avain = ''; return null; } c = r.texture.generateCanvas(t); if (kuvaAvain) m.kuvat.set(kuvaAvain, c); }
  const [sx = 0, sy = 0] = o.getCanvasOffsets() || [];   // sijoitus kuten AvatarVisualization.ts: kuvan alareuna 16 px ruudun keskikohdan alla
  return (m.kuva = { c, x: c.width / 2 - sx, y: c.height - 16 - sy - (vis._postureOffset || 0) });
};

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
  viimeksi = null;
};
const tilaa = n => { if (n === tilattu) return; if (tilattu && tilattu.viestit) tilattu.viestit.delete(otaViesti); tilattu = n || null; tapahtuma = null; luvut.clear();
  if (n && n.viestit) { n.viestit.add(otaViesti); if (n.viesti) otaViesti(n.viesti); } };

const teksti = (s, x, y, koko, vari = '#fff', leveys = W, tasaus = 'left') => { cx.font = `bold ${koko}px Ubuntu,sans-serif`; cx.textBaseline = 'middle'; cx.textAlign = tasaus; cx.fillStyle = vari; cx.fillText(s, x, y, leveys); };
const tausta = (x, y, w, h) => { cx.fillStyle = 'rgba(0,0,0,.65)'; cx.fillRect(x, y, w, h); };
const pilkku = v => v.toFixed(1).replace('.', ','), aania = n => n + (n === 1 ? ' ääni' : ' ääntä');
// Taulu on oikeassa reunassa, tai vasemmassa, jos malli ei muuten mahdu sen viereen (kp 25.12.2026 07:50 "scoreboard blockaa hahmon sii laval").
// Puoli päätetään otoksen alussa (kuvaus.vasen) ja koskee kaikkia otoksen tauluja. TAULUT = otokset, joiden levein taulu on muu kuin pistelappu.
const LAPPU = 146, TAULUT = { tulos: 236, top: 300, seuraava: 200 };
const taulunX = w => (kuvaus.vasen ? 8 : W - w - 8);
// Hahmon puolikas leveys, px: LEVEA = koko kuvapohja (90 x 130), siihen mahtuvat levein siipi ja hattu; RUNKO = kolme asua neljästä kokonaan
// (mitattu 4144 asukuvasta). Leveälle varataan tila, kun taustakuva riittää; rungon eteen taulu ei tule koskaan.
const LEVEA = 45, RUNKO = 28;
const piirraNuoli = (x, y, s, koko) => { cx.fillStyle = s > 0 ? SAVYT[5] : SAVYT[1]; cx.beginPath(); cx.moveTo(x, y - 1.2 * koko * s); cx.lineTo(x + koko, y + 0.8 * koko * s); cx.lineTo(x - koko, y + 0.8 * koko * s); cx.fill(); };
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
const JARJESTYKSET = (() => { const ulos = [], jatka = (alku, loput) => { if (!loput.length) ulos.push(alku); loput.forEach((v, i) => jatka([...alku, v], loput.filter((_, j) => j !== i))); }; jatka([], ['kasvot', 'koko', 'selka']); return ulos; })();
const ETU = 3, TAKA = 7;           // hahmon suunta kuvassa: 3 = kohti kameraa, 7 = selin
// Lähikuvan rajaus hahmon pikseleinä jaloista ylöspäin (ylä, ala) ja suurennokset, jotka vuorottelevat asusta toiseen.
const LAHI = { kasvot: { osa: [-92, -32], koot: [5, 6] } };
let ohjelma = null, kuvaus = { avain: '' }, yleisokuva = null, muoto = null;
const ohjelmaan = a => {
  const avain = a.asu + '/' + a.alku, tulos = tulosNyt(a.asu), kesto = Math.min(a.jana.verho[2] ? a.jana.verho[2][0] : a.jana.kesto, tulos ? tulos.alku - a.alku : Infinity), vuoro = Math.floor(a.alku / 1000);
  if (ohjelma && ohjelma.avain === avain) {
    if (ohjelma.kesto !== kesto && a.t < Math.min(kesto, ohjelma.kesto)) ohjelma.alut = ohjelma.alut.map(v => (v > a.t ? a.t + (v - a.t) * (kesto - a.t) / (ohjelma.kesto - a.t) : v));   // aika muuttui: loput otokset sen mukaan
    ohjelma.kesto = kesto; return ohjelma;
  }
  yleisokuva = null;
  return (ohjelma = { avain, asu: a.asu, kesto, vuoro, yleiso: false, lajit: ['laaja', ...JARJESTYKSET[vuoro % JARJESTYKSET.length], 'lisa', 'seuraava'], alut: [0, ...OSUUDET.slice(0, -1)].map(v => v * kesto) });
};
const tulosNyt = asu => { const n = tilattu && tilattu.viesti && tilattu.viesti.naytos, t = n && n.tulos; return t && t.asu === asu ? t : null; };
// Kamera, josta hahmon haluttu puoli näkyy ja jossa kalusteet peittävät rajattua osaa vähiten. Näytöksen mallin paikat ja suunnat koko otoksen
// ajalta tulevat aikajanasta (hetket), joten kamera ei jää kuvaamaan selkää, kun malli kääntyy. null = hahmo ei ole kokonaan minkään kuvassa.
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
const rajat = h => { const { width: w, height: hh } = h.c, d = h.c.getContext('2d').getImageData(0, 0, w, hh).data; let x0 = w, x1 = 0, y0 = hh, y1 = 0;
  for (let i = 3, n = 0; i < d.length; i += 4, n++) if (d[i]) { const x = n % w, y = (n - x) / w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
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
const haeKarki = () => { karki = { rivit: null }; const oma = karki, os = tilattu && tilattu.osoite && tilattu.osoite(); if (!os) return;
  // Listalla ovat vain asut, joiden sija on niiden oma: ensimmäinen jaettu sija päättää listan (kp 25.12.2026 08:27 "pitäskö vaa pudottaa jos ei oo
  // selkeesti erottuva score"). Ilman listaa otos on tavallinen laaja kuva.
  fetch(os + '/tulokset').then(r => r.json()).then(t => { const a = t.filter(q => q.n), loppu = a.findIndex(q => q.jaettu); oma.rivit = a.slice(0, loppu < 0 ? 3 : Math.min(3, loppu)); viimeksi = null; }).catch(() => {}); };
const piirraKarki = () => { const w = TAULUT.top, x = taulunX(w), n = karki.rivit.length; tausta(x, 44, w, 50 + 36 * n); teksti(n > 1 ? 'Top ' + n : 'Paras asu', x + 14, 68, 32, SAVYT[3]);
  karki.rivit.forEach((r, i) => { const y = 104 + i * 36; teksti((r.sija || i + 1) + '.', x + 14, y, 26, SAVYT[3]); teksti(r.nimi, x + 46, y, 26, '#fff', 186); teksti(pilkku(r.ka), x + 290, y, 26, '#fff', 60, 'right'); }); };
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
    if (yleisokuva && !hahmot.some(q => q.id === yleisokuva.id && q.o.model.getValue('figure_sign') === 5)) {   // kyltti laskettiin: kesken jääneet otokset loppuajalle
      const jaljella = s.lajit.slice(yleisokuva.i).filter(v => v !== 'laaja' && v !== 'lisa'); yleisokuva = null;
      if (asu.t < s.kesto) { s.lajit = jaljella; s.alut = jaljella.map((_, j) => asu.t + (s.kesto - asu.t) * j / jaljella.length); i = 0; }
    }
    for (const q of hahmot) { const viisi = !KAVELIJAT.includes(q.id) && q.o.model.getValue('figure_sign') === 5;
      if (viisi && !q.m.viisi && !s.yleiso && !yleisokuva && asu.t < s.kesto && sopivaKamera(q, ETU, [-150, -60])) { yleisokuva = { id: q.id, i }; s.yleiso = true; }
      q.m.viisi = viisi; }
    const tulos = tulosNyt(asu.asu), kello = tulos && n.kello(), tulosta = tulos && pisteet && kello >= tulos.alku && kello < tulos.loppu;
    if (tulosta) { laji = 'tulos'; yleisokuva = null; } else if (asu.t < s.kesto) laji = s.lajit[i];
    if (laji === 'lisa') {
      if (!s.lisa) { s.lisa = s.vuoro % 2 ? 'top' : 'laaja'; if (s.lisa === 'top') haeKarki(); }
      laji = s.lisa === 'top' && karki.rivit && karki.rivit.length ? 'top' : 'laaja';
    }
    if (i >= s.lajit.length - 2 && n.seuraava) { seuraava = n.seuraava(); if (seuraava) muotokuva(kohde.vis._data, seuraava); }   // vaatteet latautuvat ennen otosta
    if (yleisokuva) { laji = 'yleiso'; kohde = hahmot.find(q => q.id === yleisokuva.id); }
    const avain = s.avain + '/' + (yleisokuva ? 'yleiso' : i) + '/' + laji;
    if (kuvaus.avain !== avain) { const jaljella = (tulosta ? tulos.loppu - asu.alku : s.alut[i + 1] || s.kesto) - asu.t;
      const hetket = kpl => (asu.jana && !yleisokuva && n.kohta ? Array.from({ length: kpl }, (_, j) => n.kohta(asu.jana, asu.t + jaljella * j / (kpl - 1))) : null);
      kuvaus = { avain, laji, kamera: null, vuoro: s.vuoro + i, hetket: hetket(HETKIA), matka: hetket(2 + Math.ceil(Math.abs(jaljella) / 50)) }; }   // matka = paikat 50 ms:n välein, kävelyssä 0,1 ruutua
  } else { ohjelma = null; yleisokuva = null; kuvaus = { avain: '', laji }; }

  // Kamera ja rajaus: s = kuvapisteitä taustan pikseliä kohden
  let nro = kohde ? kameraKohdalle(kohde.y) : 0, lahi = null;
  if (['kasvot', 'koko', 'selka', 'yleiso', 'top', 'tulos'].includes(laji)) {
    const osa = laji === 'yleiso' ? [-150, -60] : (LAHI[laji] || { osa: [-KORKEUS, 6] }).osa, istuu = kohde.vis._posture === 'sit';
    if (kuvaus.kamera === null || !mahtuu(KAMERAT[kuvaus.kamera], paikka(KAMERAT[kuvaus.kamera], kohde.o, kohde.L, istuu)))
    { const v = sopivaKamera(kohde, laji === 'selka' ? TAKA : laji === 'yleiso' ? ETU : ETU + [0, -1, 1][kuvaus.vuoro % 3], osa, kuvaus.hetket); kuvaus.kamera = v && v.i; }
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
    kuvaus.vasen = laji === 'top' ? v <= o : v < o; kuvaus.kerroin = Number.isFinite(Math.min(v, o)) ? Math.min(v, o) : 1; };
  if (lahi) {
    const h = mallinKuva(kohde.m, kohde.vis, k.kierto), r = kohde.r;
    if (h) {
      if (!kuvaus.osa) {   // rajaus päätetään otoksen alussa, jotta se ei nytkähdä eleen mukana
        const l = LAHI[lahi], b = l ? null : rajat(h);
        kuvaus.osa = l ? l.osa : lahi === 'yleiso' ? [b.yla, b.yla + (H - 60) / 3] : [b.yla, b.ala];
        N = l ? l.koot[kuvaus.vuoro % l.koot.length] : lahi === 'yleiso' ? 3 : Math.max(1, Math.floor((H - 16) / (b.ala - b.yla)));
        while (N / r.koko < pienin) N++;
        kuvaus.N = N;
      }
      N = kuvaus.N; while (N / r.koko < pienin) N++;
      s = N / r.koko; const [a, b] = kuvaus.osa;
      valitsePuoli(kuvaus.matka ? kuvaus.matka.map(v => kuvaan(k, v.x, v.y, kohde.z)).map(r => [k, r, N / r.koko]) : [[k, r, s]]);
      const kohdassa = (W - varattu) / 2 + (kuvaus.vasen ? varattu : 0);   // taulun viereen jäävän alueen keskelle
      vasen = valissa(r.x - kohdassa / s, 0, k.w - W / s); yla = valissa(r.y + (a + b) / 2 * r.koko - H / 2 / s, 0, k.h - H / s);
    }
  }
  if (!N) {
    // Laaja rajaus: malli on kuvan keskimmäisessä kolmanneksessa, taulun vieressä ja kokonaan näkyvissä, ja sen puitteissa kuva kääntyy yleisöön päin, jotta
    // penkeillä nostetut kyltit näkyvät.
    const t = kuvaan(k, kohta.x, kohta.y, kohta.z), yleiso = hahmot.filter(q => q !== kohde && !q.m.lava && q.r.w > 0 && q.r.x > 0 && q.r.x < k.w && q.r.y > 0 && q.r.y < k.h).map(q => q.r);
    const ka = (f, oletus) => (yleiso.length ? yleiso.reduce((a, r) => a + f(r), 0) / yleiso.length : oletus), keski = r => r.y - KORKEUS / 2 * r.koko;
    valitsePuoli(kuvaus.matka ? kuvaus.matka.map(v => { const k = KAMERAT[kameraKohdalle(v.y)]; return [k, kuvaan(k, v.x, v.y, kohta.z), 1]; }) : [[k, t, 1]]);
    let a = W / 3, b = W * 2 / 3; if (varattu) { s = kuvaus.kerroin; const p = varattu + LEVEA * t.koko * s; if (kuvaus.vasen) { a = Math.max(a, p); b = Math.max(a, b); } else { b = Math.min(b, W - p); a = Math.min(a, b); } }   // mallin jalat välillä a-b
    vasen = Math.round(valissa(valissa(ka(r => r.x, t.x) - W / 2 / s, t.x - b / s, t.x - a / s), 0, k.w - W / s));
    yla = Math.round(valissa(valissa(ka(keski, keski(t)) - H / 2 / s, t.y + (30 - H) / s, t.y - KORKEUS * t.koko - 30 / s), 0, k.h - H / s));   // 30 = tekstilaatan korkeus
  }
  const piirto = [], avain = [nro, s, vasen, yla, nimi, k.savy, laji, kuvaus.vasen, seuraava && muoto && muoto.c, nousut.length && performance.now()];
  const lisaa = (m, r, h, jalat, tarkka) => { const a = alue(r, h);
    const x = Math.floor(r.x - h.x * r.koko), y = Math.floor(r.y - h.y * r.koko), edessa = peitto(m, k, x, y, Math.ceil(h.c.width * r.koko) + 1, Math.ceil(h.c.height * r.koko) + 1, r.etaisyys, jalat);
    piirto.push({ c: h.c, a, edessa, etaisyys: r.etaisyys, tarkka }); avain.push(h.c, a.x, a.y, edessa && edessa.nro); };
  const alue = (r, h) => { const x = Math.round((r.x - h.x * r.koko - vasen) * s), y = Math.round((r.y - h.y * r.koko - yla) * s), w = Math.round(h.c.width * r.koko * s), hh = Math.round(h.c.height * r.koko * s);
    return { x, y, w, h: hh, ulkona: x >= W || y >= H || x + w <= 0 || y + hh <= 0 }; };
  for (const q of hahmot) {
    const r = q.r; if (r.w <= 0) continue;   // kameran takana
    // Kuvan ulkopuolella olevaa ei piirretä eikä animoida: riittää, että sen edellinen kuva samassa asennossa on ulkona.
    if (q.m.kuva && q.m.toiminnot === q.vis._avatarImage?._actions && alue(r, q.m.kuva).ulkona) continue;
    const h = mallinKuva(q.m, q.vis, k.kierto); if (!h || alue(r, h).ulkona) continue;
    lisaa(q.m, r, h, q.z - (q.vis._postureOffset || 0) * PIKSELI, N && q === kohde);
  }
  Object.assign(tila, { kamera: nro + 1, malli: malli && malli.id, nimi, laji, suurennos: N, mallit: lavalla.map(q => q.id), hahmoja: hahmot.length, kuvassa: piirto.length, luvut: pisteet && { ...pisteet }, nousut: nousut.map(q => '+' + q.arvo + ' x' + q.n) });
  if (viimeksi && viimeksi.length === avain.length && avain.every((v, i) => v === viimeksi[i])) return true;
  viimeksi = avain; tila.piirrot++;
  cx.imageSmoothingEnabled = true; cx.drawImage(k.tausta, vasen, yla, W / s, H / s, 0, 0, W, H);
  for (const { c, a, edessa: q, tarkka } of piirto.sort((a, b) => b.etaisyys - a.etaisyys)) {   // kaukaisin ensin, ja jokaisen päälle heti sen edessä olevat kalusteet
    cx.imageSmoothingEnabled = !tarkka; cx.drawImage(c, a.x, a.y, a.w, a.h); cx.imageSmoothingEnabled = true;
    if (q) cx.drawImage(q.c, 0, 0, q.w, q.h, (q.x - vasen) * s, (q.y - yla) * s, q.w * s, q.h * s);
  }
  // Tekstit yläreunassa: alhaalla ovat lähimpien penkkien kyltit.
  const nakyy = pisteet && laji !== 'top' && laji !== 'tulos', vas = nakyy && kuvaus.vasen, oikea = nakyy && !vas ? taulunX(lapunLeveys()) - 8 : W - 8;
  const laatta = (t, x) => { cx.font = 'bold 18px Ubuntu,sans-serif'; const w = Math.min(oikea - x - 14, cx.measureText(t).width); tausta(x, 8, w + 14, 26); teksti(t, x + 7, 22, 18, '#fff', w); return x + w + 20; };
  const x = laatta('CAM ' + (nro + 1), vas ? lapunLeveys() + 16 : 8); if (nimi) laatta(nimi, x);
  if (nakyy) piirraPisteet(pisteet);
  if (laji === 'tulos') piirraTulos(pisteet);
  if (laji === 'top') piirraKarki();
  if (laji === 'seuraava' && seuraava) piirraSeuraava(seuraava, muoto && muoto.avain === seuraava.figure + '/' + seuraava.sukupuoli ? muoto : null);
  piirraNousut(performance.now());
  return true;
};

// ---- paikka ----
let kangasMuisti = null, esineId = null, ala = '', muunnos = '', nakyy = false;
const kanvas = () => { if (kangasMuisti && kangasMuisti.isConnected) return kangasMuisti;
  for (const c of document.querySelectorAll('.roomView-background > canvas')) if (typeof c.onmousedown === 'function') return (kangasMuisti = c); return null; };
const esine = () => { const o = esineId !== null && e.getRoomObject(HUONE, esineId, 10); if (o) return o;
  const uusi = (e.getRoomObjects(HUONE, 10) || []).find(q => q && q.type === KANGAS); esineId = uusi ? uusi.id : null; return uusi || null; };
const nayta = v => { if (v !== nakyy) { nakyy = v; kerros.style.display = v ? '' : 'none'; } };

const paivita = () => {
  if (!paalla) return;
  try {
    if (Number(e.activeRoomId) !== HUONE) return nayta(false);
    const c = e._activeRoomActiveCanvas >= 0 ? e._activeRoomActiveCanvas : 1;   // DarkUI:n huonekangas on 1
    const cv = kanvas(), o = esine(), rc = e.getRoomInstanceRenderingCanvas(HUONE, c), geo = e.getRoomInstanceGeometry(HUONE, c);
    if (!cv || !o || !rc || !geo || o.getDirection().x % 360 !== 0) return nayta(false);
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
    nayta(true);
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
const vuoro = () => { raf = requestAnimationFrame(vuoro); if (Number(e.activeRoomId) !== HUONE) return nayta(false); leveys = 3 - leveys; anturi.style.width = leveys + 'px'; };

function pois() {
  if (!paalla) return;
  paalla = false;
  cancelAnimationFrame(raf); tarkkailija.disconnect(); anturi.remove(); tilaa(null);
  for (const id of [...mallit.keys()]) { try { poistaMalli(id); } catch (x) {} }
  for (const k of KAMERAT) for (const im of [k.tausta, k.etaisyydet]) { im.onload = null; im.src = ''; }
  kerros.remove();
  if (window.tv1161 === api) delete window.tv1161;
}
const api = window.tv1161 = { pois, tila };
raf = requestAnimationFrame(vuoro);
return pois;
