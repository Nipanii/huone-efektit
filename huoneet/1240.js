// Huone 1240 (pankkipeli): paikallinen nopan tulosselitys ja pelaajalista.
// Vain naytto: ei laheta paketteja eika chat-viesteja, ei muuta pelitilaa.
// Ohje: D:/re-lab/nitro/SKRIPTIT-OHJE.md (2.8.2, 2.8.6, 2.8.7.1, 2.8.7.2 b).
// Selvitys: D:/kupla-lahde/he-noppa/raportti-pankkiauto.md (paketit 3776 / 2376).
// Saannot: D:/re-lab/nitro/data/pelit/SAANNOT.md (rivin 5 sanamuodot 1-6).
// Clientin ulkoasu ja varatut alueet: D:/kupla-lahde/main-live (origin/main)
//   client/DarkUI/src/components/hud/Hud.scss:11-36, 417-429, 992-997, 1639-1668
//   client/DarkUI/src/components/toolbar/ToolbarView.scss:509-515
//   client/DarkUI/src/components/upside/UpsideView.scss:1-7

const HUONE = 1240;
const TUOLI_TYYPPI = 'nft_h26_cardchair';
const NOPPA_TYYPPI = 'edice';
const NOPPA_TYPE_ID = 239;

const HDR_FLOOR_UPDATE = 3776; // IncomingHeader.FURNITURE_FLOOR_UPDATE (ObjectUpdateMessageComposer)
const HDR_STATE = 2376;        // IncomingHeader.FURNITURE_STATE (OneWayDoorStatusMessageComposer)

// Nayttoaika johdettu huoneet/811.js:118 (banneri, oletus ms = 4000, haivytys 0.6s, poisto ms + 700).
const NAYTTO_MS = 4000;
const HAIVYTYS_MS = 600;
const POISTO_LISA_MS = 700;

// Suomenkieliset selitykset 1-6 (kierros 2, tarkistettu SAANNOT.md:5 vasten).
const SELITYKSET = {
  1: 'Saat kolikon pankista',
  2: 'Menetät kolikon pankkiin',
  3: 'Anna kolikko toiselle',
  4: 'Ota kolikko toiselta',
  5: 'Pudota joku pelistä',
  6: 'Putoat pelistä',
};

const DOM_JUURI_ID = 'kupla-pankki-1240';
const DOM_TYYLI_ID = 'kupla-pankki-1240-tyyli';

const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId) || 0);
if (!e || huone !== HUONE) return () => {};

if (window.pankki1240 && typeof window.pankki1240.pois === 'function') {
  try { window.pankki1240.pois(); } catch (err) {}
}

let suljettu = false;
let pyorii = false;
let aktiivinenTulos = null;
let aktiivinenHeittaja = null; // { roomIndex, name } tai null
let heitonHeittaja = null;    // kaapattu heiton alkaessa (tila -1)
let edellinenTila = null;
let edellinenPaikka = null;
let tunnettuNoppaId = null;
let banneriAjastin = 0;
let poistoAjastin = 0;
let tilaAjastin = 0;
let yhteysValmis = false;
let pakettiKuuntelijat = [];
let vayla = null;

const dv = (o, k) => {
  const d = o && Object.getOwnPropertyDescriptor(o, k);
  return d && !d.get ? d.value : undefined;
};

const baseType = (o) => String((o && o.type) || '').split('*')[0];

const getTypeId = (o) => {
  try {
    return Number(o && o.model && o.model.getValue('furniture_type_id')) || 0;
  } catch (err) {
    return 0;
  }
};

const onTuoli = (o) => o && baseType(o) === TUOLI_TYYPPI;

const onNoppa = (o) => o && (baseType(o) === NOPPA_TYYPPI || getTypeId(o) === NOPPA_TYPE_ID);

const ruutuAvain = (x, y) => Math.round(x) + ',' + Math.round(y);

const istunto = () => {
  try {
    const sm = dv(e, '_roomSessionManager');
    return sm && typeof sm.getSession === 'function' ? sm.getSession(HUONE) : null;
  } catch (err) {
    return null;
  }
};

