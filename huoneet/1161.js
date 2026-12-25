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
  verhoTasoitus: 12, askel: 0.1, sateet: 220, resoluutio: 3, pehmeys: 56, keilaVoima: 0.6,
  heijastus: 0.22, heijastusSade: 2.4,
  lavaTyhja: 0.8, lavaHimmennys: 0.1, lamppuHohde: 0, lamppuVari: '255,246,222', lavaHaivytys: 5000, lavaPito: 28000, esineKeila: 0.3,
  spottiSade: 1.15, spottiVoima: 1, spottiHohde: 0.66, spottiHohto: 0.18, spottiKiila: 0.68, spottiPoly: 0.8, spottiKiilto: 0.5, spottiVerho: 0.24,
  spottiVari: '244,249,255', spottiVerhoVari: '255,120,104', spottiHaivytys: 900, kupoli: 2.2, lahteet: [], piirrot: 0, valoPiirrot: 0, loki: [] };
// lavaTyhja: verhon osuus täydestä pimeydestä, kun lava on tyhjä · lavaHimmennys: koko huoneen (myös lamppujen alan) lisäpimeys, kun joku on lavalla,
//   jolloin seurantaspotti erottuu valmiiksi valaistulla lavalla · lavaHaivytys: siirtymän kesto ms. Säätönuppeja, kp säätää elävänä.
// lamppuHohde: palavan lampun oma vaalea hehku pimeyden päällä (24.12. asti lamppu vain ei tummunut) (vain lampun kohdalla, ei tyhjän päällä).
//   Oletus 0, 25.12.: pelikuvassa seinän viereisten lamppujen hehku valaisi huoneen ulkopuolista mustaa ja haalisti verhon ja yleisön värit.
//   lavaHimmennys 0.3 -> 0.1, 25.12.: lavalla on nyt aina joku, joten huone jäi pysyvästi himmeäksi ja himmennys söi myös lamppujen valon.
// lavaPito: himmeys pysyy näin kauan (ms) lavan tyhjennyttyä = yksi asukierros (mitattu 22.12. 14:07: 28 s, lava tyhjänä 4-5 s joka kierroksella).
//   Ilman sitä koko huone kirkastui ja himmeni joka asun välissä, ja vilkkuminen aiheutti katsojalle migreeniä (22.12. 13:59).
// spotti*: seurantaspotti (25.12.). Hohde = kiekon vaaleus lavassa, Hohto = heikko valo kiekon ympärillä, Kiila = valokiila linssistä malliin, Poly = pölyhiukkaset
//   kiilassa, Kiilto = heijastus lasissa, Verho = valo esiripussa mallin takana. Vari on viileä valkoinen, koska aiempi sävy oli liian kellertävä;
//   VerhoVari on punainen, jotta kangas kirkastuu eikä haalistu. Haivytys = syttyminen ja sammuminen ms, 400 -> 900 pehmeämmäksi.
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
let geo = null, rc = null, kerroin = { x: 1, y: 1 }, kameraton = false;   // kameraton: huoneen omat koordinaatit (valokuvan laskenta)
const ruudulle = (x, y, z) => { const p = geo.getScreenPoint({ x, y, z }); if (!p) return null; const R = tila.resoluutio;
  return { x: (p.x * rc.scale + (kameraton ? 0 : rc.width / 2 + rc.screenOffsetX)) * kerroin.x / R, y: (p.y * rc.scale + (kameraton ? 0 : rc.height / 2 + rc.screenOffsetY)) * kerroin.y / R }; };
const monikulmio = (polku, pisteet) => { const q = pisteet.filter(Boolean); if (q.length < 3) return; let A = 0;
  for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; A += a.x * b.y - b.x * a.y; }
  if (A < 0) q.reverse();
  polku.moveTo(q[0].x, q[0].y); for (let i = 1; i < q.length; i++) polku.lineTo(q[i].x, q[i].y); polku.closePath(); };

