// Huone 1167 (robon Minecraft-huone): vuorokausi, yö ja zombit, valo, aamu, tavarat, soihdut, kuolema ja tulostaulu.
// kp 22.12.2026 03:32-03:39: "real" zombies, chest gives you a sword, the room changes the time of day by changing the bg color,
//   zombies spawn at night, the game state has to sync with all players. kp 06:01/06:12: sängyt, vuorokausi vaihtuu, Halloween-zombit
//   Minecraftin näköisinä. kp 06:36: "Pelaajat tarvis jonku light sourcen" · henkilökohtaiset soihdut (käteen ja maahan) · VPS palvelimeksi.
// Zombien liike, synkka ja kiinnijäänti: huoneet/zombit-jaettu.js (HUONEET[1167]); tämä tiedosto on sen laajennus (window.zombiLaajennus[1167]).
//   Listataan huoneet.json:ssa ENNEN zombit-jaettu.js:ää.
// Ei chattia, ei komentoja pelaajan nimissä, ei kalustepaketteja. Jaettu tila kulkee vain zombiskriptin datakanavassa (ot-kenttä) ja omalla palvelimella (HTTP).
// Konsolissa: mc1167.force('night' | 'dusk' | 'day' | 'dawn' | null) (vain oma näkymä) · mc1167.phase() · mc1167.tila() · mc1167.log

// ---- PAIKAT: se mitä luokkanimestä ei voi päätellä. Kaikki saa olla tyhjää. Robo täyttää, kun maasto on valmis.
//   miekkaArkku: piilotetun miekka-arkun kalusteen id. Tyhjänä mikä tahansa nest_dragon antaa miekan.
//   turva: [[x0,y0,x1,y1], ...] sisätilat (mökki, sauna), joissa zombi ei kävele eikä pure. Tyhjänä vain valo ja sängyt suojaavat.
//   malmit: kalusteiden id:t, luokkanimet ('bc_stone') tai luokkanimi värillä ('bc_stone*9') per malmi. Tyhjänä malmia ei ole, eikä uuni vaadi hiiltä.
const PAIKAT = Object.assign({
  miekkaArkku: null,
  turva: [],
  malmit: { coal: [], iron: [], gold: [] },
}, window.__mc1167Paikat || {});   // __mc1167Paikat: kokeilu konsolista ja offline-testit

const ASETUS = {
  // Minecraft Wiki "Daylight cycle": koko kierto 20 min = päivä 10, iltahämärä 1,5, yö 7, aamuhämärä 1,5 (sekunteina)
  kierto: [['day', 600], ['dusk', 90], ['night', 420], ['dawn', 90]],
  yoVari: 0x0A0C28,                  // yön taivas (ulkonäköarvo, säädettävä)
  luokat: {                          // luokkanimet huonekopiosta nitro/data/huoneet/1167-kopio.json 22.12.; uunit robon ehdokaskuvasta tmp/mc/uunit.png
    sanky: ['bed_budget_one'], arkku: ['nest_dragon'], uuni: ['vikings_stove', 'keuken_oventje'],
    soihtu: ['hween_c23_walltorch', 'tiki_torch'], laava: ['bc_lavarock'], hamahakki: ['hp_spider'],
    elain: ['easter_c17_chickens', 'hween13_sheep', 'kasja_sghibli_pig'],
  },
  valo: { soihtu: 14, uuni: 13, laava: 15 },   // Minecraftin valotasot (tehtävänanto v4 / Minecraft Wiki "Light")
  vuodeEtaisyys: 3,                  // Minecraft Wiki "Bed": "a player must be within a distance of 3 blocks (Java)"
  viereen: 1,                        // viereltä (kp:n pelit: peliesineitä käytetään viereisestä ruudusta)
  nukkuuMs: 5000,                    // Minecraft Wiki "Bed": "Once all players in a world are asleep, after 5 seconds (100 ticks) the time of day changes to sunrise"
  palaaMs: 20000,                    // Minecraft Wiki "Zombie": health 20 · "Fire": burning deals 1 hp per second
  miekat: {                          // Minecraft Wiki "Wooden Sword" 4 / "Golden Sword" 4 / "Iron Sword" 6 (Java), puu = halloween-miekan 42
    wood: { w: 1094, vahinko: 42, nimi: 'wooden sword' },
    gold: { w: 1095, vahinko: 42, nimi: 'golden sword' },
    iron: { w: 1096, vahinko: 63, nimi: 'iron sword' },
  },
  miekka: { kasi: 1094, kantama: 2.5, cd: 700 },   // zombit-jaettu.js ASETUS.aseet.miekka
  jousi: { w: 1097, vahinko: 20, kantama: 14, cd: 1000 },   // zombit-jaettu.js ASETUS.aseet.jousi (vahinko 20, lento 14, cd 1000)
  lankaaJouseen: 3,                  // tehtävänanto v4 kohta 4 (Minecraftin jousiresepti: 3 lankaa)
  harkkoaMiekkaan: 2,                // Minecraftin miekkaresepti: 2 harkkoa (+ keppi, jota pelissä ei ole)
  sulatusMs: 10000,                  // Minecraft Wiki "Smelting": "The furnace takes 10 seconds (200 in-game ticks) to smelt an item"
  hiiliRiittaa: 8,                   // Minecraft Wiki "Coal": "smelting up to 8 items"
  soihtujaAluksi: 1,                 // tehtävänanto v4 (kp 06:36): yksi soihtu jokaisella valmiina
  soihtujaHiilesta: 4,               // Minecraft Wiki "Torch": 1 coal + 1 stick = 4 torches (kepit pois)
  kasiValiMs: 5000,                  // zombit-jaettu.js KASI_VIRKISTYS_MS
  kasiVanheneeMs: 15000,             // zombit-jaettu.js KASI_VANHENEE_MS
  pollMs: 4000,                      // 424.js POLLI (huonetilan haku)
  tilaUrl: 'https://49-12-45-218.sslip.io/minecraft/1167',   // vps/kupla-minecraft.js; jos ei vastaa, peli toimii clienttien kesken
  kuvaUrl: 'https://nipanii.github.io/huone-efektit/kuvat/1167-zombi.png',
};
const HUONE = 1167;

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};

const log = [];
const merkitse = o => { o.t = new Date().toTimeString().slice(0, 8); log.push(o); if (log.length > 200) log.shift(); };
let suljettu = false;
const ajastimet = [];
const talleta = (k, v) => { try { localStorage.setItem('kupla.1167.' + k, JSON.stringify(v)); } catch (x) {} };
const hae = k => { try { return JSON.parse(localStorage.getItem('kupla.1167.' + k)); } catch (x) { return null; } };

const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const omaId = () => { const s = dv(e, '_sessionDataManager'); return Number((s && (dv(s, '_userId') || s.userId)) || 0); };
const istunto = () => { const sm = dv(e, '_roomSessionManager'); return sm && sm.getSession && sm.getSession(huone); };
const nimet = new Map();   // id -> nimi (tulostaulu näyttää myös lähteneet)
const mallista = (o, k) => (o && o.model ? Number(o.model.getValue(k)) || 0 : 0);
const haeOliot = () => {
  const s = istunto(), ud = s && s.userDataManager, out = [];
  for (const o of e.getRoomObjects(huone, 100) || []) {
    if (!o || o.id < 0) continue;
    const u = ud && ud.getUserDataByIndex && ud.getUserDataByIndex(o.id);
    if (!u) continue;
    const L = o.getLocation(); if (!L) continue;
    const tyyppi = u.type == null ? 1 : Number(u.type);
    out.push({ o, tyyppi, id: Number(u.webID) || 0, nimi: u.name, i: o.id, x: Math.round(L.x), y: Math.round(L.y), z: Number(L.z) || 0 });
  }
  return out;
};
const pelaajat = () => haeOliot().filter(p => p.tyyppi === 1 && p.id).map(p => { nimet.set(p.id, p.nimi); p.idle = mallista(p.o, 'figure_sleep') > 0; return p; });
const lemmikit = () => haeOliot().filter(p => p.tyyppi === 2);
const oma = () => { const id = omaId(); return pelaajat().find(p => p.id === id) || null; };

// ---- ilmoitus (lyhyt, häipyy itse; ei ikkunaa eikä paneelia)
const ilmoitukset = new Set();
const ilmoita = teksti => {
  const d = document.createElement('div'); d.textContent = teksti;
  d.style.cssText = 'position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:99999;pointer-events:none;padding:8px 16px;'
    + 'background:rgba(0,0,0,.75);color:#fff;font:bold 15px sans-serif;border-radius:6px;transition:opacity .4s';
  document.body.appendChild(d); ilmoitukset.add(d);
  ajastimet.push(setTimeout(() => { d.style.opacity = '0'; }, 2600), setTimeout(() => { d.remove(); ilmoitukset.delete(d); }, 3100));
};

