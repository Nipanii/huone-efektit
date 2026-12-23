// 3D-näkymän kosketusohjaus puhelimelle (kp 23.12.2026). Yhteinen puhelintestisivulle ja hotellille: ei hotellia, ei paketteja,
//   kävely annetaan isännälle takaisinkutsuina. Ladataan: const tee = new Function(koodi)(); const o = tee({ nakyma, L, suunta, kavele, vanhempi })
//   nakyma = 1167-3d-nakyma.js:n palauttama olio (cam, ohjaus.napautettu, vaihdaSilmat), L = 1167-3d-laskenta.js
//   suunta([dx, dy] | null) = ohjaintikun askelsuunta, kutsutaan joka kehys kun se muuttuu (kamera kääntyy -> suunta muuttuu)
//   kavele(x, y) = napautettu ruutu; vanhempi = elementti, jonka päälle kerros tulee (oletus document.body)
//   Palauttaa { pois(), nappirivi } — isäntä voi lisätä nappiriviin omia nappejaan.
//   Vasen puolisko = liukuva tikku, oikea = katse, napautus = kävele, kaksi sormea samalla puoliskolla = nipistys (kiertonäkymä).
'use strict';
return ({ nakyma, L, suunta, kavele, vanhempi = document.body }) => {
  const RAAHAUS_PX = 15;   // main-live RoomEngine.ts:54 DRAG_THRESHOLD (sama kuin moottorissa): tätä pidempi liike ei ole napautus
  const el = (tag, css, isa) => { const e = document.createElement(tag); e.style.cssText = css; if (isa) isa.appendChild(e); return e; };
  const kerros = el('div', 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:10;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent', vanhempi);
  kerros.setAttribute('data-mc3d', 'kosketus');
  const rengas = el('div', 'position:absolute;width:110px;height:110px;margin:-55px 0 0 -55px;border:2px solid rgba(255,255,255,.55);border-radius:50%;background:rgba(0,0,0,.2);display:none;pointer-events:none', kerros);
  const nuppi = el('div', 'position:absolute;left:30px;top:30px;width:50px;height:50px;border-radius:50%;background:rgba(255,255,255,.55)', rengas);
  const nappirivi = el('div', 'position:absolute;right:max(8px,env(safe-area-inset-right));top:max(8px,env(safe-area-inset-top));display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end', kerros);
  const NAPPI = 'min-height:44px;padding:0 14px;border-radius:10px;border:1px solid rgba(255,255,255,.5);background:rgba(0,0,0,.55);color:#fff;font:15px system-ui,sans-serif;touch-action:manipulation';
  const nappi = (teksti, fn) => { const b = el('button', NAPPI, nappirivi); b.type = 'button'; b.textContent = teksti; b.addEventListener('pointerdown', ev => ev.stopPropagation()); b.addEventListener('click', fn); return b; };
  const nakymaNappi = nappi('Silmistä', () => { nakyma.vaihdaSilmat({ pointerType: 'touch' }); nakymaNappi.textContent = nakyma.cam.silmat ? 'Kierto' : 'Silmistä'; });
  if (document.documentElement.requestFullscreen) nappi('Koko näyttö', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); });

  const sormet = new Map();   // pointerId -> { rooli: 'tikku' | 'katse' | 'nipistys', x, y, x0, y0, liikkui }
  let nipistys = 0;
  const piirraTikku = q => {
    if (!q || !q.liikkui) { rengas.style.display = 'none'; return; }
    let dx = q.x - q.x0, dy = q.y - q.y0; const d = Math.hypot(dx, dy), m = 40;   // 40 px = nupin liikevara renkaan sisällä (ulkonäkö)
    if (d > m) { dx *= m / d; dy *= m / d; }
    const r = kerros.getBoundingClientRect();
    rengas.style.display = 'block'; rengas.style.left = (q.x0 - r.left) + 'px'; rengas.style.top = (q.y0 - r.top) + 'px';
    nuppi.style.left = (28 + dx) + 'px'; nuppi.style.top = (28 + dy) + 'px';
  };
  const tikku = () => [...sormet.values()].find(q => q.rooli === 'tikku');
  kerros.addEventListener('contextmenu', ev => ev.preventDefault());
  kerros.addEventListener('pointerdown', ev => {
    ev.preventDefault();
    try { kerros.setPointerCapture(ev.pointerId); } catch (x) {}
    const vasen = ev.clientX < kerros.clientWidth / 2;
    const q = { rooli: vasen ? 'tikku' : 'katse', vasen, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, liikkui: false };
    const pari = [...sormet.values()].find(p => p.vasen === vasen);
    if (pari) { q.rooli = pari.rooli = 'nipistys'; q.liikkui = pari.liikkui = true; nipistys = 0; }
    sormet.set(ev.pointerId, q); piirraTikku(tikku());
  });
  kerros.addEventListener('pointermove', ev => {
    const q = sormet.get(ev.pointerId); if (!q) return;
    ev.preventDefault();
    const dx = ev.clientX - q.x, dy = ev.clientY - q.y; q.x = ev.clientX; q.y = ev.clientY;
    if (q.rooli === 'nipistys') {
      const [a, b] = [...sormet.values()].filter(p => p.rooli === 'nipistys'); if (!b) return;
      const d = Math.hypot(a.x - b.x, a.y - b.y), cam = nakyma.cam;
      if (nipistys && d && !cam.silmat) cam.etaisyys = Math.max(1.5, cam.etaisyys * nipistys / d);   // 1.5 = moottorin lähin kierto (nakyma zoomaa)
      nipistys = d; return;
    }
    if (!q.liikkui && Math.hypot(q.x - q.x0, q.y - q.y0) < RAAHAUS_PX) return;
    q.liikkui = true;
    if (q.rooli === 'katse') { const cam = nakyma.cam; cam.kulma += dx * 0.006; cam.korkeus = Math.max(-1.5, Math.min(1.5, cam.korkeus + dy * 0.005)); }   // moottorin kaanna()
    else piirraTikku(q);
  });
  const irti = ev => {
    const q = sormet.get(ev.pointerId); if (!q) return; sormet.delete(ev.pointerId); nipistys = 0;
    piirraTikku(tikku());
    if (ev.type === 'pointerup' && !q.liikkui && q.rooli !== 'nipistys') { const k = nakyma.ohjaus.napautettu(q.x, q.y); if (k) kavele(k.x, k.y); }
  };
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) kerros.addEventListener(n, irti);
  const nollaa = () => { sormet.clear(); piirraTikku(null); };
  window.addEventListener('blur', nollaa);

  let raf = 0, edellinen = 'null';
  const kehys = () => {
    raf = requestAnimationFrame(kehys);
    const q = tikku(); let s = null;
    if (q && q.liikkui) { const dx = q.x - q.x0, dy = q.y - q.y0; if (Math.hypot(dx, dy) >= RAAHAUS_PX) s = L.askelSuunta(nakyma.cam.kulma, -dy, dx); }
    const avain = JSON.stringify(s); if (avain !== edellinen) { edellinen = avain; suunta(s); }
  };
  raf = requestAnimationFrame(kehys);
  return { nappirivi, nappi, pois() { cancelAnimationFrame(raf); window.removeEventListener('blur', nollaa); kerros.remove(); suunta(null); } };
};