// Yhteysolion etsintaa varten sama malli kuin SKRIPTIT-OHJE.md:2.8.6 ja huoneet/424-lootbox.js:122-133.
const etsiYhteys = () => {
  const nahty = new Set();
  let c = null;
  const skannaa = (o, syvyys) => {
    if (!o || c || syvyys > 4 || typeof o !== 'object' || nahty.has(o)) return;
    nahty.add(o);
    if (Object.getOwnPropertyDescriptor(o, '_cryptoState')) { c = o; return; }
    for (const k of Object.getOwnPropertyNames(o)) {
      const x = dv(o, k);
      if (x && typeof x === 'object') skannaa(x, syvyys + 1);
    }
  };
  skannaa(dv(e, '_roomSessionManager'), 0);
  return c;
};

const lueLattia = () => {
  try { return e.getRoomObjects(HUONE, 10) || []; } catch (err) { return []; }
};

const lueHahmot = () => {
  try { return e.getRoomObjects(HUONE, 100) || []; } catch (err) { return []; }
};

const haeNoppa = () => {
  const lattia = lueLattia();
  if (tunnettuNoppaId != null) {
    const sama = lattia.find((o) => o && o.id === tunnettuNoppaId && onNoppa(o));
    if (sama) return sama;
  }
  const loydetty = lattia.find(onNoppa) || null;
  if (loydetty) tunnettuNoppaId = loydetty.id;
  return loydetty;
};

const haeTuolit = () => {
  const out = [];
  for (const o of lueLattia()) {
    if (!onTuoli(o)) continue;
    const L = o.getLocation && o.getLocation();
    if (!L) continue;
    out.push({ id: o.id, x: Math.round(L.x), y: Math.round(L.y) });
  }
  return out;
};

// Lajittelee tuolit myotapaivaan nayttotasolla (isometrinen projektio: sx = x - y, sy = x + y), alkaen klo 12:sta.
const jarjestaMyotapaivaan = (tuolit) => {
  if (tuolit.length <= 1) return tuolit.slice();
  let cx = 0;
  let cy = 0;
  for (const t of tuolit) { cx += t.x; cy += t.y; }
  cx /= tuolit.length;
  cy /= tuolit.length;
  const csx = cx - cy;
  const csy = cx + cy;
  const kulma = (t) => {
    const sx = (t.x - t.y) - csx;
    const sy = (t.x + t.y) - csy;
    const a = Math.atan2(sy, sx) + Math.PI / 2;
    return a < 0 ? a + Math.PI * 2 : a;
  };
  return tuolit.slice().sort((a, b) => {
    const da = kulma(a);
    const db = kulma(b);
    if (da !== db) return da - db;
    return a.id - b.id;
  });
};

const haeIstuvatPelaajat = () => {
  const tuolit = jarjestaMyotapaivaan(haeTuolit());
  const tuoliKartta = new Map();
  tuolit.forEach((t, idx) => {
    tuoliKartta.set(ruutuAvain(t.x, t.y), { idx, x: t.x, y: t.y, chairId: t.id });
  });

  const s = istunto();
  const ud = s && s.userDataManager;
  const istujat = [];

  for (const o of lueHahmot()) {
    if (!o || o.id < 0) continue;
    const L = o.getLocation && o.getLocation();
    if (!L) continue;
    const avain = ruutuAvain(L.x, L.y);
    const tuoli = tuoliKartta.get(avain);
    if (!tuoli) continue;
    const u = ud && typeof ud.getUserDataByIndex === 'function' ? ud.getUserDataByIndex(o.id) : null;
    if (!u || !u.name) continue;
    // Vain oikeat pelaajat (type 1 tai undefined).
    if (u.type != null && Number(u.type) !== 1) continue;
    // Jos model kertoo asennon, hyvaksytaan istuva (sit); jos model puuttuu, ruudussa olo riittaa.
    let asento = null;
    try { asento = o.model && typeof o.model.getValue === 'function' ? o.model.getValue('figure_posture') : null; } catch (err) {}
    if (asento && asento !== 'sit') continue;
    istujat.push({
      roomIndex: o.id,
      name: String(u.name),
      x: tuoli.x,
      y: tuoli.y,
      chairId: tuoli.chairId,
      jarjestys: tuoli.idx,
    });
  }

  istujat.sort((a, b) => a.jarjestys - b.jarjestys || a.roomIndex - b.roomIndex);
  return { tuolit, istujat };
};