// ---- yhteinen kello: palvelimen HTTP Date -otsake (sekunnin tarkkuus, puolikas lisätään). Ilman sitä oma kello.
let ero = 0, kelloOk = false;
const haeKello = async () => {
  if (kelloOk || suljettu || typeof fetch !== 'function') return;
  try {
    const t0 = Date.now(), v = await fetch(location.origin + '/?kello=' + t0, { method: 'HEAD', cache: 'no-store' }), t1 = Date.now();
    const d = Date.parse(v.headers.get('date'));
    if (!Number.isFinite(d)) return;
    ero = d + 500 + (Number(v.headers.get('age')) || 0) * 1000 - (t0 + t1) / 2; kelloOk = true; merkitse({ kello: Math.round(ero) });
  } catch (x) { merkitse({ kelloVirhe: String(x) }); }
};
haeKello(); ajastimet.push(setInterval(haeKello, 30000));
const nyt = () => Date.now() + ero;

// ---- jaettu tila. Yhdistyssäännöt ovat samat kaikilta lähteiltä (kanava, palvelin), ja kaikki päätyvät samaan:
//   s  = aamuhyppyjen summa millisekunteina (suurin voittaa, ei pienene)
//   n  = selvityt yöt (suurin voittaa)
//   k  = [yö, { id: kaadot }] (uudempi yö voittaa, saman yön sisällä suurin per pelaaja)
//   so = { omistaja: [versio, [[x, y], ...]] } maahan isketyt soihdut (omistajan uusin versio voittaa)
const vanha = window.__mc1167 || {};
const jaettu = { s: Number(vanha.s) || 0, n: Math.max(Number(vanha.n) || 0, Number(hae('yot')) || 0), k: vanha.k || [0, {}], so: vanha.so || {} };
const KIERTO_S = ASETUS.kierto.reduce((a, [, s]) => a + s, 0);
const luku = v => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const yhdista = m => {
  if (!m || typeof m !== 'object') return false;
  let muuttui = false;
  if (luku(m.s) && m.s > jaettu.s) { jaettu.s = m.s; muuttui = true; }
  if (luku(m.n) && m.n > jaettu.n) { jaettu.n = Math.floor(m.n); talleta('yot', jaettu.n); muuttui = true; }
  if (Array.isArray(m.k) && luku(m.k[0]) && m.k[1] && typeof m.k[1] === 'object') {
    if (m.k[0] > jaettu.k[0]) { jaettu.k = [m.k[0], {}]; muuttui = true; }
    if (m.k[0] === jaettu.k[0]) for (const [id, n] of Object.entries(m.k[1])) if (luku(n) && n > (jaettu.k[1][id] || 0)) { jaettu.k[1][id] = n; muuttui = true; }
  }
  if (m.so && typeof m.so === 'object') for (const [id, v] of Object.entries(m.so)) {
    if (!/^\d+$/.test(id) || !Array.isArray(v) || !luku(v[0]) || !Array.isArray(v[1]) || !v[1].every(q => Array.isArray(q) && luku(q[0]) && luku(q[1]))) continue;
    if (!jaettu.so[id] || v[0] > jaettu.so[id][0]) { jaettu.so[id] = [v[0], v[1].map(q => [Math.round(q[0]), Math.round(q[1])])]; muuttui = true; if (Number(id) === omaId()) talleta('soihdut.' + id, jaettu.so[id]); }
  }
  return muuttui;
};

// ---- vaihe
let pakotettu = null;
const vaiheAt = t => { for (const [nimi, s] of ASETUS.kierto) { if (t < s) return { nimi, osa: t / s, s: t }; t -= s; } return { nimi: 'day', osa: 0, s: 0 }; };
const kiertoKohta = () => ((nyt() + jaettu.s) / 1000) % KIERTO_S;
const vaihe = () => pakotettu ? { nimi: pakotettu, osa: 0.5, s: Infinity } : vaiheAt(kiertoKohta());   // { nimi, osa: 0..1, s: sekunteja vaiheen alusta }
const yo = () => vaihe().nimi === 'night';
const palaa = () => { const v = vaihe(); return (v.nimi === 'dawn' || v.nimi === 'day') && v.s * 1000 < ASETUS.palaaMs; };
const synkka = () => (window.zombit && window.zombit.synkka ? window.zombit.synkka() : null);
const synk = () => window.zombit && window.zombit._synk;
// Päättäjä = se jonka simulaatio on voimassa (johtaja, tai yksin ilman kanavaa). Juuri liittynyt ei päätä ennen kuin moottori on kuunnellut (valmisMs).
// Katkossa (oma kaiku hiljaa yli moottorin hiljaisuusMs) simulaatio on paikallinen, joten päätös on oma.
const paattaja = () => { const s = synk(), r = synkka(); return !!(s && r) && !s.seuraa() && (r.kanava === 'ei' || !!r.valmis || r.kaikuIkaMs > (Number(window.zombit.asetus.synkka.hiljaisuusMs) || 10000)); };

// ---- kalusteet: kaikki luetaan huoneesta luokkanimellä
const ruudutKalusteelle = o => {
  const L = o.getLocation(), m = o.model;
  const d = Math.round(((o.getDirection && o.getDirection() && o.getDirection().x) || 0) / 45) % 4;
  let sx = (m && m.getValue('furniture_size_x')) || 1, sy = (m && m.getValue('furniture_size_y')) || 1;
  if (d === 2) [sx, sy] = [sy, sx];
  const out = [];
  for (let i = 0; i < sx; i++) for (let j = 0; j < sy; j++) out.push({ x: Math.round(L.x) + i, y: Math.round(L.y) + j });
  return out;
};
const luokka = o => String(o.type || '').split('*')[0];
const osuuLuokkaan = (o, lista) => lista.some(q => (typeof q === 'number' ? o.id === q : String(o.type) === q || luokka(o) === q));
let kalusteMuisti = null;
const kalusteet = () => {
  if (kalusteMuisti && Date.now() - kalusteMuisti.t < 1000) return kalusteMuisti;
  const m = { t: Date.now(), sangyt: [], valot: [] };
  for (const o of e.getRoomObjects(huone, 10) || []) {
    const L = o.getLocation(); if (!L) continue;
    if (osuuLuokkaan(o, ASETUS.luokat.sanky)) m.sangyt.push({ o, ruudut: ruudutKalusteelle(o) });
    for (const [nimi, taso] of Object.entries(ASETUS.valo)) if (osuuLuokkaan(o, ASETUS.luokat[nimi])) m.valot.push({ x: Math.round(L.x), y: Math.round(L.y), z: Number(L.z) || 0, taso });
  }
  return (kalusteMuisti = m);
};
const sangyt = () => kalusteet().sangyt;
const sangyssa = (p, s) => s.ruudut.some(r => r.x === p.x && r.y === p.y);

// ---- valo
//VALO-ALKU (nitro-puolen vertailuskripti lukee tämän lohkon sellaisenaan: tmp/minecraft/valovertailu.js)
// Minecraft: valon taso laskee yhden palikan matkalla yhden. Matka = |dx| + |dy| + |dz| (taksimetri); seinien varjostusta ei lasketa.
const valotaso = (lahteet, x, y, z) => {
  let paras = 0;
  for (const l of lahteet) { const v = l.taso - Math.abs(l.x - x) - Math.abs(l.y - y) - Math.round(Math.abs(l.z - z)); if (v > paras) paras = v; }
  return paras;
};
// Synty vain pimeään: taso <= syntyRaja. 7 = ennen Java 1.18; 0 = nykyinen Java. Vertailu: v4-raportti.md.
const syntyRaja = 7;
const syntyEtaisyys = 24;   // Minecraft Wiki "Mob spawning" (Java): "There must be no players ... within a 24 block radius (spherical) of the spawning block"
//VALO-LOPPU
const korkeus = () => e.getFurnitureStackingHeightMap(huone);
const ruudunZ = (hm, x, y) => Number(hm && hm.getTileHeight(x, y)) || 0;
const soihtujenPaikat = () => {   // maahan isketyt: [{ omistaja, x, y, z }]
  const hm = korkeus(), out = [];
  for (const [id, v] of Object.entries(jaettu.so)) v[1].forEach(([x, y]) => out.push({ omistaja: Number(id), x, y, z: ruudunZ(hm, x, y) }));
  return out;
};
const kadessaSoihtu = new Set();   // muiden id:t, joilla soihtu kädessä (kanavalta)
let soihtuKadessa = false;
const valot = () => {
  const out = kalusteet().valot.slice();
  for (const q of soihtujenPaikat()) out.push({ x: q.x, y: q.y, z: q.z, taso: ASETUS.valo.soihtu });
  for (const p of pelaajat()) if (p.id === omaId() ? soihtuKadessa : kadessaSoihtu.has(p.id)) out.push({ x: p.x, y: p.y, z: p.z, taso: ASETUS.valo.soihtu });
  return out;
};

