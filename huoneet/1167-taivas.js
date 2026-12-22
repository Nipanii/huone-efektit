// Huone 1167 (robon Minecraft-huone): Minecraftin taivas huoneen takana.
// kp 22.12.2026 06:33: "Saisko scriptillä oikeestaan tehtyy taivaan niinku minessö ja aurinko/kuu" · "Ja lamppu efektit niinku minessä?"
// Vain katsojan omassa näkymässä: ei chattia, ei komentoja eikä paketteja.
// @peili  (huonechat-sivun huonekuva, re-lab nitro/mobiili-peili.html, ajaa tämän skriptin samasta osoitteesta kuin peli)
// Toimii sekä moottorissa (new Function('kupla', koodi)(api)) että Messenger-lisäosana: palauttaa siivousfunktion.
// Konsolissa: taivas1167.pois() · taivas1167.asetus.horisontti = 0.7 · taivas1167.tila (vaihe, kierroksen tikki, kuun vaihe) · taivas1167.loki

const HUONE = 1167;
const ASETUS = {
  // Minecraft Wiki "Daylight cycle": päivä 10 min, iltahämärä 1,5, yö 7, aamuhämärä 1,5 = sama kierto kuin huoneet/1167.js (sekunteina)
  kierto: [['day', 600], ['dusk', 90], ['night', 420], ['dawn', 90]],
  tikkiaSekunnissa: 20,        // Minecraft Wiki "Daylight cycle": 24000 tikkiä = 20 min
  paivitysTikit: 4,            // taivas piirretään uudelleen 0,2 s välein (auringon liike tällä välillä on noin pikseli)
  hyppyS: 1.5,                 // jos vaihe hyppää (nukkuminen), taivas liukuu perille noin näin nopeasti (aikavakio, s)
  horisontti: 0.62,            // horisontin korkeus ruudun yläreunasta (osuus), ulkonäköarvo
  aurinko: 0.11, kuu: 0.085,   // koko osuutena ruudun lyhyemmästä sivusta, ulkonäköarvo
  tahtiaNeliossa: 4500,        // yksi tähti näin monta ruutupikseliä kohti, ulkonäköarvo
  vari: {
    paivaYla: 0x78A7FF,        // Minecraft Wiki "Sky": tasankobiomin taivaanväri #78A7FF
    paivaAla: 0xC0D8FF,        // tasangon sumun väri (horisontti)
    yoYla: 0x01020A,           // Wiki "Sky": yöllä musta; aavistus sinistä
    yoAla: 0x141B38,           // Wiki "Daylight cycle": yösumu tummansininen (sävy ulkonäköarvo)
    iltaYla: 0x3A4A8C, iltaAla: 0xF08A45,   // oranssinpunainen horisontti (Wiki "Daylight cycle", sävy ulkonäköarvo)
    aamuYla: 0x5A6FB8, aamuAla: 0xF4A56B,
  },
};

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
if (window.taivas1167) window.taivas1167.pois();   // uudelleenlataus korvaa vanhan
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};

const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const istunto = () => { const sm = dv(e, '_roomSessionManager'); return sm && sm.getSession && sm.getSession(huone); };
const loki = [], virheet = new Set();
const kirjaaVirhe = (missa, x) => { const v = missa + ': ' + String(x && x.stack || x); if (!virheet.has(v)) { virheet.add(v); loki.push(v); console.error('taivas1167', v); } };
let aktiivinen = true, raf = 0;