// Lattiaviuhka + näkyvien osumapintojen valoverho + täydelle piirille valokupu (perustelut 684.js:ssä).
// Liukuma on lattiatason ympyrä (ruudulla 2:1-ellipsi) ja sammuu nollaan säteellä r, joten kantaman rajaan ei jää reunaa.
const LIUKUMA = [[0, 1], [0.2, 0.9], [0.4, 0.68], [0.6, 0.4], [0.8, 0.15], [1, 0]];
const valaise = (l, a0, a1, n, r, voima, kalusteet = true) => {
  const pts = sateile(l, a0, a1, n, r, kalusteet), polku = new Path2D(), kesk = ruudulle(l.x, l.y, l.z); if (!kesk) return;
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
  const gc = ruudulle(l.x, l.y, l.z + kupu * 0.4) || kesk;
  const reuna = ruudulle(l.x + r * Math.SQRT1_2, l.y - r * Math.SQRT1_2, l.z), sade = reuna ? Math.abs(reuna.x - kesk.x) : 50;
  const gr = kx.createRadialGradient(0, 0, 0, 0, 0, sade);
  for (const [p, m] of LIUKUMA) gr.addColorStop(p, 'rgba(255,255,255,' + (voima * m) + ')');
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
const hehku = b => { const R = tila.resoluutio, rx = b.width / R * Math.SQRT1_2, ry = b.height / R * Math.SQRT1_2;
  if (!(rx > 0 && ry > 0)) return;
  cx.save(); try { cx.translate((b.x + b.width / 2) / R, (b.y + b.height / 2) / R); cx.scale(rx / ry, 1);
  const gr = cx.createRadialGradient(0, 0, 0, 0, 0, ry * 1.35);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1 / 1.35, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  cx.globalCompositeOperation = 'destination-out'; cx.fillStyle = gr; cx.fillRect(-ry * 1.35, -ry * 1.35, ry * 2.7, ry * 2.7); } finally { cx.restore(); } };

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
    try { b = e.getRoomObjectBoundingRectangle(huone, o.id, 10, kangasId()); } catch (x) {}
    out.push({ id: o.id, tyyppi: o.type, x: L.x, y: L.y, z: L.z, suunta: o.getDirection().x, v: tila.valot[o.type],
      b: b && { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) } });
  }
  return out; };

let raf = 0, paalla = true, viimeAvain = null, ala = '', virheessa = false, edellinenAvain = null;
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
// valo = näkyvä kanvas · kerta = yksi valokerros kerrallaan, josta edessä olevat leikataan ennen kuin se lisätään.
const valo = document.createElement('canvas'), vx = valo.getContext('2d'), kerta = document.createElement('canvas'), tx = kerta.getContext('2d');
valo.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;display:none';
kerros.append(valo);
// Valonheittimen linssi kalusteen ruudusta: korkeus ja matka katsesuuntaan (mitattu pelikuvasta 25.12., zoom 1: 94 px ruudun yläpuolella).
const LINSSI = { z: 2.95, eteen: 0.2, sade: 5 };
const ESIRIPPU = { tyyppi: 'cine_curtain_red', x: [0.2, 6.9], y: -0.3, z: [0, 5.1] };   // kankaan etupinta kalusteen paikasta, mitat kuten SEINAT
// Kiekko: tasainen keskusta, hieman kirkkaampi reuna ja lyhyt pehmeä häipymä (seurantaspotin linssin kuva) · HOHTO: kiekon ympärille leviävä heikko valo.
const KIEKKO = [[0, 0.82], [0.55, 0.86], [0.8, 1], [0.87, 0.82], [0.94, 0.34], [1, 0]], HOHTO = [[0, 1], [0.5, 0.8], [0.75, 0.3], [1, 0]];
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
  const puolet = [Math.trunc(rc.width / rc.scale / 2), Math.trunc(rc.height / rc.scale / 2)];
  for (let i = 0; i < (hahmo ? 1 : vis.totalSprites || 0); i++) { const sp = vis.getSprite(i); if (!sp || !sp.visible || !sp.texture || (sp.blendMode && sp.blendMode !== 'normal')) continue;
    const e2 = rc._displaySprites && rc._displaySprites.get(sp), n = e2 && e2.objectSprite === sp ? e2 : null, tex = n ? n.texture : sp.texture, rajattu = tex.trim || { x: 0, y: 0 };
    const w = tex.frame ? tex.frame.width : tex.width, h = tex.frame ? tex.frame.height : tex.height;
    const x = n ? n.x - puolet[0] : Math.round(p.x + sp.offsetX), y = n ? n.y - puolet[1] : Math.round(p.y + sp.offsetY);
    out.push({ tex, versio: hahmo ? hahmonRuutu(vis._avatarImage, tex, sp) : 0, kaannetty: !!sp.flipH, alfa: (sp.alpha === undefined ? 255 : sp.alpha) / 255, x: sp.flipH ? x - rajattu.x - w : x + rajattu.x, y: y + rajattu.y, w, h }); }
  return out; };