// Kaikki huoneessa olevat hahmot (pelaajat ja botit, istuvat ja seisovat) heittajan vierustarkistusta varten.
const haeKaikkiHahmot = () => {
  const s = istunto();
  const ud = s && s.userDataManager;
  const hahmot = [];
  for (const o of lueHahmot()) {
    if (!o || o.id < 0) continue;
    const L = o.getLocation && o.getLocation();
    if (!L || !Number.isFinite(L.x) || !Number.isFinite(L.y)) continue;
    const u = ud && typeof ud.getUserDataByIndex === 'function' ? ud.getUserDataByIndex(o.id) : null;
    if (!u || !u.name) continue;
    hahmot.push({
      roomIndex: o.id,
      name: String(u.name),
      x: Math.round(L.x),
      y: Math.round(L.y),
    });
  }
  return hahmot;
};

// Heittaja tunnistetaan vain, jos nopan viereisissa ruuduissa (myos kulmat, |dx|<=1 ja |dy|<=1)
// on heiton alkaessa (tila -1) tasan yksi hahmo (istui han tai ei, botit mukaan lukien).
// Muuten palautetaan null.
const etsiVierusHeittaja = (hahmot, noppaSijainti) => {
  if (!noppaSijainti || !hahmot || !hahmot.length) return null;
  let loydetty = null;
  let maara = 0;
  for (const p of hahmot) {
    const dx = Math.abs(p.x - noppaSijainti.x);
    const dy = Math.abs(p.y - noppaSijainti.y);
    if (dx <= 1 && dy <= 1) {
      maara += 1;
      if (maara > 1) return null;
      loydetty = { roomIndex: p.roomIndex, name: p.name };
    }
  }
  return maara === 1 ? loydetty : null;
};

const noppaSijaintiNyt = () => {
  const n = haeNoppa();
  const L = n && n.getLocation && n.getLocation();
  return L ? { x: Math.round(L.x), y: Math.round(L.y) } : null;
};

const noppaTilaNyt = () => {
  const n = haeNoppa();
  if (!n || typeof n.getState !== 'function') return null;
  const s = Number(n.getState(0));
  return Number.isFinite(s) ? s : null;
};