// ---- turva-alueet ja synty
const alueella = (r, x, y) => x >= r[0] && y >= r[1] && x <= r[2] && y <= r[3];
const alueTurva = (x, y) => PAIKAT.turva.some(r => alueella(r, x, y)) || sangyt().some(s => sangyssa({ x, y }, s));
// Pimeät syntyruudut lasketaan kerran sekunnissa (kuten kalusteet); varatut karsitaan joka kutsulla.
let pimeaMuisti = null;
const pimeat = R => {
  if (pimeaMuisti && pimeaMuisti.R === R && Date.now() - pimeaMuisti.t < 1000) return pimeaMuisti.c;
  const { W, ruudut } = R, hm = korkeus(), L = valot(), P = pelaajat().filter(p => !kuolleet.has(p.id) && !(p.id === omaId() && kuollut)), c = [];
  for (const i of ruudut) {
    const x = i % W, y = (i - x) / W, z = ruudunZ(hm, x, y);
    if (alueTurva(x, y) || valotaso(L, x, y, z) > syntyRaja) continue;
    if (P.some(p => Math.hypot(p.x - x, p.y - y, p.z - z) < syntyEtaisyys)) continue;
    c.push({ i, x, y });
  }
  pimeaMuisti = { t: Date.now(), R, c }; return c;
};
const syntyRuutu = (R, rnd, varattu) => {
  const c = pimeat(R).filter(q => !varattu.has(q.i));
  if (!c.length) return null;
  const q = c[Math.floor(rnd() * c.length)]; return { x: q.x, y: q.y };
};

// ---- tavarat (pelaajakohtaiset, säilyvät selaimessa)
const TYHJA = () => ({ miekka: null, jousi: false, coal: 0, iron_ore: 0, gold_ore: 0, iron: 0, gold: 0, string: 0, raw: 0, cooked: 0, soihdut: ASETUS.soihtujaAluksi, sulatuksia: 0, jono: [] });
let tavarat = null, tavaratId = 0;
const inv = () => {
  const id = omaId();
  if (!tavarat || tavaratId !== id) {
    tavaratId = id; tavarat = Object.assign(TYHJA(), hae('tavarat.' + id) || {});
    const so = hae('soihdut.' + id); if (so) yhdista({ so: { [id]: so } });
  }
  return tavarat;
};
const tallennaInv = () => { talleta('tavarat.' + omaId(), tavarat); rivi(); };
const malmitKaytossa = () => PAIKAT.malmit.coal.length > 0;

// ---- käsi: miekka (1094) näkyy kädessä, ellei soihtu ole kädessä
let kasiLahetetty = 0, kasiKaytetty = false, lyontiAsti = 0, kuollutAsti = 0;
const muKasi = new Map();    // käyttäjä-id -> { v, t }
const omaKasi = () => (inv().miekka && !soihtuKadessa && !kuollut ? ASETUS.miekka.kasi : 0);
const kasiAseta = (i, v) => { try { if (i != null && i >= 0) e.updateRoomObjectUserAction(huone, i, 'figure_carry_object', v | 0); } catch (x) {} };
const kasiLue = i => { try { return mallista(e.getRoomObject(huone, i, 100), 'figure_carry_object'); } catch (x) { return 0; } };
const tyhjennaMiekka = i => { if (kasiLue(i) === ASETUS.miekka.kasi) kasiAseta(i, 0); };
const kerroKasi = () => { const s = synk(); if (s) { s.kasiLaita(omaKasi()); kasiLahetetty = Date.now(); } };
const paivitaKasi = () => {
  const p = oma(); if (p) { if (omaKasi()) { kasiAseta(p.i, ASETUS.miekka.kasi); kasiKaytetty = true; } else tyhjennaMiekka(p.i); }
  kerroKasi(); rivi();
};
const kasiTick = () => {
  const t = Date.now(), ps = pelaajat(), id = omaId();
  if (omaKasi()) { kasiKaytetty = true; const p = ps.find(q => q.id === id); if (p && kasiLue(p.i) !== ASETUS.miekka.kasi) kasiAseta(p.i, ASETUS.miekka.kasi); }
  if (kasiKaytetty && t - kasiLahetetty >= ASETUS.kasiValiMs) kerroKasi();   // myöhemmin liittyvät + kadonneet viestit
  for (const [pid, r] of [...muKasi]) {
    const p = ps.find(q => q.id === pid);
    if (!p) { muKasi.delete(pid); continue; }
    if (t - r.t > ASETUS.kasiVanheneeMs) { muKasi.delete(pid); tyhjennaMiekka(p.i); continue; }
    if (kasiLue(p.i) !== r.v) kasiAseta(p.i, r.v);
  }
};
const kasiSaapui = (pid, v) => {
  v = Number(v); if (v !== 0 && v !== ASETUS.miekka.kasi) return;
  const p = pelaajat().find(q => q.id === pid); if (!p || pid === omaId()) return;
  // katselmus 22.12., K8: tyhjä käsi vain jos viimeksi tiedetty arvo oli miekka (pudottanut lähettää 0:aa 5 s välein; muuten oikea käsiesine katoaisi näkymästä)
  if (v) { muKasi.set(pid, { v, t: Date.now() }); kasiAseta(p.i, v); } else if (muKasi.delete(pid)) tyhjennaMiekka(p.i);
};

// ---- kuolema ja herättäminen
//   Kuollut makaa, kunnes joku klikkaa häntä paistettu liha mukanaan, aamu tulee tai huoneeseen ei jää ketään hereillä olevaa elävää.
let kuollut = !!vanha.kuollut, kuolemaNro = Number(vanha.kuolemaNro) || 0, herata = null;   // herata = [kohde-id, kohteen kuolemanumero]
const kuolleet = new Map();   // id -> kuolemanumero (muiden kanavalta)
const muutHereillaElossa = () => pelaajat().some(p => p.id !== omaId() && !p.idle && !kuolleet.has(p.id));
const asento = (i, a) => { try { e.updateRoomObjectUserPosture(huone, i, a, ''); } catch (x) {} };
const nouse = syy => {
  if (!kuollut) return;
  kuollut = false; const p = oma(); if (p) asento(p.i, 'std');
  merkitse({ nousi: syy }); rivi();
};
const omaKuolema = () => {
  kuollutAsti = Date.now() + 1800;   // 1800 = kuolemaMakuu 1500 + 300 (zombit-jaettu kuole())
  const i = inv(); i.miekka = null; tallennaInv(); soihtuKadessa = false; paivitaKasi();
  if (muutHereillaElossa()) { kuollut = true; kuolemaNro++; ilmoita('You are down. A friend with cooked meat can revive you.'); }
};
const kuolemaTick = () => {
  if (kuollut) {
    const n = vaihe().nimi;
    if (n === 'dawn' || n === 'day') nouse('aamu');
    else if (Date.now() >= kuollutAsti && !muutHereillaElossa()) nouse('ei muita');
    else { const p = oma(); if (p) asento(p.i, 'lay'); }
  }
  const ps = pelaajat();
  for (const id of [...kuolleet.keys()]) { const p = ps.find(q => q.id === id); if (!p) kuolleet.delete(id); else asento(p.i, 'lay'); }
};
// Kuolleena ei kävellä: sama keino kuin moottorin makuussa (sendWalkUpdate-kääre, puretaan siivouksessa). Mitään ei lähetetä pelaajan nimissä.
let kaveltyH = null, kavelyAlku = null, kavelyKaare = null;
{
  const h = e.objectEventHandler;
  if (h && typeof h.sendWalkUpdate === 'function') {
    kaveltyH = h; kavelyAlku = h.sendWalkUpdate;
    kavelyKaare = function (...a) { return kuollut ? undefined : kavelyAlku.apply(this, a); };
    h.sendWalkUpdate = kavelyKaare;
  }
}

