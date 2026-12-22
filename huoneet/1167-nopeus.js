// Huone 1167: hotellin renderöijä ei tee samaa työtä uudestaan kalusteille, joissa mikään ei ole muuttunut (vain oma näkymä).
//   Lähde: Nitro_Render_V3 packages/room/src/renderer/RoomSpriteCanvas.ts renderFrame + renderObject (kupla-cc main-live).
//   renderObject käy joka kaluste joka ruudussa aina kun animaatioruutu vaihtuu (alle 24 fps:llä joka ruudussa) tai kamera liikkuu
//   (update = true, koska _display siirtyy). Sen oma varhainen paluu tulee vasta visualisoinnin update-, FX- ja mallikyselyjen jälkeen,
//   ja kameran liikkuessa se rakentaa jokaisen kalusteen spritet uudestaan, vaikka tulos on sama: näkyvyystarkistus on silloin pois
//   päältä ja spriten paikka tallennetaan ilman kameran siirtymää.
// Tämä kääre tekee saman päätöksen halvemmin: olio, malli, visualisointi ja geometria ennallaan -> visualisoinnin update ajetaan vain,
//   jos se voi animoida (tai lookThrough on kesken), ja spritet rakennetaan uudestaan vain, jos spritelaskuri muuttui. Muuten alkuperäinen.
// Ei paketteja, chattia eikä muutoksia huoneeseen. Purku palauttaa alkuperäiset funktiot. Jos clientin rakenne on toinen, ei asennu.
// Konsolissa: nopeus1167.paalle(false) · nopeus1167.tila()

const HUONE = 1167;
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (window.nopeus1167) window.nopeus1167.pois();   // uudelleenlataus korvaa vanhan

let suljettu = false, paalla = true, raf = 0, kaaritty = null;
const tilasto = { ohitettu: 0, rakennettu: 0, syy: null };

// Clientin kentät ja funktiot, joihin kääre nojaa: yksikin puuttuu -> ei asenneta.
const KENTAT = ['_display', '_width', '_height', '_renderedWidth', '_renderedHeight', '_scale', '_noSpriteVisibilityChecking', '_canvasUpdated', '_renderedObjectCache', '_geometry', '_objectCache', '_skipObjectUpdate', '_runningSlow'];
const sopii = c => !!c && typeof c.renderFrame === 'function' && typeof c.renderObject === 'function' && typeof c.getCacheItem === 'function' && KENTAT.every(k => k in c);

// Visualisointi, jonka update ei voi muuttaa mitään ilman laskurimuutosta: FurnitureVisualization itse (updateAnimation palauttaa aina 0).
const paikallaanLuokka = new Map();
const eiAnimoi = vis => {
  const p = Object.getPrototypeOf(vis); let v = paikallaanLuokka.get(p);
  if (v === undefined) {
    const oma = k => Object.prototype.hasOwnProperty.call(p, k) && String(p[k]);
    paikallaanLuokka.set(p, v = !!oma('update') && /^updateAnimation\s*\([\w$]*\)\s*\{\s*return 0;?\s*\}$/.test(oma('updateAnimation') || ''));
  }
  return v;
};
// Vain huonekalut, joilla ei ole ajassa eläviä lisäkerroksia (muuttujat, wired-ulkoasu, smaragditehoste) eikä asiakkaan omaa merkintää.
const huonekalu = vis => '_animationNumber' in vis && !vis._variableFx && !vis._wiredVisual && !vis._emeraldFx && !(vis._stackCompanions && vis._stackCompanions.size);

// Spriten jokainen piirtoon vaikuttava asetin kasvattaa sen updateCounteria (RoomObjectSprite.ts), myös ilman visualisoinnin laskuria.
const spriteSumma = vis => { let n = 0; const s = vis.sprites; if (s) for (let i = 0; i < s.length; i++) if (s[i]) n += s[i].updateCounter; return n; };

