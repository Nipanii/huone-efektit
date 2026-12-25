// Huone 1161 (Robon Catwalk): pimeä huone, ainoat valonlähteet studiolamput ja varjovalaisimet (I381).
// kp 22.12. 01:10 "dimmeri ei vaikuta noihin valoihin" · 01:14 "tehää studio lampuista ja varjovalaisimista ainoot valonlähteet"
//   · 01:23 "noi varjovalaisimet kans valonlähteitä".
// Irrotettu huoneet/684.js:stä (pimeys + säteinä laskettu valo). Ei zombeja, rataa, lyhtyjä, käsivaloja eikä muuta pelilogiikkaa.
// Vain tässä clientissä, ei paketteja palvelimelle.
// @peili  (huonechat-sivun huonekuva, re-lab nitro/mobiili-peili.html, ajaa tämän skriptin samasta osoitteesta kuin peli)
// Toimii sekä moottorissa (new Function('kupla', koodi)(api)) että Messenger-lisäosana: palauttaa siivousfunktion.
// Konsolissa: valot1161.pois() · valot1161.paalla(false/true) · valot1161.tummuus = 0.97 · valot1161.valot.spotlight.keila = 7
//   · valot1161.lahteet (nykyiset valot) · valot1161.piirrot (piirtokerrat) · valot1161.loki

// VALONLÄHTEET: luokkanimi -> muoto. Vain nämä valaisevat. tila > 0 = päällä. Uusi lampputyyppi = yksi uusi rivi tähän.
//   ymparys = piirin säde ruutuina, keila = keilan pituus katsesuuntaan ruutuina, kulma = keilan puolikulma asteina.
//   Luvut ovat 684:n arvoja (säätönuppeja, ei mitattuja näille kalusteille): spotti = LED-kynttilän piiri + Lyhdyn keila,
//   varjovalaisin = 684:n huonelampun piiri + Soihdun keila.
const VALONLAHTEET = {
  spotlight: { ymparys: 2.4, keila: 10.3, kulma: 30 },             // Spotti (studiolamppu)
  runway_umbrellalight: { ymparys: 4.2, keila: 5.5, kulma: 60 },   // Varjovalaisin
  // Baarin kattolamppu ja valotuubi (25.12.). sytty = palava osa kuvassa: z = korkeus kalusteesta, w ja h pikseleinä (mitattu kuvakerroksista zoomilla 1).
  // savyt = värillinen valo: vari, sade ruutuina, voima 0-1, z = mistä korkeudesta. keilaAlas = lampun alle näkyvä valokeila, leveys pikseleinä.
  //   ylhaalta = valo tulee kattolampusta, joten kalusteet (myös viereinen lamppu omassa ruudussaan) eivät varjosta sitä. halo = hehku tuubin ympärillä, dx sivulle.
  usva4_lamp: { ymparys: 4, keila: 0, kulma: 0, ylhaalta: true, sytty: { z: 5.2, w: 56, h: 60 }, savyt: [{ vari: '255,176,92', sade: 3.6, voima: 0.26 }],
    keilaAlas: { vari: '255,196,120', z: 4.4, ylos: 20, alas: 50, voima: 0.2 } },
  ads_idol_tube: { ymparys: 2.6, keila: 0, kulma: 0, sytty: { z: 1.3, w: 44, h: 90 }, savyt: [{ vari: '70,130,255', sade: 2.8, voima: 0.14 }],
    halo: [{ vari: '60,130,255', dx: -26, w: 130, h: 170, voima: 0.24 }, { vari: '255,80,190', dx: 26, w: 130, h: 170, voima: 0.24 }] },
};
const HUONE = 1161;
// Clientissä aktiivinen kangas on -1, kunnes hiiri on käynyt huoneen päällä (puhelimella ei koskaan ennen napautusta); DarkUI:n huonekangas on 1.
const kangasId = () => e._activeRoomActiveCanvas >= 0 ? e._activeRoomActiveCanvas : 1;

// OHUET SEINÄKALUSTEET: korkeuskartta näyttää niiden kohdalla nollaa (furniture_size_z 0.000001), joten niiden mitat ovat tässä.
// Mitattu 22.12. huoneen 1161 kuvasta (musta seinä suunnassa 180, verho suunnassa 0). u = seinän suunta, v = paksuus
// (suurempi v = kameraan päin näkyvä etupinta), z = korkeus kalusteen omasta z:sta. Suunnat 90/270 vaihtavat u:n ja v:n (mittaamatta).
const SEINAT = {
  habbox_vennuz_mur_noir: [{ u: [-0.5, 1.5], v: [-0.7, -0.5], z: [0, 5.8] }],
  cine_curtain_red: [{ u: [-0.5, 0.2], v: [-0.5, -0.3], z: [0, 5.9] }, { u: [6.9, 7.6], v: [-0.5, -0.3], z: [0, 5.9] },   // pylväät
    { u: [-0.5, 7.6], v: [-0.5, -0.3], z: [5.1, 5.9] }],                                                                   // yläpalkki
};

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
if (window.valot1161) window.valot1161.pois();   // uudelleenlataus korvaa vanhan (ei kahta verhoa)
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) { console.warn('valot1161: toimii vain huoneessa ' + HUONE + ' (nyt ' + huone + ')'); return () => {}; }

const tila = window.valot1161 = { versio: '1161 valot 2', huone, valot: VALONLAHTEET, tummuus: 0.68, estoKorkeus: 1, seinaKorkeus: 2.4,
  verhoTasoitus: 12, askel: 0.1, sateet: 220, resoluutio: 3, pehmeys: 56, savyPehmeys: 14, keilaVoima: 0.6,
  heijastus: 0.22, heijastusSade: 2.4,
  lavaTyhja: 0.8, lavaHimmennys: 0.1, lamppuHohde: 0, lamppuVari: '255,246,222', lavaHaivytys: 5000, lavaPito: 28000, esineKeila: 0.3,
  spottiSade: 1.15, spottiVoima: 1, spottiHohde: 0.5, spottiHohto: 0.18, spottiKiila: 0.54, spottiEtu: 1, spottiEtuVari: '176,212,255', spottiPoly: 0.8, spottiKiilto: 0.36, spottiVerho: 0.24, spottiReuna: 0.15, lavaVarjo: 0.45,
  spottiVari: '244,249,255', spottiVerhoVari: '255,120,104', spottiHaivytys: 900, kupoli: 2.2, lahteet: [], piirrot: 0, valoPiirrot: 0, loki: [] };
// lavaTyhja: verhon osuus täydestä pimeydestä, kun lava on tyhjä · lavaHimmennys: koko huoneen (myös lamppujen alan) lisäpimeys, kun joku on lavalla,
//   jolloin seurantaspotti erottuu valmiiksi valaistulla lavalla · lavaHaivytys: siirtymän kesto ms. Säätönuppeja, kp säätää elävänä.
// lamppuHohde: palavan lampun oma vaalea hehku pimeyden päällä (24.12. asti lamppu vain ei tummunut) (vain lampun kohdalla, ei tyhjän päällä).
//   Oletus 0, 25.12.: pelikuvassa seinän viereisten lamppujen hehku valaisi huoneen ulkopuolista mustaa ja haalisti verhon ja yleisön värit.
//   lavaHimmennys 0.3 -> 0.1, 25.12.: lavalla on nyt aina joku, joten huone jäi pysyvästi himmeäksi ja himmennys söi myös lamppujen valon.
// lavaPito: himmeys pysyy näin kauan (ms) lavan tyhjennyttyä = yksi asukierros (mitattu 22.12. 14:07: 28 s, lava tyhjänä 4-5 s joka kierroksella).
//   Ilman sitä koko huone kirkastui ja himmeni joka asun välissä, ja vilkkuminen aiheutti katsojalle migreeniä (22.12. 13:59).
// spotti*: seurantaspotti (25.12.). Hohde = kiekon vaaleus lavassa, Hohto = heikko valo kiekon ympärillä, Kiila = valokiila linssistä malliin, Etu = lavan edessä olevien heittimien kiilat, Poly = pölyhiukkaset
//   kiilassa, Kiilto = heijastus lasissa, Verho = valo esiripussa mallin takana. Vari on viileä valkoinen, koska aiempi sävy oli liian kellertävä;
//   VerhoVari on punainen, jotta kangas kirkastuu eikä haalistu. Haivytys = syttyminen ja sammuminen ms, 400 -> 900 pehmeämmäksi.
// lavaVarjo: vain lavan pinta tummuu esityksen ajaksi, muu huone pysyy valoisana (25.12. "kun lisättii valoo huoneesee nii spotlight erottuu aika huonosti").
//   Seuraa samaa hidasta liukua kuin lavaHimmennys, joten se ei vaihdu asujen välissä. Reuna = valoreunus mallin ääriviivan ulkopuolella.
// keilaVoima 0.6: 684:ssä 0.35 käsilyhdylle; studiolamppu on pääasiallinen valo -> kp säätää elävänä.

const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const istunto = () => { const sm = dv(e, '_roomSessionManager'); return sm && sm.getSession && sm.getSession(huone); };

// ---- Himmennin: clientin suodatin tummentaa koko huonekuvan, myös valaistut kohdat. Niin kauan kuin skripti on päällä,
// huoneen väri pidetään valkoisena (vain tässä clientissä) ja viimeisin oikea arvo muistetaan palautusta varten.
// Näin pimeys tulee vain tältä verholta eikä himmentimen tummennusta lasketa päälle toiseen kertaan.
let aktiivinen = true, neutraloi = true, himmennin = null;
const omaVari = Object.prototype.hasOwnProperty.call(e, 'updateObjectRoomColor');
const alkupVari = e.updateObjectRoomColor;
const variKoukku = function (roomId, color, light, bgOnly) {
  if (aktiivinen && Number(roomId) === huone) {
    himmennin = { color, light, bgOnly };
    if (neutraloi) return alkupVari.call(this, roomId, 0xFFFFFF, 0xFF, false);
  }
  return alkupVari.call(this, roomId, color, light, bgOnly);
};
const lueHimmennin = () => {   // himmennin on voinut tulla voimaan ennen skriptiä: RoomLogicin kohdearvot
  try {
    const o = e.getRoomOwnObject(huone), l = o && o.logic; if (!l || l._targetColor === undefined) return null;
    return { color: l._targetColor, light: l._targetLight, bgOnly: !!(o.model && o.model.getValue('room_colorize_bg_only')) };
  } catch (x) { return null; }
};
const asetaVari = v => { try { if (v && typeof alkupVari === 'function') alkupVari.call(e, huone, v.color, v.light, v.bgOnly); } catch (x) { tila.loki.push({ variVirhe: String(x) }); } };
if (typeof alkupVari === 'function') {
  himmennin = lueHimmennin();
  e.updateObjectRoomColor = variKoukku;
  asetaVari({ color: 0xFFFFFF, light: 0xFF, bgOnly: false });
}
const palautaVari = () => { neutraloi = false; if (Number(e.activeRoomId) === huone) asetaVari(himmennin); };

// ---- Kerros huoneen kanvaksen päälle (kuten 684: oma säiliö bodyssa, z-index 1, pelin UI jää näkyviin).
// Löydetty kangas muistetaan niin kauan kuin se on sivulla, ettei dokumentista haeta joka ruudulla.
let kangasMuisti = null;
const kanvas = () => { if (kangasMuisti && kangasMuisti.isConnected) return kangasMuisti;
  for (const c of document.querySelectorAll('.roomView-background > canvas')) if (typeof c.onmousedown === 'function') return kangasMuisti = c; return null; };
const verho = document.createElement('canvas');
verho.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
const kerros = document.createElement('div');
kerros.id = 'valot1161';
kerros.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;pointer-events:none;z-index:1';
kerros.append(verho);
const cx = verho.getContext('2d');
const valokartta = document.createElement('canvas'), lx = valokartta.getContext('2d');   // valot summataan tänne
const taso = document.createElement('canvas'), kx = taso.getContext('2d');   // samojen seinien takana olevat lamput: piirto, sumennus ja rajaus kerralla

// ---- Ruutukartta: korkein pinta per ruutu. Päivitetään puolen sekunnin välein (684:n väli).
let kartta = null, kartanAika = -1e9, kartanVersio = 0;
const samat = (a, b) => !!a && !!b && a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
const rakennaKartta = () => {
  const hm = e.getFurnitureStackingHeightMap(huone), wg = e.getLegacyWallGeometry(huone); if (!hm || !wg) return null;
  const W = hm.width, H = hm.height, pinta = new Float32Array(W * H), lattiaa = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x;
    lattiaa[i] = wg.isRoomTile(x, y) ? 1 : 0; pinta[i] = Math.max(hm.getTileHeight(x, y), wg.getHeight(x, y)); }
  return { W, H, pinta, lattiaa };
};
// Valon oma ruutu ei estä: varjovalaisin ja spotti ovat itse ruudun korkein pinta ja sammuttaisivat muuten itsensä.
const estaa = (l, x, y) => { const k = kartta, tx = Math.round(x), ty = Math.round(y);
  if (tx === Math.round(l.x) && ty === Math.round(l.y)) return false;
  if (tx < 0 || ty < 0 || tx >= k.W || ty >= k.H) return true; const i = ty * k.W + tx;
  return !k.lattiaa[i] || k.pinta[i] - l.z >= tila.estoKorkeus; };
