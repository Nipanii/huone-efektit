// Huone 1167 (robon Minecraft-huone): Minecraftin taivas huoneen takana, liikkuvat pilvet huoneen yllä ja Minecraftin valot.
// Pilvet pois: taivas1167.asetus.pilvet.paalla = false · säätönupit taivas1167.asetus.pilvet
// kp 22.12.2026 07:43: "Voitais harkita että pilvet tehtäis kokonaa scriptin" (kalusteet nostaisivat pelaajia)
// Zombipelille: window.mcValo1167.taso(x, y, z) -> { lohko, taivas, sisainen } · window.mcValo1167.lahde(tunnus, { x, y, z, taso } | null)
// Varjokatot (luola pimeä päivälläkin): taivas1167.asetus.katot ja .maanpinta, tai pelin window.mc5.paikat.katot, jos se on
// Valot pois: taivas1167.asetus.valot = false · tasot ja sävyt taivas1167.asetus.valo (sävymuutos voimaan: valot = false ja takaisin true)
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
  hyppyS: 1.5,                 // jos vaihe hyppää huoneessa ollessa (nukkuminen), taivas liukuu perille noin näin nopeasti (aikavakio, s)
  palvelimet: ['https://49-12-45-218.sslip.io', 'https://static.218.45.12.49.clients.your-server.de'],   // = 1167-piirto.js ASETUS.palvelimet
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
// Palvelimen aika heti tullessa (kp 23.12. 01:44 "Kun tulee huoneeseen vuorokauden aika vaihtuu nopeasti"): kello ja nukutut yöt
// haetaan GETillä, ennen kuin peli on yhdistänyt. undefined = kysely kesken, null = palvelin ei vastaa, { ero, s } = vastaus.
let palvelin;
(async () => {
  for (const p of ASETUS.palvelimet) {
    try {
      const v = await fetch(p + '/mc5/' + HUONE, { cache: 'no-store' }), m = v.ok ? await v.json() : null;
      if (m && Number.isFinite(m.nyt) && m.aika) { if (!palvelin) palvelin = { ero: m.nyt - Date.now(), s: Number(m.aika.s) || 0 }; return; }
    } catch (x) {}
  }
  if (palvelin === undefined) palvelin = null;
})();
const peliVaihe = () => {
  const m = window.mc1167 || globalThis.mc1167;   // peilisivulla window on skriptikohtainen sovitin
  if (m && typeof m.phase === 'function') { try { const v = m.phase(); if (v && ASETUS.kierto.some(([n]) => n === v.nimi)) return v; } catch (x) { kirjaaVirhe('mc1167.phase', x); } }
  return null;
};
let lahde = null;   // mistä viimeisin vaihe tuli: 'peli' · 'palvelin' · 'oma' · null = oikeaa aikaa ei vielä tiedetä (ei piirretä)
const vaihe = () => {
  const v = peliVaihe();
  // yhteys 'yhdistaa' = pelillä ei vielä ole palvelimen aikaa, joten sen nukutut yöt puuttuvat
  if (v && (v.yhteys !== 'yhdistaa' || v.forced)) {
    if (v.yhteys === 'palvelin' && v.clockSynced) palvelin = { ero: v.offsetMs, s: v.skippedMs };   // pelin uudelleenlatauksen ajaksi
    lahde = 'peli'; return v;
  }
  if (palvelin) {
    let t = (((Date.now() + palvelin.ero + palvelin.s) / 1000) % KIERTO_S + KIERTO_S) % KIERTO_S;
    lahde = 'palvelin';
    for (const [nimi, s] of ASETUS.kierto) { if (t < s) return { nimi, osa: t / s }; t -= s; }
    return { nimi: 'day', osa: 0 };
  }
  lahde = palvelin === null ? 'oma' : null;
  return v || omaVaihe();
};
const aikaTiedossa = () => { vaihe(); return lahde !== null; };
// Vaihe -> Minecraftin tikki 0..24000 (0 = päivän alku, 12000 = iltahämärä, 13800 = yö, 22200 = aamuhämärä)
const tikki = v => {
  let alku = 0;
  for (const [n, s] of ASETUS.kierto) { if (n === v.nimi) return (alku + Math.max(0, Math.min(1, v.osa || 0)) * s) * ASETUS.tikkiaSekunnissa; alku += s; }
  return 0;
};
// Näytettävä tikki: seuraa kelloa täsmälleen, mutta hyppy (nukkuminen, force) liu'utetaan eteenpäin. Kun ajan lähde vaihtuu
// (tullessa, pelin yhdistyessä), näytetään suoraan uusi aika ilman liukua.
let naytettava = null, naytettavaAika = 0, naytettyLahde = null;
const liukuTikki = () => {
  const kohde = tikki(vaihe()), t = performance.now(), dt = Math.min(1, (t - naytettavaAika) / 1000); naytettavaAika = t;
  if (naytettava === null || lahde !== naytettyLahde) { naytettyLahde = lahde; return (naytettava = kohde); }
  const ero2 = ((kohde - naytettava) % 24000 + 24000) % 24000;
  if (ero2 < 100 || ero2 > 23900) naytettava = kohde;
  else naytettava = (naytettava + ero2 * Math.min(1, dt / ASETUS.hyppyS)) % 24000;
  return naytettava;
};
const kuunVaihe = () => { const m = window.mc1167 || globalThis.mc1167; let p = null; try { const v = m && m.phase && m.phase(); if (v && Number.isFinite(v.paiva)) p = v.yhteys === 'yhdistaa' && palvelin ? Math.floor((Date.now() + palvelin.ero + palvelin.s) / 1000 / KIERTO_S) : v.paiva; } catch (x) {}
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
  for (let i = 0; i < (Number.isFinite(n) ? n : 0); i++) { const x = Math.floor(r() * W), y = Math.floor(r() * H), k = r(), a = 0.35 + 0.65 * r();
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
  puraPilvet();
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
  api.tila = { tikki: Math.round(t), vaihe: vaihe().nimi, kuu: vk, leveys: W, korkeus: H, valot: tilasto };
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

// ---- pilvet ------------------------------------------------------------------------------------------------------------------
// Litteät palikkapilvet huoneen YLLÄ (master-säiliössä _display:n päällä; säiliö kopioi kameran siirron ja zoomin). Paikka tulee
// yhteisestä kellosta (nyt()), joten kaikki näkevät samat pilvet samassa kohdassa. Kenttä on torus, joka toistuu saumatta koko
// kankaan yli: pilvi tulee ja lähtee vain kankaan reunalta. Huom. isometriassa ei ole perspektiiviä: korkeus vain siirtää kuvaa,
// näkyvyyden pelaajiin säätävät peitto ja alpha.
const PILVET = ASETUS.pilvet = {
  paalla: true,
  nopeus: 0.6,         // palikkaa sekunnissa: Minecraft Java piirtää pilvet 0,03 palikkaa tikissä (pelin koodi; Wiki "Clouds" ei kerro nopeutta)
  suunta: [1, 0],      // huoneen ruutuina (x, y): +x = oikealle alas, auringonlaskun puolelle (Wiki "Clouds": pilvet kulkevat aina länteen)
  korkeus: 40,         // pilven alapinnan z; robon pilvikalusteet olivat z 36-46 (Minecraftissa Y=192, Wiki "Clouds")
  ruutu: 4,            // pilven pienin pala palikoina: Wiki "Clouds" 16x16 ja 4 korkea, tässä huoneessa neljäsosakoossa
  paksuus: 1,          // palikoina, sama neljäsosa
  jakso: 24,           // kenttä toistuu näin monen palan välein (24 x 4 = 96 palikkaa, huone on 64), ulkonäköarvo
  peitto: 0.16,        // pilvien osuus kentästä, ulkonäköarvo
  alpha: 0.6,          // läpikuultavuus päivällä (Wiki "Clouds": läpikuultava), ulkonäköarvo
  yoAlpha: 0.75,       // yöllä alpha kerrotaan tällä (Wiki "Clouds": yöllä läpikuultavampia), ulkonäköarvo
  reuna: 0.12,         // vain huonechat-sivulla: häivytys kankaan reunaa kohti, osuus kankaan lyhyemmästä sivusta (0 = pois), ulkonäköarvo
  sivut: [0xC8CFDC, 0xE2E7F0],     // +x-kylki (oikea) ja +y-kylki (vasen); yläpinta valkoinen, ulkonäköarvo
  yoVari: 0x2C3148, iltaVari: 0xFFB48A, aamuVari: 0xFFC3A8,   // sävyt, ulkonäköarvo
};

// Pilvien muodot: suorakulmaisista paloista koottuja laattoja toruksella, välissä aina vähintään yksi tyhjä pala.
// Sama siemen joka koneella -> sama kenttä. Palauttaa [{ palat: [[i, j]], i, j }].
const pilviKentta = (N, peitto) => {
  let s = 1167; const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const varattu = new Set(), avain = (i, j) => ((i % N) + N) % N + N * (((j % N) + N) % N);
  const jarjestys = Array.from({ length: N * N }, (_, n) => n);
  for (let n = jarjestys.length - 1; n > 0; n--) { const m = Math.floor(r() * (n + 1)); [jarjestys[n], jarjestys[m]] = [jarjestys[m], jarjestys[n]]; }
  const pilvet = []; let paloja = 0;
  for (const n of jarjestys) {
    if (paloja >= peitto * N * N) break;
    const i0 = n % N, j0 = Math.floor(n / N), palat = new Map();
    const lisaa = (i, j, w, h) => { for (let a = 0; a < w; a++) for (let b = 0; b < h; b++) palat.set((i + a) + ',' + (j + b), [i + a, j + b]); };
    const w = 2 + Math.floor(r() * 3), h = 1 + Math.floor(r() * 3);   // runko 2-4 x 1-3 palaa + uloke, ulkonäköarvo
    lisaa(0, 0, w, h);
    lisaa(Math.floor(r() * w) - 1, Math.floor(r() * (h + 1)) - 1, 1 + Math.floor(r() * 2), 1 + Math.floor(r() * 2));
    const lista = [...palat.values()];
    if (lista.some(([a, b]) => [-1, 0, 1].some(da => [-1, 0, 1].some(db => varattu.has(avain(i0 + a + da, j0 + b + db)))))) continue;
    for (const [a, b] of lista) varattu.add(avain(i0 + a, j0 + b));
    paloja += lista.length; pilvet.push({ i: i0, j: j0, palat: lista });
  }
  return pilvet;
};

let pilvi = null;   // { kerros, avain, muodot, tekstuurit, spritet, viime, maski }
const puraMaski = p => {
  const m = p.maski; if (!m) return;
  p.maski = null;
  if (!p.kerros.destroyed) p.kerros.mask = null;
  if (m.sprite.parent) m.sprite.parent.removeChild(m.sprite);
  if (!m.sprite.destroyed) m.sprite.destroy();
  m.tex.destroy(false);   // lähdettä EI tuhota: PIXI kierrättää maskisuodattimia ja tuhottu lähde kaataisi piirron (mitattu puhelinsivulla)
};
// Huonechat-sivulla kangas on huoneen kokoinen ja taivas jatkuu sen yli: pilvet häipyvät reunaa kohti alfamaskilla. Pelissä kankaan
// reuna on ikkunan reuna, joten maskia ei ole.
const haivyta = (p, W, H) => {
  const r = sivunPohja() ? Math.min(W, H) * PILVET.reuna : 0;
  if (pilvi.maski && (!(r > 0) || pilvi.maski.sprite.destroyed)) puraMaski(pilvi);
  if (!(r > 0)) return;
  if (!pilvi.maski) {   // yksi kiinteän kokoinen maskikuva venytettynä kankaalle; koon muuttuessa sama kuva piirretään uudestaan
    const kanvas = kanvasKuva(512, 512, () => {}), t = tex(kanvas), sprite = new osat.Sprite(t);
    t.source.scaleMode = 'linear'; sprite.eventMode = 'none';
    pilvi.maski = { avain: '', kanvas, tex: t, sprite };
  }
  const q = pilvi.maski, m = q.sprite, avain = [W, H, r].join();
  if (q.avain !== avain) {
    q.avain = avain;
    const g = q.kanvas.getContext('2d');
    g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, 512, 512); g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 512);
    g.globalCompositeOperation = 'destination-in';
    for (const [x, y, pit] of [[512, 0, W], [0, 512, H]]) {
      const gr = g.createLinearGradient(0, 0, x, y), a = Math.min(0.5, r / pit);
      for (const [k, v] of [[0, 0], [a, 1], [1 - a, 1], [1, 0]]) gr.addColorStop(k, 'rgba(255,255,255,' + v + ')');
      g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
    }
    if (q.tex.source.update) q.tex.source.update();
  }
  if (m.parent !== p.master) { p.master.addChild(m); pilvi.kerros.mask = m; }
  if (m.width !== W || m.height !== H) { m.width = W; m.height = H; }
};
const puraPilvet = () => {
  if (!pilvi) return;
  const p = pilvi; pilvi = null;
  try {
    puraMaski(p);
    if (p.kerros.parent) p.kerros.parent.removeChild(p.kerros);
    if (!p.kerros.destroyed) p.kerros.destroy({ children: true });
    for (const t of p.tekstuurit) t.destroy(true);
  } catch (x) { kirjaaVirhe('pilvien purku', x); }
};
// Maailman (x, y, z) -> _display-säiliön piste; projektio on lineaarinen, joten kolme yksikkövektoria riittää.
const projektio = (g, W, H) => {
  const p = (x, y, z) => g.getScreenPosition({ x, y, z });
  const o = p(0, 0, 0), a = p(1, 0, 0), b = p(0, 1, 0), c = p(0, 0, 1);
  if (!o || !a || !b || !c) return null;
  return { x: o.x + Math.trunc(W / 2), y: o.y + Math.trunc(H / 2), ax: a.x - o.x, ay: a.y - o.y, bx: b.x - o.x, by: b.y - o.y, cx: c.x - o.x, cy: c.y - o.y };
};
// Yhden pilven kuva: palat takaa eteen, kyljet vain reunoilla. Kuva on läpinäkymätön, joten sprite-alpha ei näytä sisäsaumoja.
const pilviKuva = (muoto, K) => {
  const C = PILVET.ruutu, T = PILVET.paksuus, on = new Set(muoto.palat.map(q => q.join(',')));
  const pt = (x, y, z) => [x * K.ax + y * K.bx + z * K.cx, x * K.ay + y * K.by + z * K.cy];
  const kulmat = [];
  for (const [i, j] of muoto.palat) for (const x of [i * C, i * C + C]) for (const y of [j * C, j * C + C]) for (const z of [0, T]) kulmat.push(pt(x, y, z));
  const x0 = Math.floor(Math.min(...kulmat.map(q => q[0]))) - 1, y0 = Math.floor(Math.min(...kulmat.map(q => q[1]))) - 1;
  const w = Math.ceil(Math.max(...kulmat.map(q => q[0]))) + 1 - x0, h = Math.ceil(Math.max(...kulmat.map(q => q[1]))) + 1 - y0;
  const kuva = kanvasKuva(w, h, g => {
    const tahko = (pisteet, vari) => {
      g.beginPath(); pisteet.forEach((q, n) => { const [x, y] = pt(...q); if (n) g.lineTo(x - x0, y - y0); else g.moveTo(x - x0, y - y0); }); g.closePath();
      g.fillStyle = g.strokeStyle = heksa(vari); g.lineWidth = 1; g.fill(); g.stroke();   // viiva peittää palojen väliset hiussaumat
    };
    for (const [i, j] of [...muoto.palat].sort((p, q) => p[0] + p[1] - q[0] - q[1])) {
      const x = i * C, y = j * C, X = x + C, Y = y + C;
      if (!on.has((i + 1) + ',' + j)) tahko([[X, y, 0], [X, Y, 0], [X, Y, T], [X, y, T]], PILVET.sivut[0]);
      if (!on.has(i + ',' + (j + 1))) tahko([[x, Y, 0], [X, Y, 0], [X, Y, T], [x, Y, T]], PILVET.sivut[1]);
      tahko([[x, y, T], [X, y, T], [X, Y, T], [x, Y, T]], 0xFFFFFF);
    }
  });
  return { kuva, x0, y0, w, h };
};
const pilvenVari = t => {
  let v = sekoita(PILVET.yoVari, 0xFFFFFF, valoOsuus(t));
  const i = iltaRusko(t), a = aamuRusko(t);
  if (i) v = sekoita(v, PILVET.iltaVari, i);
  if (a) v = sekoita(v, PILVET.aamuVari, a);
  return v;
};
const piirraPilvet = () => {
  if (!PILVET.paalla) return puraPilvet();
  const p = piirtopinta(); if (p.syy || !osat) return;   // syy näkyy jo taivaan tilassa
  const g = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(huone, kangasId());
  const s = p.rc.scale || 1, W = Math.round(p.rc.width / s), H = Math.round(p.rc.height / s);
  const K = g && projektio(g, W, H);
  if (!K) { tilasto.pilvet = 'huoneen geometriaa ei saada'; return; }
  const t0 = performance.now();
  const avain = [PILVET.ruutu, PILVET.paksuus, PILVET.jakso, PILVET.peitto, PILVET.sivut, K.ax, K.ay, K.bx, K.by, K.cx, K.cy].join();
  if (pilvi && (pilvi.avain !== avain || pilvi.kerros.destroyed)) puraPilvet();
  if (!pilvi) {
    const Container = p.master.constructor, muodot = pilviKentta(PILVET.jakso, PILVET.peitto);
    pilvi = { kerros: new Container(), avain, muodot: [], tekstuurit: [], spritet: [], viime: '' };
    pilvi.kerros.label = 'pilvet1167'; pilvi.kerros.eventMode = 'none';   // klikkaukset menevät huoneelle
    for (const m of muodot) { const k = pilviKuva(m, K), t = tex(k.kuva); pilvi.tekstuurit.push(t); pilvi.muodot.push({ ...m, t, x0: k.x0, y0: k.y0, w: k.w, h: k.h }); }
  }
  const kerrosP = pilvi.kerros;
  if (kerrosP.parent !== p.master || p.master.getChildIndex(kerrosP) !== p.master.getChildIndex(p.display) + 1) {
    if (kerrosP.parent) kerrosP.parent.removeChild(kerrosP);
    p.master.addChildAt(kerrosP, p.master.getChildIndex(p.display) + 1);
  }
  haivyta(p, W, H);
  const dx = p.display.x || 0, dy = p.display.y || 0, ds = (p.display.scale && p.display.scale.x) || 1;
  // kuljettu matka palikoina yhteisestä kellosta; askel = yksi ruutupikseli, sitä pienempää liikettä ei piirretä
  const P = PILVET.jakso * PILVET.ruutu, [sx, sy] = PILVET.suunta, pit = Math.hypot(sx, sy) || 1;
  const pxPalikka = Math.hypot(sx * K.ax + sy * K.bx, sx * K.ay + sy * K.by) / pit * ds || 1;
  const matka = Math.floor(nyt() / 1000 * PILVET.nopeus * pxPalikka) / pxPalikka;
  const liikeX = (matka * sx / pit) % P, liikeY = (matka * sy / pit) % P;
  const tikkiNyt = naytettava === null ? tikki(vaihe()) : naytettava, q = Math.floor(tikkiNyt / ASETUS.paivitysTikit) * ASETUS.paivitysTikit;
  const uusiAvain = [liikeX, liikeY, dx, dy, ds, W, H, q, PILVET.korkeus, PILVET.alpha, PILVET.yoAlpha, PILVET.yoVari, PILVET.iltaVari, PILVET.aamuVari].join();
  if (uusiAvain === pilvi.viime) return;
  pilvi.viime = uusiAvain;
  if (kerrosP.position) kerrosP.position.set(dx, dy); if (kerrosP.scale) kerrosP.scale.set(ds);
  // näkyvä alue säiliön omissa koordinaateissa ja sitä vastaava maailman alue pilvien korkeudella
  const vx0 = -dx / ds, vy0 = -dy / ds, vx1 = (W - dx) / ds, vy1 = (H - dy) / ds;
  const bx = K.x + PILVET.korkeus * K.cx, by = K.y + PILVET.korkeus * K.cy, det = K.ax * K.by - K.bx * K.ay;
  const maailma = (u, v) => [((u - bx) * K.by - (v - by) * K.bx) / det, ((v - by) * K.ax - (u - bx) * K.ay) / det];
  const nurkat = [maailma(vx0, vy0), maailma(vx1, vy0), maailma(vx0, vy1), maailma(vx1, vy1)];
  const X0 = Math.min(...nurkat.map(n => n[0])), X1 = Math.max(...nurkat.map(n => n[0])), Y0 = Math.min(...nurkat.map(n => n[1])), Y1 = Math.max(...nurkat.map(n => n[1]));
  // Surkastunut projektio (determinantti 0 tai lähes 0) antaisi äärettömän tai tähtitieteellisen maailma-alueen ja alla oleva silmukka ei päättyisi:
  //   pilvikentän toiston (P x P palikkaa) pitää olla ruudulla joka suunnassa vähintään pikselin korkuinen.
  if (!(Math.abs(det) * P * ds >= Math.max(Math.hypot(K.ax, K.ay), Math.hypot(K.bx, K.by))) || ![X0, X1, Y0, Y1].every(Number.isFinite)) { tilasto.pilvet = 'projektio surkastunut'; return; }
  const vari = pilvenVari(q), alpha = PILVET.alpha * (PILVET.yoAlpha + (1 - PILVET.yoAlpha) * valoOsuus(q));
  let n = 0;
  for (const m of pilvi.muodot) {
    const ox = m.i * PILVET.ruutu + liikeX, oy = m.j * PILVET.ruutu + liikeY;
    const laajuus = (Math.max(...m.palat.map(q2 => Math.max(Math.abs(q2[0]), Math.abs(q2[1])))) + 2) * PILVET.ruutu + PILVET.paksuus;
    for (let kx = Math.floor((X0 - ox - laajuus) / P); ox + kx * P <= X1 + laajuus; kx++) for (let ky = Math.floor((Y0 - oy - laajuus) / P); oy + ky * P <= Y1 + laajuus; ky++) {
      const X = ox + kx * P, Y = oy + ky * P;
      const u = Math.round(bx + X * K.ax + Y * K.bx) + m.x0, v = Math.round(by + X * K.ay + Y * K.by) + m.y0;
      if (u >= vx1 || v >= vy1 || u + m.w <= vx0 || v + m.h <= vy0) continue;
      let sp = pilvi.spritet[n];
      if (!sp) { sp = new osat.Sprite(m.t); sp.eventMode = 'none'; pilvi.spritet.push(sp); kerrosP.addChild(sp); }
      if (sp.texture !== m.t) sp.texture = m.t;
      sp.position.set(u, v); sp.tint = vari; sp.alpha = alpha; sp.visible = true; n++;
    }
  }
  for (let i = n; i < pilvi.spritet.length; i++) pilvi.spritet[i].visible = false;
  tilasto.pilvet = { nakyvia: n, muotoja: pilvi.muodot.length, liikeX, liikeY };
  tilasto.pilviMs = performance.now() - t0; tilasto.pilviPaivityksia = (tilasto.pilviPaivityksia || 0) + 1;
};

