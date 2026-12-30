// Huone 1259 ajopeli: kierroksen napit, lähtölaskenta, kello, 1v1- ja rallikutsut ja ennätykset.
// Vain näyttö: ajat, sijat ja kutsut päättää palvelin (kupla-ajopeli.js). Peli välittää viestit (viesti) ja piirtää joka kuvassa (paivita).
'use strict';
(function () {
  const w = typeof window !== 'undefined' ? window : globalThis;
  const AJA_MS = 900;        // "AJA!" näkyy lähdön jälkeen
  const TULOS_MS = 12000;    // maalitulos ja kisan tulokset näkyvät näin kauan
  const VAARIN = 12;         // pistettä taaksepäin parhaasta kohdasta: varoitus väärästä suunnasta
  const t = (teksti, arvot) => (w.A1259Kieli ? w.A1259Kieli.t(teksti, arvot) : teksti);
  const LAJIT = { kierros: 'Kierros', duo: '1v1', ralli: 'Ralli' };
  const SYYT = { nopeus: 'Kierros hylättiin: liian nopea', keskeytit: 'Kierros keskeytetty', kisa: 'Kierros vaihtui kisaan', lentava: 'Helikopterilla ei voi ajaa kierrosta' };

  const aika = ms => { const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60); return m + ':' + (s - m * 60).toFixed(2).padStart(5, '0'); };

  // toottaa(pohjassa) = töötin nappi alas tai ylös, laheta(o) = viesti palvelimelle, alkuun(teko) = ajaa teon, kun pelaaja on ratissa (tarvittaessa autovalikon kautta), toottaa(),
  // valikko() = autovalikko auki tai kiinni, nouse() = ulos autosta, takaisin tai toisen kyytiin, kavelemaan() = kävely ilman autoa, talli() = talli auki tai kiinni, huoneeseen() = ajo loppuu
  function luo({ juuri, Ajo, laheta, alkuun, toottaa, valikko, talli, nouse, kavelemaan, huoneeseen }) {
    const doc = w.document, viiva = Ajo.keskiviiva(), n = viiva.length, i0 = Ajo.lahtoPiste(viiva);
    let ajo = null;          // { alku, loppu, laji, kisa, ajajat, tila, huippu }: oma käynnissä oleva kierros
    let maali = null, tulokset = null, kutsu = null, ennatykset = [], omaId = 0, syy = '', syyLoppuu = 0, listaAuki = false, purettu = false;

    const el = (tagi, luokka, tyyli, teksti) => { const q = doc.createElement(tagi); q.className = 'a1259-' + luokka; q.style.cssText = tyyli; if (teksti) q.textContent = teksti; return q; };
    const kirjoita = (q, t) => { if (q.textContent !== t) q.textContent = t; };
    const nayta = (q, on, muoto = 'block') => { const t = on ? muoto : 'none'; if (q.style.display !== t) q.style.display = t; };
    const paneeli = el('kierros', 'kierros', 'position:absolute;left:10px;top:220px;width:200px;pointer-events:none;color:#fff;font:13px Ubuntu,sans-serif;display:flex;flex-direction:column;gap:6px;');
    const LAATIKKO = 'background:rgba(24,26,28,.88);border:1px solid #555;border-radius:6px;padding:6px 8px;';
    function nappi(teksti, vihje, teko) {
      const b = el('button', 'nappi', 'pointer-events:auto;flex:1 1 auto;padding:5px 8px;border:1px solid #555;border-radius:6px;background:rgba(24,26,28,.88);color:#fff;font:13px Ubuntu,sans-serif;white-space:nowrap;cursor:pointer;', teksti);
      b.type = 'button'; b.title = vihje;
      // painallus ei saa siirtää kohdistusta: muuten ajonäppäimet menisivät napille
      for (const t of ['pointerdown', 'mousedown', 'mouseup']) b.addEventListener(t, ev => { ev.preventDefault(); ev.stopPropagation(); });
      b.addEventListener('click', ev => { ev.stopPropagation(); teko(); });
      return b;
    }
    const rivi = () => el('rivi', 'rivi', 'display:flex;flex-wrap:wrap;gap:4px;');
    const kuskina = teko => () => alkuun(teko);
    const bKierros = nappi(t('Aloita kierros'), t('Siirry lähtöviivalle ja aja kierros aikaa vastaan'), kuskina(() => laheta({ t: ajo ? 'keskeyta' : 'kierros' })));
    const bReset = nappi(t('Takaisin tielle'), t('Palauta auto radalle (R)'), () => laheta({ t: 'reset' }));
    const bTootti = nappi(t('Töötti'), t('Tööttää niin kauan kuin pidät pohjassa (H)'), () => {});
    bTootti.addEventListener('pointerdown', ev => { bTootti.setPointerCapture(ev.pointerId); toottaa(true); });
    for (const evN of ['pointerup', 'pointercancel', 'lostpointercapture']) bTootti.addEventListener(evN, () => toottaa(false));
    const bDuo = nappi(t('1v1'), t('Kutsu yksi kuski kisaan'), kuskina(() => laheta({ t: 'kutsu', laji: 'duo' })));
    const bRalli = nappi(t('Ralli'), t('Kutsu kaikki kuskit ralliin'), kuskina(() => laheta({ t: 'kutsu', laji: 'ralli' })));
    const bLista = nappi(t('Ennätykset'), t('Nopeimmat kierrokset'), () => { listaAuki = !listaAuki; });
    const bAuto = nappi(t('Valitse auto'), t('Aja millä tahansa pelin autolla'), valikko), bNouse = nappi(t('Ulos autosta'), t('Kävele autosta pois tai nouse takaisin (E tai välilyönti)'), nouse), bHuone = nappi(t('Lopeta ajo'), t('Takaisin huoneeseen (Esc)'), huoneeseen), bKavele = nappi(t('Kävele'), t('Kävele minne vain ilman autoa (WASD tai klikkaa karttaa)'), kavelemaan);
    const bTalli = nappi(t('Talli'), t('Osta autoon parempia osia kierroksista saaduilla rahoilla'), talli);
    const ajajalle = rivi(), kisat = rivi(), kaikille = rivi();
    ajajalle.append(bKierros, bReset, bTootti, bNouse, bHuone); kisat.append(bDuo, bRalli); kaikille.append(bAuto, bKavele, bTalli, bLista);

    const kello = el('kello', 'kello', LAATIKKO + 'position:absolute;left:50%;top:64px;transform:translateX(-50%);pointer-events:none;text-align:center;white-space:nowrap;color:#fff;font:13px Ubuntu,sans-serif;'), kelloAika = el('aika', 'aika', 'font-size:32px;font-weight:bold;font-variant-numeric:tabular-nums;'), kelloAla = el('alla', 'alla', 'opacity:.85;');
    kello.append(kelloAika, kelloAla);
    const kutsuL = el('kutsu', 'kutsu', LAATIKKO), kutsuT = el('kutsuteksti', 'kutsuteksti', 'margin-bottom:5px;overflow-wrap:anywhere;'), kutsuR = rivi();
    const bLiity = nappi(t('Liity'), t('Tule mukaan'), kuskina(() => laheta({ t: 'liity' }))), bAja = nappi(t('Lähtö!'), t('Aloita ralli'), () => laheta({ t: 'aja' })), bPeru = nappi(t('Peru'), t('Pois kutsusta'), () => laheta({ t: 'keskeyta' }));
    kutsuR.append(bLiity, bAja, bPeru); kutsuL.append(kutsuT, kutsuR);
    const tulosL = el('tulokset', 'tulokset', LAATIKKO + 'white-space:pre-wrap;overflow-wrap:anywhere;'), listaL = el('ennatykset', 'ennatykset', LAATIKKO + 'white-space:pre-wrap;overflow-wrap:anywhere;font-variant-numeric:tabular-nums;');
    paneeli.append(ajajalle, kisat, kaikille, kutsuL, tulosL, listaL);
    const iso = el('laskuri', 'laskuri', 'position:absolute;left:50%;top:22%;transform:translateX(-50%);pointer-events:none;color:#fff;font:bold 96px Ubuntu,sans-serif;text-shadow:0 0 6px #000,4px 4px 0 #000;white-space:nowrap;display:none;');
    juuri.append(paneeli, kello, iso);   // kello on ylhäällä keskellä, jotta sen näkee ajaessa

    const sijat = rivit => rivit.map((q, i) => (i + 1) + '. ' + aika(q.ms) + '  ' + q.nimi).join('\n');
    return {
      // true = ohjaus on lukossa lähtölaskennan ajan
      get lukossa() { return !!ajo && performance.now() < ajo.alku; },
      get kisassa() { return !!ajo; },
      get tila() { return ajo ? { laji: ajo.laji, matka: ajo.tila.matka, n } : null; },
      oma(id) { omaId = id; },
      viesti(m) {
        const nyt = performance.now();
        if (m.t === 'lahto') { ajo = { alku: nyt + m.ms, laji: m.laji, kisa: m.kisa, ajajat: m.ajajat, tila: Ajo.kierrosTila(m.x, m.y, viiva, i0), huippu: -Infinity }; maali = null; tulokset = null; syy = ''; }
        else if (m.t === 'maali') { ajo = null; maali = { ...m, loppu: nyt + TULOS_MS }; }
        else if (m.t === 'kierrosPois') { ajo = null; syy = t(SYYT[m.syy] || 'Kierros päättyi'); syyLoppuu = nyt + TULOS_MS / 3; }
        else if (m.t === 'tulokset') tulokset = { ...m, loppu: nyt + TULOS_MS };
        else if (m.t === 'ennatykset') ennatykset = m.lista;
        else if (m.t === 'kutsu') kutsu = m.laji ? m : null;
      },
      // yhteys katkesi tai pelaaja nousi autosta: palvelin on jo unohtanut kierroksen
      nollaa(kokonaan) { ajo = null; if (kokonaan) { kutsu = null; omaId = 0; } },
      // auto = oma ajo tai null (auto.jalka = kuski kävelee), muut = muiden kuskien tilat palvelimelta
      paivita(nyt, { auto, muut, yhteys }) {
        if (purettu) return;
        nayta(ajajalle, yhteys, 'flex'); nayta(kisat, yhteys && !kutsu && !ajo && !!auto && !auto.jalka, 'flex'); nayta(kaikille, true, 'flex');
        const autossa = !!auto && auto.kalu !== null; nayta(bReset, autossa); nayta(bKavele, !auto && yhteys); nayta(bTalli, !!auto && yhteys); kirjoita(bHuone, autossa || !auto ? t('Lopeta ajo') : t('Takaisin huoneeseen')); nayta(bTootti, !!auto && !auto.jalka); nayta(bKierros, !!ajo || (!!auto && !auto.jalka)); nayta(bHuone, !!auto);
        nayta(bNouse, !!auto && (!auto.jalka || !!auto.kyyti || auto.jalka.lahella || !!auto.jalka.kyytiin)); kirjoita(bNouse, !auto || !auto.jalka || auto.kyyti ? t('Ulos autosta') : auto.jalka.lahella ? t('Autoon') : t('Kyytiin'));
        kirjoita(bKierros, ajo ? t('Keskeytä') : t('Aloita kierros'));
        // kello
        let laskuri = '';
        if (ajo && auto) {
          const kulunut = nyt - ajo.alku;
          if (kulunut < 0) laskuri = String(Math.ceil(-kulunut / 1000));
          else {
            if (kulunut < AJA_MS) laskuri = t('AJA!');
            Ajo.eteneKierros(ajo.tila, auto.x, auto.y, viiva); ajo.huippu = Math.max(ajo.huippu, ajo.tila.matka);
            if (ajo.tila.matka < ajo.huippu - VAARIN) laskuri = t('Väärä suunta');
          }
          const kanssa = muut.filter(q => q.kisa === ajo.kisa), edella = kanssa.filter(q => q.matka > ajo.tila.matka).length + (tulokset && tulokset.kisa === ajo.kisa ? tulokset.tulokset.length : 0);
          kirjoita(kelloAika, aika(kulunut));
          const laji = t(LAJIT[ajo.laji]), pct = Math.max(0, Math.min(99, Math.floor(ajo.tila.matka / n * 100)));
          kirjoita(kelloAla, ajo.ajajat.length > 1 ? t('{laji}, {pct} %, sija {sija}/{yhteensa}', { laji, pct, sija: edella + 1, yhteensa: ajo.ajajat.length }) : t('{laji}, {pct} %', { laji, pct }));
        } else if (maali && nyt < maali.loppu) {
          kirjoita(kelloAika, aika(maali.ms));
          kirjoita(kelloAla, (maali.ajajia > 1 ? t('Sija {sija}/{yhteensa}. ', { sija: maali.sija, yhteensa: maali.ajajia }) : '') + (maali.uusi ? t('Uusi oma ennätys!') : maali.paras ? t('Oma ennätys {aika}', { aika: aika(maali.paras) }) : '') + (maali.rahaa ? t(' +{rahaa} rallirahaa', { rahaa: maali.rahaa }) : ''));
        } else if (syy && nyt < syyLoppuu) { kirjoita(kelloAika, ''); kirjoita(kelloAla, syy); }
        nayta(kello, !!(ajo && auto) || !!(maali && nyt < maali.loppu) || !!(syy && nyt < syyLoppuu));
        nayta(iso, !!laskuri); if (laskuri) { kirjoita(iso, laskuri); const koko = laskuri.length > 5 ? '48px' : '96px'; if (iso.style.fontSize !== koko) iso.style.fontSize = koko; }
        // kutsu
        nayta(kutsuL, !!kutsu);
        if (kutsu) {
          const mukana = !!omaId && kutsu.ajajat.some(q => q.id === omaId), kutsuja = kutsu.ajajat[0].id === omaId;
          const laji = t(LAJIT[kutsu.laji]), ajajat = kutsu.ajajat.map(q => q.nimi).join(', ');
          kirjoita(kutsuT, mukana && !(kutsuja && kutsu.ajajat.length > 1) ? (kutsuja || kutsu.laji === 'duo' ? t('{laji}: {ajajat}. Odotetaan kuskia', { laji, ajajat }) : t('{laji}: {ajajat}. Kutsuja lähettää matkaan', { laji, ajajat })) : t('{laji}: {ajajat}', { laji, ajajat }));
          nayta(bLiity, !mukana); nayta(bAja, kutsu.laji === 'ralli' && kutsuja && kutsu.ajajat.length > 1); nayta(bPeru, mukana);
        }
        nayta(tulosL, !!tulokset && nyt < tulokset.loppu);
        if (tulokset) kirjoita(tulosL, t('{laji}, maalissa {valmiit}/{yhteensa}\n{sijat}', { laji: t(LAJIT[tulokset.laji]), valmiit: tulokset.tulokset.length, yhteensa: tulokset.ajajat.length, sijat: sijat(tulokset.tulokset) }));
        nayta(listaL, listaAuki); if (listaAuki) kirjoita(listaL, ennatykset.length ? t('Nopeimmat kierrokset\n{sijat}', { sijat: sijat(ennatykset) }) : t('Ei vielä ajettuja kierroksia'));
      },
      pura() { purettu = true; paneeli.remove(); kello.remove(); iso.remove(); },
    };
  }
  w.A1259Kierros = { luo, aika };
})();
