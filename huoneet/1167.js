// Huone 1167 (robon Minecraft-huone): päivä ja yö, zombit yöllä, turva mökissä ja sängyissä, miekka arkusta.
// kp 22.12.2026 03:32-03:39: "I was thinking about "real" zombies" · "let's make the chest give you a sword" · "you can kill the zombies with" ·
//   "it would be cool if the room changed the time of the day" · "by changing the bg color" · "and the zombies would spawn at nigh" ·
//   "and everybody needs to go indoors or on the beds" · "or the zombies spawn" · "the "game" state has to sync with all players" ·
//   "right click bed -> auto-walk to the bed if near enough" · "and block right click menu for that click".
// Zombit, niiden synkka ja kiinnijäänti ovat huoneet/zombit-jaettu.js (HUONEET[1167]); tämä tiedosto antaa sille vaiheen, turva-alueet,
//   syntypaikan ja miekan (window.zombiLaajennus[1167]). Listataan huoneet.json:ssa ENNEN zombit-jaettu.js:ää.
// Ei chattia, ei komentoja pelaajan nimissä, ei sävyä palvelimelle: taustaväri muuttuu vain omassa näkymässä.
// Konsolissa: mc1167.force('night' | 'dusk' | 'day' | 'dawn' | null) (vain oma näkymä) · mc1167.phase() · mc1167.log

const ASETUS = {
  // Minecraft Wiki "Daylight cycle": koko kierto 20 min = päivä 10, iltahämärä 1,5, yö 7, aamuhämärä 1,5 (sekunteina)
  kierto: [['day', 600], ['dusk', 90], ['night', 420], ['dawn', 90]],
  yoVari: 0x0A0C28,                  // yön taivas (ulkonäköarvo, säädettävä)
  luolanSuu: [33, 6, 34, 8],         // zombien syntyalue x0,y0,x1,y1 (tehtävänanto: luolan suu 33,6 / 34,8)
  mokki: [34, 20, 38, 22],           // mökin sisäruudut x0,y0,x1,y1 (turva)
  vuodeLuokat: ['bed_budget_one'],   // sängyt luetaan huoneesta luokkanimellä (sprite 2506)
  arkkuLuokka: 'nest_dragon',        // miekka-arkku = tämän luokan kaluste lähinnä luolan suuta (huoneessa on toinenkin samanlainen)
  vuodeEtaisyys: 3,                  // Minecraft Wiki "Bed": "a player must be within a distance of 3 blocks (Java)"
  arkkuEtaisyys: 1,                  // viereltä (kp:n pelit: peliesineitä käytetään viereisestä ruudusta)
  miekka: { kasi: 1094, kantama: 2.5, vahinko: 42, cd: 700 },   // halloween-miekka, zombit-jaettu.js ASETUS.aseet.miekka
  kasiValiMs: 5000,                  // zombit-jaettu.js KASI_VIRKISTYS_MS
  kasiVanheneeMs: 15000,             // zombit-jaettu.js KASI_VANHENEE_MS
};
const HUONE = 1167;

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};

const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const omaId = () => { const s = dv(e, '_sessionDataManager'); return Number((s && (dv(s, '_userId') || s.userId)) || 0); };
const istunto = () => { const sm = dv(e, '_roomSessionManager'); return sm && sm.getSession && sm.getSession(huone); };
const pelaajat = () => {
  const s = istunto(), ud = s && s.userDataManager, out = [];
  for (const o of e.getRoomObjects(huone, 100) || []) {
    if (!o || o.id < 0) continue;
    const u = ud && ud.getUserDataByIndex && ud.getUserDataByIndex(o.id);
    if (!u || (u.type != null && Number(u.type) !== 1)) continue;
    const id = Number(u.webID) || 0, L = o.getLocation(); if (!id || !L) continue;
    out.push({ id, i: o.id, x: Math.round(L.x), y: Math.round(L.y) });
  }
  return out;
};
const oma = () => { const id = omaId(); return pelaajat().find(p => p.id === id) || null; };

const log = [];
const merkitse = o => { o.t = new Date().toTimeString().slice(0, 8); log.push(o); if (log.length > 200) log.shift(); };
let suljettu = false;
const ajastimet = [];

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

// ---- vaihe
let pakotettu = null;
const KIERTO_S = ASETUS.kierto.reduce((a, [, s]) => a + s, 0);
const vaihe = () => {   // { nimi, osa: 0..1 vaiheen sisällä }
  if (pakotettu) return { nimi: pakotettu, osa: 0.5 };
  let t = (nyt() / 1000) % KIERTO_S;
  for (const [nimi, s] of ASETUS.kierto) { if (t < s) return { nimi, osa: t / s }; t -= s; }
  return { nimi: 'day', osa: 0 };
};
const yo = () => vaihe().nimi === 'night';