// ---- osumat. Vain auktoriteetti (johtaja / yksin) kutsuu: osuma [zn, sn, vahinko, ase, x, y, nro]. Vahinko on aina oma vakio, ei viestin luku.
const aseVahinko = w => w === ASETUS.jousi.w ? ASETUS.jousi.vahinko : (Object.values(ASETUS.miekat).find(m => m.w === w) || ASETUS.miekat.wood).vahinko;
const osumatSaapui = (lahettaja, lista) => {
  const z0 = window.zombit; if (!z0 || !Array.isArray(lista)) return;
  const s = synk(); if (s && s.seuraa()) return;
  if (lahettaja !== omaId() && !pelaajat().some(p => p.id === lahettaja)) return;
  for (const h of lista) {
    if (!Array.isArray(h) || ![h[0], h[1], h[6]].every(Number.isFinite)) continue;
    const z = z0.zombit.find(q => q && q.n === h[0] && q.synty === h[1]);
    if (!z || z.kuoli >= 0) continue;
    // Tuplasuoja zombissa itsessään (katselmus 22.12., K2): häviää zombin mukana ja kaatunut ei kerää lisää. Ei "suurin numero per lähettäjä":
    //   palvelimen hylkäämä osuma lähetetään uudelleen (zombit-jaettu ksVirhe), jolloin pienempi numero saapuu suuremman jälkeen.
    const avain = lahettaja + ':' + h[6], nahdyt = z.osumatNahty || (z.osumatNahty = new Set()); if (nahdyt.has(avain)) continue; nahdyt.add(avain);
    z.hp = (z.hp === undefined ? z0.asetus.zombiHp : z.hp) - aseVahinko(h[3]);
    if (z.hp <= 0) {
      z.hp = 0; z.kuoli = z0.k; z.syo = false; z.syoId = null; z.syoAstiMs = 0; z.kohdeId = null; z.kohde = null; z.px = z.x; z.py = z.y; merkitse({ kaatui: z.n, lyoja: lahettaja });
      if (jaettu.k[0] < jaettu.n) jaettu.k = [jaettu.n, {}];   // uuden yön ensimmäinen kaato nollaa edellisen yön taulun
      jaettu.k[1][lahettaja] = (jaettu.k[1][lahettaja] || 0) + 1;
    }
  }
};

// ---- osuman välähdys: kaikilla sama, koska hp tulee johtajan tilasta
const hpMuisti = new Map(), valahdys = new Map();   // 'n:sn' -> hp / { g, asti }
const savyta = (g, vari) => { try { const o = e.getRoomObject(huone, g, 100);
  for (const q of (o && o.visualization && o.visualization.sprites) || []) { if (q.alpha !== 255 || q.blendMode === 'add') continue; if (q.color !== vari) { q.color = vari; if (q.increaseUpdateCounter) q.increaseUpdateCounter(); } } } catch (x) {} };
const valahda = (avain, g) => { valahdys.set(avain, { g, asti: Date.now() + 250 }); savyta(g, 0xff5050); };
let palamassa = false;
const valahdysTick = () => {
  const z0 = window.zombit; if (!z0 || !z0.kuva) return;
  const nahty = new Set(), pal = !pakotettu && palaa(), kuva = z0.kuva();
  for (const k of kuva) {
    const z = z0.zombit.find(q => q.n === k.n); if (!z || k.muuttunut) continue;
    const avain = z.n + ':' + z.synty, hp = z.hp === undefined ? z0.asetus.zombiHp : z.hp; nahty.add(avain);
    if (hpMuisti.has(avain) && hp < hpMuisti.get(avain) && k.id != null) valahda(avain, k.id);
    hpMuisti.set(avain, hp);
  }
  for (const a of [...hpMuisti.keys()]) if (!nahty.has(a)) hpMuisti.delete(a);
  for (const [a, v] of [...valahdys]) if (Date.now() >= v.asti) { savyta(v.g, 0xffffff); valahdys.delete(a); } else savyta(v.g, 0xff5050);
  // palaminen auringossa: liekin värinen välke, kunnes zombit katoavat (ASETUS.palaaMs)
  if (pal) { const vari = Math.floor(Date.now() / 250) % 2 ? 0xff8c30 : 0xffd060; for (const k of kuva) if (k.id != null) savyta(k.id, vari); palamassa = true; }
  else if (palamassa) { palamassa = false; for (const k of kuva) if (k.id != null) savyta(k.id, 0xffffff); }
};