const lattiaton = (x, y) => { const k = kartta, tx = Math.round(x), ty = Math.round(y); return tx >= 0 && ty >= 0 && tx < k.W && ty < k.H && !k.lattiaa[ty * k.W + tx]; };
// Näkyvät seinäkalusteet laatikoina huoneen koordinaateissa. poikki = seinä kulkee y-suunnassa.
const seinat = () => { const out = [];
  for (const o of e.getRoomObjects(huone, 10) || []) {
    if (!o || o.id < 0 || !Object.prototype.hasOwnProperty.call(SEINAT, o.type)) continue;
    const L = o.getLocation(), poikki = o.getDirection().x % 180 !== 0;
    for (const s of SEINAT[o.type]) { const u = poikki ? L.y : L.x, v = poikki ? L.x : L.y, U = [u + s.u[0], u + s.u[1]], V = [v + s.v[0], v + s.v[1]];
      out.push({ poikki, x: poikki ? V : U, y: poikki ? U : V, z: [L.z + s.z[0], L.z + s.z[1]] }); }
  }
  return out; };
let laatikot = [];
// Lamppu on seinän takapuolella: se ei valaise etupintaa eikä mitään, mikä näkyy ruudulla seinän päällä.
const takana = (l, b) => b.poikki ? l.x < b.x[1] : l.y < b.y[1];
// Säteen ja seinälaatikon leikkaus: { d, nakyy } tai null. nakyy = osuma +x- tai +y-pintaan, jonka kamera näkee.
const seinaOsuma = (l, dx, dy, r) => { let paras = null;
  for (const b of laatikot) {
    if (b.z[0] - l.z >= tila.estoKorkeus || b.z[1] - l.z < tila.estoKorkeus) continue;
    let t0 = -Infinity, t1 = Infinity, akseli = 0;
    for (const [i, p, d, v] of [[0, l.x, dx, b.x], [1, l.y, dy, b.y]]) {
      if (Math.abs(d) < 1e-9) { if (p < v[0] || p > v[1]) t1 = -Infinity; continue; }
      const a = (v[0] - p) / d, c = (v[1] - p) / d; if (Math.min(a, c) > t0) { t0 = Math.min(a, c); akseli = i; } t1 = Math.min(t1, Math.max(a, c));
    }
    if (t0 > 0 && t0 <= t1 && t0 < r && (!paras || t0 < paras.d)) paras = { d: t0, nakyy: (akseli ? dy : dx) < 0 };
  }
  return paras; };
// kalusteet = false (heijastusvalo): vain seinäkalusteet ja huoneen reunat estävät, muut kalusteet eivät tee varjoja.
// Säteet lasketaan huoneen koordinaateissa, joten kameran liike ei muuta niitä: tulos pidetään muistissa kunnes kartta, seinät tai säädöt muuttuvat.
const muisti = new Map(); let muistiAvain = null;
const sateile = (l, a0, a1, n, r, kalusteet) => { const avain = [l.x, l.y, l.z, a0, a1, n, r, kalusteet].join(); let p = muisti.get(avain);
  if (!p) muisti.set(avain, p = laske(l, a0, a1, n, r, kalusteet));
  return p; };
const laske = (l, a0, a1, n, r, kalusteet) => { const pts = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, dx = Math.cos(a), dy = Math.sin(a); let d = 0.3, osui = false, nakyy = false;
    const seina = seinaOsuma(l, dx, dy, r), loppu = seina ? seina.d : r;
    const este = dd => { const x = l.x + dx * dd, y = l.y + dy * dd;
      if (kalusteet) return estaa(l, x, y);
      const tx = Math.round(x), ty = Math.round(y), k = kartta;
      return tx < 0 || ty < 0 || tx >= k.W || ty >= k.H || !k.lattiaa[ty * k.W + tx] || k.pinta[ty * k.W + tx] - l.z >= tila.seinaKorkeus * 4; };
    for (; d < loppu; d += tila.askel) if (este(d)) {
      if (lattiaton(l.x + dx * d, l.y + dy * d)) { let e2 = d; while (e2 < loppu && lattiaton(l.x + dx * e2, l.y + dy * e2)) e2 += tila.askel;
        if (e2 < loppu && !este(e2)) { d = e2; continue; } }
      osui = true; break; }
    let dd = loppu;
    if (osui) { dd = Math.min(loppu, d + 0.45);
      // Mistä sivusta ruutuun tultiin: +x-pinnasta (säde kulkee -x) tai +y-pinnasta (-y) = kamera näkee pinnan.
      const p = d - tila.askel, x = l.x + dx * d, y = l.y + dy * d;
      nakyy = (dx < 0 && Math.round(l.x + dx * p) !== Math.round(x)) || (dy < 0 && Math.round(l.y + dy * p) !== Math.round(y));
    } else if (seina) { osui = true; nakyy = seina.nakyy; }
    pts.push({ x: l.x + dx * dd, y: l.y + dy * dd, osui, nakyy }); }
  return pts; };

// kerroin = laatikon koko ruudulla / kanvaksen oma koko. Zoomilla alle 1 client tekee kanvaksesta ison ja pienentää sen CSS:llä
// (RoomZoomController shrinkSet). rc.width on _width * scale (RoomSpriteCanvas), joten oma koko = rc.width / rc.scale.
// nk = näkymä, jonka peli viimeksi piirsi (skaala, koko, kameran siirto). Kaikki kerrokset käyttävät sitä, koska rc:n omat kentät voivat jo kertoa seuraavasta ruudusta
// (25.12.: zoomatessa valo välähti huoneen ulkopuolella, kun kerrokset käyttivät eri ruutujen skaalaa).
// kameraton: huoneen omat pikselit ilman kameraa ja zoomia (valokuvan laskenta).
let geo = null, rc = null, nk = null, kerroin = { x: 1, y: 1 }, kameraton = false;
const nakyma = () => ({ rc, scale: rc.scale, width: rc.width, height: rc.height, screenOffsetX: rc.screenOffsetX, screenOffsetY: rc.screenOffsetY });
const zoomi = () => kameraton ? { x: 1, y: 1 } : { x: nk.scale * kerroin.x, y: nk.scale * kerroin.y };   // huoneen pikseli -> ruudun CSS-pikseli
const ruudulle = (x, y, z) => { const p = geo.getScreenPoint({ x, y, z }); if (!p) return null; const R = tila.resoluutio;
  if (kameraton) return { x: p.x / R, y: p.y / R };
  return { x: (p.x * nk.scale + nk.width / 2 + nk.screenOffsetX) * kerroin.x / R, y: (p.y * nk.scale + nk.height / 2 + nk.screenOffsetY) * kerroin.y / R }; };
const monikulmio = (polku, pisteet) => { const q = pisteet.filter(Boolean); if (q.length < 3) return; let A = 0;
  for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; A += a.x * b.y - b.x * a.y; }
  if (A < 0) q.reverse();
  polku.moveTo(q[0].x, q[0].y); for (let i = 1; i < q.length; i++) polku.lineTo(q[i].x, q[i].y); polku.closePath(); };

// Lattiaviuhka + näkyvien osumapintojen valoverho + täydelle piirille valokupu (perustelut 684.js:ssä).
// Liukuma on lattiatason ympyrä (ruudulla 2:1-ellipsi) ja sammuu nollaan säteellä r, joten kantaman rajaan ei jää reunaa.
const LIUKUMA = [[0, 1], [0.2, 0.9], [0.4, 0.68], [0.6, 0.4], [0.8, 0.15], [1, 0]];
const valaise = (l, a0, a1, n, r, voima, kalusteet = true, vari = '255,255,255', ylos = true) => {
  const pts = sateile(l, a0, a1, n, r, kalusteet && !l.v.ylhaalta), polku = new Path2D(), kesk = ruudulle(l.x, l.y, l.z); if (!kesk) return;
  const taysi = a1 - a0 >= Math.PI * 2 - 1e-6, kupu = taysi && kalusteet && tila.kupoli > 0 ? tila.kupoli : 0;
  monikulmio(polku, (taysi ? [] : [kesk]).concat(pts.map(p => ruudulle(p.x, p.y, l.z))));
  const np = pts.length, Hs = kupu || tila.seinaKorkeus,
    h0 = pts.map(p => { if (!p.osui || !p.nakyy) return 0; const d = Math.min(r, Math.hypot(p.x - l.x, p.y - l.y)); return Hs * Math.sqrt(Math.max(0, 1 - (d / r) * (d / r))); }),
    h = new Float32Array(np), w = Math.max(1, Math.round(tila.verhoTasoitus * np / 220));
  for (let i = 0; i < np; i++) { let su = 0, pa = 0; for (let j = -2 * w; j <= 2 * w; j++) { let q = i + j; if (taysi) q = (q + np) % np; else if (q < 0 || q >= np) continue;
    const p = Math.exp(-(j * j) / (2 * w * w)); su += h0[q] * p; pa += p; }
    h[i] = pts[i].osui && !pts[i].nakyy ? 0 : Math.max(h0[i], pa ? su / pa : 0); }   // takapintaan ei piirretä mitään
  for (let i = 0; i < np - (taysi ? 0 : 1); i++) { const a = pts[i], b = pts[(i + 1) % np], ha = h[i], hb = h[(i + 1) % np]; if (ha < 0.05 && hb < 0.05) continue;
    monikulmio(polku, [ruudulle(a.x, a.y, l.z), ruudulle(b.x, b.y, l.z), ruudulle(b.x, b.y, l.z + hb), ruudulle(a.x, a.y, l.z + ha)]); }
  if (kupu) { const K = 4;
    for (let j = 1; j <= K; j++) { const hh = kupu * Math.min(j, K - 0.15) / K, dj = r * Math.sqrt(Math.max(0, 1 - (hh / kupu) * (hh / kupu))), ker = [];
      for (const p of pts) { const ex = p.x - l.x, ey = p.y - l.y, dd = Math.hypot(ex, ey); if (dd < 1e-3) continue; const d = Math.min(dd, dj);
        ker.push(ruudulle(l.x + ex / dd * d, l.y + ey / dd * d, l.z + hh)); }
      monikulmio(polku, ker); }
  }
  const gc = ylos ? ruudulle(l.x, l.y, l.z + kupu * 0.4) || kesk : kesk;
  const reuna = ruudulle(l.x + r * Math.SQRT1_2, l.y - r * Math.SQRT1_2, l.z), sade = reuna ? Math.abs(reuna.x - kesk.x) : 50;
  const gr = kx.createRadialGradient(0, 0, 0, 0, 0, sade);
  for (const [p, m] of LIUKUMA) gr.addColorStop(p, 'rgba(' + vari + ',' + (voima * m) + ')');
  kx.save(); kx.clip(polku); kx.translate(gc.x, gc.y); kx.scale(1, 0.5);
  kx.globalCompositeOperation = 'lighter'; kx.fillStyle = gr; kx.fillRect(-sade, -sade, sade * 2, sade * 2); kx.restore();
};

// Seinälaatikon ääriviiva ruudulla (kahdeksan kulman kupera verho).
const aariviiva = b => { const q = [];
  for (const x of b.x) for (const y of b.y) for (const z of b.z) { const p = ruudulle(x, y, z); if (p) q.push(p); }
  q.sort((a, c) => a.x - c.x || a.y - c.y);
  const puoli = pts => { const h = []; for (const p of pts) { while (h.length > 1) { const a = h[h.length - 2], c = h[h.length - 1]; if ((c.x - a.x) * (p.y - a.y) - (c.y - a.y) * (p.x - a.x) > 0) break; h.pop(); } h.push(p); } h.pop(); return h; };
  return puoli(q).concat(puoli(q.slice().reverse())); };
// Rajaa piirron seinien ulkopuolelle (leikkaukset kertautuvat, joten päällekkäiset seinät käyvät).
const rajaaPois = (c, laatikkoLista, x0, y0, W, H) => { for (const b of laatikkoLista) { const q = aariviiva(b); if (q.length < 3) continue;
  const p = new Path2D(); monikulmio(p, [{ x: x0 - W, y: y0 - H }, { x: x0 + 2 * W, y: y0 - H }, { x: x0 + 2 * W, y: y0 + 2 * H }, { x: x0 - W, y: y0 + 2 * H }]); monikulmio(p, q);
  c.clip(p, 'evenodd'); } };

