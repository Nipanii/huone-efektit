// Huone 1161 (Robon Catwalk): valkokankaalla suora "kameran kuva" muotinäytöksestä. Kuvassa ovat lavan malli ja kaikki huoneen pelaajat samoissa
// asuissa, asennoissa ja paikoissa, kolmesta kamerasta nähtynä. Vain katsojan ruudulla, ei paketteja palvelimelle.
// Tausta on valmis kuva tyhjästä huoneesta (kuvat/1161-tv-b<n>.webp), ja hahmot piirretään sen päälle kameran samalla kuvauksella (KAMERAT[n].pv).
// Kalusteet peittävät takanaan olevat hahmot: kuvat/1161-tv-b<n>-syvyys.webp kertoo, kuinka kaukana kamerasta kukin taustan piste on.
// Malli tulee pelin omasta huoneoliosta, joten näytöksen kävelijät (1161-naytos.js) ja lavalla olevat pelaajat toimivat samalla tavalla.
// Kamera vaihtuu mallin paikan mukaan: verholta tullessa 1, lavalla kävellessä 2, lavan päässä 3 (suoraan edestä). Tyhjä lava näkyy kamerasta 1.
// Kuva on oma elementtinsä kankaan päällä. Se piirretään uudelleen vain, kun jokin kuvassa muuttuu; kameran raahaus vain siirtää sitä.
// Toimii moottorissa: palauttaa siivousfunktion. Konsolissa: tv1161.pois() · tv1161.tila (kamera, malli, piirtokerrat)