// ---- aika ----------------------------------------------------------------------------------------------------------------
// Ensisijaisesti zombipelin vaihe (window.mc1167.phase(), luetaan joka kerta: nukkuminen voi hypätä aamuun). Ilman sitä
// sama yhteinen kello ja sama kierto kuin 1167.js:ssä: palvelimen HTTP Date -otsake.
let ero = 0, kelloOk = false, kelloAjastin = 0;
const haeKello = async () => {
  if (kelloOk || !aktiivinen || typeof fetch !== 'function') return;
  try {
    const t0 = Date.now(), v = await fetch(location.origin + '/?kello=' + t0, { method: 'HEAD', cache: 'no-store' }), t1 = Date.now();
    const d = Date.parse(v.headers.get('date'));
    if (!Number.isFinite(d)) return;
    ero = d + 500 + (Number(v.headers.get('age')) || 0) * 1000 - (t0 + t1) / 2; kelloOk = true;
  } catch (x) { kirjaaVirhe('kello', x); }
};
haeKello(); kelloAjastin = setInterval(haeKello, 30000);
const nyt = () => Date.now() + ero;
const KIERTO_S = ASETUS.kierto.reduce((a, [, s]) => a + s, 0);
const omaVaihe = () => {
  let t = (nyt() / 1000) % KIERTO_S;
  for (const [nimi, s] of ASETUS.kierto) { if (t < s) return { nimi, osa: t / s }; t -= s; }
  return { nimi: 'day', osa: 0 };
};
const vaihe = () => {
  const m = window.mc1167;
  if (m && typeof m.phase === 'function') { try { const v = m.phase(); if (v && ASETUS.kierto.some(([n]) => n === v.nimi)) return v; } catch (x) { kirjaaVirhe('mc1167.phase', x); } }
  return omaVaihe();
};
// Vaihe -> Minecraftin tikki 0..24000 (0 = päivän alku, 12000 = iltahämärä, 13800 = yö, 22200 = aamuhämärä)
const tikki = v => {
  let alku = 0;
  for (const [n, s] of ASETUS.kierto) { if (n === v.nimi) return (alku + Math.max(0, Math.min(1, v.osa || 0)) * s) * ASETUS.tikkiaSekunnissa; alku += s; }
  return 0;
};
// Näytettävä tikki: seuraa kelloa täsmälleen, mutta hyppy (nukkuminen, force) liu'utetaan eteenpäin.
let naytettava = null, naytettavaAika = 0;
const liukuTikki = () => {
  const kohde = tikki(vaihe()), t = performance.now(), dt = Math.min(1, (t - naytettavaAika) / 1000); naytettavaAika = t;
  if (naytettava === null) return (naytettava = kohde);
  const ero2 = ((kohde - naytettava) % 24000 + 24000) % 24000;
  if (ero2 < 100 || ero2 > 23900) naytettava = kohde;
  else naytettava = (naytettava + ero2 * Math.min(1, dt / ASETUS.hyppyS)) % 24000;
  return naytettava;
};
const kuunVaihe = () => { const m = window.mc1167; let p = null; try { const v = m && m.phase && m.phase(); if (v && Number.isFinite(v.paiva)) p = v.paiva; } catch (x) {}
  if (p === null) p = Math.floor(nyt() / 1000 / KIERTO_S);   // Wiki "Moon": phase = day mod 8, vaihtuu auringonnousun lopussa
  return ((p % 8) + 8) % 8; };

// Päivän osuus 0..1 ja iltaruskon / aamuruskon voimakkuus tikistä (liukuvat)
const pehmea = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
const valoOsuus = t => t < 12000 ? 1 : t < 13800 ? 1 - pehmea((t - 12000) / 1800) : t < 22200 ? 0 : pehmea((t - 22200) / 1800);
const rusko = (t, a, b) => (t > a && t < b) ? pehmea(1 - Math.abs((t - a) / (b - a) * 2 - 1)) : 0;
const iltaRusko = t => rusko(t, 11200, 14200);
const aamuRusko = t => t >= 12000 ? rusko(t, 21800, 24800) : rusko(t + 24000, 21800, 24800);
const sekoita = (a, b, t) => [16, 8, 0].reduce((v, s) => v | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s), 0);
const taivaanVarit = t => {
  const V = ASETUS.vari, k = valoOsuus(t);
  let yla = sekoita(V.yoYla, V.paivaYla, k), ala = sekoita(V.yoAla, V.paivaAla, k);
  const i = iltaRusko(t), a = aamuRusko(t);
  if (i) { yla = sekoita(yla, V.iltaYla, i * 0.7); ala = sekoita(ala, V.iltaAla, i); }
  if (a) { yla = sekoita(yla, V.aamuYla, a * 0.7); ala = sekoita(ala, V.aamuAla, a); }
  return { yla, ala, k };
};
// Minecraft Wiki "Daylight cycle", taivaan kulma: 0° = keskipäivä. t = tikit päivän alusta.
const kulma = t => { const m1 = (((t - 6000) / 24000) % 1 + 1) % 1, m4 = (((t - 6000) / 6000) % 4 + 4) % 4; return (1 - Math.cos(Math.PI * m1) + m4) * 60; };

