// Huone 1167: kokonaan peittyvät palikat pois renderöijän esinekierrokselta (vain oma näkymä).
//   Piilossa = kolme näkyvää sivua (x+1, y+1, z+1) umpikuutioiden peitossa TAI samalla ruutupaikalla edessä umpikuutio (x+k, y+k, z+k).
//   Ohitus: renderer.removeObject(olio) (RoomRenderer.ts): olio jää huoneinstanssiin (getRoomObjects, korkeuskartta, kävely, pelin kartta ja valot
//   ennallaan), mutta canvas ei aja sille renderObject- eikä update-kutsua eikä piirrä sen spritejä. Palautus renderer.addObject(olio).
//   Tarkistus juuri ennen piirtoa (renderer.update-kääre): kun naapuri louhitaan, siirretään, lisätään tai poistetaan, palautus samassa ruudussa.
//   Kaikki näkyviin: koristelutila, valittu tai siirrettävä esine, huoneen kierto, siivous. Konsoli: kevennys1167.paalle(false), kevennys1167.tila().
//   Tausta: I72 hylkäsi peittokarsinnan 424:ssä (läpinäkyvät kuvat, tekstuureja ei voi lukea). Täällä peittäjät ovat tunnettuja 1x1x1 palikoita
//   ja peitto lasketaan ruuduista vain kun jokin muuttuu.

const HUONE = 1167;
const UMPI = /^(bc_(?!block_water|block_glass)|woodblock_color)/;   // peittävät (vesi ja lasi läpinäkyviä)
const PALIKKA = /^(bc_|woodblock_color)/;                          // voivat jäädä piiloon
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (window.kevennys1167) window.kevennys1167.pois();

let suljettu = false, paalla = true, raf = 0;
const piilossa = new Map();   // olio -> id
const nahty = { olio: [], laskuri: [], malli: [], vis: [], n: -1, piilotetut: null, elaimet: null, esto: null, suunta: null };
const tilasto = { laskentoja: 0, laskentaMs: 0, piilossa: 0 };
let suunta0 = null;

const renderoija = () => { const i = e.getRoomInstance && e.getRoomInstance(HUONE); const r = i && i.renderer; return r && r.removeObject && r.addObject && r.objects ? r : null; };
const estetty = () => {
  if (!paalla || e.isDecorating) return true;
  const h = e.objectEventHandler; if (h && h.getSelectedRoomObjectData && h.getSelectedRoomObjectData(HUONE)) return true;
  const g = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1), d = g && g.direction;
  if (d) { if (suunta0 === null) suunta0 = d.x; else if (d.x !== suunta0) return true; }   // huonetta kierretään: peitto ei päde
  return false;
};
const kokonainen = v => Math.abs(v - Math.round(v)) < 0.001;
// ruutu, jos olio on paikallaan kokonaisruudussa oleva 1x1x1 kappale, muuten null
const ruutu = o => {
  if (!o || o.id < 0) return null;
  const L = o.getLocation(), m = o.model; if (!L || !m || !kokonainen(L.x) || !kokonainen(L.y) || !kokonainen(L.z)) return null;
  for (const k of ['furniture_size_x', 'furniture_size_y', 'furniture_size_z']) if ((Number(m.getValue(k)) || 1) > 1) return null;
  return { x: Math.round(L.x), y: Math.round(L.y), z: Math.round(L.z) };
};
// peittäjällä pitää olla täysin peittävä kuva juuri nyt (ei läpinäkyväksi tai näkymättömäksi asetettu)
const nakyy = o => { const s = o.visualization && o.visualization.sprites; return !!s && s.some(q => q && q.visible && q.texture && q.alpha === 255 && q.blendMode !== 'add'); };