const asenna = c => {
  let muisti = new WeakMap();   // olio -> tietue viimeisimmästä normaalista renderObject-kutsusta
  let vainSiirto = false;         // tämän ruudun update = true johtuu vain kameran siirtymästä (näkyvyystarkistus pois)
  const omaFrame = Object.prototype.hasOwnProperty.call(c, 'renderFrame'), omaObject = Object.prototype.hasOwnProperty.call(c, 'renderObject');
  const frame = c.renderFrame, object = c.renderObject;
  const uusiFrame = function (time, update) {
    vainSiirto = !update && !!this._noSpriteVisibilityChecking && this._width === this._renderedWidth && this._height === this._renderedHeight && !!this._display && this._display.scale.x === this._scale;
    try { return frame.call(this, time, update); } finally { vainSiirto = false; }
  };
  const uusiObject = function (o, identifier, time, update, updateVisuals, count) {
    if (!paalla || !o) return object.call(this, o, identifier, time, update, updateVisuals, count);
    let t = muisti.get(o);
    const vis = o.visualization, m = o.model, g = this._geometry;
    if (t && vis === t.vis && vis.instanceId === t.visId && vis.updateSpriteCounter === t.visLaskuri && o.updateCounter === t.olio
      && m === t.malli && m.updateCounter === t.malliLaskuri && g.updateId === t.geometria && t.cache.location && t.cache.sprites
      // kameran siirtoruutu: client laskee syvyyteen myös järjestysnumeron (z + 3.7e-11 * count), joten sen pitää olla sama kuin rakennettaessa
      && (!update || (vainSiirto && t.kaikki && count === t.jarjestys && spriteSumma(vis) === t.summa)) && huonekalu(vis)) {
      t.cache.objectId = o.instanceId;
      if (t.cache.location.updateLocation(o, g) && !t.cache.location.locationChanged) {
        if (updateVisuals && (vis._needsLookThroughUpdate || !eiAnimoi(vis))) {
          vis.update(g, time, (!t.cache.sprites.isEmpty || update), (this._skipObjectUpdate && this._runningSlow));
          // animaatioruutu vaihtui: clientin oma rakennus, mutta update-kutsua ei toisteta (updateVisuals = false)
          if (vis.updateSpriteCounter !== t.visLaskuri) return aja(this, o, identifier, time, update, false, count);
        }
        tilasto.ohitettu++;
        this._renderedObjectCache = t.cache;
        return t.cache.sprites.spriteCount;
      }
    }
    return aja(this, o, identifier, time, update, updateVisuals, count);
  };
  // alkuperäinen kutsu ja tietue siitä
  const aja = (c2, o, identifier, time, update, updateVisuals, count) => {
    const ennen = c2._canvasUpdated; c2._canvasUpdated = false;
    let n, rakensi = false;
    try { n = object.call(c2, o, identifier, time, update, updateVisuals, count); rakensi = c2._canvasUpdated; }
    finally { c2._canvasUpdated = ennen || c2._canvasUpdated; }
    if (rakensi) tilasto.rakennettu++;
    const cache = c2._renderedObjectCache, vis = o.visualization, m = o.model;
    if (!cache || !vis || !m || !huonekalu(vis)) { muisti.delete(o); return n; }   // cache = null: clientin oma sääntö (esim. FURNITURE_CLIENT_ONLY)
    const vanha = muisti.get(o);
    muisti.set(o, {
      vis, visId: vis.instanceId, visLaskuri: vis.updateSpriteCounter, olio: o.updateCounter, malli: m, malliLaskuri: m.updateCounter,
      geometria: c2._geometry.updateId, cache,
      jarjestys: rakensi ? count : (vanha && vanha.cache === cache ? vanha.jarjestys : -1),
      summa: rakensi ? spriteSumma(vis) : (vanha && vanha.cache === cache ? vanha.summa : -1),
      // spritet rakennettu ilman näkyvyystarkistusta (mukana myös ruudun ulkopuoliset)
      kaikki: rakensi ? !!c2._noSpriteVisibilityChecking : !!(vanha && vanha.cache === cache && vanha.kaikki),
    });
    return n;
  };
  c.renderFrame = uusiFrame; c.renderObject = uusiObject;
  return { c, unohda: () => { muisti = new WeakMap(); }, pura: () => {
    if (c.renderFrame === uusiFrame) { if (omaFrame) c.renderFrame = frame; else delete c.renderFrame; }
    if (c.renderObject === uusiObject) { if (omaObject) c.renderObject = object; else delete c.renderObject; }
    paalla = false;   // jos toinen kääre jäi päälle, nämä kulkevat läpi alkuperäiseen
  } };
};

const irrota = () => { if (kaaritty) { kaaritty.pura(); kaaritty = null; paalla = true; } };
const ruudunvaihto = () => {
  if (suljettu) return;
  raf = requestAnimationFrame(ruudunvaihto);
  if (Number(e.activeRoomId) !== HUONE) return;
  const c = e.getRoomInstanceRenderingCanvas(HUONE, 1);
  if (kaaritty && kaaritty.c === c) return;
  irrota();
  if (!c) return;
  if (!sopii(c)) { tilasto.syy = 'clientin rakenne on toinen, ei asennettu'; return; }
  tilasto.syy = null; kaaritty = asenna(c);
};

const pois = () => {
  if (suljettu) return;
  suljettu = true; cancelAnimationFrame(raf);
  if (kaaritty) { kaaritty.pura(); kaaritty = null; }
  if (window.nopeus1167 === api) delete window.nopeus1167;
};
const api = window.nopeus1167 = {
  pois,
  paalle: v => { paalla = !!v; if (kaaritty) kaaritty.unohda(); return paalla; },   // pois päältä ollessa tietueet vanhenevat
  tila: () => Object.assign({ paalla, asennettu: !!kaaritty }, tilasto),
};
ruudunvaihto();
return pois;