// ---- omat kuvat (piirretään koodissa) --------------------------------------------------------------------------------------
const kanvasKuva = (w, h, piirra) => { const c = document.createElement('canvas'); c.width = w; c.height = h; piirra(c.getContext('2d'), w, h); return c; };
const ruutu = (g, x, y, w, h, vari) => { g.fillStyle = vari; g.fillRect(x, y, w, h); };
const aurinkoKuva = () => kanvasKuva(32, 32, g => {
  ruutu(g, 2, 2, 28, 28, 'rgba(255,220,120,0.14)'); ruutu(g, 5, 5, 22, 22, 'rgba(255,225,130,0.28)');
  ruutu(g, 8, 8, 16, 16, '#ffe86a'); ruutu(g, 10, 10, 12, 12, '#fff7b0'); ruutu(g, 12, 12, 8, 8, '#fffde6');
});
// Kuun vaiheet Java-järjestyksessä (Wiki "Moon"): 0 täysi, 1 vähenevä kupera, 2 viimeinen neljännes, 3 vähenevä sirppi, 4 uusi,
// 5 kasvava sirppi, 6 ensimmäinen neljännes, 7 kasvava kupera. Vähenevä valaistu oikealta, kasvava vasemmalta (eteläinen pallonpuolisko).
const KUUN_VALO = [[0, 8], [2, 8], [4, 8], [6, 8], [0, 0], [0, 2], [0, 4], [0, 6]];
const KRAATTERIT = [[1, 1, 2, 2], [5, 2, 2, 1], [3, 4, 1, 1], [1, 5, 2, 1], [5, 5, 2, 2]];
const kuuKuva = p => kanvasKuva(32, 32, g => {
  ruutu(g, 6, 6, 20, 20, 'rgba(190,205,255,' + (p === 4 ? 0.04 : 0.12) + ')');
  const [a, b] = KUUN_VALO[p];
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const kraatteri = KRAATTERIT.some(([kx, ky, w, h]) => x >= kx && x < kx + w && y >= ky && y < ky + h), valo = x >= a && x < b;
    ruutu(g, 8 + x * 2, 8 + y * 2, 2, 2, valo ? (kraatteri ? '#aeb6c8' : '#e4e9f5') : 'rgba(70,80,110,0.35)');
  }
});
// [kohta ylhäältä, horisonttivärin osuus]
const LIUKUMA = () => [[0, 0], [ASETUS.horisontti * 0.45, 0.12], [ASETUS.horisontti, 1], [1, 0.72]];
const heksa = v => '#' + v.toString(16).padStart(6, '0');
// koko taivas yhtenä 2x256-kuvana: yksi ruudun kokoinen piirto, värit vaihdetaan piirtämällä pikkukuva uudestaan
const piirraLiukuma = (c, yla, ala) => {
  const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 256);
  for (const [p, a] of LIUKUMA()) gr.addColorStop(p, heksa(sekoita(yla, ala, a)));
  g.fillStyle = gr; g.fillRect(0, 0, 2, 256);
};
const tahtiKuva = (W, H) => kanvasKuva(W, H, g => {   // aina samat tähdet: kiinteä siemen
  let s = 1167; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const n = Math.round(W * H / ASETUS.tahtiaNeliossa), koko = Math.max(1, Math.round(Math.min(W, H) / 450));
  for (let i = 0; i < n; i++) { const x = Math.floor(r() * W), y = Math.floor(r() * H), k = r(), a = 0.35 + 0.65 * r();
    ruutu(g, x, y, k > 0.93 ? koko * 2 : koko, k > 0.93 ? koko * 2 : koko, 'rgba(255,255,255,' + a.toFixed(2) + ')'); }
});