// ---- valot kuten Minecraftissa --------------------------------------------------------------------------------------------
// Valotaso 0..15 per palikkaruutu (x, y, z): levitys (BFS) ilman läpi, yksi taso vähemmän joka palikalla, kiinteät palikat
// pysäyttävät. Taivaan valo 15 laskeutuu suoraan alas (vedessä -1 per palikka) ja leviää sivuille; lohkovalo lähtee lampuista.
// Kalusteet ja hahmot sävytetään sprite.color-arvolla: ei verhoa, ei uutta piirtovaihetta.
const VALO = {
  // [luokkanimen osa, taso]. Tasot: Minecraft Wiki -sivu samalla rivillä. Uusi lamppu = uusi rivi.
  lahteet: [
    [/torch|soihtu/i, 14],                        // Wiki "Torch": 14 (huoneessa Yvess5_Mine_Torche, aiemmin hween_c23_walltorch)
    [/lava/i, 15],                                // Wiki "Lava": 15 (bc_lavarock)
    [/^svnr_fi/, 13],                            // Wiki "Furnace": 13 päällä (huoneen kiuas on uunin vastine)
    [/^pumpkin|jack_?o/i, 15],                    // Wiki "Jack o'Lantern": 15 (Kurpitsalamppu)
    [/glowstone|lantern|campfire|nuotio|fireplace/i, 15],   // Wiki "Glowstone", "Lantern", "Campfire": 15
  ],
  kiintea: /^(bc_(?!block_water|block_glass)|woodblock|lodge_dark_floor)/,   // huoneen rakennuspalikat
  vesi: /^bc_block_water/,
  pilvi: /wool/,               // maahan liittymättömät villapalikat ovat pilviä: ne eivät varjosta (Minecraftin pilvet eivät varjosta)
  yoVari: [0.36, 0.42, 0.68],  // yötaivaan valo: sinertävä (ulkonäköarvo; Wiki "Light": yö on sinisävyinen)
  lamppuVari: [1, 0.87, 0.66], // lohkovalo: lämmin (Wiki "Light": lohkovalo oranssiin päin; sävy ulkonäköarvo)
  pohja: [0.2, 0.2, 0.25],     // taso 0 näkyy himmeänä (ulkonäköarvo)
  kirkkaus: 0.5,               // Minecraftin kirkkausasetuksen oletus 50 % (Wiki "Light", rendered brightness)
};
ASETUS.valot = true; ASETUS.valo = VALO;
// Varjokatot: huone on leikkauskuva eikä maanalaisella luolalla ole kattoa. Näillä alueilla [x0, y0, x1, y1] maanpinnan alimpaan
// ilmakerrokseen (z = maanpinta - 1) lasketaan katto (aine 3), joka pysäyttää taivaan valon mutta ei lohkovaloa eikä liikettä.
// Sama sääntö ja samat alueet kuin pelissä (huoneet/1167-ydin.js PAIKAT, 1167-sim-maailma.js).
ASETUS.maanpinta = 7;   // huonekopio: maanpinta z 7, luolan lattia z 1
ASETUS.katot = [[52, 45, 63, 60], [62, 36, 63, 44], [62, 31, 63, 35]];   // luola, käytävä, portaat (huonekopio 22.12.)
const katot = () => {
  const m = window.mc5 || globalThis.mc5, p = m && m.paikat;
  return p && p.katot ? { alueet: p.katot, maanpinta: Number(p.maanpinta) || ASETUS.maanpinta } : { alueet: ASETUS.katot || [], maanpinta: ASETUS.maanpinta };
};
let kattoAvain = '';

