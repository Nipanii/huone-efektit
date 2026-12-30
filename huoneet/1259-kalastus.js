// Huone 1259 ajopeli: kalastus. Kävelijä heittää ongen veteen, odottaa nykäisyä ja vetää ajoissa.
// Vain näyttö ja pyynnöt: nykäisyn hetken, saaliin ja rallirahat päättää palvelin (kupla-ajopeli.js), kalat ja ajat ovat 1259-sim.js:ssä (ONGINTA).
'use strict';
(function () {
  const w = typeof window !== 'undefined' ? window : globalThis;
  const VIESTI_MS = 4000;             // saalis näkyy näin kauan
  const KELLUU_MS = 500, NYKII_MS = 110;   // kohon liikkeen puolikas odottaessa ja nykäisyssä
  const HEITTO = 2.5;                 // ruutua: tavallinen heiton pituus
  const KASI = 44, VAPA = 40;         // pikseleinä: käden korkeus maasta ja vavan pituus

  const t = (teksti, arvot) => (w.A1259Kieli ? w.A1259Kieli.t(teksti, arvot) : teksti);

  // laheta(o) = viesti palvelimelle, vesi(x, y) = onko ruutu vettä
  function luo({ juuri, Ajo, laheta, vesi }) {
    const doc = w.document;
    let oma = null;      // { x, y, jx, jy, nappaa }: oma koho vedessä ja kävelijän paikka heitettäessä
    let paikka = null, ruutu = '', viesti = '', viestiLoppuu = 0;
    const b = doc.createElement('button'); b.type = 'button'; b.className = 'a1259-onki';
    b.style.cssText = 'position:absolute;left:50%;bottom:150px;transform:translateX(-50%);z-index:71;display:none;pointer-events:auto;cursor:pointer;padding:8px 16px;border:1px solid #555;border-radius:6px;color:#fff;font:bold 15px Ubuntu,sans-serif;white-space:nowrap;';
    for (const t of ['pointerdown', 'mousedown', 'mouseup']) b.addEventListener(t, ev => { ev.preventDefault(); ev.stopPropagation(); });   // kohdistus ei siirry napille
    b.addEventListener('click', ev => { ev.stopPropagation(); teko(); });
    juuri.append(b);

    // vesiruutu katseen suunnasta, mieluiten heiton päässä
    function rannalla(j) {
      const k = Math.round(j.x) + ',' + Math.round(j.y) + ',' + j.d; if (k === ruutu) return paikka;
      ruutu = k; paikka = null; let paras = Infinity;
      const R = Ajo.ONGINTA.siima, [kx, ky] = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]][j.d];
      for (let y = Math.ceil(j.y - R); y <= j.y + R; y++) for (let x = Math.ceil(j.x - R); x <= j.x + R; x++) {
        const dx = x - j.x, dy = y - j.y, l = Math.hypot(dx, dy); if (l > R || !vesi(x, y)) continue;
        const pisteet = Math.abs(l - HEITTO) - (dx * kx + dy * ky) / (l * Math.hypot(kx, ky) || 1); if (pisteet < paras) { paras = pisteet; paikka = { x, y }; }
      }
      return paikka;
    }
    let jalka = null;
    function teko() {
      if (!jalka) return;
      if (oma) return laheta({ t: 'onki' });   // vedä: ajoissa tulee saalis, muuten siima tulee tyhjänä ylös
      const q = rannalla(jalka); if (!q) return;
      jalka.d = Ajo.mod(Math.round(Math.atan2(q.x - jalka.x, jalka.y - q.y) / (Math.PI / 4)), 8);
      viesti = ''; laheta({ t: 'onki', x: q.x, y: q.y });
    }
    const nayta = t => { viesti = t; viestiLoppuu = performance.now() + VIESTI_MS; };

    const kuvat = new Map();
    // vapa, siima ja koho kävelijän jaloista mitattuna; dx, dy = kohon paikka ruutuina kävelijästä
    function kuva(dx, dy, nappaa, nyt) {
      const vaihe = Math.floor(nyt / (nappaa ? NYKII_MS : KELLUU_MS)) % 2, avain = [dx.toFixed(2), dy.toFixed(2), nappaa, vaihe].join();
      if (!kuvat.has(avain)) {
        if (kuvat.size > 63) kuvat.clear();
        const kx = (dx - dy) * 32, ky = (dx + dy) * 16 + (nappaa ? vaihe * 5 : vaihe), s = Math.hypot(kx, ky) || 1;
        const puoli = kx < 0 ? -1 : 1, ax = puoli * 9, ay = -KASI, tx = ax + puoli * Math.max(.5, Math.abs(kx / s)) * VAPA,   // vapa aina kehon sivulla, jotta se näkyy
          ty = ay - VAPA * .7 + ky / s * VAPA * .4;
        const x0 = Math.floor(Math.min(ax, tx, kx) - 16), x1 = Math.ceil(Math.max(ax, tx, kx) + 16), y0 = Math.floor(Math.min(ay, ty, ky) - 12), y1 = Math.ceil(Math.max(ay, ty, ky) + 12);
        const c = doc.createElement('canvas'); c.width = x1 - x0; c.height = y1 - y0;
        const g = c.getContext('2d'); g.translate(-x0, -y0); g.lineCap = 'round';
        const viiva = (vari, leveys, f) => { g.strokeStyle = vari; g.lineWidth = leveys; g.beginPath(); f(); g.stroke(); };
        viiva('rgba(255,255,255,.55)', 1, () => g.ellipse(kx, ky + 1, nappaa ? 9 + vaihe * 4 : 6, nappaa ? 4.5 + vaihe * 2 : 3, 0, 0, Math.PI * 2));   // rengas vedessä
        viiva('rgba(240,240,240,.8)', 1, () => { g.moveTo(tx, ty); g.quadraticCurveTo((tx + kx) / 2, Math.max(ty, ky) - (nappaa ? 14 : 2), kx, ky - 4); });
        viiva('#3b2412', 4, () => { g.moveTo(ax, ay); g.lineTo(tx, ty); }); viiva('#9a6a35', 2, () => { g.moveTo(ax, ay); g.lineTo(tx, ty); });
        g.fillStyle = '#fff'; g.fillRect(kx - 2, ky - 3, 4, 3); g.fillStyle = '#d8261c'; g.fillRect(kx - 2, ky - 7, 4, 4);
        const f = ky < 0 ? -1 : 1; kuvat.set(avain, { c, ox: x0, oy: y0 - f * 13, siirto: f * 13 / 32 });   // siirto = ruutuina kävelijän eteen tai taakse, kuva pysyy kohdallaan
      }
      return kuvat.get(avain);
    }
    return {
      teko, kuva,
      get oma() { return oma; },
      viesti(m) {
        if (m.t === 'saalis') { oma = null; const kala = t(m.kala); nayta(m.raha ? t('{kala}! +{raha} rallirahaa', { kala, raha: m.raha }) : t('{kala}, ei rahaa', { kala })); return; }
        if (m.vaihe === 'vedessa') oma = jalka && { x: m.x, y: m.y, jx: jalka.x, jy: jalka.y, nappaa: false };
        else if (m.vaihe === 'nappaa') { if (oma) oma.nappaa = true; }
        else { if (oma && m.vaihe === 'karkasi') nayta(t('Kala karkasi')); oma = null; }
      },
      // j = kävelevän kuskin paikka tai null
      paivita(nyt, j) {
        jalka = j; if (oma && (!j || j.x !== oma.jx || j.y !== oma.jy)) oma = null;   // kävely keskeyttää, palvelin tekee saman
        const ilmoitus = !oma && viesti && nyt < viestiLoppuu, teksti = oma ? (oma.nappaa ? t('Nykäisee! Vedä (F)') : t('Odota nykäisyä')) : ilmoitus ? viesti : j && rannalla(j) ? t('Kalasta (F)') : '';
        const muoto = teksti ? 'block' : 'none'; if (b.style.display !== muoto) b.style.display = muoto;
        if (teksti && b.textContent !== teksti) { b.textContent = teksti; b.style.background = oma && oma.nappaa ? '#c0392b' : 'rgba(24,26,28,.88)'; }
      },
      pura() { b.remove(); },
    };
  }
  w.A1259Kalastus = { luo };
})();