// Leikkaa kuvat pois kerroksesta. Jos hahmon kuvaa ei saada, leikataan pehmeä soikio kuten ennen.
const leikkaa = (lista, ala) => { tx.save(); try { tx.globalCompositeOperation = 'destination-out';
  for (const k of lista) { if (k.x > ala.x1 || k.y > ala.y1 || k.x + k.w < ala.x0 || k.y + k.h < ala.y0) continue;
    let kuva = null; try { kuva = spritenKuva(k.tex, k.versio); } catch (x) { valoVirhe(x); }
    tx.globalAlpha = k.alfa;
    if (kuva) { if (k.kaannetty) { tx.save(); tx.translate(k.x + k.w, k.y); tx.scale(-1, 1); tx.drawImage(kuva, 0, 0, k.w, k.h); tx.restore(); } else tx.drawImage(kuva, k.x, k.y, k.w, k.h); }
    else if (k.hahmo) { tx.save(); tx.translate(k.x + k.w / 2, k.y + k.h * 0.6); tx.scale(1, 2); const g = tx.createRadialGradient(0, 0, 0, 0, 0, k.w * 0.32); liuku(g, YDIN, '0,0,0', 1); tx.fillStyle = g; tx.fillRect(-k.w, -k.h, k.w * 2, k.h * 2); tx.restore(); } }
  } finally { tx.restore(); } };
const valoVirhe = x => { const v = 'valo: ' + String(x); if (!nahdytVirheet.has(v)) { nahdytVirheet.add(v); tila.loki.push({ virhe: String(x && x.stack || x) }); console.error('valot1161:', x); } };

let valoAla = null, spotinKalusteet = [], esirippu = null, esirippuKiinni = 0, valoKuva = null;
// Yksi kerros: piirra() maalaa kerta-kanvakselle alueen ala sisään, edessä olevat leikataan pois ja tulos lisätään valoon.
const kerrokseen = (ala, edessa, piirra) => { const x0 = Math.max(valoAla.x0, Math.floor(ala.x0)), y0 = Math.max(valoAla.y0, Math.floor(ala.y0)), x1 = Math.min(valoAla.x1, Math.ceil(ala.x1)), y1 = Math.min(valoAla.y1, Math.ceil(ala.y1));
  if (x1 <= x0 || y1 <= y0) return; const W = x1 - x0, H = y1 - y0;
  tx.setTransform(1, 0, 0, 1, -valoAla.x0, -valoAla.y0); tx.globalCompositeOperation = 'source-over'; tx.globalAlpha = 1; tx.clearRect(x0, y0, W, H);
  tx.save(); try { tx.beginPath(); tx.rect(x0, y0, W, H); tx.clip(); piirra(); } finally { tx.restore(); }
  leikkaa(edessa, { x0, y0, x1, y1 });
  vx.drawImage(kerta, x0 - valoAla.x0, y0 - valoAla.y0, W, H, x0, y0, W, H); };
// Taso huoneessa: 2D-piirto pisteen o ympärillä ruutuina, akselit a ja b (lattia: x ja y, esirippu: x ja z).
const tasolle = (o, a, b) => { const p = geo.getScreenPoint(o), q = geo.getScreenPoint({ x: o.x + a.x, y: o.y + a.y, z: o.z + a.z }), r = geo.getScreenPoint({ x: o.x + b.x, y: o.y + b.y, z: o.z + b.z });
  tx.transform(q.x - p.x, q.y - p.y, r.x - p.x, r.y - p.y, p.x, p.y); };
const X = { x: 1, y: 0, z: 0 }, Y = { x: 0, y: 1, z: 0 }, Z = { x: 0, y: 0, z: 1 };

// Kuinka paljon kukin valonheitin valaisee tätä kohtaa: katsesuunta ja etäisyys ratkaisevat, neliösumma on aina 1. Painot riippuvat vain paikasta ja muuttuvat
// pehmeästi, joten valo siirtyy kävelijän mukana heittimeltä toiselle ilman sytytyksiä ja sammutuksia.
const heittimet = s => { const out = []; let summa = 0;
  for (const l of tila.lahteet) { if (l.tyyppi !== 'spotlight') continue;
    const th = (l.suunta || 0) * Math.PI / 180, sx = Math.sin(th), sy = -Math.cos(th), dx = s.x - l.x, dy = s.y - l.y, d = Math.hypot(dx, dy); if (d < 1e-3) continue;
    const kulma = pehmea(((dx * sx + dy * sy) / d + 0.1) / 0.9), paino = kulma * kulma * (d * d / (d * d + 5)) / (1 + Math.pow(d / 6, 4));
    if (paino > 0) { out.push({ paino, x: l.x + sx * LINSSI.eteen, y: l.y + sy * LINSSI.eteen, z: l.z + LINSSI.z }); summa += paino * paino; } }
  for (const h of out) h.paino /= Math.sqrt(summa);
  return out; };
// Hento pöly: hiukkaset ovat paikallaan huoneessa ja näkyvät vain kiilan sisällä, joten ne syttyvät ja sammuvat kiilan liikkuessa eikä ilman liikettä tarvita piirtoa.
const arvo = (i, j, n) => { const s = Math.sin(i * 127.1 + j * 311.7 + n * 74.7) * 43758.5453; return s - Math.floor(s); };

