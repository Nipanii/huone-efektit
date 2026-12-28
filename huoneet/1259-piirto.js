// Huoneen 1259 ajopeli: kalusteen piirtosuunnitelma sen Nitro-paketista (kerrokset, syvyysjärjestys, peilaus) clientin piirtosääntöjen mukaan.
(function (juuri, tehdas) {
  if (typeof module === 'object' && module.exports) module.exports = tehdas();
  else juuri.A1259Piirto = tehdas();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const KIRJAIMET = 'abcdefghijklmnopqrstuvwxyz'.split('');
  const INK = { ADD: 'add', SUBTRACT: 'subtract', DARKEN: 'darken' };
  const maaritelty = (...arvot) => arvot.find(v => v !== undefined && v !== null);

  function valitseVisualisointi(json, toiveKoko) {
    const vs = (json.visualizations || []).filter(v => v && v.size > 1);   // koko 1 = ikoni
    if (!vs.length) return null;
    return vs.find(v => v.size === toiveKoko) || vs.slice().sort((a, b) => b.size - a.size)[0];
  }

  function tiedot(json, toiveKoko = 64) {
    const vis = valitseVisualisointi(json, toiveKoko);
    if (!vis) return { suunnat: [], tilat: [], koko: null };
    const suunnat = Object.keys(vis.directions || {}).map(Number).filter(Number.isFinite).sort((a, b) => a - b);
    const tilat = Object.entries(vis.animations || {}).filter(([, a]) => a && a.transitionTo === undefined && a.transitionFrom === undefined).map(([k]) => Number(k)).filter(Number.isFinite).sort((a, b) => a - b);
    return { suunnat: suunnat.length ? suunnat : [0], tilat: tilat.length ? tilat : [0], koko: vis.size };
  }

  // -> { koko, suunta, tila, kerrokset:[{ sx, sy, w, h, x, y, peilaa, alpha, blend, vari, syvyys, nimi }] (piirtojärjestyksessä), rajat:{x0,y0,x1,y1}|null, puuttuvat:[nimet] }
  function suunnitelma(json, opt = {}) {
    const lib = json.name;
    const vis = valitseVisualisointi(json, opt.koko || 64);
    if (!vis) return { kerrokset: [], rajat: null, puuttuvat: ['visualisointi'] };
    const t = tiedot(json, vis.size);
    const suunta = t.suunnat.includes(opt.suunta) ? opt.suunta : t.suunnat[0];
    // tila 0 ilman omaa animaatiota = ruutu 0 kuten clientissä (muuten autoista puuttuisi katto: punkpakun ainoa animaatio on avoin tila 1)
    const tila = opt.tila === 0 || t.tilat.includes(opt.tila) ? opt.tila : t.tilat[0];
    const vari = Number.isFinite(opt.vari) ? opt.vari : 0;
    const assets = json.assets || {}, frames = (json.spritesheet && json.spritesheet.frames) || {};
    const oletus = vis.layers || {}, suuntaL = ((vis.directions || {})[suunta] || {}).layers || {};
    const anim = (vis.animations || {})[tila];
    const n = vis.layerCount || 0;
    const kerrokset = [], puuttuvat = [];
    for (let id = 0; id <= n; id++) {
      const varjo = id === n;
      const kirjain = varjo ? 'sd' : KIRJAIMET[id];
      if (!kirjain) continue;
      const base = varjo ? {} : (oletus[id] || {}), dl = varjo ? {} : (suuntaL[id] || {});
      const al = !varjo && anim && anim.layers && anim.layers[id];
      const seq = al && al.frameSequences && (al.frameSequences[0] || al.frameSequences['0']);
      const ruutu = seq && seq.frames && (seq.frames[0] || seq.frames['0']);
      const ruutuNo = ruutu && Number.isFinite(ruutu.id) ? ruutu.id : 0;
      const nimi = `${lib}_${vis.size}_${kirjain}_${suunta}_${ruutuNo}`;
      const a = assets[nimi];
      if (!a) { if (!varjo) puuttuvat.push(nimi); continue; }
      const lahde = a.source || nimi;
      const f = frames[`${lib}_${lahde}`] || frames[lahde];
      if (!f || !f.frame) { puuttuvat.push(nimi + ' (kuva)'); continue; }
      const peilaa = !!(a.flipH && a.source);
      const ax = -(a.x || 0), ay = -(a.y || 0);
      let ox = peilaa ? -ax : ax, oy = ay;
      if (!varjo) {
        ox += maaritelty(dl.x, base.x, 0) + ((ruutu && ruutu.x) || 0);
        oy += maaritelty(dl.y, base.y, 0) + ((ruutu && ruutu.y) || 0);
      }
      const w = f.frame.w, h = f.frame.h;
      const tx = (f.trimmed && f.spriteSourceSize) ? f.spriteSourceSize.x : 0, ty = (f.trimmed && f.spriteSourceSize) ? f.spriteSourceSize.y : 0;
      const x = peilaa ? ox - tx - w : ox + tx, y = oy + ty;
      const z = maaritelty(dl.z, base.z);
      const syvyys = varjo ? 1 : ((z !== undefined ? z / -1000 : 0) - id * 0.001);
      const ink = maaritelty(dl.ink, base.ink);
      const variK = !varjo && vis.colors && vis.colors[vari] && vis.colors[vari].layers && vis.colors[vari].layers[id];
      kerrokset.push({
        nimi, sx: f.frame.x, sy: f.frame.y, w, h, x, y, peilaa,
        alpha: varjo ? 48 / 255 : maaritelty(dl.alpha, base.alpha, 255) / 255,
        blend: (typeof ink === 'string' && INK[ink.toUpperCase()]) || (ink === 33 ? 'add' : 'normal'),
        vari: variK && Number.isFinite(variK.color) ? variK.color : null,
        syvyys, varjo,
      });
    }
    kerrokset.sort((p, q) => q.syvyys - p.syvyys);
    let rajat = null;
    for (const k of kerrokset) {
      if (!rajat) rajat = { x0: k.x, y0: k.y, x1: k.x + k.w, y1: k.y + k.h };
      else { rajat.x0 = Math.min(rajat.x0, k.x); rajat.y0 = Math.min(rajat.y0, k.y); rajat.x1 = Math.max(rajat.x1, k.x + k.w); rajat.y1 = Math.max(rajat.y1, k.y + k.h); }
    }
    return { koko: vis.size, suunta, tila, suunnat: t.suunnat, tilat: t.tilat, kerrokset, rajat, puuttuvat };
  }

  // Selain: piirtää suunnitelman canvasille 1:1 (skaalaus CSS:llä, pikselit terävinä). kuva = ladattu spritesheet-<img>.
  function piirra(canvas, kuva, s) {
    if (!s.rajat) return false;
    const L = s.rajat.x1 - s.rajat.x0, K = s.rajat.y1 - s.rajat.y0;
    canvas.width = L; canvas.height = K;
    const c = canvas.getContext('2d');
    c.imageSmoothingEnabled = false;
    const CANVAS_BLEND = { normal: 'source-over', add: 'lighter', darken: 'darken', subtract: 'difference' };   // canvasissa ei ole subtractia: difference lähin (poikkeama kirjattu raporttiin)
    for (const k of s.kerrokset) {
      let lahde = kuva, sx = k.sx, sy = k.sy;
      if (k.vari !== null) {   // sävytys kuten pixi tint: kertolasku, alfa säilyy
        const t = document.createElement('canvas'); t.width = k.w; t.height = k.h;
        const tc = t.getContext('2d');
        tc.drawImage(kuva, k.sx, k.sy, k.w, k.h, 0, 0, k.w, k.h);
        tc.globalCompositeOperation = 'multiply';
        tc.fillStyle = '#' + k.vari.toString(16).padStart(6, '0');
        tc.fillRect(0, 0, k.w, k.h);
        tc.globalCompositeOperation = 'destination-in';
        tc.drawImage(kuva, k.sx, k.sy, k.w, k.h, 0, 0, k.w, k.h);
        lahde = t; sx = 0; sy = 0;
      }
      if (k.blend === 'add') {
        // Pelissä ADD-kerros lisätään huoneen lattian päälle, joten musta = ei mitään. Läpinäkyvällä kankaalla 'lighter' jättäisi
        // mustan läikän (mitattu 16.12.: lamp_armas tila 1, tree6). Siksi alfa = kirkkain kanava ja väri jaetaan sillä (premultiplied).
        const t = document.createElement('canvas'); t.width = k.w; t.height = k.h;
        const tc = t.getContext('2d');
        tc.drawImage(lahde, sx, sy, k.w, k.h, 0, 0, k.w, k.h);
        const d = tc.getImageData(0, 0, k.w, k.h), p = d.data;
        for (let i = 0; i < p.length; i += 4) {
          const a0 = p[i + 3] / 255, r = p[i] * a0, g = p[i + 1] * a0, b = p[i + 2] * a0, m = Math.max(r, g, b);
          if (m <= 0) { p[i + 3] = 0; continue; }
          p[i] = Math.round(r * 255 / m); p[i + 1] = Math.round(g * 255 / m); p[i + 2] = Math.round(b * 255 / m); p[i + 3] = Math.round(m);
        }
        tc.putImageData(d, 0, 0);
        lahde = t; sx = 0; sy = 0;
      }
      c.save();
      c.globalAlpha = k.alpha;
      c.globalCompositeOperation = CANVAS_BLEND[k.blend] || 'source-over';
      const dx = k.x - s.rajat.x0, dy = k.y - s.rajat.y0;
      if (k.peilaa) { c.translate(dx + k.w, dy); c.scale(-1, 1); c.drawImage(lahde, sx, sy, k.w, k.h, 0, 0, k.w, k.h); }
      else c.drawImage(lahde, sx, sy, k.w, k.h, dx, dy, k.w, k.h);
      c.restore();
    }
    return true;
  }

  return { tiedot, suunnitelma, piirra };
});