// ---- zombin kuva. Hahmon oma visualisointi piirtää ensin, sen jälkeen ensimmäinen sprite korvataan kuva-arkin ruudulla (sama syvyysjärjestys).
//   Jos kuva ei lataudu, mitään ei korvata ja zombi näkyy entisellä hahmollaan.
const SARAKE = { seiso: 0, kavele: 1, lyo: 5, kaatuu1: 6, kaatuu2: 7 };   // tmp/mc/zombi/zombi.json: ruutu 128x128, ankkuri (64,96), rivi = suunta
let arkki = null, TekstuuriLuokka = null;
const ruutuMuisti = new Map(), tekstuuriMuisti = new Map();
if (typeof Image === 'function') {
  const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => { if (!suljettu) arkki = im; };
  im.onerror = () => merkitse({ kuvaVirhe: ASETUS.kuvaUrl });
  im.src = ASETUS.kuvaUrl;
}
const uusiKanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const rajat = (rivi0, sarake) => {   // ruudun näkyvä alue (läpinäkyvä tyhjä pois, ettei osumalaatikko ole 128x128)
  const avain = rivi0 + ':' + sarake; let r = ruutuMuisti.get(avain); if (r) return r;
  r = { x: 0, y: 0, w: 128, h: 128 };
  try {
    const c = uusiKanvas(128, 128), g = c.getContext('2d'); g.drawImage(arkki, sarake * 128, rivi0 * 128, 128, 128, 0, 0, 128, 128);
    const d = g.getImageData(0, 0, 128, 128).data; let x0 = 128, y0 = 128, x1 = -1, y1 = -1;
    for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) if (d[(y * 128 + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 >= 0) r = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  } catch (x) {}
  ruutuMuisti.set(avain, r); return r;
};
const tekstuuri = (avain, w, h, piirra) => {
  let t = tekstuuriMuisti.get(avain); if (t) return t;
  const c = uusiKanvas(w, h), g = c.getContext('2d'); g.imageSmoothingEnabled = false; piirra(g);
  t = TekstuuriLuokka.from(c); tekstuuriMuisti.set(avain, t); return t;
};
// nakyy = osuus 0..1: maasta nouseva zombi leikataan alhaalta ja paljastuu ylöspäin (jalat pysyvät maan rajassa).
const zombiRuutu = (suunta, sarake, nakyy, scale) => {
  const r = rajat(suunta, sarake), k = scale / 64, h = Math.max(1, Math.round(r.h * nakyy)), w = Math.max(1, Math.round(r.w * k)), hk = Math.max(1, Math.round(h * k));
  return {
    avain: 'z:' + suunta + ':' + sarake + ':' + h + ':' + scale, w, h: hk,
    piirra: g => g.drawImage(arkki, sarake * 128 + r.x, suunta * 128 + r.y, r.w, h, 0, 0, w, hk),
    ox: Math.round((r.x - 64) * k), oy: Math.round((r.y - 96 + (r.h - h)) * k),
  };
};
const korvaa = (vis, kuva, piilotaMuut) => {
  const s = vis.sprites && vis.sprites[0]; if (!s) return false;
  if (!TekstuuriLuokka) { const t = s.texture && s.texture.constructor; if (!t || typeof t.from !== 'function') return false; TekstuuriLuokka = t; }
  const tex = tekstuuri(kuva.avain, kuva.w, kuva.h, kuva.piirra);
  let muuttui = false;
  if (s.texture !== tex || s.offsetX !== kuva.ox || s.offsetY !== kuva.oy || !s.visible) { s.texture = tex; s.offsetX = kuva.ox; s.offsetY = kuva.oy; s.visible = true; if (s.increaseUpdateCounter) s.increaseUpdateCounter(); muuttui = true; }
  // sprite 1 on hahmon varjo (jää); loput (puhekupla, efektit) piiloon
  if (piilotaMuut) for (let i = 2; i < vis.sprites.length; i++) { const q = vis.sprites[i]; if (q && q.visible) { q.visible = false; if (q.increaseUpdateCounter) q.increaseUpdateCounter(); muuttui = true; } }
  if (muuttui && vis.updateSpriteCounter !== undefined) vis.updateSpriteCounter++;
  return true;
};
const koukutetut = new Map();   // visualisointi -> alkuperäinen update
const koukuta = (g, piirto) => {
  const o = e.getRoomObject(huone, g, 100), vis = o && o.visualization;
  if (!vis || koukutetut.has(vis) || typeof vis.update !== 'function') return;
  const alku = vis.update;
  koukutetut.set(vis, alku);
  vis.update = function (geometry, ...a) { alku.call(this, geometry, ...a); try { piirto(o, this, (geometry && geometry.scale) || 64); } catch (x) { if (!this.__mcVirhe) { this.__mcVirhe = true; merkitse({ piirtoVirhe: String(x) }); } } };
};
const kaatumisAlku = new Map();   // 'n:sn' -> ms
const piirraZombi = n => (o, vis, scale) => {
  if (!arkki) return;
  const z0 = window.zombit, z = z0 && z0.zombit.find(q => q.n === n); if (!z) return;
  const t = Date.now(), avain = z.n + ':' + z.synty, suunta = ((z.suunta | 0) % 8 + 8) % 8;
  let sarake = SARAKE.seiso;
  if (z.kuoli >= 0 && !z.syo) {
    if (!kaatumisAlku.has(avain)) kaatumisAlku.set(avain, t);
    sarake = t - kaatumisAlku.get(avain) < (Number(z0.asetus.ase && z0.asetus.ase.ruumisMs) || 1400) / 2 ? SARAKE.kaatuu1 : SARAKE.kaatuu2;
  } else if (z.syo) sarake = SARAKE.lyo;
  else if (o.model && o.model.getValue('figure_posture') === 'mv') {   // yksi kävelykierros yhtä ruutua kohden
    const askel = Math.max(1, Number(z.piirtoAskelMs || z.askelMs) || 1000);
    sarake = SARAKE.kavele + Math.floor((t - (z.viimeAskelMs || 0)) / (askel / 4)) % 4;
    if (!(sarake >= SARAKE.kavele && sarake < SARAKE.kavele + 4)) sarake = SARAKE.kavele;
  }
  const nakyy = Math.max(0, Math.min(1, (t - (z.syntyMs || 0)) / (Number(z0.asetus.nousuMs) || 1)));
  korvaa(vis, zombiRuutu(suunta, sarake, nakyy, scale), true);
};
const piirretty = (z, g) => { if (!z.muuttunut) koukuta(g, piirraZombi(z.n)); };

// ---- omat kuvat huoneeseen (maahan isketyt soihdut ja kädessä oleva soihtu): paikallisia hahmo-olioita, joiden sprite korvataan. Ei kalustepaketteja.
const omatOliot = new Map();   // avain -> { g, x, y, z }
let seuraavaG = -700001, Vektori = null;
const piirraSoihtu = (ox, oy) => (o, vis, scale) => {
  const k = scale / 64, vaihe0 = Math.floor(Date.now() / 250) % 2;
  korvaa(vis, {
    avain: 's:' + vaihe0 + ':' + scale, w: Math.max(1, Math.round(12 * k)), h: Math.max(1, Math.round(30 * k)), ox: Math.round((ox - 6) * k), oy: Math.round((oy - 30) * k),
    piirra: g => { g.scale(k, k);   // 2x2 px = yksi Minecraft-pikseli
      g.fillStyle = '#6b4a24'; g.fillRect(4, 12, 4, 18); g.fillStyle = '#8a6434'; g.fillRect(4, 12, 2, 18);
      g.fillStyle = '#ff9a1f'; g.fillRect(2, vaihe0 ? 4 : 6, 8, vaihe0 ? 8 : 6); g.fillStyle = '#ffe566'; g.fillRect(4, vaihe0 ? 6 : 8, 4, 4); },
  }, true);
};
const olioTick = () => {
  const halutut = new Map();
  for (const q of soihtujenPaikat()) halutut.set('soihtu:' + q.omistaja + ':' + q.x + ',' + q.y, { x: q.x, y: q.y, z: q.z, ox: 0, oy: 8 });
  for (const p of pelaajat()) {
    if (!(p.id === omaId() ? soihtuKadessa : kadessaSoihtu.has(p.id))) continue;
    const L = p.o.getLocation();
    halutut.set('kasi:' + p.id, { x: L.x, y: L.y, z: Number(L.z) || 0, ox: 14, oy: -18 });   // käden korkeus hahmon kuvassa (ulkonäköarvo)
  }
  if (!Vektori) { const o = (e.getRoomObjects(huone, 10) || [])[0]; if (o && o.getLocation) Vektori = o.getLocation().constructor; }
  for (const [avain, h] of halutut) {
    let q = omatOliot.get(avain);
    try {
      if (!q) {
        if (!Vektori) continue;
        const g = seuraavaG--;
        if (!e.addRoomObjectUser(huone, g, new Vektori(h.x, h.y, h.z), new Vektori(90), 90, 1, 'hd-180-1')) continue;
        q = { g, x: h.x, y: h.y, z: h.z }; omatOliot.set(avain, q); koukuta(g, piirraSoihtu(h.ox, h.oy));
      } else if (q.x !== h.x || q.y !== h.y || q.z !== h.z) { q.x = h.x; q.y = h.y; q.z = h.z; e.updateRoomObjectUserLocation(huone, q.g, new Vektori(h.x, h.y, h.z), null, false, 0, new Vektori(90), 90, true, false, 16); }
    } catch (x) {}
  }
  for (const [avain, q] of [...omatOliot]) if (!halutut.has(avain)) { try { e.removeRoomObjectUser(huone, q.g); } catch (x) {} omatOliot.delete(avain); }
  // Näkyvä valo tulee toisen skriptin (huoneet/1167-taivas.js) rajapinnasta, jos se on ladattu.
  const mv = window.mcValo1167;
  if (mv && typeof mv.lahde === 'function') {
    for (const [avain, h] of halutut) mv.lahde(avain, { x: h.x, y: h.y, z: h.z, taso: ASETUS.valo.soihtu });
    for (const avain of valoLahteet) if (!halutut.has(avain)) mv.lahde(avain, null);
    valoLahteet = new Set(halutut.keys());
  }
};
let valoLahteet = new Set();

// ---- klikkaukset
const kanvas = () => { for (const c of document.querySelectorAll('.roomView-background > canvas')) return c; return document.querySelector('canvas'); };
const kanvasPiste = ev => {
  const cv = kanvas(), rc = e.getRoomInstanceRenderingCanvas(huone, 1); if (!cv || !rc) return null;
  const r = cv.getBoundingClientRect(), k = r.width / (rc.width || r.width);   // zoom alle 1 = CSS-skaala
  return { x: (ev.clientX - r.left) / k, y: (ev.clientY - r.top) / k, rc };
};
const osuukoKalusteeseen = (ev, id, kategoria) => {
  const p = kanvasPiste(ev); if (!p) return false;
  const b = e.getRoomObjectBoundingRectangle(huone, id, kategoria, 1); if (!b || !(b.width > 0)) return false;
  return p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height;
};
const ruutuNaytolla = (ev, ruudut) => {   // mikä annetuista ruuduista on klikkauksen alla (yläpinnan salmiakki); sama muunnos kuin RoomSpriteCanvas
  const p = kanvasPiste(ev), geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(huone, 1), hm = korkeus();
  if (!p || !geo || !Vektori) return null;
  const s = p.rc.scale || 1, koko = (geo.scale || 64) * s;
  for (const q of ruudut) {
    const sp = geo.getScreenPosition(new Vektori(q.x, q.y, ruudunZ(hm, q.x, q.y))); if (!sp) continue;
    const x = sp.x * s + p.rc.width / 2 + p.rc.screenOffsetX, y = sp.y * s + p.rc.height / 2 + p.rc.screenOffsetY;
    if (Math.abs(p.x - x) / (koko / 2) + Math.abs(p.y - y) / (koko / 4) <= 1) return q;
  }
  return null;
};
const siirtaa = () => { try { const h = e.objectEventHandler; return !!(h && h.getSelectedRoomObjectData && h.getSelectedRoomObjectData(huone)); } catch (x) { return false; } };
const peliklikkaus = ev => ev.target && ev.target === kanvas() && !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !ev.metaKey && !e.isDecorating && !siirtaa();
const vierella = (p, ruudut) => ruudut.some(r => Math.max(Math.abs(r.x - p.x), Math.abs(r.y - p.y)) <= ASETUS.viereen);
const arkkuKelpaa = o => PAIKAT.miekkaArkku != null ? o.id === PAIKAT.miekkaArkku : osuuLuokkaan(o, ASETUS.luokat.arkku);

// Mitä tämä klikkaus tekisi? null = ei mitään (klikkaus menee pelille koskematta). { teko, niele } niele = peli ei saa klikkausta (ei kävele päälle).
const kohde = ev => {
  const z0 = window.zombit, p = oma(); if (!p || kuollut) return null;
  const i = inv();
  if (z0 && (i.miekka || i.jousi) && Date.now() >= kuollutAsti) {   // makuun aikana ei voi lyödä
    let paras = null, pm = Infinity, gk = null;
    for (const k of z0.kuva()) {
      if (k.id == null || k.kuoli >= 0 || k.muuttunut) continue;
      const d = Math.hypot(k.x - p.x, k.y - p.y);
      if (d < pm && d <= (i.jousi ? ASETUS.jousi.kantama : ASETUS.miekka.kantama) && osuukoKalusteeseen(ev, k.id, 100)) { pm = d; paras = z0.zombit.find(q => q.n === k.n); gk = k.id; }
    }
    if (paras) return { niele: true, teko: () => iske(paras, gk, pm, p) };
  }
  if (i.cooked > 0) for (const q of pelaajat()) {
    if (q.id === p.id || !kuolleet.has(q.id) || !vierella(p, [q]) || !osuukoKalusteeseen(ev, q.i, 100)) continue;
    return { niele: true, teko: () => { if (herata && herata[0] === q.id && herata[1] === kuolleet.get(q.id)) return; i.cooked--; herata = [q.id, kuolleet.get(q.id)]; tallennaInv(); ilmoita('You revived ' + q.nimi + '.'); } };
  }
  if (i.miekka) {
    for (const q of lemmikit()) if (vierella(p, [q]) && osuukoKalusteeseen(ev, q.i, 100)) return { niele: false, teko: () => saa('raw', 1, 'raw meat') };
  }
  for (const o of e.getRoomObjects(huone, 10) || []) {
    let teko = null;
    if (i.miekka && osuuLuokkaan(o, ASETUS.luokat.elain)) teko = () => saa('raw', 1, 'raw meat');
    else if (i.miekka && osuuLuokkaan(o, ASETUS.luokat.hamahakki)) teko = () => saa('string', 1, 'string');
    else if (osuuLuokkaan(o, PAIKAT.malmit.coal)) teko = () => saa('coal', 1, 'coal');
    else if (osuuLuokkaan(o, PAIKAT.malmit.iron)) teko = () => saa('iron_ore', 1, 'iron ore');
    else if (osuuLuokkaan(o, PAIKAT.malmit.gold)) teko = () => saa('gold_ore', 1, 'gold ore');
    else if (osuuLuokkaan(o, ASETUS.luokat.uuni) && (i.iron_ore || i.gold_ore || i.raw)) teko = () => sulata();
    else if (!i.miekka && arkkuKelpaa(o)) teko = () => { i.miekka = 'wood'; tallennaInv(); paivitaKasi(); ilmoita('You got a sword. Click a zombie to hit it.'); };
    if (teko && vierella(p, ruudutKalusteelle(o)) && osuukoKalusteeseen(ev, o.id, 10)) return { niele: false, teko };
  }
  // oman soihdun poiminta, sitten uuden isku viereiseen ruutuun
  const omat = (jaettu.so[p.id] || [0, []])[1];
  for (const [x, y] of omat) {
    const q = omatOliot.get('soihtu:' + p.id + ':' + x + ',' + y);
    if (q && vierella(p, [{ x, y }]) && (osuukoKalusteeseen(ev, q.g, 100) || ruutuNaytolla(ev, [{ x, y }]))) return { niele: true, teko: () => { asetaSoihdut(omat.filter(a => a[0] !== x || a[1] !== y)); i.soihdut++; tallennaInv(); } };
  }
  if (soihtuKadessa && i.soihdut > 0) {
    const viereiset = [];
    for (let dx = -ASETUS.viereen; dx <= ASETUS.viereen; dx++) for (let dy = -ASETUS.viereen; dy <= ASETUS.viereen; dy++) if (dx || dy) viereiset.push({ x: p.x + dx, y: p.y + dy });
    const hm = korkeus(), r = ruutuNaytolla(ev, viereiset.filter(q => q.x >= 0 && q.y >= 0 && q.x < hm.width && q.y < hm.height));
    if (r && !soihtujenPaikat().some(q => q.x === r.x && q.y === r.y)) return { niele: true, teko: () => { asetaSoihdut(omat.concat([[r.x, r.y]])); i.soihdut--; if (!i.soihdut) soihtuKadessa = false; tallennaInv(); paivitaKasi(); } };
  }
  return null;
};
const asetaSoihdut = lista => { const id = omaId(), v = Math.max(nyt(), ((jaettu.so[id] || [0])[0]) + 1); jaettu.so[id] = [Math.round(v), lista]; talleta('soihdut.' + id, jaettu.so[id]); kalusteMuisti = pimeaMuisti = null; laheta(); olioTick(); };
const saa = (kentta, n, nimi) => { const i = inv(); i[kentta] += n; if (kentta === 'string') tee(); tallennaInv(); ilmoita('+' + n + ' ' + nimi); };
const tee = () => {   // automaattiset reseptit
  const i = inv();
  if (!i.jousi && i.string >= ASETUS.lankaaJouseen) { i.string -= ASETUS.lankaaJouseen; i.jousi = true; ilmoita('You crafted a bow. It reaches zombies from far away.'); }
  if (i.miekka !== 'iron' && i.iron >= ASETUS.harkkoaMiekkaan) { i.iron -= ASETUS.harkkoaMiekkaan; i.miekka = 'iron'; ilmoita('You crafted an iron sword.'); paivitaKasi(); }
  if (!i.miekka && i.gold >= ASETUS.harkkoaMiekkaan) { i.gold -= ASETUS.harkkoaMiekkaan; i.miekka = 'gold'; ilmoita('You crafted a golden sword.'); paivitaKasi(); }
};
const sulata = () => {
  const i = inv(), jono = i.jono;
  let t = Math.max(nyt(), jono.length ? jono[jono.length - 1].valmis : 0), laitettu = 0;
  const lisaa = out => { t += ASETUS.sulatusMs; jono.push({ out, valmis: t }); laitettu++; };
  for (const [sisaan, ulos] of [['iron_ore', 'iron'], ['gold_ore', 'gold']]) while (i[sisaan] > 0) {
    if (malmitKaytossa()) { if (i.sulatuksia < 1) { if (i.coal < 1) break; i.coal--; i.sulatuksia += ASETUS.hiiliRiittaa; } i.sulatuksia--; }
    i[sisaan]--; lisaa(ulos);
  }
  while (i.raw > 0) { i.raw--; lisaa('cooked'); }
  tallennaInv(); ilmoita(laitettu ? 'The furnace is working.' : 'The furnace needs coal.');
};
const uuniTick = () => {
  const i = inv(); if (!i.jono.length || i.jono[0].valmis > nyt()) return;
  while (i.jono.length && i.jono[0].valmis <= nyt()) { const q = i.jono.shift(); i[q.out]++; }
  tee(); tallennaInv();
};

// ---- isku (miekka läheltä, muuten jousi)
const nuolet = new Set();
const nuoli = (gk, p) => {   // näkyy vain ampujalle
  const a = e.getRoomObjectBoundingRectangle(huone, p.i, 100, 1), b = e.getRoomObjectBoundingRectangle(huone, gk, 100, 1), cv = kanvas(), rc = e.getRoomInstanceRenderingCanvas(huone, 1);
  if (!a || !b || !cv || !rc) return;
  const r = cv.getBoundingClientRect(), k = r.width / (rc.width || r.width), piste = q => ({ x: r.left + (q.x + q.width / 2) * k, y: r.top + (q.y + q.height / 2) * k });
  const A = piste(a), B = piste(b), d = document.createElement('div');
  d.style.cssText = 'position:fixed;width:18px;height:2px;background:#ddd;pointer-events:none;z-index:99998;left:' + A.x + 'px;top:' + A.y + 'px;transform:rotate(' + Math.atan2(B.y - A.y, B.x - A.x) + 'rad);transition:left .2s linear,top .2s linear';
  document.body.appendChild(d); nuolet.add(d);
  ajastimet.push(setTimeout(() => { d.style.left = B.x + 'px'; d.style.top = B.y + 'px'; }, 20), setTimeout(() => { d.remove(); nuolet.delete(d); }, 240));
};
const iske = (z, gk, etaisyys, p) => {
  const i = inv(), z0 = window.zombit;
  const miekalla = i.miekka && etaisyys <= ASETUS.miekka.kantama;
  const ase = miekalla ? ASETUS.miekat[i.miekka] : ASETUS.jousi;
  if (Date.now() < lyontiAsti) return;
  lyontiAsti = Date.now() + (miekalla ? ASETUS.miekka.cd : ASETUS.jousi.cd);
  if (!miekalla) nuoli(gk, p);
  valahda(z.n + ':' + z.synty, gk);
  const s = synk(), h = [z.n, z.synty, ase.vahinko, ase.w, p.x, p.y];
  const r = s && z0.synkka ? z0.synkka() : null;   // ei kanavaa tai ei johtajaa (katselmus 22.12., K3): kukaan muu ei käsittelisi osumaa
  if (pakotettu || !r || r.kanava === 'ei' || !r.johtaja) osumatSaapui(omaId(), [h.concat(Date.now())]);
  else s.lahetaOsuma({ zn: h[0], sn: h[1], d: h[2], w: h[3], x: h[4], y: h[5] });
  merkitse({ isku: z.n, ase: ase.w });
};

// Klikkaus (kuten he-1161/huoneet/1161-bazooka.js klikki): painallus menee aina pelille (kameran raahaus), teko tehdään vasta click-tapahtumassa,
//   eikä silloin jos peli tulkitsi painalluksen raahaukseksi (RoomEngine._activeRoomWasDragged). Vain niele-teot estävät pelin oman klikkauksen.
let odottaa = null, kosketus = false, nipistys = false;
const klikki = ev => {
  if (ev.type === 'touchstart') { if (ev.touches && ev.touches.length >= 2) nipistys = true; return; }
  if (ev.type === 'touchend') { if (kosketus && odottaa && odottaa.niele && !nipistys) ev.stopImmediatePropagation(); return; }
  if (ev.type === 'pointercancel') { odottaa = null; kosketus = false; return; }
  const kanvaksella = !!ev.target && ev.target === kanvas();
  if (ev.type === 'pointerdown') {
    if (ev.isPrimary === false) return;
    odottaa = null; kosketus = nipistys = false;
    if (ev.button !== 0 || !peliklikkaus(ev)) return;
    odottaa = kohde(ev); kosketus = !!(ev.pointerType && ev.pointerType !== 'mouse');
    return;
  }
  if (!odottaa) return;
  if (!kanvaksella) { if (ev.type === 'pointerup' || ev.type === 'click') { odottaa = null; kosketus = false; } return; }   // K4: peruuntunut ei niele UI-klikkausta
  if (ev.type === 'pointerup') return;   // pelin raahaus päättyy pointerupiin
  if (e._activeRoomWasDragged) { if (ev.type === 'click') { odottaa = null; kosketus = false; } return; }
  if (odottaa.niele && (kosketus || ev.type === 'click')) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  if (ev.type === 'click') { const q = odottaa; odottaa = null; kosketus = false; q.teko(); }
};
const TAPAHTUMAT = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'pointercancel', 'touchstart', 'touchend'];
for (const t of TAPAHTUMAT) addEventListener(t, klikki, true);
const oikea = ev => {
  if (!peliklikkaus(ev) || kuollut) return;
  const p = oma(); if (!p) return;
  for (const s of sangyt()) {
    if (!osuukoKalusteeseen(ev, s.o.id, 10)) continue;
    if (!s.ruudut.some(r => Math.max(Math.abs(r.x - p.x), Math.abs(r.y - p.y)) <= ASETUS.vuodeEtaisyys)) continue;
    ev.preventDefault(); ev.stopImmediatePropagation();
    const L = s.o.getLocation(), h = e.objectEventHandler;
    try { h.sendWalkUpdate(Math.round(L.x), Math.round(L.y)); merkitse({ sankyyn: [L.x, L.y] }); } catch (x) { merkitse({ kavelyVirhe: String(x) }); }
    return;
  }
};
addEventListener('contextmenu', oikea, true);