const lahteenTaso = nimi => { for (const [re, t] of VALO.lahteet) if (re.test(nimi)) return t; return 0; };
const kayra = l => { const f = Math.max(0, Math.min(15, l)) / 15, v = f / (4 - 3 * f); return v + (1 - (1 - v) ** 4 - v) * VALO.kirkkaus; };
const variMuisti = new Map();
const valonVari = (lohko, taivas, k) => {
  const avain = Math.round(lohko * 4) + 64 * Math.round(taivas * 4) + 4096 * Math.round(k * 64);
  let c = variMuisti.get(avain);
  if (c === undefined) {
    const b = kayra(Math.round(lohko * 4) / 4), s = kayra(Math.round(taivas * 4) / 4), kk = Math.round(k * 64) / 64;
    c = 0;
    for (let i = 0; i < 3; i++) {
      const t = (VALO.yoVari[i] + (1 - VALO.yoVari[i]) * kk) * s, l = VALO.lamppuVari[i] * b, yht = 1 - (1 - t) * (1 - l);
      c = (c << 8) | Math.round(255 * (VALO.pohja[i] + (1 - VALO.pohja[i]) * yht));
    }
    variMuisti.set(avain, c);
  }
  return c;
};
const kerroVari = (a, b) => b === 0xFFFFFF ? a : ((Math.round((a >> 16 & 255) * (b >> 16 & 255) / 255) << 16) | (Math.round((a >> 8 & 255) * (b >> 8 & 255) / 255) << 8) | Math.round((a & 255) * (b & 255) / 255));