// Valokaluste itse ei tummu: ellipsi, joka kattaa koko rajauslaatikon (sqrt2) täydellä voimalla ja häipyy sen ulkopuolella.
// Piirretään verhoon sumennuksen jälkeen, joten sumennus ei syö kalusteen reunoja.
// Laatikko (getRoomObjectBoundingRectangle) on jo ruudun CSS-pikseleinä: kun client on kutistanut kanvaksen (zoom alle 1), sen kääre kertoo laatikon
// valmiiksi (DarkUI RoomZoomController). Toinen kertominen siirsi hehkun tyhjän päälle vasempaan yläkulmaan (kp 24.12. 23:23).
const hehku = (b, c = cx, tapa = 'destination-out') => { const R = tila.resoluutio, rx = b.width / R * Math.SQRT1_2, ry = b.height / R * Math.SQRT1_2;
  if (!(rx > 0 && ry > 0)) return;
  c.save(); try { c.translate((b.x + b.width / 2) / R, (b.y + b.height / 2) / R); c.scale(rx / ry, 1);
  const gr = c.createRadialGradient(0, 0, 0, 0, 0, ry * 1.35);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1 / 1.35, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalCompositeOperation = tapa; c.fillStyle = gr; c.fillRect(-ry * 1.35, -ry * 1.35, ry * 2.7, ry * 2.7); } finally { c.restore(); } };
// Palavan osan laatikko (sytty) valokarttaa varten: lasketaan samalla kuvauksella kuin valot, ei esineen rajauslaatikosta, joka sisältää koko valokeilan.
const syttyLaatikko = l => { const S = l.v.sytty, p = ruudulle(l.x, l.y, l.z + S.z), R = tila.resoluutio, Z = zoomi(), w = S.w * Z.x, h = S.h * Z.y; return p && { x: p.x * R - w / 2, y: p.y * R - h / 2, width: w, height: h }; };

// Lampun oma hehku: vaalea pyöreä kajo lampun yläosassa. Piirretään lavan himmennyksen jälkeen, jotta lamppu näyttää palavan myös esityksen aikana.
const lampunHohde = b => { const R = tila.resoluutio, rx = b.width / R * 0.75, ry = b.height / R * 0.6; if (!(rx > 0 && ry > 0) || !(tila.lamppuHohde > 0)) return;
  cx.save(); try { cx.translate((b.x + b.width / 2) / R, (b.y + b.height * 0.3) / R); cx.scale(rx / ry, 1);
  const gr = cx.createRadialGradient(0, 0, 0, 0, 0, ry), vari = a => 'rgba(' + tila.lamppuVari + ',' + a.toFixed(3) + ')';
  gr.addColorStop(0, vari(tila.lamppuHohde)); gr.addColorStop(0.4, vari(tila.lamppuHohde * 0.45)); gr.addColorStop(1, vari(0));
  cx.globalCompositeOperation = 'source-over'; cx.fillStyle = gr; cx.fillRect(-ry, -ry, ry * 2, ry * 2); } finally { cx.restore(); } };

// Päällä olevat valokalusteet juuri nyt (siirto, kääntö, tila, poisto ja lisäys näkyvät seuraavassa ruudussa).
const valonlahteet = () => { const out = [];
  for (const o of e.getRoomObjects(huone, 10) || []) {
    if (!o || o.id < 0 || !Object.prototype.hasOwnProperty.call(tila.valot, o.type) || !(o.getState(0) > 0)) continue;
    const L = o.getLocation(); let b = null;
    const v = tila.valot[o.type];
    // sytty: hehku on valmiiksi valokartassa (laskeValot)
    if (!v.sytty) try { b = e.getRoomObjectBoundingRectangle(huone, o.id, 10, kangasId()); } catch (x) {}
    out.push({ id: o.id, tyyppi: o.type, x: L.x, y: L.y, z: L.z, suunta: o.getDirection().x, v,
      b: b && { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) } });
  }
  return out; };

let raf = 0, huoneTarkistus = -1, paalla = true, viimeAvain = null, ala = '', virheessa = false, edellinenAvain = null;
const nahdytVirheet = new Set();   // sama virhe kirjataan vain kerran, ei joka ruudulla
// ---- Seurantaspotti: jokaiselle catwalkilla olevalle hahmolle oma pehmeä pyöreä valo (kp 22.12. 06:25).
// Catwalk: verhon etupuoli (y 5), varsi ja poikki. Takahuone verhon takana (y 2-4) ei kuulu, ettei asunvaihto näy (Klankku 22.12. 07:26).
const CATWALK = [{ x: [6, 15], y: [5, 5] }, { x: [10, 11], y: [6, 13] }, { x: [7, 14], y: [14, 15] }];
const catwalkilla = L => CATWALK.some(c => { const x = Math.round(L.x), y = Math.round(L.y); return x >= c.x[0] && x <= c.x[1] && y >= c.y[0] && y <= c.y[1]; });
// Spotti-esineen kuvassa on oma keltainen valokeila (kerros jonka sekoitus on 'add'), joka piirtyy hahmon päälle: kolme keilaa päällekkäin peitti asun
// (Klankku 22.12. 07:01, ruutu 10,9). Skripti laskee valon itse, joten esineen keila himmennetään katsojan näkymässä (tila.esineKeila) ja palautetaan siivouksessa.
const keilat = new Map();
// Kerrosten määrä on clientissa kenttä _layerCount. Julkista layerCount-kenttää ei ole, joten silmukka ei ennen käynyt yhtään kerrosta ja keila jäi täyteen
// voimaan (mitattu 22.12. 08:19 Klankun clientista: kerros c, add, alpha 255; ihon kirkkaus 246, vaikka hohdetta laskettiin).
const paivitaKeila = (vis, kerroinK) => { for (let l = 0; l < (vis._layerCount || 0); l++) { const sp = vis.getSprite(l), a = sp && vis._spriteAlphas && vis._spriteAlphas[l];
  if (sp && sp.blendMode === 'add' && a !== undefined) { sp.alpha = a * kerroinK; if (typeof sp.increaseUpdateCounter === 'function') sp.increaseUpdateCounter(); } } };
let keilaArvo = null;   // säätönupin muutos näkyy heti
const himmennaKeilat = () => { if (keilaArvo !== tila.esineKeila) { keilaArvo = tila.esineKeila; for (const vis of keilat.keys()) paivitaKeila(vis, keilaArvo); }
  for (const o of e.getRoomObjects(huone, 10) || []) { const vis = o && o.type === 'spotlight' && o.visualization;
  if (!vis || keilat.has(vis) || typeof vis.getLayerAlpha !== 'function' || typeof vis.getLayerBlendMode !== 'function') continue;
  const oma = vis.getLayerAlpha; keilat.set(vis, true);
  vis.getLayerAlpha = function (skaala, suunta, l) { const a = oma.call(this, skaala, suunta, l); return this.getLayerBlendMode(skaala, suunta, l) === 'add' ? a * tila.esineKeila : a; };
  paivitaKeila(vis, tila.esineKeila); } };
const palautaKeilat = () => { for (const vis of keilat.keys()) { try { delete vis.getLayerAlpha; paivitaKeila(vis, 1); } catch (x) {} } keilat.clear(); };
const spotit = new Map(); let spottiAika = 0, spottiAvain = null, lava = 0, lavaNahty = -Infinity;   // lava: 0 = tyhjä, 1 = joku lavalla (liukuu välissä) · lavaNahty = milloin lavalla viimeksi oli joku
const YDIN = [[0, 1], [0.45, 0.9], [0.7, 0.55], [0.85, 0.2], [1, 0]];
const soikio = (p, rx, ry, vari, a) => { if (!(rx > 0 && ry > 0)) return;
  cx.save(); try { cx.translate(p.x, p.y); cx.scale(1, ry / rx); const gr = cx.createRadialGradient(0, 0, 0, 0, 0, rx);
    for (const [k, m] of YDIN) gr.addColorStop(k, 'rgba(' + vari + ',' + (a * m).toFixed(3) + ')');
    cx.fillStyle = gr; cx.fillRect(-rx, -rx, rx * 2, rx * 2); } finally { cx.restore(); } };
// Spotti verholla: pimeys pois lattialta kiekon alta ja hahmon kohdalta. Valon oma vaaleus piirretään erikseen (paivitaValo), koska verho on hahmon päällä
// ja kaikki verholle maalattu värjäisi asun (kuva 22.12. 06:47: hahmo lähes kokonaan keltainen).
const piirraSpotti = s => { const r = tila.spottiSade, lattia = ruudulle(s.x, s.y, s.z), runko = ruudulle(s.x, s.y, s.z + 1.3), reuna = ruudulle(s.x + r * Math.SQRT1_2, s.y - r * Math.SQRT1_2, s.z);
  if (!lattia || !runko || !reuna) return;
  const rx = Math.abs(reuna.x - lattia.x), a = s.a * s.a * (3 - 2 * s.a);
  cx.globalCompositeOperation = 'destination-out'; soikio(lattia, rx, rx / 2, '0,0,0', tila.spottiVoima * a); soikio(runko, rx * 0.7, rx * 0.9, '0,0,0', tila.spottiVoima * a);
};
// ---- Spotin valo (25.12.2026): oma kanvas verhon päällä. Kirkkaalla lavalla pimeyden poisto ei näy, joten valo lisätään vaaleutena.
// Kanvas on huoneen omissa pikseleissä (1 = yksi spriten pikseli) ja kattaa lavan ja valonheittimet. Kamera ja zoom vain siirtävät ja skaalaavat sitä,
// joten koko ei kasva zoomatessa. Hahmot ja lavan edessä olevat esineet leikataan valosta niiden omalla kuvalla, joten asun värit eivät muutu.
// valo = näkyvä kanvas, jolle kaikki kerrokset piirretään suoraan ja josta edessä olevat leikataan kerran lopuksi · kerta = hahmon kokoinen apukanvas valoreunukselle.
// Koko lavan kokoista välikanvasta ei käytetä: sen kopiointi joka kerrokselle pudotti pelin 60 kuvasta 18-50 kuvaan sekunnissa (mitattu 25.12.).
const valo = document.createElement('canvas'), vx = valo.getContext('2d'), kerta = document.createElement('canvas'), tx = kerta.getContext('2d');
valo.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;display:none';
kerros.append(valo);
const varikartta = document.createElement('canvas'), wx = varikartta.getContext('2d');   // lamppujen värillinen valo, sama ala kuin valokartalla
// Valonheittimen linssi kalusteen ruudusta: korkeus ja matka katsesuuntaan (mitattu pelikuvasta 25.12., zoom 1: 94 px ruudun yläpuolella).
const LINSSI = { z: 2.95, eteen: 0.2 };
const ESIRIPPU = { tyyppi: 'cine_curtain_red', x: [0.2, 6.9], y: -0.3, z: [0, 5.1] };   // kankaan etupinta kalusteen paikasta, mitat kuten SEINAT
// Kiekko: tasainen keskusta, hieman kirkkaampi reuna ja lyhyt pehmeä häipymä (seurantaspotin linssin kuva) · HOHTO: kiekon ympärille leviävä heikko valo.
const KIEKKO = [[0, 0.82], [0.55, 0.86], [0.8, 1], [0.87, 0.82], [0.94, 0.34], [1, 0]], HOHTO = [[0, 1], [0.5, 0.8], [0.75, 0.3], [1, 0]];
// AUKKO: kiekon kohta lavan varjossa · REUNUS: valoreunuksen siirrot pikseleinä ja voima (valo tulee ylhäältä, joten alas ei piirretä) · LAVAN_PINTA: lavan korkeus.
const AUKKO = [[0, 1], [0.6, 1], [0.8, 0.45], [1, 0]], REUNUS = [[-2, 0, 0.35], [2, 0, 0.35], [0, -2, 0.45], [-1, 0, 1], [1, 0, 1], [0, -1, 1]], LAVAN_PINTA = 0.8, LAVAN_ETUREUNA = 15.5, LAVAN_PALIKKA = 'runway_block_1';   // palikat ovat itse pinta, jolle valo piirretään
// Tuomaripöytä, sillä olevat esineet ja heittimet: etukiila ei piirry näiden päälle. LAVAN_ETUREUNA = lavan etureunan y.
const ETUKIILAN_EDESSA = /^(ads_idol_desk|ads_drsports_microphone2|tray_champagne|prizetrophy_cine|spotlight)$/;
const KIILAN_POIKKI = [[0, 0], [0.06, 0.4], [0.16, 0.74], [0.5, 1], [0.84, 0.74], [0.94, 0.4], [1, 0]];
const liuku = (g, pysakit, vari, a) => { for (const [k, m] of pysakit) g.addColorStop(k, 'rgba(' + vari + ',' + (a * m).toFixed(4) + ')'); return g; };
const valilla = (pysakit, k) => { for (let i = 1; i < pysakit.length; i++) if (k <= pysakit[i][0]) { const [a, p] = pysakit[i - 1], [b, q] = pysakit[i]; return p + (q - p) * (k - a) / (b - a); } return 0; };
const pehmea = k => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };

// Spriten kuva kanvaksena: luetaan pelin renderöijältä kerran per tekstuuri ja sisällön versio.
let renderoija = null; const kuvat = new WeakMap();
const spritenKuva = (tex, versio) => { const l = tex && tex.source; if (!l || !(tex.width > 1)) return null;
  const vanha = kuvat.get(tex); if (vanha && vanha.versio === versio) return vanha.kuva;
  if (!renderoija) for (const q of [].concat((l._events && l._events.update) || [])) if (q && q.context && q.context._renderer) { renderoija = q.context._renderer; break; }
  if (!renderoija) return null;
  const kuva = renderoija.extract.canvas(tex); kuvat.set(tex, { versio, kuva }); return kuva; };
// Client piirtää hahmon uusia ruutuja samoihin tekstuuriolioihin (AvatarImage: 4 x 2 ruutua, täynnä aloitetaan alusta), joten pelkkä tekstuuri ei kerro sisältöä.
// Ruudun avain kertoo; ilman avainta kuva luetaan uudelleen aina kun sprite muuttuu.
const hahmonRuutu = (kuva, tex, sp) => { if (kuva && kuva._frameTextures) for (const [k, t] of kuva._frameTextures) if (t === tex) return k; return sp.updateCounter; };
// Olion näkyvät kuvat huoneen pikseleinä. Paikka ja tekstuuri otetaan siitä, mitä huonekanvas viimeksi piirsi (_displaySprites), jotta leikkaus osuu
// samaan ruutuun kuin hahmo. Hahmosta vain sprite 0 (koko hahmo), ei varjoa eikä kuplia.
const oliolta = (o, hahmo) => { const vis = o.visualization, p = geo.getScreenPoint(o.getLocation()), out = []; if (!p) return out;
  if (!vis || typeof vis.getSprite !== 'function') return hahmo ? [{ tex: null, versio: 0, alfa: 1, x: Math.round(p.x) - 45, y: Math.round(p.y) - 114, w: 90, h: 130 }] : out;
  const puolet = [Math.trunc(nk.width / nk.scale / 2), Math.trunc(nk.height / nk.scale / 2)];
  for (let i = 0; i < (hahmo ? 1 : vis.totalSprites || 0); i++) { const sp = vis.getSprite(i); if (!sp || !sp.visible || !sp.texture || (sp.blendMode && sp.blendMode !== 'normal')) continue;
    const e2 = rc._displaySprites && rc._displaySprites.get(sp), n = e2 && e2.objectSprite === sp ? e2 : null, tex = n ? n.texture : sp.texture, rajattu = tex.trim || { x: 0, y: 0 };
    const w = tex.frame ? tex.frame.width : tex.width, h = tex.frame ? tex.frame.height : tex.height;
    const x = n ? n.x - puolet[0] : Math.round(p.x + sp.offsetX), y = n ? n.y - puolet[1] : Math.round(p.y + sp.offsetY);
    out.push({ tex, versio: hahmo ? hahmonRuutu(vis._avatarImage, tex, sp) : 0, kaannetty: !!sp.flipH, alfa: (sp.alpha === undefined ? 255 : sp.alpha) / 255, x: sp.flipH ? x - rajattu.x - w : x + rajattu.x, y: y + rajattu.y, w, h }); }
  return out; };
// Leikkaa kuvat pois kanvakselta c. Jos hahmon kuvaa ei saada, leikataan pehmeä soikio kuten ennen.
const leikkaa = (c, lista, tapa = 'destination-out') => { c.save(); try { c.globalCompositeOperation = tapa;
  for (const k of lista) { let kuva = null; try { kuva = spritenKuva(k.tex, k.versio); } catch (x) { valoVirhe(x); }
    c.globalAlpha = k.alfa;
    if (kuva && k.takana && k.takana.length) { c.save(); for (const p of k.takana) ulkopuolelle(c, p, k); spriteen(c, k, kuva, 0, 0); c.restore(); }
    else if (kuva) spriteen(c, k, kuva, 0, 0);
    else if (k.hahmo) { c.save(); c.translate(k.x + k.w / 2, k.y + k.h * 0.6); c.scale(1, 2); const g = c.createRadialGradient(0, 0, 0, 0, 0, k.w * 0.32); liuku(g, YDIN, '0,0,0', 1); c.fillStyle = g; c.fillRect(-k.w, -k.h, k.w * 2, k.h * 2); c.restore(); } }
  } finally { c.restore(); } };
// Hahmon kuva osina: peittava = pikselit, jotka peittävät taustan kokonaan (alfa 255, kuvan suurin arvo), kaikki = myös savu, liekit ja siivet (alfa 1-254),
// varit = koko kuva oikeissa väreissä tai null, kun mikään ei kuulla läpi. Pelistä luetussa kuvassa väri on valmiiksi kerrottu alfalla, joten se jaetaan alfalla
// (muuten vaalean höyryn reunat olisivat harmaat). Luetaan kerran jokaista hahmon uutta kuvaa kohti.
const hahmonMuoto = (tex, kuva) => { const m = kuvat.get(tex); if (m && m.muoto) return m.muoto;
  const W = kuva.width, H = kuva.height, d = kuva.getContext('2d').getImageData(0, 0, W, H).data; let onko = false; for (let i = 3; i < d.length && !onko; i += 4) onko = d[i] > 0 && d[i] < 255;
  const tee = (ehto, varit) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), q = g.createImageData(W, H);
    for (let i = 3; i < d.length; i += 4) if (ehto(d[i])) { q.data[i] = varit ? d[i] : 255; if (varit) for (let n = 1; n < 4; n++) q.data[i - n] = Math.min(255, Math.round(d[i - n] * 255 / d[i])); } g.putImageData(q, 0, 0); return c; };
  const muoto = { peittava: onko ? tee(a => a === 255) : kuva, kaikki: onko ? tee(a => a > 0) : kuva, varit: onko ? tee(a => a > 0, true) : null }; if (m) m.muoto = muoto; return muoto; };
// Hahmot valon edessä, takimmaisesta etummaiseen. Peittävän pikselin kohdalta valo leikataan pois. Osittain läpinäkyvä pikseli piirretään valon päälle (source-atop):
// valon peitto säilyy ja lopputulos on alfa * oma väri + (1 - alfa) * valaistu tausta. Pelkkä leikkaus alfalla olisi vaalentanut myös hahmon oman värin.
const hahmotEteen = (c, lista) => { for (const k of lista.slice().sort((a, b) => a.L.x + a.L.y - b.L.x - b.L.y)) { let kuva = null, muoto = null; try { kuva = spritenKuva(k.tex, k.versio); muoto = kuva && hahmonMuoto(k.tex, kuva); } catch (x) { valoVirhe(x); }
  if (!muoto) { leikkaa(c, [k]); continue; }
  c.save(); try { for (const p of k.takana || []) ulkopuolelle(c, p, k); c.globalAlpha = k.alfa;
    if (k.alfa < 1) { c.globalCompositeOperation = 'source-atop'; spriteen(c, k, muoto.varit || kuva, 0, 0); continue; }
    c.globalCompositeOperation = 'destination-out'; spriteen(c, k, muoto.peittava, 0, 0);
    if (muoto.varit) { c.globalCompositeOperation = 'source-atop'; spriteen(c, k, muoto.varit, 0, 0); } } finally { c.restore(); } } };
// Rajaa leikkauksen monikulmion ulkopuolelle: lavan osa peittää takanaan olevan esineen, joten esine ei saa jättää aukkoa lavan pintaan.
const ulkopuolelle = (c, poly, k) => { c.beginPath(); c.rect(k.x - 1, k.y - 1, k.w + 2, k.h + 2); poly.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.closePath(); c.clip('evenodd'); };
const spriteen = (c, k, kuva, dx, dy) => { if (!k.kaannetty) return c.drawImage(kuva, k.x + dx, k.y + dy, k.w, k.h);
  c.save(); c.translate(k.x + k.w + dx, k.y + dy); c.scale(-1, 1); c.drawImage(kuva, 0, 0, k.w, k.h); c.restore(); };
const valoVirhe = x => { const v = 'valo: ' + String(x); if (!nahdytVirheet.has(v)) { nahdytVirheet.add(v); tila.loki.push({ virhe: String(x && x.stack || x) }); console.error('valot1161:', x); } };

// Kalusteiden maski: kaikkien lavan ja kiilojen edessä olevien esineiden kuvat yhdessä kuvassa. Esineet liikkuvat harvoin, joten maski tarkistetaan kartan tahdissa
// (500 ms) ja joka piirto leikkaa sen yhdellä kuvalla. Yksitellen leikattuna noin 70 esinettä vei puolet valon piirtoajasta (mitattu 25.12.).
const maski = document.createElement('canvas'), mx = maski.getContext('2d'), etuMaski = document.createElement('canvas'), ex = etuMaski.getContext('2d');
let maskiVanha = true, maskiAvain = null, maskiKohteet = new Map(), maskiLista = [], maskiVersio = 0, maskiMuutokset = [];
// Lavan osat, jotka peittävät kuvan k: esine tai hahmo seisoo lattialla lavan takana, ei lavan korkeudella. Niiden kohdalla ei leikata.
const piilossa = (o, L) => L.z < LAVAN_PINTA / 2 && L.x - 0.5 < o.x1 && L.y - 0.5 < o.y1;
const paivitaMaski = (ala, osat) => { maskiVanha = false; const lista = [], avain = [ala.x0, ala.y0, ala.x1, ala.y1], kohteet = new Map();
  for (const o of spotinKalusteet) { const L = o.getLocation(); if (!L) continue;
    oliolta(o, false).forEach((k, i) => { if (k.x > ala.x1 || k.y > ala.y1 || k.x + k.w < ala.x0 || k.y + k.h < ala.y0) return;
      k.L = L; k.id = o.id; k.edessa = ETUKIILAN_EDESSA.test(o.type); k.takana = osat.filter(q => piilossa(q, L) && osuu(q, k)).map(q => q.poly); lista.push(k);
      const arvot = [k.tex, k.x, k.y, k.alfa, L.x, L.y, L.z]; avain.push(...arvot); kohteet.set(o.id + ',' + i, { ala: rajat([k, { x: k.x + k.w, y: k.y + k.h }]), arvot }); }); }
  if (samat(avain, maskiAvain)) return;
  for (const [id, v] of kohteet) { const e2 = maskiKohteet.get(id); if (!e2) maskiMuutokset.push(v.ala); else if (!samat(v.arvot, e2.arvot)) maskiMuutokset.push(v.ala, e2.ala); }
  for (const [id, v] of maskiKohteet) if (!kohteet.has(id)) maskiMuutokset.push(v.ala);
  maskiAvain = avain; maskiKohteet = kohteet; maskiLista = lista; maskiVersio++;
  const W = ala.x1 - ala.x0, H = ala.y1 - ala.y0; if (maski.width !== W || maski.height !== H) { maski.width = W; maski.height = H; }
  mx.setTransform(1, 0, 0, 1, -ala.x0, -ala.y0); mx.clearRect(ala.x0, ala.y0, W, H); leikkaa(mx, lista, 'source-over');
  if (etuMaski.width !== W || etuMaski.height !== H) { etuMaski.width = W; etuMaski.height = H; } ex.setTransform(1, 0, 0, 1, -ala.x0, -ala.y0); ex.clearRect(ala.x0, ala.y0, W, H); 
  // Takimmaisesta etummaiseen: tuoli pöydän edessä kumoaa pöydän leikkauksen, koska siinä kohdassa näkyy tuoli.
  if (lista.some(k => k.edessa)) for (const k of lista.slice().sort((a, b) => a.L.x + a.L.y - b.L.x - b.L.y)) leikkaa(ex, [k], k.edessa ? 'source-over' : 'destination-out'); };

let valoAla = null, spotinKalusteet = [], esirippu = null, esirippuKiinni = 0, valoKuva = null, piirretyt = null;
// Osuuko kuvan laatikko kuperaan monikulmioon (erottava akseli). Hahmon kuva luetaan näytönohjaimelta vain, jos se on oikeasti valon tai varjon kohdalla.
// alue = monikulmio ja sen rajat jokaisella akselilla valmiiksi laskettuna, koska vertailuja on satoja joka piirrolla.
const alueeksi = poly => { const akselit = [[1, 0], [0, 1]]; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; akselit.push([a.y - b.y, b.x - a.x]); }
  return { poly, akselit: akselit.map(([x, y]) => { const d = poly.map(p => p.x * x + p.y * y); return [x, y, Math.min(...d), Math.max(...d)]; }) }; };