const piirraKiila = (h, D, rx, ry, a, edessa) => { const A = geo.getScreenPoint(h); if (!A || typeof tx.createConicGradient !== 'function') return;
  const dx = D.x - A.x, dy = D.y - A.y, pituus = Math.hypot(dx, dy); if (pituus < 1) return;
  const ux = dx / pituus, uy = dy / pituus, leveys = Math.hypot(rx * uy, ry * ux), loppu = Math.hypot(rx * ux, ry * uy); if (!(leveys > LINSSI.sade)) return;
  const t = LINSSI.sade / (leveys - LINSSI.sade) * pituus, K = { x: A.x - ux * t, y: A.y - uy * t }, puoli = Math.atan(leveys / (pituus + t)), suunta = Math.atan2(uy, ux), R = t + pituus + loppu;
  const ala = { x0: Math.min(A.x - LINSSI.sade, D.x - rx), x1: Math.max(A.x + LINSSI.sade, D.x + rx), y0: Math.min(A.y - LINSSI.sade, D.y - ry), y1: Math.max(A.y + LINSSI.sade, D.y + ry) };
  const pitkin = [[0, 0], [t / R, 0], [(t + 4) / R, 1], [(t + pituus * 0.5) / R, 0.88], [(t + pituus) / R, 0.72], [1, 0]];
  kerrokseen(ala, edessa, () => {
    const g = tx.createConicGradient(suunta - puoli, K.x, K.y), osa = puoli / Math.PI;
    for (const [k, m] of KIILAN_POIKKI) g.addColorStop(k * osa, 'rgba(' + tila.spottiVari + ',' + (a * m).toFixed(4) + ')'); g.addColorStop(1, 'rgba(' + tila.spottiVari + ',0)');
    tx.fillStyle = g; tx.fillRect(ala.x0, ala.y0, ala.x1 - ala.x0, ala.y1 - ala.y0);
    tx.globalCompositeOperation = 'destination-in'; tx.fillStyle = liuku(tx.createRadialGradient(K.x, K.y, 0, K.x, K.y, R), pitkin, '0,0,0', 1); tx.fillRect(ala.x0, ala.y0, ala.x1 - ala.x0, ala.y1 - ala.y0);
    if (!(tila.spottiPoly > 0)) return;
    tx.globalCompositeOperation = 'source-over'; tx.fillStyle = 'rgb(' + tila.spottiVari + ')'; const V = 11;   // V = hiukkasväli pikseleinä
    for (let j = Math.floor(ala.y0 / V); j * V < ala.y1; j++) for (let i = Math.floor(ala.x0 / V); i * V < ala.x1; i++) {
      const x = Math.floor((i + arvo(i, j, 1)) * V), y = Math.floor((j + arvo(i, j, 2)) * V), r = Math.hypot(x - K.x, y - K.y); if (r > R) continue;
      let kulma = Math.atan2(y - K.y, x - K.x) - suunta; kulma = Math.atan2(Math.sin(kulma), Math.cos(kulma)); if (Math.abs(kulma) >= puoli) continue;
      const voima = valilla(KIILAN_POIKKI, (kulma / puoli + 1) / 2) * valilla(pitkin, r / R) * Math.pow(arvo(i, j, 3), 3);
      tx.globalAlpha = Math.min(1, tila.spottiPoly * voima * a / (tila.spottiKiila || 1)); tx.fillRect(x, y, 1, 1); }
  }); };

