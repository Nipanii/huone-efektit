// 3D-näkymän kosketusohjaus puhelimelle (kp 23.12.2026). Yhteinen puhelintestisivulle ja hotellille: ei hotellia, ei paketteja,
//   kävely annetaan isännälle takaisinkutsuina. Ladataan: const tee = new Function(koodi)(); const o = tee({ nakyma, L, suunta, kavele, vanhempi })
//   nakyma = 1167-3d-nakyma.js:n palauttama olio (cam, ohjaus.napautettu, ohjaus.zoomaa, vaihdaSilmat), L = 1167-3d-laskenta.js
//   suunta([dx, dy] | null) = ohjaintikun askelsuunta, kutsutaan joka kehys kun se muuttuu (kamera kääntyy -> suunta muuttuu)
//   kavele(x, y) = napautettu ruutu; vanhempi = elementti, jonka päälle kerros tulee (oletus document.body)
//   Palauttaa { pois(), nappirivi } — isäntä voi lisätä nappiriviin omia nappejaan.
//   Vasen puolisko = liukuva tikku, oikea = katse, napautus = kävele, nipistys missä tahansa = moottorin zoomaa (sama kuin hiiren rulla).
//   Samalla puoliskolla kaksi sormea on aina nipistys. Eri puoliskoilla ratkaisee liike: nipistys, kun sormet kulkevat toisiaan kohti tai
//   toisistaan poispäin; muuten tikku ja katse. Yhden käden otteessa (sormet alas yhdessä ja lähekkäin) riittää, että toinen liikkuu.
//   Jos toinen sormi oli jo liikkeessä toisen tullessa, roolit pysyvät (tikku + katse), paitsi kun sormet laskeutuivat yhdessä.
'use strict';
return ({ nakyma, L, suunta, kavele, vanhempi = document.body }) => {
  const RAAHAUS_PX = 15;   // main-live RoomEngine.ts:54 DRAG_THRESHOLD (sama kuin moottorissa): tätä pidempi liike ei ole napautus
  const YHDESSA_MS = 100;  // Android ViewConfiguration.java TAP_TIMEOUT: näin lähekkäin laskeutuneet sormet ovat yksi ote (toinen saa olla paikallaan)
  const LEPO_MS = 400;     // Android ViewConfiguration.java DEFAULT_LONG_PRESS_TIMEOUT: näin kauan toisen liikkuessa paikallaan ollut sormi lepää, ei nipistä
  // Lähekkäin = sormiväli mahtuisi yhteen puoliskoon (sama jako kuin tikulla ja katseella), jossa kaksi sormea on aina nipistys.
  const lahekkain = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < kerros.clientWidth / 2;
  const el = (tag, css, isa) => { const e = document.createElement(tag); e.style.cssText = css; if (isa) isa.appendChild(e); return e; };
  const kerros = el('div', 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:10;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent', vanhempi);
  kerros.setAttribute('data-mc3d', 'kosketus');
  const rengas = el('div', 'position:absolute;width:110px;height:110px;margin:-55px 0 0 -55px;border:2px solid rgba(255,255,255,.55);border-radius:50%;background:rgba(0,0,0,.2);display:none;pointer-events:none', kerros);
  const nuppi = el('div', 'position:absolute;left:30px;top:30px;width:50px;height:50px;border-radius:50%;background:rgba(255,255,255,.55)', rengas);
  const nappirivi = el('div', 'position:absolute;right:max(8px,env(safe-area-inset-right));top:max(8px,env(safe-area-inset-top));display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end', kerros);
  const NAPPI = 'min-height:44px;padding:0 14px;border-radius:10px;border:1px solid rgba(255,255,255,.5);background:rgba(0,0,0,.55);color:#fff;font:15px system-ui,sans-serif;touch-action:manipulation';
  const nappi = (teksti, fn) => { const b = el('button', NAPPI, nappirivi); b.type = 'button'; b.textContent = teksti; b.addEventListener('pointerdown', ev => ev.stopPropagation()); b.addEventListener('click', fn); return b; };
  const nakymaNappi = nappi('Silmistä', () => nakyma.vaihdaSilmat({ pointerType: 'touch' }));   // teksti: kehys()
  if (document.documentElement.requestFullscreen) nappi('Koko näyttö', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); });

  const sormet = new Map();   // pointerId -> { rooli: 'tikku' | 'katse' | 'nipistys', x, y, x0, y0, t, liikkui, eiNapautus }
  let nipistys = 0;           // nipistyksen edellinen sormiväli
  let pari = null;            // kaksi sormea eri puoliskoilla, ratkaisematta: { sormet: [{ q, x, y }], yhdessa, lahella, eka, t, odota, cam }; cam = kamera parin alussa
  let pulssi = null;          // tikun lyhyt pyyhkäisy, joka päättyi ennen parin ratkaisua: yksi askel seuraavassa kehyksessä
  const vali = () => { const [a, b] = [...sormet.values()].filter(p => p.rooli === 'nipistys'); return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const nipista = (...qt) => { for (const q of qt) { q.rooli = 'nipistys'; q.liikkui = true; } nipistys = vali(); };
  const nipistaPari = () => {
    const { kulma, korkeus } = pari.cam; Object.assign(nakyma.cam, { kulma, korkeus });   // ennen ratkaisua kääntynyt katse palautetaan
    nipista(...pari.sormet.map(s => s.q));
    // Ennen tunnistusta kuljettu matka zoomaa, paitsi sormien kynnykset: hitaalla kuvanopeudella koko nipistys voi tulla yhdessä tapahtumassa.
    const [a, b] = pari.sormet, alku = Math.hypot(a.x - b.x, a.y - b.y); nipistys = alku + Math.max(-2 * RAAHAUS_PX, Math.min(2 * RAAHAUS_PX, nipistys - alku));
  };
  const siirto = s => [s.q.x - s.x, s.q.y - s.y];
  // Kulkeeko parin sormi pääosin sormien välistä suoraa pitkin (0 = ei; etumerkki = suunta)? Suora on alku- tai nykyhetken väli, kumpi on pidempi.
  const pitkin = s => {
    const [a, b] = pari.sormet, alku = [b.x - a.x, b.y - a.y], nyt = [b.q.x - a.q.x, b.q.y - a.q.y], [ux, uy] = Math.hypot(...nyt) > Math.hypot(...alku) ? nyt : alku;
    const [dx, dy] = siirto(s), p = dx * ux + dy * uy;
    return Math.abs(p) >= Math.abs(dx * uy - dy * ux) ? p : 0;
  };
  // Sormet toisiaan kohti tai toisistaan poispäin. Kaukana toisistaan olevilta (peukalot) vaaditaan lisäksi samalla 45 asteen tarkkuudella
  // vastakkaiset suunnat: kun suora on vino, myös tikku eteen + katse sivulle kulkee sitä pitkin.
  const vastakkain = () => {
    const [a, b] = pari.sormet, [ax, ay] = siirto(a), [bx, by] = siirto(b);
    return pitkin(a) * pitkin(b) < 0 && (pari.lahella || -(ax * bx + ay * by) > Math.abs(ax * by - ay * bx));
  };
  // Alkanut yhden käden nipistys: väli muuttuu enemmän kuin ote kokonaisuutena siirtyy, vaikka toinen sormi valuu mihin suuntaan tahansa.
  const venyy = () => {
    const [a, b] = pari.sormet, [ax, ay] = siirto(a), [bx, by] = siirto(b);
    return Math.abs(Math.hypot(a.q.x - b.q.x, a.q.y - b.q.y) - Math.hypot(a.x - b.x, a.y - b.y)) > Math.hypot(ax + bx, ay + by) / 2;
  };
  const ratkaise = (q, t) => {
    const s = pari.sormet.find(p => p.q === q); if (!s || s === pari.eka || Math.hypot(...siirto(s)) < RAAHAUS_PX) return;
    if (!pari.eka) {
      pari.eka = s; pari.t = t;
      if (pari.yhdessa && pari.lahella && pitkin(s)) nipistaPari();
      else pari.odota = q.rooli === 'tikku' && pitkin(s) !== 0;   // voi olla nipistyksen alku: ei askelta ennen ratkaisua
      return;
    }
    // molemmat liikkuvat: lopullinen ratkaisu
    if (q.rooli === 'nipistys' ? !venyy() : !vastakkain()) {
      if (q.rooli === 'nipistys') {   // paikallaan ollut sormi olikin tikku tai katse: alkanut zoomaus perutaan
        if (nakyma.cam.silmat !== pari.cam.silmat) nakyma.vaihdaSilmat({ pointerType: 'touch' });
        nakyma.cam.etaisyys = pari.cam.etaisyys;
      }
      for (const { q: p } of pari.sormet) p.rooli = p.vasen ? 'tikku' : 'katse';
    } else if (q.rooli !== 'nipistys') nipistaPari();
    pari = null; piirraTikku(tikku());
  };
  const piirraTikku = q => {
    if (!q || !q.liikkui) { rengas.style.display = 'none'; return; }
    let dx = q.x - q.x0, dy = q.y - q.y0; const d = Math.hypot(dx, dy), m = 40;   // 40 px = nupin liikevara renkaan sisällä (ulkonäkö)
    if (d > m) { dx *= m / d; dy *= m / d; }
    const r = kerros.getBoundingClientRect();
    rengas.style.display = 'block'; rengas.style.left = (q.x0 - r.left) + 'px'; rengas.style.top = (q.y0 - r.top) + 'px';
    nuppi.style.left = (28 + dx) + 'px'; nuppi.style.top = (28 + dy) + 'px';
  };
  const tikku = () => (pari && pari.odota ? undefined : [...sormet.values()].find(q => q.rooli === 'tikku'));
  const askel = q => { const dx = q.x - q.x0, dy = q.y - q.y0; return Math.hypot(dx, dy) >= RAAHAUS_PX ? L.askelSuunta(nakyma.cam.kulma, -dy, dx) : null; };
  kerros.addEventListener('contextmenu', ev => ev.preventDefault());
  kerros.addEventListener('pointerdown', ev => {
    ev.preventDefault();
    try { kerros.setPointerCapture(ev.pointerId); } catch (x) {}
    const vasen = ev.clientX < kerros.clientWidth / 2;
    const q = { rooli: vasen ? 'tikku' : 'katse', vasen, x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, t: ev.timeStamp, liikkui: false, eiNapautus: false };
    const muut = [...sormet.values()], sama = muut.find(p => p.vasen === vasen), toinen = muut.length === 1 ? muut[0] : null;
    pari = null; sormet.set(ev.pointerId, q);
    // nipistyksestä jäänyt sormi palaa puoliskonsa rooliin: liike ratkaisee, onko uusi ote nipistys vai tikku ja katse
    if (!sama && toinen && toinen.rooli === 'nipistys') Object.assign(toinen, { rooli: toinen.vasen ? 'tikku' : 'katse', liikkui: false, eiNapautus: true, x0: toinen.x, y0: toinen.y });
    if (sama) nipista(sama, q);
    else if (toinen && (!toinen.liikkui || q.t - toinen.t <= YHDESSA_MS)) pari = { sormet: [toinen, q].map(p => ({ q: p, x: p.x, y: p.y })), yhdessa: q.t - toinen.t <= YHDESSA_MS, lahella: lahekkain(toinen, q), eka: null, t: q.t, odota: toinen.liikkui, cam: { ...nakyma.cam } };
    piirraTikku(tikku());
  });
  kerros.addEventListener('pointermove', ev => {
    const q = sormet.get(ev.pointerId); if (!q) return;
    ev.preventDefault();
    const dx = ev.clientX - q.x, dy = ev.clientY - q.y; q.x = ev.clientX; q.y = ev.clientY;
    if (pari) ratkaise(q, ev.timeStamp);
    if (q.rooli === 'nipistys') {
      const d = vali(); if (!d) return;
      // silmätilassa mikä tahansa loitonnus palaa kiertoon, joten sormien tärinä ei saa riittää siihen
      if (nakyma.cam.silmat && nipistys > d && nipistys - d < RAAHAUS_PX) return;
      if (nipistys) nakyma.ohjaus.zoomaa(nipistys / d);
      nipistys = d; return;
    }
    if (!q.liikkui && Math.hypot(q.x - q.x0, q.y - q.y0) < RAAHAUS_PX) return;
    if (pari && (!pari.eka || pari.eka.q !== q)) { q.eiNapautus = true; return; }   // liikkui osan matkasta ennen paria: rooli alkaa vasta, kun kynnys ylittyy parin aikana
    q.liikkui = true;
    if (q.rooli === 'katse') { const cam = nakyma.cam; cam.kulma += dx * 0.006; cam.korkeus = Math.max(-1.5, Math.min(1.5, cam.korkeus + dy * 0.005)); }   // moottorin kaanna()
    else piirraTikku(tikku());
  });
  const irti = ev => {
    const q = sormet.get(ev.pointerId); if (!q) return; sormet.delete(ev.pointerId); nipistys = 0;
    if (pari) {
      const qt = pari.sormet.map(s => s.q), kesken = pari.eka && q.rooli !== 'nipistys' && vastakkain();
      if (kesken && pari.odota) nipista(...qt);   // kesken jäänyt nipistys ei ole napautus eikä askel
      else if (pari.odota && pari.eka && q === pari.eka.q && ev.type === 'pointerup') pulssi = askel(q);
      if (kesken || pari.yhdessa) for (const p of qt) p.eiNapautus = true;
      pari = null;
    }
    piirraTikku(tikku());
    if (ev.type === 'pointerup' && !q.liikkui && !q.eiNapautus && q.rooli !== 'nipistys') { const k = nakyma.ohjaus.napautettu(q.x, q.y); if (k) kavele(k.x, k.y); }
  };
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) kerros.addEventListener(n, irti);
  const nollaa = () => { sormet.clear(); pari = null; pulssi = null; nipistys = 0; piirraTikku(null); };
  window.addEventListener('blur', nollaa);
  kerros.addEventListener('gesturestart', ev => ev.preventDefault(), { passive: false });   // iOS Safarin oma sivuzoomi

  let raf = 0, edellinen = 'null';
  const kehys = () => {
    raf = requestAnimationFrame(kehys);
    const teksti = nakyma.cam.silmat ? 'Kierto' : 'Silmistä'; if (nakymaNappi.textContent !== teksti) nakymaNappi.textContent = teksti;   // myös nipistys vaihtaa näkymän
    if (pari && (pari.eka || pari.odota)) {
      if (performance.now() - pari.t >= LEPO_MS) { pari = null; piirraTikku(tikku()); }
      else if (pari.odota && pari.eka && !pitkin(pari.eka)) { pari.odota = false; piirraTikku(tikku()); }   // kaartoi pois suoralta: tikku
    }
    const q = tikku(), s = pulssi || (q && q.liikkui ? askel(q) : null); pulssi = null;
    const avain = JSON.stringify(s); if (avain !== edellinen) { edellinen = avain; suunta(s); }
  };
  raf = requestAnimationFrame(kehys);
  return { nappirivi, nappi, pois() { cancelAnimationFrame(raf); window.removeEventListener('blur', nollaa); kerros.remove(); suunta(null); } };
};