// ---- tavararivi (yksi pieni rivi alhaalla; soihtu ja "+4 soihtua" ovat klikattavia)
let riviEl = null, riviAvain = '';
const nappi = (teksti, fn) => {
  const b = document.createElement('span'); b.textContent = teksti;
  b.style.cssText = 'margin:0 6px;' + (fn ? 'cursor:pointer;pointer-events:auto;border-bottom:1px dotted #fff' : '');
  if (fn) b.addEventListener('click', ev => { if (ev && ev.stopPropagation) ev.stopPropagation(); fn(); });
  return b;
};
const soihtuKateen = v => {
  const i = inv(); if (kuollut) return false;
  soihtuKadessa = v === undefined ? !soihtuKadessa && i.soihdut > 0 : !!v && i.soihdut > 0;
  pimeaMuisti = null; paivitaKasi(); laheta(); olioTick(); return soihtuKadessa;
};
const teeSoihtuja = () => { const i = inv(); if (i.coal < 1) return false; i.coal--; i.soihdut += ASETUS.soihtujaHiilesta; tallennaInv(); return true; };
const rivi = () => {
  if (suljettu || !tavarat) return;
  const i = tavarat, osat = [['torch x' + i.soihdut + (soihtuKadessa ? ' (in hand)' : ''), () => soihtuKateen()]];
  if (i.coal > 0) osat.push(['+' + ASETUS.soihtujaHiilesta + ' torches (1 coal)', teeSoihtuja]);
  if (i.miekka) osat.push([ASETUS.miekat[i.miekka].nimi]);
  if (i.jousi) osat.push(['bow']); else if (i.string) osat.push(['string ' + i.string + '/' + ASETUS.lankaaJouseen]);
  for (const [k, n] of [['coal', 'coal'], ['iron_ore', 'iron ore'], ['gold_ore', 'gold ore'], ['iron', 'iron'], ['gold', 'gold'], ['raw', 'raw meat'], ['cooked', 'cooked meat']]) if (i[k]) osat.push([n + ' ' + i[k]]);
  if (i.jono.length) osat.push(['smelting ' + i.jono.length]);
  osat.push(['nights ' + jaettu.n]);
  const avain = osat.map(q => q[0]).join('|'); if (avain === riviAvain && riviEl) return;
  riviAvain = avain;
  if (riviEl) riviEl.remove();
  riviEl = document.createElement('div');
  riviEl.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);z-index:9999;pointer-events:none;white-space:nowrap;padding:3px 6px;background:rgba(0,0,0,.6);color:#fff;font:12px sans-serif;border-radius:6px';
  for (const [t, fn] of osat) riviEl.appendChild(nappi(t, fn));
  document.body.appendChild(riviEl);
};

