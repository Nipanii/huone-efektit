// Huone 1259 ajopeli: minikartta, boostimittari ja nopeusnäyttö.
// Ajetaan selaimessa muodossa new Function('kupla', koodi)(kupla).
'use strict';
(function () {
  const w = typeof window !== 'undefined' ? window : globalThis;
  const t = (teksti, arvot) => (w.A1259Kieli ? w.A1259Kieli.t(teksti, arvot) : teksti);
  const KARTTA_L = 200;
  const KARTTA_K = 130;
  const REUNUS = 8;
  const KMH_KERROIN = 6;
  const VARI_BOOSTI = '#38bdf8';
  const VARI_BOOSTAA = '#ff7a18';
  const VARI_OMA = '#ff4d4f';
  const VARI_MUU = '#ffd166';
  const ALUE_VARIT = {
    jarvi: 'rgba(56, 152, 212, 0.32)',
    kallio: 'rgba(138, 145, 156, 0.28)',
    pelto: 'rgba(196, 178, 88, 0.22)',
    kyla: 'rgba(198, 134, 96, 0.22)',
    kaupunki: 'rgba(165, 142, 185, 0.22)',
  };

  const iso = (x, y) => [x - y, (x + y) / 2];

  // Laskee radan rajat isometrisessä tasossa niin, että koko tie mahtuu kartalle.
  function laskeSovitus(viiva) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    const venyta = (x, y) => {
      const [ix, iy] = iso(x, y);
      if (ix < minX) minX = ix;
      if (ix > maxX) maxX = ix;
      if (iy < minY) minY = iy;
      if (iy > maxY) maxY = iy;
    };
    for (const p of viiva) {
      const s = (p.l || 6) / 2;
      venyta(p.x - s, p.y - s);
      venyta(p.x + s, p.y - s);
      venyta(p.x - s, p.y + s);
      venyta(p.x + s, p.y + s);
    }
    if (!Number.isFinite(minX)) {
      minX = -1; maxX = 1; minY = -1; maxY = 1;
    }
    const skaala = Math.min(
      (KARTTA_L - 2 * REUNUS) / Math.max(1, maxX - minX),
      (KARTTA_K - 2 * REUNUS) / Math.max(1, maxY - minY)
    );
    const keskiX = (minX + maxX) / 2;
    const keskiY = (minY + maxY) / 2;
    const muunna = (x, y) => {
      const [ix, iy] = iso(x, y);
      return [
        KARTTA_L / 2 + (ix - keskiX) * skaala,
        KARTTA_K / 2 + (iy - keskiY) * skaala,
      ];
    };
    return { skaala, muunna };
  }

  function piirraMonikulmio(ctx, pisteet, muunna) {
    if (!pisteet.length) return;
    const alku = muunna(pisteet[0][0], pisteet[0][1]);
    ctx.beginPath();
    ctx.moveTo(alku[0], alku[1]);
    for (let i = 1; i < pisteet.length; i++) {
      const q = muunna(pisteet[i][0], pisteet[i][1]);
      ctx.lineTo(q[0], q[1]);
    }
    ctx.closePath();
  }

  // Piirtää staattisen radan kerran omalle kanvasilleen.
  function piirraRata(ctx, viiva, Ajo, muunna, skaala) {
    ctx.clearRect(0, 0, KARTTA_L, KARTTA_K);
    ctx.fillStyle = 'rgba(22, 34, 24, 0.55)';
    ctx.fillRect(0, 0, KARTTA_L, KARTTA_K);

    // Maastoalueet (ruudukon kerroin 6, origo kohdassa 1, 21)
    const alueet = (Ajo && Ajo.ALUEET) || [];
    for (const a of alueet) {
      const vari = ALUE_VARIT[a[0]];
      if (!vari) continue;
      const x0 = 6 * a[1] + 1, y0 = 6 * a[2] + 21;
      const x1 = 6 * a[3] + 1, y1 = 6 * a[4] + 21;
      piirraMonikulmio(ctx, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], muunna);
      ctx.fillStyle = vari;
      ctx.fill();
    }

    // Huoneen raja
    const h = Ajo && Ajo.LISTA && Ajo.LISTA.huone;
    if (h) {
      piirraMonikulmio(ctx, [[h.x0, h.y0], [h.x1, h.y0], [h.x1, h.y1], [h.x0, h.y1]], muunna);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    if (viiva.length < 2) return;

    // Tien tumma reuna ensin
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const p0 = muunna(viiva[0].x, viiva[0].y);
    ctx.moveTo(p0[0], p0[1]);
    for (let i = 1; i < viiva.length; i++) {
      const p = muunna(viiva[i].x, viiva[i].y);
      ctx.lineTo(p[0], p[1]);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(10, 14, 20, 0.9)';
    ctx.lineWidth = Math.max(4, 6 * skaala + 2.5);
    ctx.stroke();

    // Tien pinta osuuksittain: asfaltti ja sora eri värillä
    for (let i = 0; i < viiva.length; i++) {
      const a = viiva[i];
      const b = viiva[(i + 1) % viiva.length];
      const pa = muunna(a.x, a.y);
      const pb = muunna(b.x, b.y);
      ctx.beginPath();
      ctx.moveTo(pa[0], pa[1]);
      ctx.lineTo(pb[0], pb[1]);
      ctx.strokeStyle = a.a ? '#737d8c' : '#c2a574';
      ctx.lineWidth = Math.max(2.5, (a.l || 6) * skaala);
      ctx.stroke();
    }

    // Lähtöviiva
    const tie = Ajo && Ajo.LISTA && Ajo.LISTA.tie;
    if (tie && Number.isFinite(tie.lahtoX)) {
      const lx = tie.lahtoX;
      const ly0 = tie.y0 - 0.5;
      const ly1 = tie.y0 + tie.leveys - 0.5;
      const a = muunna(lx, ly0);
      const b = muunna(lx, ly1);
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function luo(asetukset) {
    const doc = (asetukset && asetukset.juuri && asetukset.juuri.ownerDocument) || w.document;
    const juuri = asetukset && asetukset.juuri;
    const Ajo = asetukset && asetukset.Ajo;
    const viiva = Ajo && typeof Ajo.keskiviiva === 'function' ? Ajo.keskiviiva() : [];
    const { skaala, muunna } = laskeSovitus(viiva);

    // Pääkehys vasempaan yläkulmaan
    const kehys = doc.createElement('div');
    kehys.className = 'a1259-naytto';
    kehys.style.position = 'absolute';
    kehys.style.top = '10px';
    kehys.style.left = '10px';
    kehys.style.pointerEvents = 'none';
    kehys.style.zIndex = '20';
    kehys.style.background = 'rgba(15, 20, 28, 0.72)';
    kehys.style.border = '1px solid rgba(255, 255, 255, 0.22)';
    kehys.style.borderRadius = '6px';
    kehys.style.padding = '6px';
    kehys.style.boxSizing = 'border-box';
    kehys.style.color = '#ffffff';
    kehys.style.fontFamily = 'Ubuntu, Arial, sans-serif';
    kehys.style.userSelect = 'none';

    // Minikartan säiliö: pohjalla rata, päällä autojen pisteet
    const karttaLaatikko = doc.createElement('div');
    karttaLaatikko.style.position = 'relative';
    karttaLaatikko.style.width = KARTTA_L + 'px';
    karttaLaatikko.style.height = KARTTA_K + 'px';
    karttaLaatikko.style.borderRadius = '4px';
    karttaLaatikko.style.overflow = 'hidden';

    const rataKanvas = doc.createElement('canvas');
    rataKanvas.width = KARTTA_L;
    rataKanvas.height = KARTTA_K;
    rataKanvas.style.display = 'block';
    rataKanvas.style.width = KARTTA_L + 'px';
    rataKanvas.style.height = KARTTA_K + 'px';
    const rataCtx = rataKanvas.getContext('2d');
    if (rataCtx) piirraRata(rataCtx, viiva, Ajo, muunna, skaala);

    const autoKanvas = doc.createElement('canvas');
    autoKanvas.width = KARTTA_L;
    autoKanvas.height = KARTTA_K;
    autoKanvas.style.position = 'absolute';
    autoKanvas.style.left = '0';
    autoKanvas.style.top = '0';
    autoKanvas.style.width = KARTTA_L + 'px';
    autoKanvas.style.height = KARTTA_K + 'px';
    autoKanvas.style.pointerEvents = 'none';
    const autoCtx = autoKanvas.getContext('2d');

    karttaLaatikko.appendChild(rataKanvas);
    karttaLaatikko.appendChild(autoKanvas);
    kehys.appendChild(karttaLaatikko);

    // Boostimittari ja nopeuslukema kartan alla (näkyy vain oman auton kanssa)
    const palkkiRivi = doc.createElement('div');
    palkkiRivi.style.display = 'none';
    palkkiRivi.style.marginTop = '5px';
    palkkiRivi.style.alignItems = 'center';
    palkkiRivi.style.gap = '6px';

    const mittariTausta = doc.createElement('div');
    mittariTausta.style.flex = '1';
    mittariTausta.style.height = '10px';
    mittariTausta.style.background = 'rgba(255, 255, 255, 0.16)';
    mittariTausta.style.border = '1px solid rgba(255, 255, 255, 0.25)';
    mittariTausta.style.borderRadius = '4px';
    mittariTausta.style.overflow = 'hidden';

    const mittariTaytto = doc.createElement('div');
    mittariTaytto.style.height = '100%';
    mittariTaytto.style.width = '0%';
    mittariTaytto.style.backgroundColor = VARI_BOOSTI;
    mittariTausta.appendChild(mittariTaytto);

    const nopeusTeksti = doc.createElement('div');
    nopeusTeksti.style.minWidth = '54px';
    nopeusTeksti.style.textAlign = 'right';
    nopeusTeksti.style.fontSize = '11px';
    nopeusTeksti.style.fontWeight = '700';
    nopeusTeksti.style.lineHeight = '1';
    nopeusTeksti.style.fontVariantNumeric = 'tabular-nums';
    nopeusTeksti.style.whiteSpace = 'nowrap';
    nopeusTeksti.style.textShadow = '0 1px 2px rgba(0, 0, 0, 0.8)';
    nopeusTeksti.textContent = '0 km/h';

    palkkiRivi.appendChild(mittariTausta);
    palkkiRivi.appendChild(nopeusTeksti);
    kehys.appendChild(palkkiRivi);
    const kuntoTeksti = doc.createElement('div');   // näkyy vain kolhitulla autolla
    kuntoTeksti.className = 'a1259-kunto';
    kuntoTeksti.style.cssText = 'display:none;margin-top:4px;font-size:11px;font-weight:700;color:#ffd23a;';
    kehys.appendChild(kuntoTeksti);

    if (juuri) juuri.appendChild(kehys);

    let purettu = false;
    let viimeNaykyy = false;
    let viimeLeveys = '0%';
    let viimeVari = VARI_BOOSTI;
    let viimeNopeus = '0 km/h';
    let viimeAutot = '';
    let viimeVaurio = 0;

    function piirraPiste(ctx, x, y, sade, vari, reunus, reunusLeveys) {
      ctx.beginPath();
      ctx.arc(x, y, sade, 0, Math.PI * 2);
      ctx.fillStyle = vari;
      ctx.fill();
      ctx.strokeStyle = reunus;
      ctx.lineWidth = reunusLeveys;
      ctx.stroke();
    }

    function paivita(tila) {
      if (purettu || !tila) return;
      const autot = Array.isArray(tila.autot) ? tila.autot : [];
      const onOma = autot.some(a => a && a.oma);

      if (onOma !== viimeNaykyy) {
        viimeNaykyy = onOma;
        palkkiRivi.style.display = onOma ? 'flex' : 'none';
      }

      if (onOma) {
        const boosti = Math.max(0, Math.min(1, Number(tila.boosti) || 0));
        const leveys = (Math.round(boosti * 1000) / 10) + '%';
        if (leveys !== viimeLeveys) {
          viimeLeveys = leveys;
          mittariTaytto.style.width = leveys;
        }
        const vari = tila.boostaa ? VARI_BOOSTAA : VARI_BOOSTI;
        if (vari !== viimeVari) {
          viimeVari = vari;
          mittariTaytto.style.backgroundColor = vari;
        }
        const kmh = Math.max(0, Math.round((Number(tila.nopeus) || 0) * KMH_KERROIN));
        const teksti = kmh + ' km/h';
        if (teksti !== viimeNopeus) {
          viimeNopeus = teksti;
          nopeusTeksti.textContent = teksti;
        }
      }

      const vaurio = (onOma && tila.vaurio) || 0;
      if (vaurio !== viimeVaurio) {
        viimeVaurio = vaurio;
        kuntoTeksti.style.display = vaurio ? 'block' : 'none';
        kuntoTeksti.textContent = t('Kunto {pct} %, korjaa tallissa', { pct: 100 - vaurio });
      }

      // Lasketaan autojen karttapisteet ja piirretään vain, kun jokin muuttui.
      const muut = [];
      let oma = null;
      let avain = '';
      for (const a of autot) {
        if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.y)) continue;
        let [px, py] = muunna(a.x, a.y);
        px = Math.max(5, Math.min(KARTTA_L - 5, px));   // kopteri voi olla kartan ulkopuolella: merkki jää reunaan
        py = Math.max(5, Math.min(KARTTA_K - 5, py));
        const rx = Math.round(px * 2) / 2;
        const ry = Math.round(py * 2) / 2;
        avain += (a.id === undefined ? '' : a.id) + ':' + rx + ':' + ry + ':' + (a.oma ? 1 : 0) + '|';
        if (a.oma) oma = [px, py];
        else muut.push([px, py]);
      }

      if (avain !== viimeAutot && autoCtx) {
        viimeAutot = avain;
        autoCtx.clearRect(0, 0, KARTTA_L, KARTTA_K);
        for (const [px, py] of muut) piirraPiste(autoCtx, px, py, 3, VARI_MUU, '#111827', 1);
        if (oma) piirraPiste(autoCtx, oma[0], oma[1], 5, VARI_OMA, '#ffffff', 1.5);
      }
    }

    function pura() {
      if (purettu) return;
      purettu = true;
      rataKanvas.width = 0;
      rataKanvas.height = 0;
      autoKanvas.width = 0;
      autoKanvas.height = 0;
      if (kehys.parentNode) kehys.parentNode.removeChild(kehys);
    }

    return { paivita, pura };
  }

  w.A1259Naytto = { luo };
})();