// ---- DOM ja tyylit ----
// Tyylit ja mitat suoraan client/DarkUI/src/components/hud/Hud.scss:11-50, 1639-1644.
const lisaaTyyli = () => {
  const vanha = document.getElementById(DOM_TYYLI_ID);
  if (vanha) vanha.remove();
  const style = document.createElement('style');
  style.id = DOM_TYYLI_ID;
  style.textContent = [
    '#' + DOM_JUURI_ID + ' {',
    '  position: fixed; inset: 0; pointer-events: none; z-index: 60;',
    '  font-family: var(--k-font, Ubuntu, "Segoe UI", sans-serif);',
    '  color: var(--k-text, #f3f3f5);',
    '}',
    '#' + DOM_JUURI_ID + ' .pb-banner {',
    '  position: fixed; left: 50%; top: var(--k-gutter, 16px); transform: translateX(-50%);',
    '  min-width: 240px; max-width: min(440px, calc(100vw - 2 * var(--k-gutter, 16px)));',
    '  padding: 10px 14px; border-radius: var(--k-radius, 10px);',
    '  background: var(--k-glass, rgba(16, 16, 19, .92)); color: var(--k-text, #f3f3f5);',
    '  border: 1px solid var(--k-line, rgba(255, 255, 255, .12));',
    '  box-shadow: var(--k-shadow, 0 2px 0 rgba(0, 0, 0, .5));',
    '  display: flex; align-items: center; gap: 10px;',
    '  opacity: 0; transition: opacity ' + (HAIVYTYS_MS / 1000) + 's ease;',
    '}',
    '#' + DOM_JUURI_ID + ' .pb-banner.is-visible { opacity: 1; }',
    '#' + DOM_JUURI_ID + ' .pb-banner.is-spinning { border-color: var(--k-line-strong, rgba(255, 255, 255, .22)); }',
    '#' + DOM_JUURI_ID + ' .pb-die {',
    '  width: 36px; height: 36px; border-radius: var(--k-radius-sm, 7px); flex: 0 0 36px;',
    '  background: var(--k-plate, rgba(255, 255, 255, .06));',
    '  border: 1px solid var(--k-line-strong, rgba(255, 255, 255, .22));',
    '  color: var(--k-accent, #ffd24a); font-size: 20px; font-weight: 700;',
    '  display: flex; align-items: center; justify-content: center;',
    '}',
    '#' + DOM_JUURI_ID + ' .pb-banner.is-spinning .pb-die { color: var(--k-muted, #c2c2cb); font-size: 16px; }',
    '#' + DOM_JUURI_ID + ' .pb-body { display: flex; flex-direction: column; gap: 2px; min-width: 0; }',
    '#' + DOM_JUURI_ID + ' .pb-title { font-size: 15px; font-weight: 700; line-height: 1.2; color: var(--k-text, #f3f3f5); }',
    '#' + DOM_JUURI_ID + ' .pb-sub { font-size: 12px; font-weight: 500; line-height: 1.25; color: var(--k-muted, #c2c2cb); }',
    '#' + DOM_JUURI_ID + ' .pb-panel {',
    '  position: fixed; top: 96px;',
    '  right: calc(var(--k-side, 290px) + 6px + var(--k-gutter, 16px));',
    '  width: 204px; max-width: calc(100vw - 2 * var(--k-gutter, 16px));',
    '  padding: 10px 12px; border-radius: var(--k-radius, 10px);',
    '  background: var(--k-glass, rgba(16, 16, 19, .92)); color: var(--k-text, #f3f3f5);',
    '  border: 1px solid var(--k-line, rgba(255, 255, 255, .12));',
    '  box-shadow: var(--k-shadow, 0 2px 0 rgba(0, 0, 0, .5));',
    '}',
    '@media (max-height: 800px) {',
    '  #' + DOM_JUURI_ID + ' .pb-panel { right: calc(var(--k-side, 272px) + 6px + var(--k-gutter, 16px)); }',
    '}',
    '#' + DOM_JUURI_ID + ' .pb-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; font-size: 12px; font-weight: 700; line-height: 1.2; color: var(--k-text, #f3f3f5); }',
    '#' + DOM_JUURI_ID + ' .pb-count { font-size: 11px; font-weight: 700; color: var(--k-muted, #c2c2cb); }',
    '#' + DOM_JUURI_ID + ' .pb-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }',
    '#' + DOM_JUURI_ID + ' .pb-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding: 4px 8px; border-radius: var(--k-radius-sm, 7px); font-size: 12px; line-height: 1.25; background: var(--k-plate, rgba(255, 255, 255, .06)); border: 1px solid var(--k-line, rgba(255, 255, 255, .12)); }',
    '#' + DOM_JUURI_ID + ' .pb-row.is-thrower { border-color: rgba(255, 210, 74, .5); background: linear-gradient(rgba(255, 210, 74, .08), rgba(255, 210, 74, .08)), var(--k-plate, rgba(255, 255, 255, .06)); }',
    '#' + DOM_JUURI_ID + ' .pb-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }',
    '#' + DOM_JUURI_ID + ' .pb-badge { flex: 0 0 auto; font-size: 10px; font-weight: 700; color: var(--k-accent, #ffd24a); text-transform: uppercase; letter-spacing: 0.3px; }',
    '#' + DOM_JUURI_ID + ' .pb-note { margin-top: 6px; padding-top: 6px; border-top: 1px solid var(--k-line, rgba(255, 255, 255, .12)); font-size: 12px; font-weight: 500; color: var(--k-muted, #c2c2cb); line-height: 1.25; }',
  ].join('\n');
  document.head.appendChild(style);
  return style;
};

const vanhaJuuri = document.getElementById(DOM_JUURI_ID);
if (vanhaJuuri) vanhaJuuri.remove();
const tyyliEl = lisaaTyyli();