// ---- PIXI-kerros huoneen kankaalla, huonekuvan alla -------------------------------------------------------------------------
// master ei liiku kameran mukana (raahaus ja zoom siirtävät vain _display-säiliötä), joten taivas pysyy paikallaan.
let kerros = null, osat = null, koko = '', viimeAvain = '';
const tex = c => { const t = osat.Texture.from(c); if (t.source) t.source.scaleMode = 'nearest'; return t; };
// Pelissä _activeRoomActiveCanvas on -1, kunnes hiiri on käynyt huoneen päällä (mitattu robon clientista); DarkUI:n huonekangas on 1.
// Huonechat-sivun sovitin antaa oman numeronsa samassa kentässä.
const kangasId = () => e._activeRoomActiveCanvas >= 0 ? e._activeRoomActiveCanvas : 1;
const piirtopinta = () => {
  const id = kangasId(), rc = e.getRoomInstanceRenderingCanvas(huone, id);
  if (!rc) return { syy: 'piirtokangasta ' + id + ' ei ole' };
  const master = rc.master, display = rc._display;
  if (!master || !display) return { syy: 'piirtokankaalta puuttuu master tai _display' };
  if (display.parent !== master) return { syy: '_display ei ole masterin lapsi' };
  return { rc, master, display };
};
// Jos taivasta ei voi piirtää, syy näkyy tilassa ja (kerran per syy) lokissa.
const eiPiirry = syy => { api.tila = { syy }; const v = 'taivas: ' + syy; if (!virheet.has(v)) { virheet.add(v); loki.push(v); } };
const puraKerros = () => {
  if (!kerros) return;
  try {
    if (kerros.parent) kerros.parent.removeChild(kerros);
    if (!kerros.destroyed) kerros.destroy({ children: true });
    for (const t of osat.kaikki) t.destroy(true);
  } catch (x) { kirjaaVirhe('purku', x); }
  kerros = null; osat = null; koko = viimeAvain = '';
};
const rakennaKerros = p => {
  const lapsi = p.display.children.find(c => c && c.texture);
  if (!lapsi) return false;   // huone ei ole vielä piirtänyt mitään
  const Sprite = Object.getPrototypeOf(lapsi.constructor), Container = p.master.constructor;
  let Texture = lapsi.texture.constructor;   // huoneen spriteillä voi olla Texturen aliluokka
  while (typeof Object.getPrototypeOf(Texture).from === 'function') Texture = Object.getPrototypeOf(Texture);
  osat = { Texture, Sprite, kaikki: [] };
  const uusi = c => { const t = tex(c); osat.kaikki.push(t); return t; };
  const valkoinen = uusi(kanvasKuva(4, 4, g => ruutu(g, 0, 0, 4, 4, '#ffffff')));
  kerros = new Container(); kerros.label = 'taivas1167'; kerros.eventMode = 'none';
  const lisaa = t => { const s = new Sprite(t); kerros.addChild(s); return s; };
  osat.liukumaKanvas = kanvasKuva(2, 256, () => {});
  osat.liukuma = lisaa(uusi(osat.liukumaKanvas));
  osat.liukuma.texture.source.scaleMode = 'linear';
  osat.tahdet = lisaa(valkoinen);
  osat.aurinko = lisaa(uusi(aurinkoKuva()));
  osat.kuut = [0, 1, 2, 3, 4, 5, 6, 7].map(i => uusi(kuuKuva(i)));
  osat.kuu = lisaa(osat.kuut[0]);
  for (const s of [osat.aurinko, osat.kuu]) s.anchor.set(0.5);
  return true;
};
// Puhelinsivulla kangas on huoneen kokoinen: reunojen yli jäävä osa saa saman taivaanvärin.
const sivunPohja = () => document.querySelector('#vp.roomView-background');
let sivunTausta = null, sivunCss = '';
const asettele = () => {
  const p = piirtopinta(); if (p.syy) return eiPiirry(p.syy);
  if (kerros && kerros.destroyed) { kerros = null; osat = null; koko = viimeAvain = ''; }
  if (!kerros && !rakennaKerros(p)) return eiPiirry('huonekuvassa ei ole vielä yhtään spriteä');
  // huonekuvan suoraan alle (clientin taustasprite jää taivaan alle)
  if (kerros.parent !== p.master || p.master.getChildIndex(kerros) !== p.master.getChildIndex(p.display) - 1) {
    if (kerros.parent) kerros.parent.removeChild(kerros);
    p.master.addChildAt(kerros, p.master.getChildIndex(p.display));
    viimeAvain = '';
  }
  const W = Math.ceil(p.rc.width / (p.rc.scale || 1)), H = Math.ceil(p.rc.height / (p.rc.scale || 1));
  if (!(W > 0 && H > 0)) return eiPiirry('kankaan koko ' + W + 'x' + H);
  const t = liukuTikki(), q = Math.floor(t / ASETUS.paivitysTikit) * ASETUS.paivitysTikit, vk = kuunVaihe();
  api.tila = { tikki: Math.round(t), vaihe: vaihe().nimi, kuu: vk, leveys: W, korkeus: H };
  const sp = sivunPohja();
  const avain = [W, H, q, vk, ASETUS.horisontti, ASETUS.aurinko, ASETUS.kuu].join();
  const c = taivaanVarit(q);
  if (sp) {   // sama liukuma CSS:nä kankaan kohdalla (ei saumaa sivuilla)
    const pinta = sp.querySelector('canvas');
    if (pinta) {
      if (sivunTausta === null) sivunTausta = sp.style.background;
      const r = pinta.getBoundingClientRect(), v = sp.getBoundingClientRect();
      const css = 'linear-gradient(to bottom,' + LIUKUMA().map(([p, a]) => heksa(sekoita(c.yla, c.ala, a)) + ' ' + Math.round(r.top - v.top + p * r.height) + 'px').join(',') + ')';
      if (sivunCss !== css) sp.style.background = sivunCss = css;
      else if (!sp.style.background.startsWith('linear-gradient')) sp.style.background = css;   // sivu vaihtaa taustan uudelleenrakennuksessa
    }
  }
  if (avain === viimeAvain) return;
  viimeAvain = avain;
  if (koko !== W + 'x' + H) {
    koko = W + 'x' + H;
    const vanha = osat.tahtiTex;
    osat.tahtiTex = tex(tahtiKuva(W, H)); osat.kaikki.push(osat.tahtiTex); osat.tahdet.texture = osat.tahtiTex;
    if (vanha) { osat.kaikki.splice(osat.kaikki.indexOf(vanha), 1); vanha.destroy(true); }
  }
  const { liukuma, tahdet, aurinko, kuu } = osat;
  const vari = [c.yla, c.ala, ASETUS.horisontti].join();
  if (vari !== osat.vari) { osat.vari = vari; piirraLiukuma(osat.liukumaKanvas, c.yla, c.ala); const src = liukuma.texture.source; if (src.update) src.update(); }
  liukuma.width = W; liukuma.height = H;
  tahdet.width = W; tahdet.height = H; tahdet.alpha = Math.max(0, 1 - c.k * 1.6); tahdet.visible = tahdet.alpha > 0;
  const sivu = Math.min(W, H), horY = H * ASETUS.horisontti, lakiY = H * 0.09;
  const paikka = (s, deg, osuus) => {
    const r = deg * Math.PI / 180, korkeus = Math.cos(r);
    s.position.set(W / 2 + Math.sin(r) * W * 0.44, horY - korkeus * (horY - lakiY));
    s.width = s.height = sivu * osuus * 2;   // kuvassa itse neliö on puolet (ympärillä hehku)
    s.alpha = Math.max(0, Math.min(1, (korkeus + 0.14) / 0.14));   // häipyy horisontin alle
    s.visible = s.alpha > 0;
  };
  const d = kulma(q);
  paikka(aurinko, d, ASETUS.aurinko);
  kuu.texture = osat.kuut[vk]; paikka(kuu, d + 180, ASETUS.kuu);
  kuu.alpha *= 1 - c.k * 0.85;   // päivällä kuu vain häivähdys
};

const piirra = () => {
  if (!aktiivinen) return;
  raf = requestAnimationFrame(piirra);
  try {
    const n = Number(e.activeRoomId);
    if (n !== huone) { if (n > 0 || !istunto()) pois(); return; }
    asettele();
  } catch (x) { kirjaaVirhe('piirto', x); puraKerros(); }
};

function pois() {
  if (!aktiivinen) return;
  aktiivinen = false;
  cancelAnimationFrame(raf); clearInterval(kelloAjastin);
  puraKerros();
  const sp = sivunPohja();
  if (sp && sivunTausta !== null) sp.style.background = sivunTausta;
  if (window.taivas1167 === api) delete window.taivas1167;
}
const api = window.taivas1167 = { pois, asetus: ASETUS, loki, tila: null, vaihe, tikki, kulma, valoOsuus, taivaanVarit, kuunVaihe };

raf = requestAnimationFrame(piirra);
return pois;