// ---- maailma (ruudukko) ----
let M = null;                       // { W, H, Z, aine (0 ilma, 1 kiinteä, 2 vesi, 3 varjokatto), taivas, lohko, dyn, katot }
const tietueet = new Map();         // huonekaluolio -> tietue
const hahmot = new Map();
const ruudussa = new Map();         // ruudun indeksi -> tietueet, joiden valo riippuu siitä
const valot = new Map();            // tunnus -> { x, y, z, taso, arvot: Map(indeksi -> taso), kentat: [avain] }
const kentat = new Map();           // "indeksi:taso" -> { ruudut, etaisyys } (yhden ruudun levitys, käytössä olevat)
let likaiset = [];                  // ruudut, joiden liikkuva valo pitää laskea uudestaan (M.lika merkitsee listalla olevat)
let savytysNro = 0;
const tilasto = { rakennusMs: 0, rakennuksia: 0, savytysMs: 0, liikeMs: 0, liikeRuutuja: 0, savytyksia: 0, ruutuja: 0, ruutuMsYht: 0, ruutuMsMax: 0 };
let valotPaalla = false, skannattu = -1e9, maailmaVanha = true, viimeK = -1;

const idx = (x, y, z) => x + M.W * (y + M.H * z);
const naapurit = (i, f) => {
  const W = M.W, H = M.H, x = i % W, y = (i / W | 0) % H, z = i / (W * H) | 0;
  if (x > 0) f(i - 1, 0); if (x < W - 1) f(i + 1, 0); if (y > 0) f(i - W, 0); if (y < H - 1) f(i + W, 0);
  if (z > 0) f(i - W * H, -1); if (z < M.Z - 1) f(i + W * H, 1);
};
const lapaisee = (i, taivaanValo) => M.aine[i] !== 1 && !(taivaanValo && M.aine[i] === 3);   // varjokatto läpäisee vain lohkovalon
const levita = (taso, jonot, taivaanValo) => {   // jonot[L] = ruudut, joiden taso on L
  for (let L = 15; L > 1; L--) for (const i of jonot[L]) {
    if (taso[i] !== L) continue;
    naapurit(i, j => { if (lapaisee(j, taivaanValo) && taso[j] < L - 1) { taso[j] = L - 1; jonot[L - 1].push(j); } });
  }
};
const uudetJonot = () => Array.from({ length: 16 }, () => []);