// ---- tulostaulu: aamulla, häipyy itsestään (sama aika kuin zombit palavat)
let taulu = null, tauluAsti = 0;
const taulunTeksti = () => {
  const kaadot = jaettu.k[0] >= jaettu.n - 1 ? Object.entries(jaettu.k[1]).sort((a, b) => b[1] - a[1]) : [];
  return 'MORNING\nNights survived in a row: ' + jaettu.n + '\n' + (kaadot.length ? kaadot.map(([id, n]) => (nimet.get(Number(id)) || 'player ' + id) + ': ' + n).join('\n') : 'No zombies killed');
};
const tauluTick = () => {
  if (!taulu) return;
  if (Date.now() >= tauluAsti) { taulu.remove(); taulu = null; return; }
  const t = taulunTeksti(); if (taulu.textContent !== t) taulu.textContent = t;
};
const naytaTaulu = () => {
  if (taulu) taulu.remove();
  taulu = document.createElement('div'); tauluAsti = Date.now() + ASETUS.palaaMs;
  taulu.style.cssText = 'position:fixed;left:50%;top:26%;transform:translateX(-50%);z-index:99999;pointer-events:none;white-space:pre;text-align:center;padding:10px 20px;background:rgba(0,0,0,.75);color:#fff;font:bold 14px sans-serif;border-radius:8px';
  taulu.textContent = taulunTeksti(); document.body.appendChild(taulu);
};

// ---- nukkuminen: kaikki sängyt käytössä TAI kaikki hereillä olevat (ei idle, ei kuollut) pelaajat sängyssä -> aamu. Päättäjä päättää.
let nukkuuAlkaen = 0;
const nukkuvat = () => {
  const s = sangyt(), ps = pelaajat().filter(p => !kuolleet.has(p.id) && !(p.id === omaId() && kuollut));
  if (!s.length) return false;
  if (s.every(q => ps.some(p => sangyssa(p, q)))) return true;
  const hereilla = ps.filter(p => !p.idle);
  return hereilla.length > 0 && hereilla.every(p => s.some(q => sangyssa(p, q)));
};
const nukkumisTick = () => {
  if (pakotettu || vaihe().nimi !== 'night' || !paattaja() || !nukkuvat()) { nukkuuAlkaen = 0; return; }
  if (!nukkuuAlkaen) { nukkuuAlkaen = Date.now(); return; }
  if (Date.now() - nukkuuAlkaen < ASETUS.nukkuuMs) return;
  nukkuuAlkaen = 0;
  jaettu.s += Math.round((KIERTO_S - kiertoKohta()) * 1000) + 1;   // seuraavan päivän alkuun
  merkitse({ aamuHyppy: jaettu.s }); laheta();
};