// Suorakulmio { x, y, w, h } kokonaisina pikseleinä pisteiden tai toisten suorakulmioiden ympärille.
const rajat = q => { const x = Math.floor(Math.min(...q.map(p => p.x))) - 1, y = Math.floor(Math.min(...q.map(p => p.y))) - 1; return { x, y, w: Math.ceil(Math.max(...q.map(p => p.x))) + 1 - x, h: Math.ceil(Math.max(...q.map(p => p.y))) + 1 - y }; };
const yhteen = l => rajat(l.flatMap(a => [{ x: a.x + 1, y: a.y + 1 }, { x: a.x + a.w - 1, y: a.y + a.h - 1 }]));
const limittain = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const osuu = (alue, k) => { for (const [x, y, a0, a1] of alue.akselit) { const u = k.x * x, v = (k.x + k.w) * x, w = k.y * y, z = (k.y + k.h) * y;
    if (Math.max(u, v) + Math.max(w, z) <= a0 || Math.min(u, v) + Math.min(w, z) >= a1) return false; }
  return true; };
// Taso huoneessa: 2D-piirto pisteen o ympärillä ruutuina, akselit a ja b (lattia: x ja y, esirippu: x ja z).
const tasolle = (o, a, b) => { const p = geo.getScreenPoint(o), q = geo.getScreenPoint({ x: o.x + a.x, y: o.y + a.y, z: o.z + a.z }), r = geo.getScreenPoint({ x: o.x + b.x, y: o.y + b.y, z: o.z + b.z });
  vx.transform(q.x - p.x, q.y - p.y, r.x - p.x, r.y - p.y, p.x, p.y); };
const X = { x: 1, y: 0, z: 0 }, Y = { x: 0, y: 1, z: 0 }, Z = { x: 0, y: 0, z: 1 };

// Kuinka paljon kukin valonheitin valaisee tätä kohtaa: katsesuunta ja etäisyys ratkaisevat, neliösumma on aina 1. Painot riippuvat vain paikasta ja muuttuvat
// pehmeästi, joten valo siirtyy kävelijän mukana heittimeltä toiselle ilman sytytyksiä ja sammutuksia.
// KIILOJA = kiilojen painojen summa. Se on sama, osuipa malliin neljä tai kymmenen heitintä, joten uusi heitin jakaa valon eikä lisää sitä. Arvo on kuuden heittimen
// keskiarvo lavan reitillä 25.12., jolloin valon voimakkuus valittiin.
// Lavan edessä olevan heittimen (etu) kiila kulkee katsojan ja lavan välissä, joten se piirretään erikseen tuolien ja kasvien eteen eikä se kuulu takaheittimien summaan.
const KIILOJA = 2.1;
const heittimet = s => { const out = []; let summa = 0;
  let etusumma = 0; for (const l of tila.lahteet) { if (l.tyyppi !== 'spotlight') continue; const etu = tila.spottiEtu > 0 && l.y > LAVAN_ETUREUNA;
    const th = (l.suunta || 0) * Math.PI / 180, sx = Math.sin(th), sy = -Math.cos(th), dx = s.x - l.x, dy = s.y - l.y, d = Math.hypot(dx, dy); if (d < 1e-3) continue;
    const kulma = pehmea(((dx * sx + dy * sy) / d + 0.1) / 0.9), paino = kulma * kulma * (d * d / (d * d + (etu ? 2 : 5))) / (etu ? 1 : 1 + Math.pow(d / 6, 4)) * (etu ? pehmea((s.y - 5) / 3) : 1);   // etukiila kantaa lavan yli, mutta syttyy vasta mallin kävellessä verholta (y 5) kolme ruutua, ettei valo hyppää
    if (paino > 0) { out.push({ paino, etu, x: l.x + sx * LINSSI.eteen, y: l.y + sy * LINSSI.eteen, z: l.z + LINSSI.z }); if (etu) etusumma += paino; else summa += paino; } }
  for (const h of out) h.paino = h.etu ? h.paino * Math.min(1, KIILOJA / etusumma) : Math.min(1, h.paino * KIILOJA / summa);
  return out; };
// Hento pöly: hiukkaset ovat paikallaan huoneessa ja näkyvät vain kiilan sisällä, joten ne syttyvät ja sammuvat kiilan liikkuessa eikä ilman liikettä tarvita piirtoa.
const arvo = (i, j, n) => { const s = Math.sin(i * 127.1 + j * 311.7 + n * 74.7) * 43758.5453; return s - Math.floor(s); };

// Kiilan muoto on valmis kuva (linssi vasemmalla, malli kohdassa 1, häipymä kohtaan KIILAN_LOPPU), joka venytetään linssistä malliin.
const KIILAN_LOPPU = 1.25, KIILAN_PITKIN = [[0, 0], [0.02, 1], [0.5, 0.88], [1, 0.72], [KIILAN_LOPPU, 0]], KIILAN_ALKU = 0.14;   // ALKU = linssin leveys verrattuna kiekkoon
// Etukiila on kapeampi ja selvärajaisempi, ja sen sävy on viileä, koska valkoinen kiila ei erotu vaaleasta lattiasta. Se osuu mallin rintaan (korkeus ruutuina jaloista) eikä lattiaan, joten se kulkee ruudulla tuomaripöydän yläpuolella
// eikä tee lavalle toista kiekkoa.
const ETUKIILA = { korkeus: 1.4, leveys: 0.5, pitkin: [[0, 0], [0.02, 1], [0.35, 0.8], [0.7, 0.6], [0.9, 0.35], [1, 0.2], [1.08, 0], [KIILAN_LOPPU, 0]], poikki: [[0, 0], [0.1, 0.55], [0.22, 0.85], [0.5, 1], [0.78, 0.85], [0.9, 0.55], [1, 0]] };
let kiilaKuvat = {}, kiilaVari = null;
const haeKiila = etu => { const varit = tila.spottiVari + '/' + tila.spottiEtuVari; if (kiilaVari !== varit) { kiilaKuvat = {}; kiilaVari = varit; } if (kiilaKuvat[etu]) return kiilaKuvat[etu]; const c = document.createElement('canvas'), W = c.width = 250, H = c.height = 128, g = c.getContext('2d');
  for (let x = 0; x < W; x++) { const t = (x + 0.5) / W * KIILAN_LOPPU, h = (KIILAN_ALKU + (1 - KIILAN_ALKU) * t) / KIILAN_LOPPU * H / 2;
    g.fillStyle = liuku(g.createLinearGradient(0, H / 2 - h, 0, H / 2 + h), etu ? ETUKIILA.poikki : KIILAN_POIKKI, etu ? tila.spottiEtuVari : tila.spottiVari, valilla(etu ? ETUKIILA.pitkin : KIILAN_PITKIN, t)); g.fillRect(x, H / 2 - h, 1, h * 2); }
  return kiilaKuvat[etu] = c; };
// Kiilan mitat ruudulla: A = linssi, u = suunta, leveys = kiekon puolikas kohtisuoraan kiilaa vastaan, poly = ääriviiva leikkausta varten.
const kiilanMitat = (h, D, rx, ry) => { const A = geo.getScreenPoint(h); if (!A) return null; const dx = D.x - A.x, dy = D.y - A.y, pituus = Math.hypot(dx, dy); if (pituus < 1) return null;
  const ux = dx / pituus, uy = dy / pituus, leveys = Math.hypot(rx * uy, ry * ux), piste = (t, w) => ({ x: A.x + dx * t - uy * w, y: A.y + dy * t + ux * w }), loppu = leveys * (KIILAN_ALKU + (1 - KIILAN_ALKU) * KIILAN_LOPPU);
  return { A, ux, uy, pituus, leveys, poly: [piste(0, -leveys * KIILAN_ALKU), piste(KIILAN_LOPPU, -loppu), piste(KIILAN_LOPPU, loppu), piste(0, leveys * KIILAN_ALKU)] }; };
const piirraKiila = (m, a) => { const { A, ux, uy, pituus, leveys, poly } = m;
  vx.save(); try { vx.transform(ux * pituus, uy * pituus, -uy * leveys, ux * leveys, A.x, A.y); vx.globalAlpha = Math.min(1, a); vx.drawImage(haeKiila(!!m.etu), 0, -KIILAN_LOPPU, KIILAN_LOPPU, KIILAN_LOPPU * 2); } finally { vx.restore(); }
  if (!(tila.spottiPoly > 0)) return;
  const xs = poly.map(p => p.x), ys = poly.map(p => p.y), V = 11;   // V = hiukkasväli pikseleinä
  vx.save(); try { vx.fillStyle = 'rgb(' + tila.spottiVari + ')';
    for (let j = Math.floor(Math.min(...ys) / V); j * V < Math.max(...ys); j++) for (let i = Math.floor(Math.min(...xs) / V); i * V < Math.max(...xs); i++) {
      const x = Math.floor((i + arvo(i, j, 1)) * V), y = Math.floor((j + arvo(i, j, 2)) * V), t = ((x - A.x) * ux + (y - A.y) * uy) / pituus; if (t <= 0 || t >= KIILAN_LOPPU) continue;
      const w = (-(x - A.x) * uy + (y - A.y) * ux) / (leveys * (KIILAN_ALKU + (1 - KIILAN_ALKU) * t)); if (Math.abs(w) >= 1) continue;
      vx.globalAlpha = Math.min(1, tila.spottiPoly * valilla(KIILAN_POIKKI, (w + 1) / 2) * valilla(KIILAN_PITKIN, t) * Math.pow(arvo(i, j, 3), 3) * a / (tila.spottiKiila || 1)); vx.fillRect(x, y, 1, 1); }
  } finally { vx.restore(); } };

// Lavan osat ruudulla: rajat huoneessa ja ääriviiva lavan pinnassa.
const lavanOsat = () => CATWALK.map(c => { const x0 = c.x[0] - 0.5, x1 = c.x[1] + 0.5, y0 = c.y[0] - 0.5, y1 = c.y[1] + 0.5;
  return Object.assign({ x0, x1, y0, y1 }, alueeksi([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => geo.getScreenPoint({ x, y, z: LAVAN_PINTA })))); });
// Lavan pinta tummuu, kiekon kohta jää auki.
const piirraVarjo = (osat, palavat, voima) => { const R = tila.spottiSade * 1.5, musta = 'rgba(0,0,0,' + voima.toFixed(4) + ')';
  for (const [i, o] of osat.entries()) if (o) { vx.save(); try { tasolle({ x: o.x0, y: o.y0, z: LAVAN_PINTA }, X, Y); vx.beginPath(); vx.rect(0, 0, o.x1 - o.x0, o.y1 - o.y0); vx.clip();
    // Verhon edessä varjo alkaa liukuen, ettei takahuoneen valoisaan lattiaan synny viivaa verhon ollessa auki.
    if (i === 0) { const g = vx.createLinearGradient(0, 0, 0, o.y1 - o.y0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, musta); vx.fillStyle = g; } else vx.fillStyle = musta;
    vx.fillRect(0, 0, o.x1 - o.x0, o.y1 - o.y0); vx.globalCompositeOperation = 'destination-out';
    for (const s of palavat) { vx.save(); vx.translate(s.x - o.x0, s.y - o.y0); vx.fillStyle = liuku(vx.createRadialGradient(0, 0, 0, 0, 0, R), AUKKO, '0,0,0', pehmea(s.a)); vx.fillRect(-R, -R, R * 2, R * 2); vx.restore(); }
  } finally { vx.restore(); } } };
// Valoreunus: mallin oma kuva siirrettynä ylös ja sivuille, siitä leikataan malli itse pois. Jäljelle jää ohut reuna ääriviivan ulkopuolelle, asun värit eivät muutu.
// Reuna tulee vain peittävien pikselien ympärille eikä koskaan läpikuultavan osan päälle.
const piirraReuna = (s, esteet) => { const oma = esteet.find(k => k.hahmo && k.id === s.id); if (!oma || !oma.tex || oma.alfa < 1) return;
  let muoto = null; try { const kuva = spritenKuva(oma.tex, oma.versio); muoto = kuva && hahmonMuoto(oma.tex, kuva); } catch (x) { valoVirhe(x); } if (!muoto) return;
  const x0 = oma.x - 3, y0 = oma.y - 3, W = Math.ceil(oma.w) + 6, H = Math.ceil(oma.h) + 6; if (kerta.width !== W || kerta.height !== H) { kerta.width = W; kerta.height = H; }
  tx.setTransform(1, 0, 0, 1, -x0, -y0); tx.globalCompositeOperation = 'source-over'; tx.globalAlpha = 1; tx.clearRect(x0, y0, W, H);
  for (const [dx, dy, a] of REUNUS) { tx.globalAlpha = a; spriteen(tx, oma, muoto.peittava, dx, dy); }
  tx.globalAlpha = 1; tx.globalCompositeOperation = 'source-in'; tx.fillStyle = 'rgba(' + tila.spottiVari + ',' + (tila.spottiReuna * pehmea(s.a)).toFixed(4) + ')'; tx.fillRect(x0, y0, W, H);
  tx.globalCompositeOperation = 'destination-out'; spriteen(tx, oma, muoto.kaikki, 0, 0);
  const reuna = alueeksi([{ x: x0, y: y0 }, { x: x0 + W, y: y0 }, { x: x0 + W, y: y0 + H }, { x: x0, y: y0 + H }]);
  leikkaa(tx, esteet.concat(maskiLista).filter(k => k !== oma && k.L.x + k.L.y > s.x + s.y && osuu(reuna, k))); vx.drawImage(kerta, x0, y0); };