const piirraValo = (s, esteet) => { const r = tila.spottiSade, a = pehmea(s.a), D = geo.getScreenPoint(s), E = geo.getScreenPoint({ x: s.x + r * Math.SQRT1_2, y: s.y - r * Math.SQRT1_2, z: s.z }); if (!D || !E) return;
  const rx = Math.abs(E.x - D.x), ry = rx / 2, H = 1.7;   // H = hohdon säde kiekon säteinä
  // Esirippu mallin takana: valo osuu kankaaseen pystyssä. Voimakkuus laskee, kun malli kävelee pois verholta.
  if (esirippu && esirippuKiinni > 0) { const L = esirippu, yv = L.y + ESIRIPPU.y, lahella = pehmea(1 - (s.y - yv) / 2.2) * pehmea(esirippuKiinni), kesk = { x: s.x, y: yv, z: s.z + 1.35 }, C = geo.getScreenPoint(kesk), sv = r * 1.7;
    if (lahella > 0 && s.y > yv && C) kerrokseen({ x0: C.x - rx * 1.8, x1: C.x + rx * 1.8, y0: C.y - rx * 2.2, y1: C.y + rx * 2.2 }, esteet.filter(k => k.L.y >= yv), () => {
      tasolle(kesk, X, Z); tx.beginPath(); tx.rect(L.x + ESIRIPPU.x[0] - s.x, L.z + ESIRIPPU.z[0] - kesk.z, ESIRIPPU.x[1] - ESIRIPPU.x[0], ESIRIPPU.z[1] - ESIRIPPU.z[0]); tx.clip();
      tx.fillStyle = liuku(tx.createRadialGradient(0, 0, 0, 0, 0, sv), YDIN, tila.spottiVerhoVari, tila.spottiVerho * a * lahella); tx.fillRect(-sv, -sv, sv * 2, sv * 2); }); }
  // Kiekko lavan pintaan lavan osa kerrallaan: valo ei valu lavan reunan yli, ja kunkin osan edessä olevat esineet jäävät valon eteen.
  for (const c of CATWALK) { const x0 = c.x[0] - 0.5, x1 = c.x[1] + 0.5, y0 = c.y[0] - 0.5, y1 = c.y[1] + 0.5;
    if (s.x + r * H < x0 || s.x - r * H > x1 || s.y + r * H < y0 || s.y - r * H > y1) continue;
    const edessa = esteet.filter(k => k.hahmo && catwalkilla(k.L) || k.L.x - 0.5 >= x1 || k.L.y - 0.5 >= y1);
    kerrokseen({ x0: D.x - rx * H, x1: D.x + rx * H, y0: D.y - ry * H, y1: D.y + ry * H }, edessa, () => {
      tasolle(s, X, Y); tx.beginPath(); tx.rect(x0 - s.x, y0 - s.y, x1 - x0, y1 - y0); tx.clip();
      for (const [sade, muoto, voima] of [[r * H, HOHTO, tila.spottiHohto], [r, KIEKKO, tila.spottiHohde]]) { tx.fillStyle = liuku(tx.createRadialGradient(0, 0, 0, 0, 0, sade), muoto, tila.spottiVari, voima * a); tx.fillRect(-sade, -sade, sade * 2, sade * 2); }
      // Kiilto: lasi heijastaa valon pystyjuovana jalkojen alle.
      if (!(tila.spottiKiilto > 0)) return;
      tx.setTransform(1, 0, 0, 1, -valoAla.x0, -valoAla.y0); tx.translate(D.x, D.y + ry * 0.42); tx.scale(rx * 0.2, ry * 0.62);
      tx.fillStyle = liuku(tx.createRadialGradient(0, 0, 0, 0, 0, 1), HOHTO, '255,255,255', tila.spottiKiilto * a); tx.fillRect(-1, -1, 2, 2); }); }
  if (tila.spottiKiila > 0) for (const h of heittimet(s)) {
    // Kiilan eteen jää jokainen hahmo (asun värit) ja esineistä ne, jotka ovat katsojaa lähempänä kuin kiila samalla kohdalla ruutua (x - y = vaakasuunta, x + y = syvyys).
    // Vara 0,1 on pienempi kuin LINSSI.eteen: poispäin katsova heitin peittää oman kiilansa alun, katsojaa kohti oleva ei.
    const u0 = h.x - h.y, u1 = s.x - s.y, syvyys = L => { const k = Math.abs(u1 - u0) < 1e-6 ? 1 : Math.max(0, Math.min(1, (L.x - L.y - u0) / (u1 - u0))); return (h.x + h.y) * (1 - k) + (s.x + s.y) * k; };
    piirraKiila(h, D, rx, ry, tila.spottiKiila * h.paino * a, esteet.filter(k => k.hahmo || k.L.x + k.L.y > syvyys(k.L) + 0.1)); }
};
// Joka ruudulla kun jokin spotti palaa. Piirretään vain kun jokin kuvassa näkyvä muuttui; kameran liike vain siirtää valmista kuvaa.
const paivitaValo = dt => { const palavat = [...spotit.values()].filter(s => s.a > 0);
  if (!palavat.length || !geo || !rc) { if (valoKuva) { valoKuva = null; valo.style.display = 'none'; } return; }
  let kiinni = false; esirippu = null;
  for (const o of e.getRoomObjects(huone, 10) || []) if (o && o.type === ESIRIPPU.tyyppi) { esirippu = o.getLocation(); kiinni = o.getState(0) !== 1; }
  esirippuKiinni = Math.max(0, Math.min(1, esirippuKiinni + (kiinni ? dt : -dt) / tila.spottiHaivytys));
  // Alue: lavan kulmat lattiasta esiripun valon yläreunaan ja heittimien linssit.
  const q = []; for (const c of CATWALK) for (const x of c.x) for (const y of c.y) for (const z of [0, 4]) for (const d of [-0.5, 0.5]) q.push(geo.getScreenPoint({ x: x + d, y: y + d, z }), geo.getScreenPoint({ x: x + d, y: y - d, z }));
  for (const l of tila.lahteet) if (l.tyyppi === 'spotlight') for (const d of [-0.5, 0.5]) q.push(geo.getScreenPoint({ x: l.x + d, y: l.y - d, z: l.z + LINSSI.z }));
  const p = q.filter(Boolean), xs = p.map(v => v.x), ys = p.map(v => v.y), ala = { x0: Math.floor(Math.min(...xs)), y0: Math.floor(Math.min(...ys)), x1: Math.ceil(Math.max(...xs)), y1: Math.ceil(Math.max(...ys)) };
  // Siirto ja koko ruudulla: sama laskutapa kuin huonekanvaksella (puolikas kokonaislukuna, spriten pikseli = rc.scale kankaan pikseliä).
  const sx = rc.scale * kerroin.x, sy = rc.scale * kerroin.y, muunnos = 'translate(' + ((Math.trunc(rc.width / rc.scale / 2) + ala.x0) * sx + rc.screenOffsetX * kerroin.x) + 'px,' + ((Math.trunc(rc.height / rc.scale / 2) + ala.y0) * sy + rc.screenOffsetY * kerroin.y) + 'px) scale(' + sx + ',' + sy + ')';
  if (valo.style.transform !== muunnos) valo.style.transform = muunnos;
  // Mahdolliset esteet: kaikki hahmot (esiripun takana olevat vain kun se on auki) ja lavan lähellä olevat esineet.
  const esteet = [], avain = [ala.x0, ala.y0, ala.x1, ala.y1, esirippuKiinni, tila.spottiSade, tila.spottiVari, tila.spottiHohde, tila.spottiHohto, tila.spottiKiila, tila.spottiPoly, tila.spottiKiilto, tila.spottiVerho, tila.spottiVerhoVari];
  for (const s of palavat) avain.push(s.x, s.y, s.z, s.a);
  for (const l of tila.lahteet) if (l.tyyppi === 'spotlight') avain.push(l.x, l.y, l.z, l.suunta);
  const lisaa = (o, hahmo) => { const L = o.getLocation(); if (!L || (hahmo && kiinni && L.y < esirippu.y + ESIRIPPU.y)) return;
    for (const k of oliolta(o, hahmo)) { if (k.x > ala.x1 || k.y > ala.y1 || k.x + k.w < ala.x0 || k.y + k.h < ala.y0) continue; k.L = L; k.hahmo = hahmo; esteet.push(k); avain.push(k.tex, k.versio, k.x, k.y, k.alfa); } };
  for (const o of e.getRoomObjects(huone, 100) || []) if (o) lisaa(o, true);
  for (const o of spotinKalusteet) lisaa(o, false);
  if (samat(avain, valoKuva)) return;
  valoKuva = avain; valoAla = ala;
  const W = ala.x1 - ala.x0, H = ala.y1 - ala.y0;
  for (const c of [valo, kerta]) if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  vx.setTransform(1, 0, 0, 1, 0, 0); vx.clearRect(0, 0, W, H); vx.setTransform(1, 0, 0, 1, -ala.x0, -ala.y0);
  for (const s of palavat) piirraValo(s, esteet);
  valo.style.display = ''; tila.valoPiirrot++;
};
// Esineet, jotka voivat olla lavan edessä ruudulla. Haetaan kartan tahdissa (500 ms); niiden kuva ja paikka luetaan joka ruudulla.
const haeSpotinKalusteet = () => { spotinKalusteet = (e.getRoomObjects(huone, 10) || []).filter(o => { if (!o || o.type === ESIRIPPU.tyyppi) return false; const L = o.getLocation();
  return CATWALK.some(c => (L.x - 0.5 >= c.x[1] + 0.5 || L.y - 0.5 >= c.y[1] + 0.5)); }); };