// Oliot, joiden kuuluu olla piilossa. Numeroavaimet: muutoksen ruutuun ei saa tulla nykäystä (lasketaan aina kun jokin kaluste muuttuu).
const lajit = new Map();   // tyyppinimi -> 0 muu, 1 läpinäkyvä palikka, 2 umpipalikka
const laji = tyyppi => { let l = lajit.get(tyyppi); if (l === undefined) { const n = String(tyyppi || '').split('*')[0]; lajit.set(tyyppi, l = !PALIKKA.test(n) ? 0 : UMPI.test(n) ? 2 : 1); } return l; };
const avain = (x, y, z) => ((x + 1) * 1024 + (y + 1)) * 1024 + (z + 1);
const linja = r => (r.x - r.z + 1024) * 4096 + (r.y - r.z + 1024);   // saman ruutupaikan palikat (x+k, y+k, z+k)
const laske = (lista, louhitut) => {
  const umpi = new Set(), edessa = new Map(), ruudut = [];
  for (const o of lista) {
    const l = o ? laji(o.type) : 0; if (!l) continue;
    const r = ruutu(o); if (!r) continue;
    ruudut.push(o, r);
    if (l === 2 && !louhitut.has(o.id) && !katoissa(o) && nakyy(o)) { umpi.add(avain(r.x, r.y, r.z)); const d = linja(r); if (!(edessa.get(d) >= r.z)) edessa.set(d, r.z); }
  }
  const ulos = new Map();
  for (let i = 0; i < ruudut.length; i += 2) {
    const o = ruudut[i], r = ruudut[i + 1];
    if (edessa.get(linja(r)) > r.z || (umpi.has(avain(r.x + 1, r.y, r.z)) && umpi.has(avain(r.x, r.y + 1, r.z)) && umpi.has(avain(r.x, r.y, r.z + 1)))) ulos.set(o, o.id);
  }
  return ulos;
};
const katoissa = o => !!(window.katot1167 && window.katot1167.piilossa(o));   // 1167-katot.js piilottaa (katto ja seinät sisällä oltaessa)
const nayta = (R, o, id) => { piilossa.delete(o); if (e.getRoomObject(HUONE, id, 10) === o && !katoissa(o)) R.addObject(o); };   // poistettua oliota ei palauteta
const palauta = () => { const R = renderoija(); if (R) for (const [o, id] of [...piilossa]) nayta(R, o, id); piilossa.clear(); nahty.n = -1; tilasto.piilossa = 0; };

const tarkista = () => {
  if (suljettu) return;
  const R = renderoija(); if (!R) return;
  if (estetty()) { if (piilossa.size) palauta(); nahty.n = -1; return; }
  const lista = e.getRoomObjects(HUONE, 10) || [], t = (window.mc5 && window.mc5.tila && window.mc5.tila()) || {};
  const katot = window.katot1167 ? window.katot1167.versio() : 0;
  let muuttui = katot !== nahty.katot || lista.length !== nahty.n || t.piilotetut !== nahty.piilotetut || t.piilotetutElaimet !== nahty.elaimet;
  for (let i = 0; !muuttui && i < lista.length; i++) {
    const o = lista[i];
    muuttui = nahty.olio[i] !== o || nahty.laskuri[i] !== o.updateCounter || nahty.malli[i] !== (o.model && o.model.updateCounter) || nahty.vis[i] !== o.visualization;
  }
  if (!muuttui) {   // renderöijä rakennettu uudestaan: kaikki on taas listalla
    const eka = piilossa.keys().next().value;
    if (eka && R.objects.has(eka.instanceId)) for (const o of piilossa.keys()) R.removeObject(o);
    return;
  }
  const t0 = performance.now();
  nahty.n = lista.length; nahty.katot = katot; nahty.piilotetut = t.piilotetut; nahty.elaimet = t.piilotetutElaimet;
  nahty.olio.length = nahty.laskuri.length = nahty.malli.length = nahty.vis.length = lista.length;
  for (let i = 0; i < lista.length; i++) { const o = lista[i]; nahty.olio[i] = o; nahty.laskuri[i] = o.updateCounter; nahty.malli[i] = o.model && o.model.updateCounter; nahty.vis[i] = o.visualization; }
  const halutut = laske(lista, new Set([...(t.piilotetut || []), ...(t.piilotetutElaimet || [])]));
  for (const [o, id] of [...piilossa]) if (!halutut.has(o)) nayta(R, o, id);
  for (const [o, id] of halutut) { if (R.objects.has(o.instanceId)) R.removeObject(o); piilossa.set(o, id); }
  tilasto.laskentoja++; tilasto.laskentaMs = performance.now() - t0; tilasto.piilossa = piilossa.size;
};

// renderer.update ajetaan logiikkapäivitysten jälkeen juuri ennen piirtoa (RoomInstance.update)
let kaaritty = null, alkup = null, oliOma = false, koukku = null;
const irrota = () => { if (kaaritty && kaaritty.update === koukku) { if (oliOma) kaaritty.update = alkup; else delete kaaritty.update; } kaaritty = null; };
const kaari = () => {
  const R = renderoija(); if (!R || R === kaaritty) return;
  irrota(); piilossa.clear(); nahty.n = -1;
  const a = R.update; kaaritty = R; alkup = a; oliOma = Object.prototype.hasOwnProperty.call(R, 'update');
  koukku = function (...args) { try { tarkista(); } catch (x) { console.error('kevennys1167', x); paalla = false; palauta(); } return a.apply(this, args); };
  R.update = koukku;
};
const ruudunvaihto = () => { if (suljettu) return; raf = requestAnimationFrame(ruudunvaihto); kaari(); };

const pois = () => {
  if (suljettu) return;
  palauta(); suljettu = true; irrota();
  cancelAnimationFrame(raf);
  if (window.kevennys1167 === api) delete window.kevennys1167;
};
const api = window.kevennys1167 = {
  pois,
  paalle: v => { paalla = !!v; if (!paalla) palauta(); return paalla; },
  tila: () => Object.assign({ paalla, piilossaNyt: piilossa.size }, tilasto),
};
ruudunvaihto();
return pois;