const piirraValo = (s, osat) => { const r = tila.spottiSade, a = pehmea(s.a), { D, rx, ry } = s, H = 1.7;   // H = hohdon säde kiekon säteinä
  // Esirippu mallin takana: valo osuu kankaaseen pystyssä. Voimakkuus laskee, kun malli kävelee pois verholta.
  if (s.verholla > 0) { const L = esirippu, kesk = s.verhoKohta, sv = r * 1.7;
    vx.save(); try { tasolle(kesk, X, Z); vx.beginPath(); vx.rect(L.x + ESIRIPPU.x[0] - s.x, L.z + ESIRIPPU.z[0] - kesk.z, ESIRIPPU.x[1] - ESIRIPPU.x[0], ESIRIPPU.z[1] - ESIRIPPU.z[0]); vx.clip();
      vx.fillStyle = liuku(vx.createRadialGradient(0, 0, 0, 0, 0, sv), YDIN, tila.spottiVerhoVari, tila.spottiVerho * a * s.verholla); vx.fillRect(-sv, -sv, sv * 2, sv * 2); } finally { vx.restore(); } }
  // Kiekko lavan pintaan lavan osa kerrallaan: valo ei valu lavan reunan yli.
  for (const o of osat) { if (s.x + r * H < o.x0 || s.x - r * H > o.x1 || s.y + r * H < o.y0 || s.y - r * H > o.y1) continue;
    vx.save(); try { tasolle(s, X, Y); vx.beginPath(); vx.rect(o.x0 - s.x, o.y0 - s.y, o.x1 - o.x0, o.y1 - o.y0); vx.clip();
      for (const [sade, muoto, voima] of [[r * H, HOHTO, tila.spottiHohto], [r, KIEKKO, tila.spottiHohde]]) { vx.fillStyle = liuku(vx.createRadialGradient(0, 0, 0, 0, 0, sade), muoto, tila.spottiVari, voima * a); vx.fillRect(-sade, -sade, sade * 2, sade * 2); }
      // Kiilto: lasi heijastaa valon pystyjuovana jalkojen alle.
      if (tila.spottiKiilto > 0) { vx.setTransform(1, 0, 0, 1, -valoAla.x0, -valoAla.y0); vx.translate(D.x, D.y + ry * 0.42); vx.scale(rx * 0.2, ry * 0.62);
        vx.fillStyle = liuku(vx.createRadialGradient(0, 0, 0, 0, 0, 1), HOHTO, '255,255,255', tila.spottiKiilto * a); vx.fillRect(-1, -1, 2, 2); } } finally { vx.restore(); } }
  for (const m of s.kiilat) if (!m.etu) piirraKiila(m, tila.spottiKiila * m.paino * a);
};
// Joka ruudulla kun jokin spotti palaa. Piirretään vain kun jokin kuvassa näkyvä muuttui; kameran liike vain siirtää valmista kuvaa.
const paivitaValo = dt => { const palavat = [...spotit.values()].filter(s => s.a > 0);
  // Paikka juuri nyt: valo piirretään pelin oman piirron perään, spotit-kartta on voinut päivittyä ruutua aiemmin.
  for (const o of palavat.length ? e.getRoomObjects(huone, 100) || [] : []) { const s = o && spotit.get(o.id), L = s && o.getLocation(); if (L) { s.x = L.x; s.y = L.y; s.z = L.z; } }
  const varjo = tila.lavaVarjo * pehmea(lava);
  if (!(palavat.length || varjo > 0) || !geo || !rc) { if (valoKuva) { valoKuva = null; valo.style.display = 'none'; } return; }
  let kiinni = false; esirippu = null;
  for (const o of e.getRoomObjects(huone, 10) || []) if (o && o.type === ESIRIPPU.tyyppi) { esirippu = o.getLocation(); kiinni = o.getState(0) !== 1; }
  esirippuKiinni = Math.max(0, Math.min(1, esirippuKiinni + (kiinni ? dt : -dt) / tila.spottiHaivytys));
  // Alue: lavan kulmat lattiasta esiripun valon yläreunaan ja heittimien linssit.
  const q = []; for (const c of CATWALK) for (const x of c.x) for (const y of c.y) for (const z of [0, 4]) for (const d of [-0.5, 0.5]) q.push(geo.getScreenPoint({ x: x + d, y: y + d, z }), geo.getScreenPoint({ x: x + d, y: y - d, z }));
  for (const l of tila.lahteet) if (l.tyyppi === 'spotlight') for (const d of [-0.5, 0.5]) q.push(geo.getScreenPoint({ x: l.x + d, y: l.y - d, z: l.z + LINSSI.z }));
  const p = q.filter(Boolean), xs = p.map(v => v.x), ys = p.map(v => v.y), ala = { x0: Math.floor(Math.min(...xs)), y0: Math.floor(Math.min(...ys)), x1: Math.ceil(Math.max(...xs)), y1: Math.ceil(Math.max(...ys)) };
  // Siirto ja koko ruudulla: sama laskutapa kuin huonekanvaksella (puolikas kokonaislukuna, spriten pikseli = nk.scale kankaan pikseliä).
  const { x: sx, y: sy } = zoomi(), muunnos = 'translate(' + ((Math.trunc(nk.width / nk.scale / 2) + ala.x0) * sx + nk.screenOffsetX * kerroin.x) + 'px,' + ((Math.trunc(nk.height / nk.scale / 2) + ala.y0) * sy + nk.screenOffsetY * kerroin.y) + 'px) scale(' + sx + ',' + sy + ')';
  if (valo.style.transform !== muunnos) valo.style.transform = muunnos;
  // Esteet: hahmot (esiripun takana olevat vain kun se on auki). Esineet ovat maskissa.
  const esteet = [], avain = [ala.x0, ala.y0, ala.x1, ala.y1, esirippuKiinni, tila.spottiSade, tila.spottiVari, tila.spottiHohde, tila.spottiHohto, tila.spottiKiila, tila.spottiEtu, tila.spottiEtuVari, tila.spottiPoly, tila.spottiKiilto, tila.spottiVerho, tila.spottiVerhoVari, tila.spottiReuna, varjo];
  for (const l of tila.lahteet) if (l.tyyppi === 'spotlight') avain.push(l.x, l.y, l.z, l.suunta);
  const yleisia = avain.length;   // tähän asti: muutos piirtää koko valon uudelleen
  for (const s of palavat) avain.push(s.x, s.y, s.z, s.a);
  // Mitat kerran ruutua kohti ja alueet, joille valoa tai varjoa piirretään: vain niiden kohdalla olevat hahmot ja esineet leikataan.
  const osat = lavanOsat(), alueet = [], r = tila.spottiSade, laatikko = (x, y, w, h) => alueeksi([{ x: x - w, y: y - h }, { x: x + w, y: y - h }, { x: x + w, y: y + h }, { x: x - w, y: y + h }]);
  for (const s of palavat) { s.D = geo.getScreenPoint(s); const E = geo.getScreenPoint({ x: s.x + r * Math.SQRT1_2, y: s.y - r * Math.SQRT1_2, z: s.z }); s.rx = Math.abs(E.x - s.D.x); s.ry = s.rx / 2; alueet.push(laatikko(s.D.x, s.D.y - 60, 48, 75));   // mallin oma kuva (90 x 130) reunuksineen
    const yv = esirippu ? esirippu.y + ESIRIPPU.y : 0; s.verholla = esirippu && esirippuKiinni > 0 && s.y > yv ? pehmea(1 - (s.y - yv) / 2.2) * pehmea(esirippuKiinni) : 0;
    if (s.verholla > 0) { s.verhoKohta = { x: s.x, y: yv, z: s.z + 1.35 }; const C = geo.getScreenPoint(s.verhoKohta); s.verhoAlue = laatikko(C.x, C.y, s.rx * 1.8, s.rx * 2.2); alueet.push(s.verhoAlue); }
    s.kiilat = tila.spottiKiila > 0 ? heittimet(s).map(h => { const m = h.etu ? ETUKIILA.leveys : 1; return Object.assign({ paino: h.paino, etu: h.etu }, kiilanMitat(h, h.etu ? geo.getScreenPoint({ x: s.x, y: s.y, z: s.z + ETUKIILA.korkeus }) : s.D, s.rx * m, (h.etu ? s.rx : s.ry) * m)); }).filter(m => m.poly) : [];
    for (const m of s.kiilat) alueet.push(alueeksi(m.poly));
    s.ala = yhteen([rajat(laatikko(s.D.x, s.D.y, s.rx * 1.8, s.ry * 1.8).poly), rajat(laatikko(s.D.x, s.D.y - 60, 48, 75).poly), ...s.kiilat.map(m => rajat(m.poly)),
      ...(s.verholla > 0 ? [rajat(s.verhoAlue.poly)] : [])]); }
  if (maskiVanha || !maskiAvain || !samat(maskiAvain.slice(0, 4), [ala.x0, ala.y0, ala.x1, ala.y1])) paivitaMaski(ala, osat);
  avain.push(maskiVersio);
  for (const o of e.getRoomObjects(huone, 100) || []) { const L = o && o.getLocation(); if (!L || (kiinni && L.y < esirippu.y + ESIRIPPU.y)) continue;
    for (const k of oliolta(o, true)) { const osumat = osat.filter(q => osuu(q, k)), piilo = osumat.filter(q => piilossa(q, L));
      if (piilo.length === osumat.length && !alueet.some(p => osuu(p, k))) continue;   // ei valon kohdalla: kuvaa ei lueta
      k.L = L; k.hahmo = true; k.takana = piilo.map(q => q.poly); k.takanaAvain = osat.map(o => k.takana.includes(o.poly) ? 1 : 0).join(''); k.id = o.id; esteet.push(k); avain.push(k.tex, k.versio, k.x, k.y, k.alfa); } }
  if (samat(avain, valoKuva)) return;
  // Vain muuttunut alue piirretään uudelleen: spotit, jotka liikkuivat tai kirkastuivat, ja esteet, joiden kuva tai paikka vaihtui (vanha ja uusi kohta).
  const nyt = new Map(), yleinen = avain.slice(0, yleisia); let muuttuneet = null;
  for (const s of palavat) nyt.set('s' + s.id, { ala: s.ala, arvot: [s.x, s.y, s.z, s.a] });
  for (const k of esteet) { let n = 0; while (nyt.has(k.id + ',' + n)) n++; nyt.set(k.id + ',' + n, { ala: rajat([{ x: k.x - 3, y: k.y - 3 }, { x: k.x + k.w + 3, y: k.y + k.h + 3 }]), arvot: [k.tex, k.versio, k.x, k.y, k.alfa, k.takanaAvain] }); }
  if (valoKuva && piirretyt && samat(yleinen, piirretyt.yleinen)) { muuttuneet = maskiMuutokset;
    for (const [id, v] of nyt) { const e2 = piirretyt.kohteet.get(id); if (!e2) muuttuneet.push(v.ala); else if (!samat(v.arvot, e2.arvot) || !samat(Object.values(v.ala), Object.values(e2.ala))) muuttuneet.push(yhteen([v.ala, e2.ala])); }
    for (const [id, v] of piirretyt.kohteet) if (!nyt.has(id)) muuttuneet.push(v.ala);
    for (let i = 0; i < muuttuneet.length; i++) for (let j = i + 1; j < muuttuneet.length; j++) if (limittain(muuttuneet[i], muuttuneet[j])) { muuttuneet[i] = yhteen([muuttuneet[i], muuttuneet[j]]); muuttuneet.splice(j, 1); i = -1; break; } }
  valoKuva = avain; piirretyt = null; maskiMuutokset = []; valoAla = ala;
  const W = ala.x1 - ala.x0, H = ala.y1 - ala.y0; if (!muuttuneet) muuttuneet = [{ x: ala.x0, y: ala.y0, w: W, h: H }];
  if (valo.width !== W || valo.height !== H) { valo.width = W; valo.height = H; }
  vx.setTransform(1, 0, 0, 1, -ala.x0, -ala.y0);
  for (const a of muuttuneet) { vx.save(); try { vx.beginPath(); vx.rect(a.x, a.y, a.w, a.h); vx.clip(); vx.clearRect(a.x, a.y, a.w, a.h);
    if (varjo > 0) piirraVarjo(osat.map(o => osuu(o, a) ? o : null), palavat, varjo);
    for (const s of palavat) if (limittain(s.ala, a)) piirraValo(s, osat);
    vx.globalCompositeOperation = 'destination-out'; vx.drawImage(maski, ala.x0, ala.y0); vx.globalCompositeOperation = 'source-over';
    let etuja = 0; for (const s of palavat) if (limittain(s.ala, a)) for (const m of s.kiilat) if (m.etu) { etuja++; piirraKiila(m, tila.spottiEtu * m.paino * pehmea(s.a)); }
    if (etuja) { vx.globalCompositeOperation = 'destination-out'; vx.drawImage(etuMaski, ala.x0, ala.y0); vx.globalCompositeOperation = 'source-over'; }
    hahmotEteen(vx, esteet.filter(k => limittain(k, a)));
    if (tila.spottiReuna > 0) for (const s of palavat) if (limittain(s.ala, a)) piirraReuna(s, esteet);
    if (huoneMaski) { vx.globalCompositeOperation = 'destination-in'; vx.drawImage(huoneMaski.kuva, huoneMaski.x, huoneMaski.y); vx.globalCompositeOperation = 'source-over'; } } finally { vx.restore(); } }   // huoneMaski: ei valoa huoneen ulkopuolelle
  piirretyt = { yleinen, kohteet: nyt };
  valo.style.display = ''; tila.valoPiirrot++;
};
// Esineet, jotka voivat olla lavan edessä ruudulla. Haetaan kartan tahdissa (500 ms); niiden kuva ja paikka luetaan joka ruudulla.
const haeSpotinKalusteet = () => { maskiVanha = true; spotinKalusteet = (e.getRoomObjects(huone, 10) || []).filter(o => { if (!o || o.type === ESIRIPPU.tyyppi || o.type === LAVAN_PALIKKA) return false; const L = o.getLocation();
  return CATWALK.some(c => (L.x - 0.5 >= c.x[1] + 0.5 || L.y - 0.5 >= c.y[1] + 0.5)); }); };