// ---- Valokartta: lamppujen valo huoneen kokoisena kuvana. Kameran liike vain siirtää valmista kuvaa (kp 24.12. 22:50 raahaus nykii),
// se lasketaan uudelleen vasta kun lamput, seinät, korkeudet, zoom tai säädöt muuttuvat. Kuva kattaa kaikkien lamppujen valon, myös ikkunan
// ulkopuolelle jäävät, joten siirrolle ei tarvita marginaalia; kuvan ulkopuolella verho on tasaista pimeyttä.
// Kuva lasketaan huoneen omissa koordinaateissa (ilman kameran siirtoa) ja piirretään verholle aina kokonaisiin pikseleihin; siirron murto-osa
// hoidetaan siirtämällä verho-elementtiä. Näin kuva ei näytteisty uudelleen eikä riipu siitä, missä kamera oli laskentahetkellä.
// siirto = kameran paikka verhon pikseleinä · ruutuCss = yhden verhon pikselin koko ruudulla · valoNurkka = kuvan vasen yläkulma huoneen koordinaateissa.
let valoAvain = null, valoNurkka = { x: 0, y: 0 }, siirto = { x: 0, y: 0 }, ruutuCss = { x: 1, y: 1 };
const laskeValot = (lahteet) => {
  const R = tila.resoluutio, pehmeys = tila.pehmeys * kerroin.x / R;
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
  if (taso.width !== W || taso.height !== H) { taso.width = W; taso.height = H; }
  lx.setTransform(1, 0, 0, 1, -x0, -y0); kx.setTransform(1, 0, 0, 1, -x0, -y0);
  lx.globalCompositeOperation = 'source-over'; lx.clearRect(x0, y0, W, H);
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
    lx.save(); try { rajaaPois(lx, g.edessa, x0, y0, W, H); lx.filter = sumu; lx.globalCompositeOperation = 'lighter'; lx.drawImage(taso, x0, y0); } finally { lx.restore(); }
  }
  valoNurkka = { x: x0, y: y0 };
};
// Verho = pimeys, josta vähennetään valokartta ja valokalusteiden hehkut, päälle lavan lisähimmennys ja spotit.
// Verho on pikselin ikkunaa suurempi: se piirretään kokonaisiin pikseleihin ja siirretään murto-osan verran, eikä reunaan jää rakoa.
const koosta = h => { const W = verho.width, H = verho.height;
  const nx = Math.floor(siirto.x), ny = Math.floor(siirto.y), fx = siirto.x - nx, fy = siirto.y - ny;
  Object.assign(verho.style, { width: (100 * W / (W - 1)) + '%', height: (100 * H / (H - 1)) + '%',
    transform: 'translate(' + ((fx - 1) * ruutuCss.x) + 'px,' + ((fy - 1) * ruutuCss.y) + 'px)' });
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.filter = 'none'; cx.globalCompositeOperation = 'source-over'; cx.clearRect(0, 0, W, H);
  cx.globalAlpha = tila.lavaTyhja + (1 - tila.lavaTyhja) * h; cx.fillStyle = 'rgba(0,0,0,' + tila.tummuus + ')'; cx.fillRect(0, 0, W, H); cx.globalAlpha = 1;
  cx.globalCompositeOperation = 'destination-out'; cx.drawImage(valokartta, valoNurkka.x + nx + 1, valoNurkka.y + ny + 1);
  cx.setTransform(1, 0, 0, 1, 1 - fx, 1 - fy);   // tästä eteenpäin piirto nykyisen kameran koordinaateissa
  // Hehku: seinän takana olevan lampun hehku ei puhkaise seinää.
  const lampuille = piirra => { for (const l of tila.lahteet) if (l.b) { cx.save(); try { rajaaPois(cx, laatikot.filter(b => takana(l, b)), 0, 0, W, H); piirra(l.b); } finally { cx.restore(); } } };
  lampuille(hehku);
  cx.globalCompositeOperation = 'source-over';
  if (h > 0) { cx.fillStyle = 'rgba(0,0,0,' + (tila.lavaHimmennys * h).toFixed(3) + ')'; cx.fillRect(fx - 1, fy - 1, W, H); }
  lampuille(lampunHohde);
  for (const s of spotit.values()) if (s.a > 0) piirraSpotti(s);
  tila.spotit = spotit.size;
};
// Joka ruudulla: hahmojen elävä sijainti (myös askelten välissä) ja pehmeä syttyminen/sammuminen.
const paivitaSpotit = (nakymaMuuttui, t) => {
  const dt = spottiAika ? Math.max(0, t - spottiAika) : 0; spottiAika = t;
  const paalla = new Set();
  for (const o of e.getRoomObjects(huone, 100) || []) { const L = o && o.getLocation(); if (!L) continue;
    let s = spotit.get(o.id); const sisalla = catwalkilla(L);
    if (!s && sisalla) spotit.set(o.id, s = { a: 0 });
    if (s) { s.x = L.x; s.y = L.y; s.z = L.z; if (sisalla) paalla.add(o.id); } }
  for (const [id, s] of spotit) { s.a = Math.max(0, Math.min(1, s.a + (paalla.has(id) ? dt : -dt) / tila.spottiHaivytys)); if (!paalla.has(id) && s.a === 0) spotit.delete(id); }
  try { paivitaValo(dt); } catch (x) { valoKuva = null; valo.style.display = 'none'; valoVirhe(x); }   // valon virhe ei sammuta huoneen muita valoja
  if (paalla.size) lavaNahty = t;
  const himmea = paalla.size > 0 || t - lavaNahty < tila.lavaPito;
  lava = Math.max(0, Math.min(1, lava + (himmea ? dt : -dt) / tila.lavaHaivytys)); const h = lava * lava * (3 - 2 * lava); tila.lava = lava;
  const avain = [h, tila.lavaTyhja, tila.lavaHimmennys, tila.lamppuHohde, tila.lamppuVari, tila.spottiSade, tila.spottiVoima];
  for (const s of spotit.values()) avain.push(s.x, s.y, s.z, s.a);
  if (!nakymaMuuttui && samat(avain, spottiAvain)) return;
  spottiAvain = avain;
  koosta(h);
};