const HUONE = 1161;
const KANGAS = 'cine_screen';
// Kankaan oma ruutu suunnassa 0, pikseleinä esineen paikasta (esineen kuvakerrokset i-n, 64 px:n ruutu). Yläreuna laskee 1:2.
const RUUTU = { x: -32, y: -170, w: 192, h: 138 };
const W = 480, H = 345;            // piirtokuvan koko: ruutu 2,5-kertaisena, jotta se on tarkka myös lähellä
const KUVAT = 'https://nipanii.github.io/huone-efektit/kuvat/1161-tv-b';   // uudet kuvat aina uudella nimellä: selain muistaa vanhan vielä julkaisun jälkeen
// pv = kameran projektio x näkymä (sarakkeittain, akselit x, korkeus, y), polttoväli kuvapisteinä, kierto = montako kahdeksasosaa mallia käännetään
//   verrattuna pelin omaan kulmaan, syvyys = syvyyskuvan sävyjen 0 ja 254 etäisyydet ruutuina (255 = tyhjää). Laskettu samassa ajossa kuin kuvat,
//   joten ne vaihdetaan aina yhdessä.
const KAMERAT = [
  { w: 640, h: 420, kierto: -2, fov: 52.9, syvyys: [-1.4132, 11.8712], pv: [0.9327554, 0.4739991, 0.6667764, 0.6666282, 0, 1.895013, -0.3335612, -0.3334871, 0.9327554, -0.4739991, -0.6667764, -0.6666282, -16.7896, -5.496521, 5.268305, 5.467113] },
  { w: 640, h: 420, kierto: 2, fov: 48.2, syvyys: [-3.5347, 15.1421], pv: [-1.037372, -0.7017741, -0.6337456, -0.6336048, 0, 2.00315, -0.4440468, -0.4439481, -1.037372, 0.7017741, 0.6337456, 0.6336048, 23.85955, -4.10713, 8.523023, 8.721107] },
  { w: 640, h: 420, kierto: -1, fov: 48.4, syvyys: [-18.4993, -0.9995], pv: [1.460222, 0, 0, 0, 0, 2.031715, -0.4078511, -0.4077605, 0, -0.9073082, -0.9132919, -0.9130889, -16.06245, 9.157668, 21.68997, 21.88513] },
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
  k.etaisyydet = hae('-syvyys', im => { k.savy = Uint8Array.from(pisteet(im), v => v & 255); });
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
// Hahmon eteen jäävät taustan pisteet omaksi kuvakseen (null = mitään ei ole edessä). Piste on edessä, kun se on lähempänä kuin hahmo ja jalkojen
// tasoa ylempänä: lattia ja lava hahmon edessä eivät peitä jalkoja. Lasketaan uudestaan vain, kun hahmo tai kamera on siirtynyt.
const peitto = (m, k, x, y, w, h, etaisyys, jalat) => {
  const x0 = Math.max(0, x), y0 = Math.max(0, y), x1 = Math.min(k.w, x + w), y1 = Math.min(k.h, y + h);
  if (!k.savy || !k.vari || x1 <= x0 || y1 <= y0) return null;
  const v = m.peitto;
  if (v && v.k === k && v.x === x && v.y === y && v.w === w && v.h === h && v.etaisyys === etaisyys && v.jalat === jalat) return v.kuva;
  const q = k.pv, z = jalat + RAKO, [s0, s1] = k.syvyys, savy = k.savy, vari = k.vari, ulos = k.palaVari; let osui = false;
  for (let j = y0; j < y1; j++) {
    const Y = 1 - (j + 0.5) / k.h * 2, taso = (Y * (q[7] * z + q[15]) - q[5] * z - q[13]) / (k.p - Y * k.n);   // missä tämä kuvarivi kohtaa jalkojen tason
    const raja = (Math.min(etaisyys - RAKO / 2, k.n * taso + q[7] * z + q[15] > 0 ? taso : Infinity) - s0) / (s1 - s0) * 254;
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

// ---- kuvan sisältö ----
let edellinen;
const paivitaKuva = hetki => {
  if (viimeksi && hetki !== undefined && hetki === edellinen) return true;   // peli ei ole piirtänyt mitään uutta sitten viime kerran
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
  const n = window.naytos1161, asut = n ? n.lavalla().map(t => n.asu(t)).filter(Boolean) : [];
  let kohde = null, nimi = '';
  for (const a of asut) { const q = lavalla.find(p => p.id === a.id); if (q) { kohde = q; nimi = a.otsikko; } }
  if (!kohde && lavalla.length) {
    kohde = lavalla.reduce((p, q) => (q.m.nro > p.m.nro ? q : p));
    const u = e._roomSessionManager.getSession(HUONE).userDataManager.getUserDataByIndex(kohde.id); nimi = u ? u.name : '';
  }
  const nro = kohde ? kameraKohdalle(kohde.y) : 0, k = KAMERAT[nro];
  if (!k.tausta.naturalWidth) return false;   // tausta latautuu
  // Rajaus: malli on kuvan keskimmäisessä kolmanneksessa ja kokonaan näkyvissä, ja sen puitteissa kuva kääntyy yleisöön päin, jotta penkeillä
  // nostetut kyltit näkyvät.
  const kohta = kohde || TYHJA, t = kuvaan(k, kohta.x, kohta.y, kohta.z), valissa = (v, a, b) => Math.max(a, Math.min(b, v)), yleiso = [];
  for (const q of hahmot) { q.r = paikka(k, q.o, q.L, q.vis._posture === 'sit'); if (q !== kohde && !q.m.lava && q.r.w > 0 && q.r.x > 0 && q.r.x < k.w && q.r.y > 0 && q.r.y < k.h) yleiso.push(q.r); }
  const ka = (f, oletus) => (yleiso.length ? yleiso.reduce((a, r) => a + f(r), 0) / yleiso.length : oletus);
  const keski = r => r.y - KORKEUS / 2 * r.koko;
  const vasen = Math.round(valissa(valissa(ka(r => r.x, t.x) - W / 2, t.x - W * 2 / 3, t.x - W / 3), 0, k.w - W));
  const yla = Math.round(valissa(valissa(ka(keski, keski(t)) - H / 2, t.y + 30 - H, t.y - KORKEUS * t.koko - 30), 0, k.h - H));   // 30 = tekstilaatan korkeus
  const piirto = [], avain = [nro, vasen, yla, nimi, k.savy];
  for (const q of hahmot) {
    const r = q.r; if (r.w <= 0) continue;   // kameran takana
    const alue = h => { const x = Math.round(r.x - h.x * r.koko), y = Math.round(r.y - h.y * r.koko), w = Math.round(h.c.width * r.koko), hh = Math.round(h.c.height * r.koko);
      return { x, y, w, h: hh, ulkona: x >= vasen + W || y >= yla + H || x + w <= vasen || y + hh <= yla }; };
    // Kuvan ulkopuolella olevaa ei piirretä eikä animoida: riittää, että sen edellinen kuva samassa asennossa on ulkona.
    if (q.m.kuva && q.m.toiminnot === q.vis._avatarImage?._actions && alue(q.m.kuva).ulkona) continue;
    const h = mallinKuva(q.m, q.vis, k.kierto), a = h && alue(h); if (!h || a.ulkona) continue;
    const edessa = peitto(q.m, k, a.x, a.y, a.w, a.h, r.etaisyys, q.z - (q.vis._postureOffset || 0) * PIKSELI);
    piirto.push({ c: h.c, a, edessa, etaisyys: r.etaisyys }); avain.push(h.c, a.x, a.y, edessa && edessa.nro);
  }
  Object.assign(tila, { kamera: nro + 1, malli: kohde && kohde.id, nimi, mallit: lavalla.map(q => q.id), hahmoja: hahmot.length, kuvassa: piirto.length });
  if (viimeksi && viimeksi.length === avain.length && avain.every((v, i) => v === viimeksi[i])) return true;
  viimeksi = avain; tila.piirrot++;
  cx.drawImage(k.tausta, vasen, yla, W, H, 0, 0, W, H);
  for (const { c, a, edessa: q } of piirto.sort((a, b) => b.etaisyys - a.etaisyys)) {   // kaukaisin ensin, ja jokaisen päälle heti sen edessä olevat kalusteet
    cx.drawImage(c, a.x - vasen, a.y - yla, a.w, a.h);
    if (q) cx.drawImage(q.c, 0, 0, q.w, q.h, q.x - vasen, q.y - yla, q.w, q.h);
  }
  // Tekstit yläreunassa: alhaalla ovat lähimpien penkkien kyltit.
  cx.font = 'bold 18px Ubuntu,sans-serif'; cx.textBaseline = 'middle';
  const laatta = (teksti, x) => { const w = Math.min(W - x - 22, cx.measureText(teksti).width); cx.fillStyle = 'rgba(0,0,0,.65)'; cx.fillRect(x, 8, w + 14, 26); cx.fillStyle = '#fff'; cx.fillText(teksti, x + 7, 22, w); return x + w + 20; };
  const x = laatta('CAM ' + (nro + 1), 8); if (nimi) laatta(nimi, x);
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
  cancelAnimationFrame(raf); tarkkailija.disconnect(); anturi.remove();
  for (const id of [...mallit.keys()]) { try { poistaMalli(id); } catch (x) {} }
  for (const k of KAMERAT) for (const im of [k.tausta, k.etaisyydet]) { im.onload = null; im.src = ''; }
  kerros.remove();
  if (window.tv1161 === api) delete window.tv1161;
}
const api = window.tv1161 = { pois, tila };
raf = requestAnimationFrame(vuoro);
return pois;