// ---- Valokartta: lamppujen valo huoneen kokoisena kuvana. Kameran liike vain siirtää valmista kuvaa (kp 24.12. 22:50 raahaus nykii),
// se lasketaan uudelleen vasta kun lamput, seinät, korkeudet, zoom tai säädöt muuttuvat. Kuva kattaa kaikkien lamppujen valon, myös ikkunan
// ulkopuolelle jäävät, joten siirrolle ei tarvita marginaalia; kuvan ulkopuolella verho on tasaista pimeyttä.
// Kuva lasketaan huoneen omissa koordinaateissa (ilman kameran siirtoa) ja piirretään verholle aina kokonaisiin pikseleihin; siirron murto-osa
// hoidetaan siirtämällä verho-elementtiä. Näin kuva ei näytteisty uudelleen eikä riipu siitä, missä kamera oli laskentahetkellä.
// siirto = kameran paikka verhon pikseleinä · ruutuCss = yhden verhon pikselin koko ruudulla · valoNurkka = kuvan vasen yläkulma huoneen koordinaateissa.
let valoAvain = null, valoNurkka = { x: 0, y: 0 }, siirto = { x: 0, y: 0 }, ruutuCss = { x: 1, y: 1 };
// Värillisen lampun näkyvä valo ilmassa: hehku tuubin ympärillä (halo) ja keila kattolampusta tiskille (keilaAlas). Mitat spriten pikseleinä.
const hohtaa = l => { const m = zoomi().x / tila.resoluutio, v = l.v;
  for (const h of v.halo || []) { const p = ruudulle(l.x, l.y, l.z + v.sytty.z); if (!p) continue;
    wx.save(); try { wx.translate(p.x + h.dx * m, p.y); wx.scale(h.w / 2 * m, h.h / 2 * m); wx.fillStyle = liuku(wx.createRadialGradient(0, 0, 0, 0, 0, 1), LIUKUMA, h.vari, h.voima); wx.fillRect(-1, -1, 2, 2); } finally { wx.restore(); } }
  const k = v.keilaAlas, a = k && ruudulle(l.x, l.y, l.z + k.z), b = k && ruudulle(l.x, l.y, l.z); if (!a || !b) return;
  wx.save(); try { wx.beginPath(); wx.moveTo(a.x - k.ylos * m, a.y); wx.lineTo(a.x + k.ylos * m, a.y); wx.lineTo(b.x + k.alas * m, b.y); wx.ellipse(b.x, b.y, k.alas * m, k.alas * m / 2, 0, 0, Math.PI); wx.closePath();
    const g = wx.createLinearGradient(0, a.y, 0, b.y + k.alas * m / 2); liuku(g, [[0, 1], [0.5, 0.5], [1, 0.12]], k.vari, k.voima); wx.filter = 'blur(' + (10 * m).toFixed(2) + 'px)'; wx.fillStyle = g; wx.fill(); } finally { wx.restore(); } };
const laskeValot = (lahteet) => {
  const R = tila.resoluutio, pehmeys = tila.pehmeys / R;
  const reunavara = Math.ceil(3 * pehmeys);   // Gaussin sumennus (CSS blur, parametri = keskihajonta) ulottuu kolmen keskihajonnan päähän
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of lahteet) { const v = l.v, r = Math.max(v.ymparys, v.keila, v.ymparys * (tila.heijastus > 0 ? tila.heijastusSade : 0)),
      h = Math.max(tila.seinaKorkeus, tila.kupoli);
    for (const x of [l.x - r, l.x + r]) for (const y of [l.y - r, l.y + r]) for (const z of [l.z, l.z + h]) { const p = ruudulle(x, y, z);
      if (p) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); } } }
  if (x1 < x0) x0 = y0 = x1 = y1 = 0;
  x0 = Math.floor(x0) - reunavara; y0 = Math.floor(y0) - reunavara;
  const W = Math.max(1, Math.ceil(x1) + reunavara - x0), H = Math.max(1, Math.ceil(y1) + reunavara - y0);
  if (valokartta.width !== W || valokartta.height !== H) { valokartta.width = W; valokartta.height = H; }
  for (const c of [taso, varikartta]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  for (const c of [lx, kx, wx]) c.setTransform(1, 0, 0, 1, -x0, -y0);
  for (const c of [lx, wx]) { c.globalCompositeOperation = 'source-over'; c.clearRect(x0, y0, W, H); }
  // Lamput ryhmiin sen mukaan, minkä seinien takana ne ovat.
  const ryhmat = new Map();
  for (const l of lahteet) { const edessa = laatikot.filter(b => takana(l, b)), k = edessa.map(b => laatikot.indexOf(b)).join();
    if (!ryhmat.has(k)) ryhmat.set(k, { edessa, lamput: [] }); ryhmat.get(k).lamput.push(l); }
  const sumu = 'blur(' + pehmeys.toFixed(1) + 'px)';
  for (const g of ryhmat.values()) {
    kx.globalCompositeOperation = 'source-over'; kx.clearRect(x0, y0, W, H);
    for (const l of g.lamput) { const v = l.v;
      const th = (l.suunta || 0) * Math.PI / 180, kesk = Math.atan2(-Math.cos(th), Math.sin(th));
      if (v.ymparys > 0) valaise(l, 0, Math.PI * 2, tila.sateet, v.ymparys, 1);
      if (v.keila > 0) { const k = v.kulma * Math.PI / 180; valaise(l, kesk - k, kesk + k, Math.round(tila.sateet / 4), v.keila, tila.keilaVoima); }
      // Heijastusvalo: laaja ja heikko, ei kalustevarjoja, seinät estävät.
      if (v.ymparys > 0 && tila.heijastus > 0) valaise(l, 0, Math.PI * 2, tila.sateet, v.ymparys * tila.heijastusSade, tila.heijastus, false);
    }
    lx.save(); try { rajaaPois(lx, g.edessa, x0, y0, W, H); lx.filter = sumu; lx.globalCompositeOperation = 'lighter'; lx.drawImage(taso, x0, y0);
      lx.filter = 'none'; for (const l of g.lamput) if (l.v.sytty) { const b = syttyLaatikko(l); if (b) hehku(b, lx, 'lighter'); } } finally { lx.restore(); }
    const savylliset = g.lamput.filter(l => l.v.savyt); if (!savylliset.length) continue;
    kx.globalCompositeOperation = 'source-over'; kx.clearRect(x0, y0, W, H);
    for (const l of savylliset) for (const s of l.v.savyt) valaise(l, 0, Math.PI * 2, tila.sateet, s.sade, s.voima, true, s.vari, false);   // sävy keskittyy pinnalle, ei puoliväliin seinää
    wx.save(); try { rajaaPois(wx, g.edessa, x0, y0, W, H); wx.filter = 'blur(' + (tila.savyPehmeys / R).toFixed(1) + 'px)'; wx.globalCompositeOperation = 'lighter'; wx.drawImage(taso, x0, y0);
      wx.filter = 'none'; for (const l of savylliset) hohtaa(l);
      // tuubin oma kuvio pysyy terävänä: sen kohdalta sävy pois
      wx.globalCompositeOperation = 'destination-out'; wx.fillStyle = '#000'; for (const l of savylliset) if (l.v.halo) { const p = ruudulle(l.x, l.y, l.z + l.v.sytty.z), m = zoomi().x / R, S = l.v.sytty; if (p) wx.fillRect(p.x - (S.w / 2 - 2) * m, p.y - S.h / 2 * m, (S.w - 4) * m, S.h * m); } } finally { wx.restore(); }
  }
  // Väri vain huoneen sisällä. Reunasta jää pois kaksi verhon pikseliä: yksi pyöristykselle ja yksi venytyksen pehmennykselle.
  if (huoneMaski) { wx.globalCompositeOperation = 'destination-in'; for (const dx of [-2, 0, 2]) for (const dy of [-2, 0, 2]) wx.drawImage(huoneMaski.kuva, huoneMaski.x / R + dx, huoneMaski.y / R + dy, huoneMaski.kuva.width / R, huoneMaski.kuva.height / R); wx.globalCompositeOperation = 'source-over'; }
  valoNurkka = { x: x0, y: y0 };
};
// Huoneen muoto: seinien ja lattian omat kuvat huoneen pikseleinä. null = kuvia ei ole vielä.
let huoneMaski = null, huoneAvain = null, huoneVersio = 0;
const paivitaHuone = () => { const o = e.getRoomObject && e.getRoomObject(huone, -1, 0); if (!o || !o.visualization) return; let osat = []; try { osat = oliolta(o, false).filter(k => k.tex && k.w > 1); } catch (x) { valoVirhe(x); }
  const avain = osat.flatMap(k => [k.tex, k.x, k.y]); if (!osat.length || samat(avain, huoneAvain)) return;
  const a = rajat(osat.flatMap(k => [k, { x: k.x + k.w, y: k.y + k.h }])), c = document.createElement('canvas'); c.width = a.w; c.height = a.h; const g = c.getContext('2d'); g.translate(-a.x, -a.y);
  for (const k of osat) { const kuva = spritenKuva(k.tex, 0); if (!kuva) return; spriteen(g, k, kuva, 0, 0); }
  huoneAvain = avain; huoneMaski = { kuva: c, x: a.x, y: a.y }; huoneVersio++; valoKuva = null; };
// Pelin tausta huoneen takana on tummanharmaa, joten verhon reiät näkyisivät siinä valona. Se pidetään mustana niin kauan kuin valot ovat päällä.
let tausta = null;
const taustaMustaksi = () => { const m = rc && (rc.master || rc._master), b = m && m.children && m.children[0]; if (!b || !b.texture || b.texture !== b.texture.constructor.WHITE) return;
  if (tausta && tausta.kuva !== b) tausta = null; if (Number(b.tint) !== 0) { tausta = { kuva: b, vari: Number(b.tint) }; b.tint = 0; } };