const piirra = () => {
  if (!aktiivinen) return;
  raf = requestAnimationFrame(piirra);
  let avain = null;
  try {
    const nyt = Number(e.activeRoomId);
    if (nyt !== huone) {   // moottori kutsuu siivousta itse; käsin ladattuna skripti siivoaa tästä
      if (nyt > 0 || !istunto()) return pois();
      kerros.style.display = 'none'; viimeAvain = null; return;
    }
    if (!paalla) return;
    const cv = kanvas(); if (!cv) return;
    const r = cv.getBoundingClientRect(), a = r.left + ',' + r.top + ',' + r.width + ',' + r.height;
    if (!kerros.isConnected) { document.body.appendChild(kerros); viimeAvain = null; }
    if (a !== ala) { ala = a; Object.assign(kerros.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }
    if (!virheessa) kerros.style.display = '';   // virheen jälkeen verho pysyy piilossa kunnes piirto onnistuu
    const t = performance.now();
    if (!kartta || t - kartanAika > 500) { himmennaKeilat(); haeSpotinKalusteet(); const k = rakennaKartta(); kartanAika = t;
      if (!k || !kartta || k.W !== kartta.W || !samat(k.pinta, kartta.pinta) || !samat(k.lattiaa, kartta.lattiaa)) kartanVersio++;
      kartta = k; }
    const c = kangasId(); geo = e.getRoomInstanceGeometry(huone, c); rc = e.getRoomInstanceRenderingCanvas(huone, c);
    if (rc) kerroin = { x: r.width / (rc.width / rc.scale), y: r.height / (rc.height / rc.scale) };
    const lahteet = kartta && geo && rc ? valonlahteet() : [];
    laatikot = kartta && geo && rc ? seinat() : [];
    const seinaArvot = []; for (const b of laatikot) seinaArvot.push(b.poikki, ...b.x, ...b.y, ...b.z);
    const uusi = [kartanVersio, tila.askel, tila.estoKorkeus, tila.seinaKorkeus, ...seinaArvot];
    if (!samat(uusi, muistiAvain)) { muistiAvain = uusi; muisti.clear(); }
    const R = tila.resoluutio, W = Math.max(1, Math.ceil(r.width / R)), H = Math.max(1, Math.ceil(r.height / R));
    siirto = rc ? { x: (rc.width / 2 + rc.screenOffsetX) * kerroin.x / R, y: (rc.height / 2 + rc.screenOffsetY) * kerroin.y / R } : { x: 0, y: 0 };
    // Valot: kaikki mikä muuttaa valokarttaa, ei kameran paikkaa. Kolme koepistettä paljastaa huoneen geometrian muutoksen.
    const valot = uusi.concat(R, kerroin.x, kerroin.y, rc ? rc.scale : 0, tila.pehmeys, tila.keilaVoima, tila.kupoli, tila.sateet, tila.heijastus, tila.heijastusSade, tila.verhoTasoitus);
    if (geo) for (const p of [{ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }, { x: 0, y: 0, z: 1 }]) { const q = geo.getScreenPoint(p); if (q) valot.push(q.x, q.y); }
    for (const l of lahteet) valot.push(l.id, l.tyyppi, l.x, l.y, l.z, l.suunta, l.v.ymparys, l.v.keila, l.v.kulma);
    // Näkymä: valot + kamera, ikkuna, tummuus ja hehkujen paikat. Verho kootaan vain kun jokin näistä tai spotit muuttuvat.
    avain = valot.concat(W, H, siirto.x, siirto.y, tila.tummuus);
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
    if (neutraloi) palautaVari();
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
  palautaKeilat();
  kerros.remove(); if (window.valot1161 === tila) delete window.valot1161;
}
tila.pois = pois;
tila.paalla = p => { if (p === undefined) return paalla; paalla = !!p; viimeAvain = null;
  if (paalla) { neutraloi = true; asetaVari({ color: 0xFFFFFF, light: 0xFF, bgOnly: false }); }
  else { palautaVari(); palautaKeilat(); kerros.style.display = 'none'; }
  return paalla; };

raf = requestAnimationFrame(piirra);
return pois;