const kalusteTiedot = o => {
  const L = o.getLocation(), m = o.model, nimi = String(o.type || '').split('*')[0];
  const suunta = (o.getDirection && o.getDirection() && o.getDirection().x) || 0;
  let sx = (m && m.getValue('furniture_size_x')) || 1, sy = (m && m.getValue('furniture_size_y')) || 1;
  if (Math.round(suunta / 45) % 4 === 2) [sx, sy] = [sy, sx];
  const sz = (m && m.getValue('furniture_size_z')) || 0;
  const ruutuja = v => (Number.isFinite(+v) ? Math.max(1, Math.round(+v)) : 1);   // ääretön koko pyörittäisi täyttösilmukkaa ikuisesti
  return { nimi, x: Math.round(L.x), y: Math.round(L.y), z: Math.floor(L.z + 0.01), sx: ruutuja(sx), sy: ruutuja(sy),
    korkeus: ruutuja(sz), taso: lahteenTaso(nimi), aine: VALO.vesi.test(nimi) ? 2 : VALO.kiintea.test(nimi) ? 1 : 0 };
};
const geomAvain = t => [t.nimi, t.x, t.y, t.z, t.sx, t.sy, t.korkeus].join();

const rakennaMaailma = () => {
  const t0 = performance.now();
  const hm = e.getFurnitureStackingHeightMap(huone), wg = e.getLegacyWallGeometry(huone); if (!hm || !wg) return false;
  const W = hm.width, H = hm.height;
  let Z = 1; const lattia = new Int32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (wg.isRoomTile(x, y)) { const h = Math.floor(wg.getHeight(x, y) + 0.01); lattia[y * W + x] = h > 0 ? h : 0; if (h > Z) Z = h; }
  for (const r of tietueet.values()) if (r.t.z + r.t.korkeus > Z) Z = r.t.z + r.t.korkeus;
  Z += 2;
  const N = W * H * Z;
  M = { W, H, Z, aine: new Uint8Array(N), taivas: new Uint8Array(N), lohko: new Uint8Array(N), dyn: new Float32Array(N), leima: new Int32Array(N), leimaNro: 0, lika: new Uint8Array(N), uusi: new Float32Array(N), kohta: new Int32Array(N) };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let z = 0; z < lattia[y * W + x]; z++) M.aine[idx(x, y, z)] = 1;
  const pilvet = new Set(), lahteet = [];
  for (const r of tietueet.values()) {
    const t = r.t;
    for (let dx = 0; dx < t.sx; dx++) for (let dy = 0; dy < t.sy; dy++) {
      const x = t.x + dx, y = t.y + dy; if (x < 0 || y < 0 || x >= W || y >= H || t.z < 0) continue;
      if (t.taso) lahteet.push([idx(x, y, t.z), t.taso]);
      if (!t.aine) continue;
      for (let dz = 0; dz < t.korkeus; dz++) { const i = idx(x, y, t.z + dz); if (M.aine[i] !== 1) M.aine[i] = t.aine; if (t.aine === 1 && VALO.pilvi.test(t.nimi)) pilvet.add(i); }
    }
  }
  if (pilvet.size) {   // maahan liittyvät villapalikat jäävät kiinteiksi
    const jono = [], nahty = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (M.aine[i] === 1 && !pilvet.has(i) && i < W * H) { nahty[i] = 1; jono.push(i); }
    for (let i = 0; i < W * H; i++) if (M.aine[i] === 1 && !nahty[i]) { nahty[i] = 1; jono.push(i); }
    for (let n = 0; n < jono.length; n++) naapurit(jono[n], j => { if (M.aine[j] === 1 && !nahty[j]) { nahty[j] = 1; jono.push(j); } });
    for (const i of pilvet) if (!nahty[i]) M.aine[i] = 0;
  }
  // varjokatot ilmaruutuihin maanpinnan alle
  const kat = katot(); M.katot = kat; kattoAvain = JSON.stringify(kat);
  const kz = kat.maanpinta - 1;
  if (kz >= 0 && kz < Z) for (const [x0, y0, x1, y1] of kat.alueet) for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) { const i = idx(x, y, kz); if (M.aine[i] === 0) M.aine[i] = 3; }
  // taivaan valo
  const tj = uudetJonot();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let l = 15; for (let z = Z - 1; z >= 0 && l > 0; z--) { const i = idx(x, y, z); if (!lapaisee(i, true)) break; if (M.aine[i] === 2) l--; M.taivas[i] = l; } }
  for (let i = 0; i < N; i++) { const L = M.taivas[i]; if (L < 2) continue; let tarve = false; naapurit(i, j => { if (lapaisee(j, true) && M.taivas[j] < L - 1) tarve = true; }); if (tarve) tj[L].push(i); }
  levita(M.taivas, tj, true);
  // lohkovalo
  const lj = uudetJonot();
  for (const [i, taso] of lahteet) if (M.lohko[i] < taso) { M.lohko[i] = taso; lj[taso].push(i); }
  levita(M.lohko, lj);
  // näytepisteet
  ruudussa.clear();
  for (const r of tietueet.values()) naytteet(r);
  // liikkuvat valot uudestaan
  kentat.clear(); likaiset = [];
  for (const v of valot.values()) { v.ruudut = []; v.arvot = []; paivitaValo(v); }
  laskeLikaiset(null);
  tilasto.rakennusMs = performance.now() - t0; tilasto.rakennuksia++;
  return true;
};
// Kalusteen valo luetaan ruuduista, joista sen näkyvät pinnat ovat: oma ruutu (jos ei kiinteä), päällä ja kameran puolen
// naapurit (+x, +y). Huoneen ulkopuoli on avointa taivasta.
// Huoneen reunan takana on avointa taivasta, paitsi varjokaton alla maanpinnan alapuolella.
const katonAlla = (x, y, z) => z < M.katot.maanpinta && M.katot.alueet.some(([x0, y0, x1, y1]) => x >= x0 && x <= x1 && y >= y0 && y <= y1);
const naytteet = r => {
  const t = r.t, ruudut = new Set(); let ulko = false;
  const lisaa = (x, y, z) => {
    if (z < 0) return;
    if (x < 0 || y < 0 || x >= M.W || y >= M.H || z >= M.Z) { if (!katonAlla(t.x, t.y, z)) ulko = true; return; }
    const i = idx(x, y, z); if (M.aine[i] !== 1) ruudut.add(i);
  };
  for (let dx = 0; dx < t.sx; dx++) for (let dy = 0; dy < t.sy; dy++) { lisaa(t.x + dx, t.y + dy, t.z + t.korkeus); if (t.aine !== 1) lisaa(t.x + dx, t.y + dy, t.z); }
  for (let dz = 0; dz < t.korkeus; dz++) { for (let dy = 0; dy < t.sy; dy++) lisaa(t.x + t.sx, t.y + dy, t.z + dz); for (let dx = 0; dx < t.sx; dx++) lisaa(t.x + dx, t.y + t.sy, t.z + dz); }
  r.ruudut = [...ruudut]; r.ulko = ulko;
  for (const i of r.ruudut) { let a = ruudussa.get(i); if (!a) ruudussa.set(i, a = []); a.push(r); }
};
const irrotaNaytteet = r => { for (const i of r.ruudut || []) { const a = ruudussa.get(i); if (a) { const n = a.indexOf(r); if (n >= 0) a.splice(n, 1); } } };