const palautaTausta = () => { if (tausta && !tausta.kuva.destroyed && Number(tausta.kuva.tint) === 0) tausta.kuva.tint = tausta.vari; tausta = null; };
// Verho = pimeys, josta vähennetään valokartta ja valokalusteiden hehkut, päälle lavan lisähimmennys ja spotit.
// Verho on pikselin ikkunaa suurempi: se piirretään kokonaisiin pikseleihin ja siirretään murto-osan verran, eikä reunaan jää rakoa.
const koosta = h => { const W = verho.width, H = verho.height, Z = zoomi();   // kartat ovat huoneen pikseleissä: zoom vain venyttää niitä
  const nx = Math.floor(siirto.x), ny = Math.floor(siirto.y), fx = siirto.x - nx, fy = siirto.y - ny;
  Object.assign(verho.style, { width: (100 * W / (W - 1)) + '%', height: (100 * H / (H - 1)) + '%',
    transform: 'translate(' + ((fx - 1) * ruutuCss.x) + 'px,' + ((fy - 1) * ruutuCss.y) + 'px)' });
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.filter = 'none'; cx.globalCompositeOperation = 'source-over'; cx.clearRect(0, 0, W, H);
  cx.globalAlpha = tila.lavaTyhja + (1 - tila.lavaTyhja) * h; cx.fillStyle = 'rgba(0,0,0,' + tila.tummuus + ')'; cx.fillRect(0, 0, W, H); cx.globalAlpha = 1;
  cx.globalCompositeOperation = 'destination-out'; cx.drawImage(valokartta, valoNurkka.x * Z.x + nx + 1, valoNurkka.y * Z.y + ny + 1, valokartta.width * Z.x, valokartta.height * Z.y);
  cx.setTransform(1, 0, 0, 1, 1 - fx, 1 - fy);   // tästä eteenpäin piirto nykyisen kameran koordinaateissa
  // Hehku: seinän takana olevan lampun hehku ei puhkaise seinää.
  const lampuille = piirra => { for (const l of tila.lahteet) if (l.b) { cx.save(); try { rajaaPois(cx, laatikot.filter(b => takana(l, b)), 0, 0, W, H); piirra(l.b); } finally { cx.restore(); } } };
  lampuille(hehku);
  cx.globalCompositeOperation = 'source-over';
  if (h > 0) { cx.fillStyle = 'rgba(0,0,0,' + (tila.lavaHimmennys * h).toFixed(3) + ')'; cx.fillRect(fx - 1, fy - 1, W, H); }
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.drawImage(varikartta, valoNurkka.x * Z.x + nx + 1, valoNurkka.y * Z.y + ny + 1, varikartta.width * Z.x, varikartta.height * Z.y); cx.setTransform(1, 0, 0, 1, 1 - fx, 1 - fy);
  if (tila.lamppuHohde > 0) lampuille(lampunHohde);
  for (const s of spotit.values()) if (s.a > 0) piirraSpotti(s);
  tila.spotit = spotit.size;
};
// Valo piirretään heti pelin huonekanvaksen oman piirron perään, jolloin se näkyy samassa ruudussa kuin hahmo. Omassa rAF:ssa se jäi ruudun jälkeen
// (mitattu 25.12.: hahmo oli liikkunut enintään 7 px). Jos kanvaksella ei ole render-funktiota, valo piirretään skriptin omassa tahdissa.
let tahti = null, tahdinAika = 0, koukkuAjoi = false, viimeRuutu = '';
const valonVuoro = dt => { try { paivitaValo(dt); } catch (x) { valoKuva = null; valo.style.display = 'none'; valoVirhe(x); } };   // valon virhe ei sammuta huoneen muita valoja
const puraTahti = () => { if (!tahti) return; const { kohde, koukku, alkup, oma } = tahti; tahti = null; if (kohde.render === koukku) { if (oma) kohde.render = alkup; else delete kohde.render; } };
const kytkeTahti = () => { if (tahti && tahti.kohde === rc) return; puraTahti(); if (!rc || typeof rc.render !== 'function') return;
  const kohde = rc, alkup = rc.render, t = { kohde, alkup, oma: Object.prototype.hasOwnProperty.call(rc, 'render') };
  t.koukku = kohde.render = function (...a) { const tulos = alkup.apply(this, a);
    try { if (tahti === t && aktiivinen && paalla && Number(e.activeRoomId) === huone) { rc = kohde; nk = nakyma(); kuva(); koukkuAjoi = true; } } catch (x) { valoVirhe(x); }
    try { if (tahti === t && aktiivinen && paalla && !virheessa && Number(e.activeRoomId) === huone) { const nyt = performance.now(); valonVuoro(tahdinAika ? nyt - tahdinAika : 0); tahdinAika = nyt; } } catch (x) { valoVirhe(x); }   // pelin piirto jatkuu aina
    return tulos; };
  tahti = t; };
// Joka ruudulla: hahmojen elävä sijainti (myös askelten välissä) ja pehmeä syttyminen/sammuminen.
const paivitaSpotit = (nakymaMuuttui, t) => {
  const dt = spottiAika ? Math.max(0, t - spottiAika) : 0; spottiAika = t;
  const paalla = new Set();
  for (const o of e.getRoomObjects(huone, 100) || []) { const L = o && o.getLocation(); if (!L) continue;
    let s = spotit.get(o.id); const sisalla = catwalkilla(L);
    if (!s && sisalla) spotit.set(o.id, s = { id: o.id, a: 0 });
    if (s) { s.x = L.x; s.y = L.y; s.z = L.z; if (sisalla) paalla.add(o.id); } }
  for (const [id, s] of spotit) { s.a = Math.max(0, Math.min(1, s.a + (paalla.has(id) ? dt : -dt) / tila.spottiHaivytys)); if (!paalla.has(id) && s.a === 0) spotit.delete(id); }
  kytkeTahti(); if (!tahti) valonVuoro(dt);
  if (paalla.size) lavaNahty = t;
  const himmea = paalla.size > 0 || t - lavaNahty < tila.lavaPito;
  lava = Math.max(0, Math.min(1, lava + (himmea ? dt : -dt) / tila.lavaHaivytys)); const h = lava * lava * (3 - 2 * lava); tila.lava = lava;
  const avain = [h, tila.lavaTyhja, tila.lavaHimmennys, tila.lamppuHohde, tila.lamppuVari, tila.spottiSade, tila.spottiVoima];
  for (const s of spotit.values()) avain.push(s.x, s.y, s.z, s.a);
  if (!nakymaMuuttui && samat(avain, spottiAvain)) return;
  spottiAvain = avain;
  koosta(h);
};

// Oma tahti: hoitaa kuvan, kun koukkua ei ole tai kun client vaihtoi kanvaksen CSS-kokoa ilman uutta piirtoa (kutistus asetetaan vasta piirron jälkeen).
const piirra = () => {
  if (!aktiivinen) return;
  raf = requestAnimationFrame(piirra);
  const oli = koukkuAjoi, cv = tahti && paalla && kanvas(), vaihtui = !!cv && viimeRuutu !== '' && kanvaksenPaikka(cv) !== viimeRuutu; koukkuAjoi = false;
  if (oli && cv && !vaihtui && !virheessa && kerros.isConnected && Number(e.activeRoomId) === huone) return;   // koukku piirsi jo tämän ruudun
  kuva(); if (vaihtui && tahti && aktiivinen && paalla && !virheessa) valonVuoro(0);
};
const kanvaksenPaikka = cv => { const r = cv.getBoundingClientRect(); return r.left + ',' + r.top + ',' + r.width + ',' + r.height; };
const kuva = () => {
  let avain = null;
  try {
    const nyt = Number(e.activeRoomId);
    if (nyt !== huone) {   // moottori kutsuu siivousta itse; käsin ladattuna skripti siivoaa tästä
      if (nyt > 0 || !istunto()) return pois();
      kerros.style.display = 'none'; viimeAvain = null; return;
    }
    if (!paalla) return;
    const cv = kanvas(); if (!cv) return;
    viimeRuutu = kanvaksenPaikka(cv); const r = cv.getBoundingClientRect(), a = r.left + ',' + r.top + ',' + r.width + ',' + r.height;
    if (!kerros.isConnected) { document.body.appendChild(kerros); viimeAvain = null; }
    if (a !== ala) { ala = a; Object.assign(kerros.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }
    if (!virheessa) kerros.style.display = '';   // virheen jälkeen verho pysyy piilossa kunnes piirto onnistuu
    const t = performance.now();
    if (!kartta || t - kartanAika > 500) { himmennaKeilat(); haeSpotinKalusteet(); const k = rakennaKartta(); kartanAika = t;
      if (!k || !kartta || k.W !== kartta.W || !samat(k.pinta, kartta.pinta) || !samat(k.lattiaa, kartta.lattiaa)) kartanVersio++;
      kartta = k; }
    const c = kangasId(); geo = e.getRoomInstanceGeometry(huone, c); rc = e.getRoomInstanceRenderingCanvas(huone, c);
    if (rc && !(tahti && tahti.kohde === rc && nk && nk.rc === rc)) nk = nakyma();
    if (rc) { kerroin = { x: r.width / (nk.width / nk.scale), y: r.height / (nk.height / nk.scale) }; taustaMustaksi(); if (geo && huoneTarkistus !== kartanAika) { huoneTarkistus = kartanAika; paivitaHuone(); } }
    const lahteet = kartta && geo && rc ? valonlahteet() : [];
    laatikot = kartta && geo && rc ? seinat() : [];
    const seinaArvot = []; for (const b of laatikot) seinaArvot.push(b.poikki, ...b.x, ...b.y, ...b.z);
    const uusi = [kartanVersio, tila.askel, tila.estoKorkeus, tila.seinaKorkeus, ...seinaArvot];
    if (!samat(uusi, muistiAvain)) { muistiAvain = uusi; muisti.clear(); }
    const R = tila.resoluutio, W = Math.max(1, Math.ceil(r.width / R)), H = Math.max(1, Math.ceil(r.height / R));
    siirto = rc ? { x: (nk.width / 2 + nk.screenOffsetX) * kerroin.x / R, y: (nk.height / 2 + nk.screenOffsetY) * kerroin.y / R } : { x: 0, y: 0 };
    // Valot: kaikki mikä muuttaa valokarttaa, ei kameran paikkaa. Kolme koepistettä paljastaa huoneen geometrian muutoksen.
    const valot = uusi.concat(R, huoneVersio, tila.pehmeys, tila.keilaVoima, tila.kupoli, tila.sateet, tila.heijastus, tila.heijastusSade, tila.verhoTasoitus, tila.savyPehmeys);
    if (geo) for (const p of [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }]) { const q = geo.getScreenPoint(p); if (q) valot.push(q.x, q.y); }
    for (const l of lahteet) valot.push(l.id, l.tyyppi, l.x, l.y, l.z, l.suunta, l.v.ymparys, l.v.keila, l.v.kulma);
    // Näkymä: valot + kamera, ikkuna, tummuus ja hehkujen paikat. Verho kootaan vain kun jokin näistä tai spotit muuttuvat.
    avain = valot.concat(W, H, siirto.x, siirto.y, kerroin.x, kerroin.y, rc ? nk.scale : 0, tila.tummuus);
    for (const l of lahteet) if (l.b) avain.push(l.b.x, l.b.y, l.b.width, l.b.height);
    const pysahtynyt = samat(avain, edellinenAvain); edellinenAvain = avain;   // sama näkymä kahdella peräkkäisellä ruudulla
    // Piirtovirheen jälkeen (viimeAvain = kaatunut näkymä) uusi yritys vasta kun näkymä on pysähtynyt ja eri kuin kaatunut.
    if (samat(avain, viimeAvain) || (virheessa && viimeAvain && !pysahtynyt)) { if (!virheessa) paivitaSpotit(false, t); return; }
    viimeAvain = avain; tila.lahteet = lahteet;
    ruutuCss = { x: r.width / W, y: r.height / H };
    if (verho.width !== W + 1 || verho.height !== H + 1) { verho.width = W + 1; verho.height = H + 1; }
    if (!samat(valot, valoAvain)) { kameraton = true; try { laskeValot(lahteet); } finally { kameraton = false; } valoAvain = valot; tila.piirrot++; }
    paivitaSpotit(true, t);
    if (!neutraloi) { neutraloi = true; asetaVari({ color: 0xFFFFFF, light: 0xFF, bgOnly: false }); }   // toivuttu virheestä
    virheessa = false; kerros.style.display = '';
  } catch (x) {   // virheessä pimeys piiloon ja himmennin takaisin (ei jäätynyttä mustaa ruutua)
    // Piirtovirhe: ei täyttä piirtoa eikä värin vaihtoa joka ruudulla, uusi yritys vasta pysähtyneessä, muuttuneessa näkymässä.
    // Virhe ennen avaimen laskentaa (avain null): seuraava ruutu yrittää uudelleen.
    viimeAvain = avain; valoAvain = null; virheessa = true; kerros.style.display = 'none';
    if (neutraloi) palautaVari(); palautaTausta();
    const virhe = String(x);
    if (!nahdytVirheet.has(virhe)) { nahdytVirheet.add(virhe); tila.loki.push({ virhe: String(x && x.stack || x) }); console.error('valot1161:', x); }
  }
};

function pois() {
  if (!aktiivinen) return;
  cancelAnimationFrame(raf);
  if (typeof alkupVari === 'function') {
    palautaVari();
    if (e.updateObjectRoomColor === variKoukku) { if (omaVari) e.updateObjectRoomColor = alkupVari; else delete e.updateObjectRoomColor; }
  }
  aktiivinen = false;   // jos joku muu on kietonut koukun päälle, se läpäisee tästä eteenpäin
  palautaKeilat(); puraTahti(); palautaTausta();
  kerros.remove(); if (window.valot1161 === tila) delete window.valot1161;
}
tila.pois = pois;
tila.paalla = p => { if (p === undefined) return paalla; paalla = !!p; viimeAvain = null;
  if (paalla) { neutraloi = true; asetaVari({ color: 0xFFFFFF, light: 0xFF, bgOnly: false }); }
  else { palautaVari(); palautaKeilat(); palautaTausta(); kerros.style.display = 'none'; }
  return paalla; };

raf = requestAnimationFrame(piirra);
return pois;