// ---- synkka: ot-kenttä jokaisen zombiviestin mukana, ja oma palvelin
const viestiTila = () => {
  inv();
  const m = { s: jaettu.s, n: jaettu.n, k: jaettu.k, so: jaettu.so };
  if (soihtuKadessa) m.h = 1;
  if (kuollut) m.d = kuolemaNro;
  if (herata) m.rv = herata;
  return m;
};
const tilaSaapui = (pid, m) => {
  if (!m || typeof m !== 'object' || pid === omaId()) return;
  yhdista(m);
  if (m.h) kadessaSoihtu.add(pid); else kadessaSoihtu.delete(pid);
  if (luku(m.d) && m.d > 0) kuolleet.set(pid, m.d);
  else if (kuolleet.delete(pid)) { const p = pelaajat().find(q => q.id === pid); if (p) asento(p.i, 'std'); }
  if (Array.isArray(m.rv) && m.rv[0] === omaId() && m.rv[1] === kuolemaNro) nouse('liha');
};
let palvelinOk = false, lahetettyTila = '';
const palvelinTila = () => ({ id: omaId(), s: jaettu.s, n: jaettu.n, so: jaettu.so[omaId()] ? { [omaId()]: jaettu.so[omaId()] } : {} });
const laheta = () => {   // palvelimelle vain kun oma tila muuttui; kanavalle tila kulkee seuraavan viestin mukana
  if (!ASETUS.tilaUrl || !palvelinOk || suljettu || pakotettu || typeof fetch !== 'function') return;
  const runko = JSON.stringify(palvelinTila()); if (runko === lahetettyTila) return;
  lahetettyTila = runko;
  const uudelleen = () => { lahetettyTila = ''; };   // epäonnistunut (myös 429) lähetetään uudelleen seuraavalla haulla
  Promise.resolve(fetch(ASETUS.tilaUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: runko })).then(v => { if (!v || !v.ok) uudelleen(); }, uudelleen);
};
const haeTila = async () => {
  if (!ASETUS.tilaUrl || suljettu || typeof fetch !== 'function') return;
  try {
    const v = await fetch(ASETUS.tilaUrl, { cache: 'no-store' });
    if (!v.ok) { palvelinOk = false; return; }
    const m = await v.json(); if (suljettu) return;
    palvelinOk = true; yhdista(m);
    if (luku(m.s) && (m.s < jaettu.s || m.n < jaettu.n)) lahetettyTila = '';
    laheta();
  } catch (x) { palvelinOk = false; }
};
haeTila(); ajastimet.push(setInterval(haeTila, ASETUS.pollMs));

// ---- taivas: taustamaalarin väri vain tässä näkymässä. Päivän väri = huoneen oikea arvo (clientin kupla.room.colors), ei kovakoodattu.
const oikeaVari = () => { const s = window.__kuplaPageSingletons && window.__kuplaPageSingletons['kupla.room.colors']; const v = s && s.value && s.value.background; return v == null ? 0x0A0A0A : v; };   // useRoom.ts DEFAULT_ROOM_BACKGROUND_TINT
const tausta = () => { const rc = e.getRoomInstanceRenderingCanvas(huone, 1), c = rc && rc.master && rc.master.children && rc.master.children[0]; return c && c.texture ? c : null; };
const sekoita = (a, b, t) => [16, 8, 0].reduce((v, s) => v | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s), 0);
let varjatty = false;
const taivas = () => {
  const s = tausta(); if (!s) return;
  const v = vaihe(), o = oikeaVari();
  const t = v.nimi === 'night' ? 1 : v.nimi === 'dusk' ? v.osa : v.nimi === 'dawn' ? 1 - v.osa : 0;
  if (t > 0) { const c = sekoita(o, ASETUS.yoVari, t); if (s.tint !== c) s.tint = c; varjatty = true; }
  else if (varjatty) { s.tint = o; varjatty = false; }
};

let edellinenVaihe = vaihe().nimi, edellinenPakotettu = false;
const tikki = () => {
  const n = vaihe().nimi;
  if (n !== edellinenVaihe) {
    // yö selvitty: päättäjä kasvattaa laskuria, muut saavat sen kanavalta
    if (edellinenVaihe === 'night' && !pakotettu && !edellinenPakotettu) { if (paattaja()) { jaettu.n++; talleta('yot', jaettu.n); laheta(); } naytaTaulu(); }
    edellinenVaihe = n; merkitse({ vaihe: n });
    if (n === 'dusk') ilmoita('The sun is setting. Get indoors, into a bed or light a torch.');
    if (n === 'night') ilmoita('Night. Zombies rise in the dark.');
  }
  edellinenPakotettu = !!pakotettu;
  taivas(); kuolemaTick(); kasiTick(); uuniTick(); nukkumisTick(); olioTick(); tauluTick(); rivi();
};
ajastimet.push(setInterval(tikki, 250), setInterval(valahdysTick, 50));

const laajennus = {
  yo, palaa: () => !pakotettu && palaa(), piirretty, syntyRuutu, paikallinen: () => !!pakotettu,
  turvassa: p => alueTurva(p.x, p.y) || (p.id != null && p.id !== omaId() ? kuolleet.has(p.id) : kuollut),
  eiRuutu: (x, y) => alueTurva(x, y),
  luola: () => null,
  ammunta: { osumatSaapui, kasiSaapui, omaKuolema, otViesti: viestiTila, otSaapui: tilaSaapui },
};
(window.zombiLaajennus = window.zombiLaajennus || {})[HUONE] = laajennus;

const api = window.mc1167 = {
  log, phase: () => Object.assign(vaihe(), { clockSynced: kelloOk, offsetMs: Math.round(ero), skippedMs: jaettu.s, forced: !!pakotettu }),
  force: n => { pakotettu = ASETUS.kierto.some(([k]) => k === n) ? n : null; tikki(); return api.phase(); },
  sword: () => !!inv().miekka,
  tila: () => JSON.parse(JSON.stringify({ tavarat: inv(), jaettu, soihtuKadessa, kuollut, kuolleet: [...kuolleet], palvelinOk })),
  torch: soihtuKateen, craftTorches: teeSoihtuja,
};
inv(); tikki(); if (omaKasi()) paivitaKasi();

return () => {
  suljettu = true;
  for (const a of ajastimet) { clearInterval(a); clearTimeout(a); }
  for (const t of TAPAHTUMAT) removeEventListener(t, klikki, true);
  removeEventListener('contextmenu', oikea, true);
  for (const d of ilmoitukset) d.remove();
  for (const d of nuolet) d.remove();
  if (riviEl) riviEl.remove();
  if (taulu) taulu.remove();
  for (const v of valahdys.values()) savyta(v.g, 0xffffff);
  for (const [vis, alku] of koukutetut) vis.update = alku;
  for (const q of omatOliot.values()) { try { e.removeRoomObjectUser(huone, q.g); } catch (x) {} }
  if (window.mcValo1167 && typeof window.mcValo1167.lahde === 'function') for (const a of valoLahteet) window.mcValo1167.lahde(a, null);
  if (kaveltyH && kaveltyH.sendWalkUpdate === kavelyKaare) kaveltyH.sendWalkUpdate = kavelyAlku;
  const uudelleenlataus = Number(e.activeRoomId) === huone;   // skriptin päivitys: tila säilyy; huoneesta lähtö: vain selaimeen talletettu säilyy
  window.__mc1167 = uudelleenlataus ? { s: jaettu.s, n: jaettu.n, k: jaettu.k, so: jaettu.so, kuollut, kuolemaNro } : null;
  if (!uudelleenlataus) { const p = oma(); if (p && inv().miekka) tyhjennaMiekka(p.i); }
  const ps = pelaajat(); for (const pid of muKasi.keys()) { const p = ps.find(q => q.id === pid); if (p) tyhjennaMiekka(p.i); }
  if (varjatty) { const s = tausta(); if (s) s.tint = oikeaVari(); }
  if (window.zombiLaajennus && window.zombiLaajennus[HUONE] === laajennus) delete window.zombiLaajennus[HUONE];
  if (window.mc1167 === api) delete window.mc1167;
};