// ---- kalusteet: sängyt ja arkku luetaan huoneesta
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
let sankyMuisti = null;
const sangyt = () => {
  if (sankyMuisti && Date.now() - sankyMuisti.t < 1000) return sankyMuisti.s;
  const s = (e.getRoomObjects(huone, 10) || []).filter(o => ASETUS.vuodeLuokat.includes(luokka(o))).map(o => ({ o, ruudut: ruudutKalusteelle(o) }));
  sankyMuisti = { t: Date.now(), s }; return s;
};
const alueella = (r, x, y) => x >= r[0] && y >= r[1] && x <= r[2] && y <= r[3];
const turvassa = p => alueella(ASETUS.mokki, p.x, p.y) || sangyt().some(s => s.ruudut.some(r => r.x === p.x && r.y === p.y));
const suunKeski = () => ({ x: (ASETUS.luolanSuu[0] + ASETUS.luolanSuu[2]) / 2, y: (ASETUS.luolanSuu[1] + ASETUS.luolanSuu[3]) / 2 });
const miekkaArkku = () => {
  const k = suunKeski(); let paras = null, pm = Infinity;
  for (const o of e.getRoomObjects(huone, 10) || []) { if (luokka(o) !== ASETUS.arkkuLuokka) continue;
    const L = o.getLocation(), d = Math.hypot(L.x - k.x, L.y - k.y); if (d < pm) { pm = d; paras = o; } }
  return paras;
};
const luola = () => { const k = suunKeski(); return { x: Math.round(k.x), y: Math.round(k.y), lahde: 'luola' }; };
const syntyRuutu = (R, rnd, varattu) => {
  const { W, ruudut } = R, k = suunKeski(), xy = i => ({ x: i % W, y: (i - i % W) / W });
  let c = ruudut.filter(i => { const p = xy(i); return alueella(ASETUS.luolanSuu, p.x, p.y) && !varattu.has(i); });
  if (!c.length) {   // suu tukittu tai täynnä: lähin vapaa kävelyruutu suun keskeltä
    let pm = Infinity;
    for (const i of ruudut) { if (varattu.has(i)) continue; const p = xy(i), d = Math.hypot(p.x - k.x, p.y - k.y); if (d < pm) { pm = d; c = [i]; } }
  }
  return c.length ? xy(c[Math.floor(rnd() * c.length)]) : null;
};