// ---- sävytys ----
const spriteMuisti = new WeakMap();
const varjaa = r => {
  const sp = r.vis && r.vis.sprites; if (!sp) return;
  for (const q of sp) {
    if (!q || q.blendMode === 'add') continue;   // hehkukerrokset (liekit) ovat itse valoa
    let m = spriteMuisti.get(q);
    if (!m) spriteMuisti.set(q, m = { kanta: q.color, oma: q.color });
    else if (q.color !== m.oma) m.kanta = q.color;   // client tai toinen skripti asetti uuden pohjavärin
    m.oma = kerroVari(m.kanta, r.vari); if (q.color !== m.oma) q.color = m.oma;
  }
};
const savytaKaluste = r => {
  let b = r.t.taso, s = r.ulko ? 15 : 0;
  for (const i of r.ruudut) { if (M.lohko[i] > b) b = M.lohko[i]; if (M.dyn[i] > b) b = M.dyn[i]; if (M.taivas[i] > s) s = M.taivas[i]; }
  r.vari = r.t.taso ? 0xFFFFFF : valonVari(b, s, viimeK); varjaa(r); tilasto.savytyksia++;   // valonlähde itse näkyy omissa väreissään
};
// Hahmo liikkuu ruutujen välissä: valo painotetaan ympäröivistä ilmaruuduista, joten se liukuu.
const pisteenValo = (px, py, pz) => {
  const x0 = Math.floor(px), y0 = Math.floor(py), z0 = Math.floor(pz + 0.01), fx = px - x0, fy = py - y0, fz = Math.max(0, pz - z0);
  let b = 0, s = 0, w = 0;
  for (let k = 0; k < 8; k++) {
    const dx = k & 1, dy = k >> 1 & 1, dz = k >> 2, p = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz); if (p <= 0) continue;
    const x = x0 + dx, y = y0 + dy, z = z0 + dz;
    if (x < 0 || y < 0 || z < 0 || x >= M.W || y >= M.H || z >= M.Z) { if (!katonAlla(x0, y0, z)) s += 15 * p; w += p; continue; }
    const i = idx(x, y, z); if (M.aine[i] === 1) continue;
    b += Math.max(M.lohko[i], M.dyn[i]) * p; s += M.taivas[i] * p; w += p;
  }
  return w > 0 ? { lohko: b / w, taivas: s / w } : { lohko: 0, taivas: 0 };
};

// ---- olioiden seuranta ----
const kaari = r => {   // visualisoinnin update() asettaa sprite-värit uudestaan: sävy takaisin samassa kutsussa (ei välähdystä)
  const vis = r.o.visualization;
  // paikallisilla olioilla (mobit) piirto-skripti voi kääriä update():n myöhemmin: silloin sävytys kääritään uudestaan päällimmäiseksi
  if (r.vis === vis && !(r.o.id < 0 && r.koukku && vis.update !== r.koukku)) return;
  irrotaKaari(r); r.vis = vis; if (!vis || typeof vis.update !== 'function') return;
  const alkup = vis.update;   // oma muuttuja: toisen skriptin käärön alle jäänyt koukku toimii purun jälkeenkin
  r.oliOma = Object.prototype.hasOwnProperty.call(vis, 'update'); r.alkup = alkup;
  const koukku = r.koukku = function (...a) { const ennen = this.updateSpriteCounter; const v = alkup.apply(this, a); if ((this.updateSpriteCounter !== ennen || r.odottaa) && r.vari !== undefined && valotPaalla) try { r.odottaa = false; varjaa(r); } catch (x) { kirjaaVirhe('koukku', x); } return v; };   // poikkeus täältä pysäyttäisi clientin piirtosilmukan
  vis.update = koukku;
  // Client jättää paikallaan olevan kalusteen väliin, kun isAtRest sanoo, ettei update muuttaisi mitään. Se vertaa update-funktiota omaansa,
  // joten koukku teki joka palikasta liikkuvan. Koukku ei itse muuta mitään, ellei alkuperäinen muuta: kysytään siltä, mitä sen alla on.
  const lepo = vis.isAtRest;
  if (r.t && typeof lepo === 'function' && !Object.prototype.hasOwnProperty.call(vis, 'isAtRest')) vis.isAtRest = r.lepo = function (...a) {
    if (this.update !== koukku) return lepo.apply(this, a);
    this.update = alkup;
    try { return lepo.apply(this, a); } finally { this.update = koukku; }
  };
};
const irrotaKaari = r => {
  if (r.vis && r.vis.update === r.koukku && r.koukku) { if (r.oliOma) r.vis.update = r.alkup; else delete r.vis.update; }
  if (r.vis && r.lepo && r.vis.isAtRest === r.lepo) delete r.vis.isAtRest;
  r.koukku = r.alkup = r.lepo = null; r.odottaa = false; r.vis = undefined;
};
// Hahmon valo muuttuu joka askeleella. Spriten muutos piirtokierroksen ulkopuolella saa clientin kopioimaan koko huoneen piirtolistan, joten pelkkä
// valon muutos odottaa hahmon omaa updatea (enintään yksi animaatioruutu). Jos väri on jonkun muun asettama (osuman välähdys, uusi sprite), sävy heti.
const savytaHahmo = (r, vari) => {
  const sama = r.vari === vari; r.vari = vari;
  const omat = r.vis && r.vis.update === r.koukku && (r.vis.sprites || []).every(q => { const m = q && spriteMuisti.get(q); return !q || q.blendMode === 'add' || (m && q.color === m.oma); });
  if (!omat) { r.odottaa = false; varjaa(r); } else if (!sama) r.odottaa = true;
};
const palautaVarit = r => { const sp = r.vis && r.vis.sprites; if (!sp) return; for (const q of sp) { const m = q && spriteMuisti.get(q); if (m) { if (q.color === m.oma) q.color = m.kanta; spriteMuisti.delete(q); } } };