const juuri = document.createElement('div');
juuri.id = DOM_JUURI_ID;

const banneriEl = document.createElement('div');
banneriEl.className = 'pb-banner';
banneriEl.setAttribute('role', 'status');
banneriEl.setAttribute('aria-live', 'polite');

const dieEl = document.createElement('div');
dieEl.className = 'pb-die';
const bodyEl = document.createElement('div');
bodyEl.className = 'pb-body';
const titleEl = document.createElement('div');
titleEl.className = 'pb-title';
const subEl = document.createElement('div');
subEl.className = 'pb-sub';
bodyEl.append(titleEl, subEl);
banneriEl.append(dieEl, bodyEl);

const panelEl = document.createElement('div');
panelEl.className = 'pb-panel';
const headEl = document.createElement('div');
headEl.className = 'pb-head';
const headTitleEl = document.createElement('span');
headTitleEl.textContent = 'Pelaajat (tuolit)';
const countEl = document.createElement('span');
countEl.className = 'pb-count';
headEl.append(headTitleEl, countEl);
const listEl = document.createElement('ul');
listEl.className = 'pb-list';
const noteEl = document.createElement('div');
noteEl.className = 'pb-note';
panelEl.append(headEl, listEl, noteEl);

juuri.append(banneriEl, panelEl);
document.body.appendChild(juuri);

const nollaaBanneriAjastimet = () => {
  if (banneriAjastin) { clearTimeout(banneriAjastin); banneriAjastin = 0; }
  if (poistoAjastin) { clearTimeout(poistoAjastin); poistoAjastin = 0; }
};

const piilotaBanneriHeti = () => {
  nollaaBanneriAjastimet();
  banneriEl.classList.remove('is-visible');
  banneriEl.classList.remove('is-spinning');
  banneriEl.dataset.state = '';
};

const naytaPyorii = (heittaja) => {
  nollaaBanneriAjastimet();
  dieEl.textContent = '...';
  titleEl.textContent = 'Noppa pyörii...';
  if (heittaja && heittaja.name) {
    subEl.textContent = 'Heittäjä: ' + heittaja.name;
    subEl.style.display = '';
  } else {
    subEl.textContent = '';
    subEl.style.display = 'none';
  }
  banneriEl.dataset.state = 'spinning';
  banneriEl.dataset.value = '';
  banneriEl.classList.add('is-spinning');
  banneriEl.classList.add('is-visible');
};

const naytaTulos = (tulos, heittaja) => {
  const selitys = SELITYKSET[tulos];
  if (!selitys) return;
  nollaaBanneriAjastimet();
  aktiivinenTulos = tulos;
  aktiivinenHeittaja = heittaja && heittaja.name ? { roomIndex: heittaja.roomIndex, name: heittaja.name } : null;

  dieEl.textContent = String(tulos);
  titleEl.textContent = 'Noppa ' + tulos + ' - ' + selitys;
  if (aktiivinenHeittaja) {
    subEl.textContent = 'Heittäjä: ' + aktiivinenHeittaja.name;
    subEl.style.display = '';
  } else {
    subEl.textContent = '';
    subEl.style.display = 'none';
  }

  banneriEl.dataset.state = 'result';
  banneriEl.dataset.value = String(tulos);
  banneriEl.classList.remove('is-spinning');
  banneriEl.classList.add('is-visible');

  banneriAjastin = setTimeout(() => {
    banneriAjastin = 0;
    banneriEl.classList.remove('is-visible');
    poistoAjastin = setTimeout(() => {
      poistoAjastin = 0;
      banneriEl.dataset.state = '';
    }, POISTO_LISA_MS);
  }, NAYTTO_MS);
};