// ---- miekka
const Z = () => window.zombit || null;
const synk = () => Z() && Z()._synk;
let miekka = !!(window.__mc1167 && window.__mc1167.miekka), miekkaKaytetty = miekka, kasiLahetetty = 0, lyontiAsti = 0, kuollutAsti = 0;
const muKasi = new Map();    // käyttäjä-id -> { v, t }
const kasiAseta = (i, v) => { try { if (i != null && i >= 0) e.updateRoomObjectUserAction(huone, i, 'figure_carry_object', v | 0); } catch (x) {} };
const kasiLue = i => { try { const o = e.getRoomObject(huone, i, 100); return o && o.model ? Number(o.model.getValue('figure_carry_object')) || 0 : 0; } catch (x) { return 0; } };
const tyhjennaMiekka = i => { if (kasiLue(i) === ASETUS.miekka.kasi) kasiAseta(i, 0); };
const kerroMiekka = () => { const s = synk(); if (s) { s.kasiLaita(miekka ? ASETUS.miekka.kasi : 0); kasiLahetetty = Date.now(); } };
const asetaMiekka = v => {
  if (miekka === !!v) return;
  miekka = !!v; miekkaKaytetty = true;
  const p = oma(); if (p) kasiAseta(p.i, miekka ? ASETUS.miekka.kasi : 0);
  kerroMiekka(); merkitse({ miekka });
};
const kasiTick = () => {
  const t = Date.now(), ps = pelaajat(), id = omaId();
  if (miekka) { const p = ps.find(q => q.id === id); if (p && kasiLue(p.i) !== ASETUS.miekka.kasi) kasiAseta(p.i, ASETUS.miekka.kasi); }
  if (miekkaKaytetty && t - kasiLahetetty >= ASETUS.kasiValiMs) kerroMiekka();   // myöhemmin liittyvät + kadonneet viestit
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
// Vain auktoriteetti (johtaja / yksin) kutsuu: osuma [zn, sn, vahinko, ase, x, y, nro]. Vahinko on aina oma vakio, ei viestin luku.
const osumatSaapui = (lahettaja, lista) => {
  const z0 = Z(); if (!z0 || !Array.isArray(lista)) return;
  const s = synk(); if (s && s.seuraa()) return;
  if (lahettaja !== omaId() && !pelaajat().some(p => p.id === lahettaja)) return;
  for (const h of lista) {
    if (!Array.isArray(h) || ![h[0], h[1], h[6]].every(Number.isFinite)) continue;
    const z = z0.zombit.find(q => q && q.n === h[0] && q.synty === h[1]);
    if (!z || z.kuoli >= 0) continue;
    // Tuplasuoja zombissa itsessään (katselmus 22.12., K2): häviää zombin mukana ja kaatunut ei kerää lisää. Ei "suurin numero per lähettäjä":
    //   palvelimen hylkäämä osuma lähetetään uudelleen (zombit-jaettu ksVirhe), jolloin pienempi numero saapuu suuremman jälkeen.
    const avain = lahettaja + ':' + h[6], nahdyt = z.osumatNahty || (z.osumatNahty = new Set()); if (nahdyt.has(avain)) continue; nahdyt.add(avain);
    z.hp = (z.hp === undefined ? z0.asetus.zombiHp : z.hp) - ASETUS.miekka.vahinko;
    if (z.hp <= 0) { z.hp = 0; z.kuoli = z0.k; z.syo = false; z.syoId = null; z.syoAstiMs = 0; z.kohdeId = null; z.kohde = null; z.px = z.x; z.py = z.y; merkitse({ kaatui: z.n, lyoja: lahettaja }); }
  }
};

// ---- osuman välähdys: kaikilla sama, koska hp tulee johtajan tilasta
const hpMuisti = new Map(), valahdys = new Map();   // 'n:sn' -> hp / { g, asti }
const savyta = (g, vari) => { try { const o = e.getRoomObject(huone, g, 100);
  for (const q of (o && o.visualization && o.visualization.sprites) || []) { if (q.alpha !== 255 || q.blendMode === 'add') continue; if (q.color !== vari) { q.color = vari; if (q.increaseUpdateCounter) q.increaseUpdateCounter(); } } } catch (x) {} };
const valahda = (avain, g) => { valahdys.set(avain, { g, asti: Date.now() + 250 }); savyta(g, 0xff5050); };
const valahdysTick = () => {
  const z0 = Z(); if (!z0 || !z0.kuva) return;
  const nahty = new Set();
  for (const k of z0.kuva()) {
    const z = z0.zombit.find(q => q.n === k.n); if (!z || k.muuttunut) continue;
    const avain = z.n + ':' + z.synty, hp = z.hp === undefined ? z0.asetus.zombiHp : z.hp; nahty.add(avain);
    if (hpMuisti.has(avain) && hp < hpMuisti.get(avain) && k.id != null) valahda(avain, k.id);
    hpMuisti.set(avain, hp);
  }
  for (const a of [...hpMuisti.keys()]) if (!nahty.has(a)) hpMuisti.delete(a);
  for (const [a, v] of [...valahdys]) if (Date.now() >= v.asti) { savyta(v.g, 0xffffff); valahdys.delete(a); } else savyta(v.g, 0xff5050);
};

// ---- klikkaukset: vasen = arkku / miekan isku, oikea = sänkyyn
const kanvas = () => { for (const c of document.querySelectorAll('.roomView-background > canvas')) return c; return document.querySelector('canvas'); };
const osuukoKalusteeseen = (ev, id, kategoria) => {
  const cv = kanvas(), rc = e.getRoomInstanceRenderingCanvas(huone, 1); if (!cv || !rc) return false;
  const b = e.getRoomObjectBoundingRectangle(huone, id, kategoria, 1); if (!b || !(b.width > 0)) return false;
  const r = cv.getBoundingClientRect(), k = r.width / (rc.width || r.width);   // zoom alle 1 = CSS-skaala
  const x = (ev.clientX - r.left) / k, y = (ev.clientY - r.top) / k;
  return x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height;
};
const peliklikkaus = ev => ev.target && ev.target === kanvas() && !ev.shiftKey && !ev.ctrlKey && !ev.altKey && !e.isDecorating;
let niele = false;   // isku nielee koko painalluksen (pointerdown ... click), ettei peli kävele zombin päälle
const lyo = ev => {
  const z0 = Z(), p = oma(); if (!miekka || !z0 || !p || Date.now() < kuollutAsti) return false;
  let kohde = null, pm = Infinity, gk = null;
  for (const k of z0.kuva()) {
    if (k.id == null || k.kuoli >= 0 || k.muuttunut) continue;
    const d = Math.hypot(k.x - p.x, k.y - p.y);
    if (d <= ASETUS.miekka.kantama && d < pm && osuukoKalusteeseen(ev, k.id, 100)) { pm = d; kohde = z0.zombit.find(q => q.n === k.n); gk = k.id; }
  }
  if (!kohde) return false;
  if (Date.now() < lyontiAsti) return true;
  lyontiAsti = Date.now() + ASETUS.miekka.cd;
  valahda(kohde.n + ':' + kohde.synty, gk);
  const s = synk(), h = [kohde.n, kohde.synty, ASETUS.miekka.vahinko, ASETUS.miekka.kasi, p.x, p.y];
  const r = s && z0.synkka ? z0.synkka() : null;   // ei kanavaa tai ei johtajaa (katselmus 22.12., K3): kukaan muu ei käsittelisi osumaa
  if (pakotettu || !r || r.kanava === 'ei' || !r.johtaja) osumatSaapui(omaId(), [h.concat(Date.now())]);
  else s.lahetaOsuma({ zn: h[0], sn: h[1], d: h[2], w: h[3], x: h[4], y: h[5] });
  merkitse({ isku: kohde.n });
  return true;
};
const otaArkusta = ev => {
  if (miekka) return;
  const a = miekkaArkku(), p = oma(); if (!a || !p || !osuukoKalusteeseen(ev, a.id, 10)) return;
  if (!ruudutKalusteelle(a).some(r => Math.max(Math.abs(r.x - p.x), Math.abs(r.y - p.y)) <= ASETUS.arkkuEtaisyys)) return;
  asetaMiekka(true); ilmoita('You got a sword. Click a zombie to hit it.');
};
const hiiri = ev => {
  if (ev.type === 'pointerdown' || (ev.type === 'mousedown' && !niele)) {
    niele = false;
    if (ev.button !== 0 || !peliklikkaus(ev)) return;
    if (lyo(ev)) niele = true; else { if (ev.type === 'pointerdown') otaArkusta(ev); return; }   // arkun klikkaus menee myös pelille
  }
  if (!niele) return;
  if (ev.target !== kanvas()) { niele = false; return; }   // katselmus 22.12., K4: peruuntunut lyönti ei niele UI-klikkausta
  ev.preventDefault(); ev.stopImmediatePropagation();
  if (ev.type === 'click') niele = false;
};
const TAPAHTUMAT = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
for (const t of TAPAHTUMAT) addEventListener(t, hiiri, true);
const oikea = ev => {
  if (!peliklikkaus(ev)) return;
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

let edellinenVaihe = vaihe().nimi;
const tikki = () => {
  const n = vaihe().nimi;
  if (n !== edellinenVaihe) {
    edellinenVaihe = n; merkitse({ vaihe: n });
    if (n === 'dusk') ilmoita('The sun is setting. Get indoors or into a bed.');
    if (n === 'night') ilmoita('Night. Zombies come if anyone is outside.');
  }
  taivas(); kasiTick();
};
ajastimet.push(setInterval(tikki, 250), setInterval(valahdysTick, 50));

const laajennus = {
  yo, turvassa, luola, syntyRuutu, paikallinen: () => !!pakotettu,
  eiRuutu: (x, y) => turvassa({ x, y }),
  ammunta: { osumatSaapui, kasiSaapui, omaKuolema: () => { kuollutAsti = Date.now() + 1800; asetaMiekka(false); } },   // 1800 = kuolemaMakuu 1500 + 300 (zombit-jaettu kuole())
};
(window.zombiLaajennus = window.zombiLaajennus || {})[HUONE] = laajennus;

const api = window.mc1167 = {
  log, phase: () => Object.assign(vaihe(), { clockSynced: kelloOk, offsetMs: Math.round(ero), forced: !!pakotettu }),
  force: n => { pakotettu = ASETUS.kierto.some(([k]) => k === n) ? n : null; tikki(); return api.phase(); },
  sword: () => miekka,
};
window.__mc1167 = { get miekka() { return miekka; } };
tikki();

return () => {
  suljettu = true;
  for (const a of ajastimet) { clearInterval(a); clearTimeout(a); }
  for (const t of TAPAHTUMAT) removeEventListener(t, hiiri, true);
  removeEventListener('contextmenu', oikea, true);
  for (const d of ilmoitukset) d.remove();
  for (const v of valahdys.values()) savyta(v.g, 0xffffff);
  const uudelleenlataus = Number(e.activeRoomId) === huone;   // skriptin päivitys: miekka säilyy; huoneesta lähtö: pois
  window.__mc1167 = uudelleenlataus ? { miekka } : null;
  if (!uudelleenlataus) { const p = oma(); if (p && miekka) kasiAseta(p.i, 0); }
  const ps = pelaajat(); for (const pid of muKasi.keys()) { const p = ps.find(q => q.id === pid); if (p) tyhjennaMiekka(p.i); }
  if (varjatty) { const s = tausta(); if (s) s.tint = oikeaVari(); }
  if (window.zombiLaajennus && window.zombiLaajennus[HUONE] === laajennus) delete window.zombiLaajennus[HUONE];
  if (window.mc1167 === api) delete window.mc1167;
};