const kattopalikka = o => !!(o.model && o.model.getValue && o.model.getValue('mc1167_katto'));   // 1167-katot.js: valaistaan kuin oikea palikka
const skannaa = () => {
  const lista = e.getRoomObjects(huone, 10) || [], nahdyt = new Set(), muuttuneet = [];
  for (const o of lista) {
    if (!o || (o.id < 0 && !kattopalikka(o)) || !o.visualization) continue;   // muut paikalliset oliot sävytetään hahmoina
    nahdyt.add(o);
    let r = tietueet.get(o);
    if (r && r.laskuri === o.updateCounter && r.vis === o.visualization) continue;
    const t = kalusteTiedot(o), avain = geomAvain(t);
    if (!r) { r = { o, t, avain, ruudut: [] }; tietueet.set(o, r); if (t.aine || t.taso) maailmaVanha = true; muuttuneet.push(r); }
    else if (r.avain !== avain) { if (t.aine || t.taso || r.t.aine || r.t.taso) maailmaVanha = true; r.t = t; r.avain = avain; muuttuneet.push(r); }
    else if (r.vis !== o.visualization) muuttuneet.push(r);
    r.laskuri = o.updateCounter; kaari(r);
  }
  for (const [o, r] of tietueet) if (!nahdyt.has(o)) { if (r.t.aine || r.t.taso) maailmaVanha = true; if (M) irrotaNaytteet(r); irrotaKaari(r); tietueet.delete(o); }
  return muuttuneet;
};

// ---- liikkuvat valot (soihdut kädessä tai maassa) ----
const kentta = (i, taso) => {   // yhden ilmaruudun levitys: ruudut ja niiden etäisyys, lähialue vain
  const avain = i * 16 + taso; let k = kentat.get(avain);
  if (k) return k;
  const ruudut = [i], etaisyys = [0]; M.leimaNro++; M.leima[i] = M.leimaNro;
  for (let n = 0; n < ruudut.length; n++) {
    const d = etaisyys[n] + 1; if (d >= taso) continue;
    naapurit(ruudut[n], j => { if (M.aine[j] !== 1 && M.leima[j] !== M.leimaNro) { M.leima[j] = M.leimaNro; ruudut.push(j); etaisyys.push(d); } });
  }
  kentat.set(avain, k = { ruudut, etaisyys });
  return k;
};
const merkitseLikaiseksi = ruudut => { for (let n = 0; n < ruudut.length; n++) { const i = ruudut[n]; if (!M.lika[i]) { M.lika[i] = 1; likaiset.push(i); } } };
const paivitaValo = v => {
  merkitseLikaiseksi(v.ruudut);
  const ruudut = [], arvot = [], avaimet = [];
  const x0 = Math.floor(v.x), y0 = Math.floor(v.y), z0 = Math.floor(v.z + 0.01), fz = Math.max(0, v.z - z0), taso = Math.ceil(v.taso);
  const kentatNyt = [];
  for (let k = 0; k < 8; k++) {
    const x = x0 + (k & 1), y = y0 + (k >> 1 & 1), z = z0 + (k >> 2);
    if ((k & 1 && v.x === x0) || (k >> 1 & 1 && v.y === y0) || (k >> 2 && fz < 0.01)) continue;
    if (x < 0 || y < 0 || z < 0 || x >= M.W || y >= M.H || z >= M.Z) continue;
    const i = idx(x, y, z); if (M.aine[i] === 1) continue;
    avaimet.push(i * 16 + taso);
    kentatNyt.push([kentta(i, taso), Math.abs(v.x - x) + Math.abs(v.y - y) + (k >> 2 ? 1 - fz : fz)]);
  }
  M.leimaNro++; const yhdiste = M.leimaNro;   // kentta() käyttää samaa leimaa, joten yhdisteen leima otetaan sen jälkeen
  for (const [f, vali] of kentatNyt) for (let n = 0; n < f.ruudut.length; n++) {
    const a = v.taso - vali - f.etaisyys[n]; if (a <= 0) continue;
    const i = f.ruudut[n];
    if (M.leima[i] !== yhdiste) { M.leima[i] = yhdiste; M.kohta[i] = ruudut.length; ruudut.push(i); arvot.push(a); }
    else if (a > arvot[M.kohta[i]]) arvot[M.kohta[i]] = a;
  }
  v.ruudut = ruudut; v.arvot = arvot; v.kentat = avaimet;
  merkitseLikaiseksi(ruudut);
};
// Muuttuneiden ruutujen liikkuva valo = suurin kaikista lähteistä. savytettavat: taulukko, johon kerätään niistä riippuvat kalusteet.
const laskeLikaiset = savytettavat => {
  const lika = M.lika, uusi = M.uusi;
  for (const i of likaiset) uusi[i] = 0;
  for (const v of valot.values()) { const r = v.ruudut, a = v.arvot; for (let n = 0; n < r.length; n++) { const i = r[n]; if (lika[i] && a[n] > uusi[i]) uusi[i] = a[n]; } }
  savytysNro++;
  for (const i of likaiset) {
    lika[i] = 0;
    const vanha = M.dyn[i]; M.dyn[i] = uusi[i];
    if (!savytettavat || Math.round(vanha * 4) === Math.round(uusi[i] * 4)) continue;   // väri lasketaan 1/4 tason tarkkuudella
    const a = ruudussa.get(i); if (a) for (const r of a) if (r.nro !== savytysNro) { r.nro = savytysNro; savytettavat.push(r); }
  }
  tilasto.liikeRuutuja = likaiset.length; likaiset = [];
};
const huuhtele = () => {   // liikkuneiden valojen muutokset kerralla (kerran ruudussa tai kun tasoa kysytään)
  if (!M || !likaiset.length) return;
  const t0 = performance.now(), s = [];
  laskeLikaiset(valotPaalla ? s : null);
  for (const r of s) savytaKaluste(r);
  const kaytossa = new Set(); for (const v of valot.values()) for (const k of v.kentat || []) kaytossa.add(k);
  for (const k of kentat.keys()) if (!kaytossa.has(k)) kentat.delete(k);
  tilasto.liikeMs = performance.now() - t0;
};
const asetaLahde = (tunnus, l) => {
  const avain = String(tunnus), vanha = valot.get(avain);
  if (l === null || l === undefined) { if (!vanha) return false; valot.delete(avain); if (M) merkitseLikaiseksi(vanha.ruudut); return true; }
  const uusi = { x: Number(l.x), y: Number(l.y), z: Number(l.z), taso: Math.max(0, Math.min(15, Number(l.taso))), ruudut: vanha ? vanha.ruudut : [], arvot: vanha ? vanha.arvot : [], kentat: vanha ? vanha.kentat : [] };
  if (![uusi.x, uusi.y, uusi.z, uusi.taso].every(Number.isFinite)) return false;
  if (vanha && vanha.x === uusi.x && vanha.y === uusi.y && vanha.z === uusi.z && vanha.taso === uusi.taso) return true;
  valot.set(avain, uusi); if (M) paivitaValo(uusi);
  return true;
};