const paivitaLista = () => {
  const { tuolit, istujat } = haeIstuvatPelaajat();
  const naytettavaHeittaja = pyorii ? heitonHeittaja : aktiivinenHeittaja;

  // Lista naytetaan vain, kun joku istuu pelituolilla.
  panelEl.style.display = istujat.length > 0 ? '' : 'none';
  countEl.textContent = istujat.length + '/' + tuolit.length;
  listEl.innerHTML = '';

  istujat.forEach((p, idx) => {
    const li = document.createElement('li');
    const onHeittaja = naytettavaHeittaja && naytettavaHeittaja.roomIndex === p.roomIndex;
    li.className = 'pb-row' + (onHeittaja ? ' is-thrower' : '');
    const nameSpan = document.createElement('span');
    nameSpan.className = 'pb-name';
    nameSpan.textContent = (idx + 1) + '. ' + p.name;
    li.appendChild(nameSpan);
    if (onHeittaja) {
      const badge = document.createElement('span');
      badge.className = 'pb-badge';
      badge.textContent = 'heittäjä';
      li.appendChild(badge);
    }
    listEl.appendChild(li);
  });

  if (naytettavaHeittaja && naytettavaHeittaja.name) {
    noteEl.textContent = 'Heittäjä: ' + naytettavaHeittaja.name;
    noteEl.style.display = '';
  } else {
    noteEl.textContent = '';
    noteEl.style.display = 'none';
  }
  return { tuolit, istujat, heittaja: naytettavaHeittaja };
};

// ---- Noppapaketin kasittely ----
const kasitteleNoppaTila = (itemId, tilaArvo, uusiCoords) => {
  if (suljettu) return false;
  const noppa = haeNoppa();
  if (!noppa || Number(itemId) !== Number(noppa.id)) return false;

  const tila = Number(tilaArvo);
  if (!Number.isFinite(tila)) return false;

  const uusiPaikka = uusiCoords && Number.isFinite(uusiCoords.x) && Number.isFinite(uusiCoords.y)
    ? ruutuAvain(uusiCoords.x, uusiCoords.y)
    : null;
  const pelkkaSiirto = !pyorii && uusiPaikka && edellinenPaikka && uusiPaikka !== edellinenPaikka && tila === edellinenTila;

  if (uusiPaikka) edellinenPaikka = uusiPaikka;

  const sijainti = uusiCoords && Number.isFinite(uusiCoords.x) && Number.isFinite(uusiCoords.y)
    ? { x: Math.round(uusiCoords.x), y: Math.round(uusiCoords.y) }
    : noppaSijaintiNyt();

  if (tila === -1) {
    pyorii = true;
    edellinenTila = -1;
    // Heittaja lukitaan heiton alkaessa (-1): vain jos vierusruuduissa on tasan yksi hahmo.
    heitonHeittaja = etsiVierusHeittaja(haeKaikkiHahmot(), sijainti);
    naytaPyorii(heitonHeittaja);
    paivitaLista();
    return true;
  }

  if (tila === 0) {
    pyorii = false;
    edellinenTila = 0;
    heitonHeittaja = null;
    aktiivinenHeittaja = null;
    if (banneriEl.dataset.state === 'spinning') piilotaBanneriHeti();
    paivitaLista();
    return true;
  }

  if (tila >= 1 && tila <= 6) {
    const nayta = pyorii || (!pelkkaSiirto && tila !== edellinenTila);
    // Kaytetaan heiton alkaessa (-1) kaapattua heittajaa; jos -1 ei nahty, heittaja on null.
    const kaapattuHeittaja = pyorii ? heitonHeittaja : null;
    pyorii = false;
    heitonHeittaja = null;
    edellinenTila = tila;
    if (nayta) {
      naytaTulos(tila, kaapattuHeittaja);
      paivitaLista();
      return true;
    }
    paivitaLista();
  }
  return false;
};

const kytkePaketit = () => {
  if (suljettu || yhteysValmis) return yhteysValmis;
  const conn = etsiYhteys();
  if (!conn || !conn._messages || typeof conn._messages.getEvents !== 'function' || typeof conn.addMessageEvent !== 'function') {
    return false;
  }

  const kytkeHeader = (header, lue) => {
    const lista = conn._messages.getEvents(header);
    const base = lista && lista[0];
    if (!base || !base.constructor) return;
    const kuuntelija = new base.constructor((ev) => {
      try {
        const p = ev && typeof ev.getParser === 'function' ? ev.getParser() : null;
        if (p) lue(p);
      } catch (err) {}
    });
    conn.addMessageEvent(kuuntelija);
    pakettiKuuntelijat.push({ conn, kuuntelija });
  };

  // 3776: FURNITURE_FLOOR_UPDATE -> parser.item ({ itemId, state, x, y })
  kytkeHeader(HDR_FLOOR_UPDATE, (p) => {
    const item = p.item;
    if (!item) return;
    kasitteleNoppaTila(item.itemId, item.state, { x: item.x, y: item.y });
  });

  // 2376: FURNITURE_STATE -> parser ({ itemId, state })
  kytkeHeader(HDR_STATE, (p) => {
    kasitteleNoppaTila(p.itemId, p.state, null);
  });

  yhteysValmis = pakettiKuuntelijat.length > 0;
  return yhteysValmis;
};

// Huonetapahtumat: kayttaja nousee/tulee/lahtee, kaluste siirtyy -> listan paivitys heti.
const huoneTapahtuma = () => {
  if (suljettu) return;
  paivitaLista();
};

const kytkeVayla = () => {
  const olio = (lueLattia())[0] || (lueHahmot())[0];
  vayla = (olio && olio.logic && olio.logic.eventDispatcher) || e.events || null;
  if (!vayla || typeof vayla.addEventListener !== 'function') return;
  vayla.addEventListener('REOE_ADDED', huoneTapahtuma);
  vayla.addEventListener('REOE_REMOVED', huoneTapahtuma);
  vayla.addEventListener('RMUDUE_USER_DATA_UPDATED', huoneTapahtuma);
};

// Alustus: vanha nopan tulos talteen hiljaa, ei nayteta huoneeseen tullessa.
const alustaNoppa = () => {
  const pos = noppaSijaintiNyt();
  const tila = noppaTilaNyt();
  edellinenPaikka = pos ? ruutuAvain(pos.x, pos.y) : null;
  edellinenTila = tila;
  pyorii = false;
  heitonHeittaja = null;
  aktiivinenHeittaja = null;
  piilotaBanneriHeti();
};

function pois() {
  if (suljettu) return;
  suljettu = true;
  nollaaBanneriAjastimet();
  if (tilaAjastin) { clearInterval(tilaAjastin); tilaAjastin = 0; }
  for (const { conn, kuuntelija } of pakettiKuuntelijat) {
    try {
      if (conn && typeof conn.removeMessageEvent === 'function') conn.removeMessageEvent(kuuntelija);
    } catch (err) {}
  }
  pakettiKuuntelijat = [];
  if (vayla && typeof vayla.removeEventListener === 'function') {
    vayla.removeEventListener('REOE_ADDED', huoneTapahtuma);
    vayla.removeEventListener('REOE_REMOVED', huoneTapahtuma);
    vayla.removeEventListener('RMUDUE_USER_DATA_UPDATED', huoneTapahtuma);
  }
  vayla = null;
  if (juuri && juuri.parentNode) juuri.parentNode.removeChild(juuri);
  if (tyyliEl && tyyliEl.parentNode) tyyliEl.parentNode.removeChild(tyyliEl);
  if (window.pankki1240 === api) delete window.pankki1240;
}

const api = window.pankki1240 = {
  huone: HUONE,
  nayttoMs: NAYTTO_MS,
  selitykset: SELITYKSET,
  pois,
  paivita: paivitaLista,
  kasitteleNoppaTila,
  tila: () => ({
    huone: HUONE,
    suljettu,
    yhteysValmis,
    pyorii,
    aktiivinenTulos,
    aktiivinenHeittaja,
    edellinenTila,
    edellinenPaikka,
    ...paivitaLista(),
  }),
};

alustaNoppa();
paivitaLista();
kytkePaketit();
kytkeVayla();

// Kevyt varmistuspaivitys (esim. tuoliin istuminen / seisomaan nousu tai myohemmin valmistuva yhteys).
// Taajuus 1000 ms (huoneet/1167-ydin.js:16 kalusteMuistiMs = 1000).
tilaAjastin = setInterval(() => {
  if (suljettu) return;
  if (!yhteysValmis) kytkePaketit();
  paivitaLista();
}, 1000);

return pois;