const paivitaValot = () => {
  if (!ASETUS.valot) { if (valotPaalla) puraValot(); return; }
  const t = performance.now(); valotPaalla = true;
  let muuttuneet = [];
  if (t - skannattu >= 250) { skannattu = t; muuttuneet = skannaa(); }   // 0,25 s = kuinka nopeasti uusi tai siirretty kaluste huomataan
  const k = Math.round(valoOsuus(naytettava === null ? tikki(vaihe()) : naytettava) * 64) / 64;
  let kaikki = k !== viimeK; viimeK = k;
  if (M && JSON.stringify(katot()) !== kattoAvain) maailmaVanha = true;   // asetus muuttui tai pelin mc5 latautui
  if (maailmaVanha || !M) { if (!rakennaMaailma()) return; maailmaVanha = false; kaikki = true; }
  else for (const r of muuttuneet) { irrotaNaytteet(r); naytteet(r); }
  huuhtele();
  if (kaikki) { const t0 = performance.now(); for (const r of tietueet.values()) savytaKaluste(r); tilasto.savytysMs = performance.now() - t0; }
  else for (const r of muuttuneet) savytaKaluste(r);
  // hahmot joka ruudussa (niitä on vähän): liike, välähdykset ja uudet spritet
  const nahdyt = new Set(), ihmiset = new Set(e.getRoomObjects(huone, 100) || []);
  // Hahmot ja paikalliset oliot (id < 0: pelin mobit, nuolet, soihdut; myös kategoriassa 10) sävytetään elävän sijainnin mukaan.
  // Itse valaisevaa (maassa tai kädessä oleva soihtu, räjähdys) ei tummenneta: piirto merkitsee olion mallin arvolla mc1167_itsevalo.
  for (const o of [...ihmiset, ...(e.getRoomObjects(huone, 10) || []).filter(q => q && q.id < 0 && !kattopalikka(q))]) {
    if (!o || !o.visualization) continue;
    nahdyt.add(o);
    let r = hahmot.get(o); if (!r) hahmot.set(o, r = { o });
    kaari(r);
    const L = o.getLocation(), v = pisteenValo(L.x, L.y, L.z);
    const vari = o.model && o.model.getValue && o.model.getValue('mc1167_itsevalo') ? 0xFFFFFF : valonVari(v.lohko, v.taivas, viimeK);
    if (ihmiset.has(o)) savytaHahmo(r, vari); else { r.vari = vari; varjaa(r); }   // vain hahmon update ajetaan varmasti joka animaatioruudussa
  }
  for (const [o, r] of hahmot) if (!nahdyt.has(o)) { irrotaKaari(r); hahmot.delete(o); }
};
const puraValot = () => {
  valotPaalla = false;
  for (const r of [...tietueet.values(), ...hahmot.values()]) { try { palautaVarit(r); irrotaKaari(r); } catch (x) { kirjaaVirhe('valojen purku', x); } }
  tietueet.clear(); hahmot.clear(); ruudussa.clear(); kentat.clear(); variMuisti.clear(); M = null; maailmaVanha = true; viimeK = -1; skannattu = -1e9;
};

// ---- rajapinta muille skripteille (zombipeli) ----
const valoApi = window.mcValo1167 = {
  // Valotaso ruudussa: lohko = lamput, soihdut, laava; taivas = taivaan valo ilman vuorokaudenaikaa; sisainen = taivaan valo
  // juuri nyt (yöllä 11 pienempi, Wiki "Light": yöllä 15 -> 4). Zombin syntyehto Minecraftissa (Wiki "Light"): lohko 0 ja sisainen <= 7.
  taso(x, y, z) {
    if (!M && !rakennaValmiiksi()) return null;
    huuhtele();
    const cx = Math.round(x), cy = Math.round(y), cz = Math.floor(z + 0.01), k = valoOsuus(tikki(vaihe()));
    let lohko = 0, taivas = 15;
    if (cx >= 0 && cy >= 0 && cz >= 0 && cx < M.W && cy < M.H && cz < M.Z) { const i = idx(cx, cy, cz); taivas = M.taivas[i]; lohko = Math.floor(Math.max(M.lohko[i], M.dyn[i])); }
    else if (cz < 0) taivas = 0;
    return { lohko, taivas, sisainen: Math.max(0, taivas - Math.round(11 * (1 - k))) };
  },
  // Onko ruudussa kiinteä palikka (tai lattiaa sen alla maastossa): zombi tarvitsee ilman ruudun, jonka alla on kiinteä.
  kiintea(x, y, z) {
    if (!M && !rakennaValmiiksi()) return null;
    const cx = Math.round(x), cy = Math.round(y), cz = Math.floor(z + 0.01);
    return cz < 0 || (cx >= 0 && cy >= 0 && cx < M.W && cy < M.H && cz < M.Z && M.aine[idx(cx, cy, cz)] === 1);
  },
  // lahde(tunnus, {x, y, z, taso}) lisää tai siirtää liikkuvan valon; lahde(tunnus, null) poistaa.
  lahde: asetaLahde,
  lahteet: () => [...valot].map(([tunnus, v]) => ({ tunnus, x: v.x, y: v.y, z: v.z, taso: v.taso })),
  tilasto, huuhtele, paivita: () => paivitaValot(),
};
const rakennaValmiiksi = () => { skannaa(); const ok = rakennaMaailma(); if (ok) maailmaVanha = false; return ok; };
globalThis.mcValo1167 = valoApi;   // puhelinsivulla window on skriptikohtainen sovitin

const piirra = () => {
  if (!aktiivinen) return;
  raf = requestAnimationFrame(piirra);
  try {
    const n = Number(e.activeRoomId);
    if (n !== huone) { if (n > 0 || !istunto()) pois(); return; }
    const t0 = performance.now();
    if (!aikaTiedossa()) return;   // väärää aikaa ei näytetä hetkeksikään: taivas ja valot vasta, kun aika tiedetään
    try { asettele(); } catch (x) { kirjaaVirhe('taivas', x); puraKerros(); }
    try { piirraPilvet(); } catch (x) { kirjaaVirhe('pilvet', x); puraPilvet(); ASETUS.pilvet.paalla = false; }
    try { paivitaValot(); } catch (x) { kirjaaVirhe('valot', x); puraValot(); ASETUS.valot = false; }   // virheessä värit ennalleen
    const ms = performance.now() - t0; tilasto.ruutuja++; tilasto.ruutuMsYht += ms; if (ms > tilasto.ruutuMsMax) tilasto.ruutuMsMax = ms;
  } catch (x) { kirjaaVirhe('piirto', x); }
};

function pois() {
  if (!aktiivinen) return;
  aktiivinen = false;
  cancelAnimationFrame(raf); clearInterval(kelloAjastin);
  puraKerros();
  puraValot();
  if (window.mcValo1167 === valoApi) delete window.mcValo1167;
  if (globalThis.mcValo1167 === valoApi) delete globalThis.mcValo1167;
  const sp = sivunPohja();
  if (sp && sivunTausta !== null) sp.style.background = sivunTausta;
  if (window.taivas1167 === api) delete window.taivas1167;
}
const api = window.taivas1167 = { pois, asetus: ASETUS, loki, tila: null, vaihe, aikaTiedossa, tikki, kulma, valoOsuus, taivaanVarit, kuunVaihe,
  // Spriten väri ilman valaistusta. Skripti, joka vaihtaa värin hetkeksi, palauttaa tämän: sävytetyn värin palauttaminen kertautuisi mustaksi.
  pohjavari: s => { const m = spriteMuisti.get(s); return m && s.color === m.oma ? m.kanta : s.color; },
  // Kalustetta ei sävytetä joka ruudussa: värin hetkeksi vaihtanut skripti pyytää sävytyksen uudestaan.
  savyta: o => { const r = tietueet.get(o); if (r && M && valotPaalla) savytaKaluste(r); } };

raf = requestAnimationFrame(piirra);
return pois;
