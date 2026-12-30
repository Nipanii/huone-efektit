// Huone 1259 ajopeli: töötti (pikselikupla + WebAudio) ja boostin liekit (valmiiksi piirretyt kanvakset).
//   Ei riippuvuuksia. Töötin äänitteet ovat kuvat/1259/tootti_1-4.wav. Kaikki DOM-elementit, kuuntelijat ja äänisolmut vapautetaan purussa.
(function (juuri, tehdas) {
  if (typeof module === 'object' && module.exports) module.exports = tehdas();
  juuri.A1259Tehosteet = tehdas();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const t = (teksti, arvot) => {
    const glob = typeof window !== 'undefined' ? window : globalThis;
    return glob.A1259Kieli ? glob.A1259Kieli.t(teksti, arvot) : teksti;
  };

  const AVAIN = 'a1259.mykka';
  const TOOTTI_MS = 800;     // visuaalisen efektin kesto ms
  // töötin ääni: alku - toistuva keskiosa - loppu samasta äänestä. Silmukan kohdat ovat sekunteja, saman jakson kohdassa.
  // Äänitteet (CC0, bigsoundbank.com s0258, s0260, s3506, s2721): kuvat/1259/tootti_<numero>.wav, tehty tiedostoilla tee-tootit.py ja tee-rekka.py
  const TOOTIT = {
    1: { alku: 0.220125, loppu: 0.912687 },
    2: { alku: 0.088969, loppu: 0.177969 },
    3: { alku: 0.111875, loppu: 0.627938 },
    4: { alku: 0.18, loppu: 1.18 },   // rekan torvi
  };
  // EHDOTUS (30.12.2026): pakettiautot ja isot 4, muut 1. 2 ja 3 ovat valittavissa: lisää auto tähän, esim. hween_c15_car: 3
  const AUTON_TOOTTI = { hween_c25_ambulance: 4 }, PIENI = 1, ISO = 4;
  const TESTIAANI = { alku: 0.12, loppu: 1.12 };   // soi vain, jos äänitettä ei saatu ladattua
  const TASO = 0.6, TESTITASO = 0.3;
  const LYHIN_S = 0.2;       // lyhytkin painallus soi näin kauan
  const VAIHTO_S = 0.012;    // silmukasta loppuun siirrytään näin nopealla ristihäivytyksellä
  const NOUSU_PX = 28;       // paljonko puhekupla nousee
  const P = 2;               // liekin pikseliruudun koko px
  const KULKU = [
    [0, -1],
    [Math.SQRT1_2, -Math.SQRT1_2],
    [1, 0],
    [Math.SQRT1_2, Math.SQRT1_2],
    [0, 1],
    [-Math.SQRT1_2, Math.SQRT1_2],
    [-1, 0],
    [-Math.SQRT1_2, -Math.SQRT1_2],
  ];
  const VARI = {
    reuna: '#d92b1e',
    oranssi: '#ff7a18',
    keltainen: '#ffe14a',
    ydin: '#fff8c4',
  };
  const ISO_PAKUT = /van|truck|humvee/i;
  const mod = (a, n) => ((a % n) + n) % n;

  function tootinNumero(lib) {
    const nimi = String(lib || '').split('*')[0];
    return AUTON_TOOTTI[nimi] || (ISO_PAKUT.test(nimi) ? ISO : PIENI);
  }

  // testiäänen nopeus: isot autot matalammalta, ambulanssi korkeammalta
  function tootNopeus(lib) {
    const nimi = String(lib || '');
    if (nimi === 'hween_c25_ambulance') return 1.12;
    return ISO_PAKUT.test(nimi) ? 0.8 : 1;
  }

  // oma testiääni, jos äänite puuttuu: kaksi torvea (taajuudet kokonaisia hertsejä, joten sekunnin silmukka on saumaton)
  function piirraTootti(ac) {
    const { alku: A, loppu: B } = TESTIAANI, HANTA = 0.1, sr = 32000, n = Math.ceil((B + HANTA) * sr);
    const puskuri = ac.createBuffer(1, n, sr), d = puskuri.getChannelData(0);
    let huippu = 0;
    for (const f of [405, 507]) for (let k = 1; k <= 14; k++) {
      const hz = f * k, voima = (1 / k + 1.1 * Math.exp(-(((hz - 2400) / 900) ** 2))) * (k % 2 ? 1 : 0.7);   // torven kellon korostama alue 2,4 kHz
      for (let i = 0; i < n; i++) {
        const t = i / sr, nousu = Math.min(1, t / (0.012 + 0.004 * k)), lasku = t > B ? Math.max(0, 1 - (t - B) / HANTA) ** (1 + k * 0.3) : 1;   // yläsävelet syttyvät viimeisinä ja sammuvat ensin
        d[i] += voima * nousu * lasku * Math.sin(2 * Math.PI * hz * (t - A) + k * k);   // vaiheet hajalleen: ei terävää piikkiä joka jaksossa
      }
    }
    for (let i = 0; i < n; i++) { d[i] = Math.tanh(d[i] * 0.3); huippu = Math.max(huippu, Math.abs(d[i])); }
    for (let i = 0; i < n; i++) d[i] /= huippu;
    return puskuri;
  }

  // Liekin yksikkösuunta ruudulla (vastakkaiseen suuntaan kuin auton ajosuunta d).
  function liekkiSuunta(d) {
    const k = KULKU[d];
    const ix = (-k[0] + k[1]) * 32;
    const iy = (-k[0] - k[1]) * 16;
    const pit = Math.hypot(ix, iy) || 1;
    return [ix / pit, iy / pit];
  }

  // Liekin muoto paikallisissa koordinaateissa: t = etäisyys tyvestä kärkeen, s = poikkeama sivulle.
  const VAIHEET = [
    { pit: 26, lev: 7.2, taipuma: 0, kipina: [30, 0] },
    { pit: 31, lev: 6.4, taipuma: 2.2, kipina: [34, -2] },
    { pit: 23, lev: 7.8, taipuma: -1.8, kipina: [28, 3] },
    { pit: 33, lev: 7.0, taipuma: 1.0, kipina: [36, 1] },
  ];

  function piirraLiekki(vaihe, d, doc) {
    const v = VAIHEET[vaihe];
    const [ux, uy] = liekkiSuunta(d);
    const px = -uy, py = ux;

    // Lasketaan rajat liekin nurkkapisteistä ja parillistetaan pikseliruudukkoon.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const tMin = -3, tMax = v.kipina[0] + 3, sMax = v.lev + 3;
    for (const t of [tMin, tMax]) for (const s of [-sMax, sMax]) {
      const gx = t * ux + s * px, gy = t * uy + s * py;
      if (gx < x0) x0 = gx;
      if (gx > x1) x1 = gx;
      if (gy < y0) y0 = gy;
      if (gy > y1) y1 = gy;
    }
    const ox = Math.floor(x0 / P) * P;
    const oy = Math.floor(y0 / P) * P;
    const w = Math.max(P, Math.ceil(x1 / P) * P - ox);
    const h = Math.max(P, Math.ceil(y1 / P) * P - oy);

    const c = doc.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext && c.getContext('2d');
    if (!g) return { c, ox, oy };
    if (typeof g.clearRect === 'function') g.clearRect(0, 0, w, h);

    for (let gy = oy + P / 2; gy < oy + h; gy += P) {
      for (let gx = ox + P / 2; gx < ox + w; gx += P) {
        const t = gx * ux + gy * uy;
        const s = gx * px + gy * py;
        let vari = null;

        if (t >= -2 && t <= v.pit) {
          const u = Math.max(0, t / v.pit);
          const keski = v.taipuma * u * u;
          const leveys = v.lev * Math.sin(Math.min(1, u + 0.16) * Math.PI * 0.62) * (1 - 0.72 * u * u);
          const et = Math.abs(s - keski);
          if (et <= leveys) vari = VARI.reuna;
          if (et <= leveys * 0.72 && t <= v.pit * 0.88) vari = VARI.oranssi;
          if (et <= leveys * 0.44 && t >= 0 && t <= v.pit * 0.66) vari = VARI.keltainen;
          if (et <= leveys * 0.24 && t >= 0 && t <= v.pit * 0.34) vari = VARI.ydin;
        }
        if (!vari && Math.hypot(t - v.kipina[0], s - v.kipina[1]) <= 1.8) {
          vari = vaihe % 2 ? VARI.oranssi : VARI.keltainen;
        }
        if (vari) {
          g.fillStyle = vari;
          g.fillRect(gx - P / 2 - ox, gy - P / 2 - oy, P, P);
        }
      }
    }
    return { c, ox, oy };
  }

  function lueMykka(glob) {
    try {
      return !!(glob.localStorage && glob.localStorage.getItem(AVAIN) === '1');
    } catch (err) {
      return false;
    }
  }

  function tallennaMykka(glob, arvo) {
    try {
      if (glob.localStorage) glob.localStorage.setItem(AVAIN, arvo ? '1' : '0');
    } catch (err) {}
  }

  function luo({ juuri, paneeli } = {}) {
    const glob = typeof window !== 'undefined' ? window : globalThis;
    const doc = (juuri && juuri.ownerDocument) || glob.document;
    let purettu = false;
    let mykka = lueMykka(glob);
    let ac = null;
    let audioEstetty = false;
    const aanet = new Set();       // soivat { lahteet, gain, voima, alku }
    const aanitteet = new Map();   // töötin numero -> ladattu ääni
    let testiaani = null;
    const liekkiKuvat = new Map(); // 'vaihe:d' -> { c, ox, oy }
    const aktiiviset = [];         // näkyvät tööttiefektit
    const vapaat = [];             // kierrätyksessä olevat elementtioliot
    let viimeNyt = null;

    // Erillinen kerros, joka ei vie klikkauksia peliltä.
    const kerros = doc.createElement('div');
    kerros.className = 'a1259-tehosteet';
    kerros.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:visible;';
    if (juuri && typeof juuri.appendChild === 'function') juuri.appendChild(kerros);

    // Mykistysnappi rallin paneeliin muiden nappien tyyliin ja leveyteen.
    const kohdePaneeli = paneeli || (juuri && typeof juuri.querySelector === 'function' ? juuri.querySelector('.a1259-kierros') : null);
    const nappi = doc.createElement('button');
    nappi.type = 'button';
    nappi.className = 'a1259-mykka';
    nappi.style.cssText = 'pointer-events:auto;width:100%;box-sizing:border-box;padding:5px 8px;border:1px solid #555;border-radius:6px;background:rgba(24,26,28,.88);color:#fff;font:13px Ubuntu,sans-serif;white-space:nowrap;cursor:pointer;';
    let nappiMykka = null;
    function paivitaNappi() {
      if (nappiMykka === mykka) return;
      nappiMykka = mykka;
      nappi.textContent = mykka ? t('Töötti: pois') : t('Töötti: päällä');
      const teksti = mykka ? t('Töötti mykistetty, ota ääni käyttöön') : t('Mykistä töötti');
      nappi.title = teksti;
      if (typeof nappi.setAttribute === 'function') {
        nappi.setAttribute('aria-label', teksti);
        nappi.setAttribute('aria-pressed', mykka ? 'true' : 'false');
      }
      if (nappi.style) nappi.style.opacity = mykka ? '0.75' : '1';
    }
    const estaaKohdistus = ev => {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
    };
    const vaihdaMykka = ev => {
      if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
      api.mykista(!mykka);
    };
    if (typeof nappi.addEventListener === 'function') {
      for (const t of ['pointerdown', 'mousedown', 'mouseup']) nappi.addEventListener(t, estaaKohdistus);
      nappi.addEventListener('click', vaihdaMykka);
    }
    paivitaNappi();
    if (kohdePaneeli) {
      const kello = typeof kohdePaneeli.querySelector === 'function' ? kohdePaneeli.querySelector('.a1259-kello') : null;
      if (kello && typeof kohdePaneeli.insertBefore === 'function') kohdePaneeli.insertBefore(nappi, kello);
      else if (typeof kohdePaneeli.appendChild === 'function') kohdePaneeli.appendChild(nappi);
    } else if (kerros && typeof kerros.appendChild === 'function') {
      kerros.appendChild(nappi);
    }

    function sammutaSolmu(solmu) {
      aanet.delete(solmu);
      for (const q of solmu.lahteet) { try { q.stop(); } catch (err) {} try { q.disconnect(); } catch (err) {} }
      try { solmu.gain.disconnect(); } catch (err) {}
    }

    // äänitteet valmiiksi ennen ensimmäistä tööttiä
    function lataaAanet() {
      const AC = glob.OfflineAudioContext, kansio = glob.A1259_AANET || 'https://nipanii.github.io/huone-efektit/kuvat/1259/';   // osoite tai { numero: äänen osoite }
      if (!AC || typeof glob.fetch !== 'function') return;
      for (const n of new Set([PIENI, ISO, ...Object.values(AUTON_TOOTTI)])) glob.fetch(typeof kansio === 'string' ? kansio + 'tootti_' + n + '.wav' : kansio[n]).then(r => { if (!r.ok) throw new Error('töötti ' + r.status); return r.arrayBuffer(); }).then(b => new AC(1, 1, 32000).decodeAudioData(b)).then(b => { aanitteet.set(n, b); }).catch(() => {});   // testiääni jää käyttöön
    }
    lataaAanet();

    function tootinAani(lib) {
      const n = tootinNumero(lib), puskuri = aanitteet.get(n);
      return puskuri ? { puskuri, ...TOOTIT[n], nopeus: 1, taso: TASO } : { puskuri: testiaani || (testiaani = piirraTootti(ac)), ...TESTIAANI, nopeus: tootNopeus(lib), taso: TESTITASO };
    }

    // äänen osa omalla häivytyksellään: kohta = mistä alkaa, silmukka = toistuuko keskiosa
    function osa(solmu, t, kohta, silmukka) {
      const q = ac.createBufferSource(), g = ac.createGain();
      q.buffer = solmu.aani.puskuri; q.playbackRate.value = solmu.aani.nopeus;
      q.loop = silmukka; q.loopStart = solmu.aani.alku; q.loopEnd = solmu.aani.loppu;
      q.connect(g); g.connect(solmu.gain); q.start(t, kohta); solmu.lahteet.push(q);
      return { q, g: g.gain };
    }

    // soi, kunnes lopetaTootti
    function soitaTootti(voima, lib) {
      if (purettu || mykka || audioEstetty || voima <= 0 || doc.hidden) return;
      const AC = glob.AudioContext || glob.webkitAudioContext;
      if (!AC) return;
      try {
        if (!ac) ac = new AC();
        if (ac.state === 'suspended') ac.resume().catch(() => {});
        const t = ac.currentTime, solmu = { lahteet: [], gain: ac.createGain(), aani: tootinAani(lib), voima, alku: t };
        solmu.gain.gain.value = solmu.aani.taso * voima; solmu.gain.connect(ac.destination);
        solmu.soi = osa(solmu, t, 0, true); aanet.add(solmu);
        return solmu;
      } catch (err) {
        if (!ac) audioEstetty = true;
      }
    }

    // keskiosasta suoraan äänen omaan loppuun
    function lopetaTootti(solmu) {
      if (!solmu || !aanet.has(solmu) || solmu.loppuu || !ac) return;
      solmu.loppuu = true;
      const t = Math.max(ac.currentTime, solmu.alku + LYHIN_S), { q, g } = solmu.soi, loppu = osa(solmu, t, solmu.aani.loppu, false);
      g.setValueAtTime(1, t); g.linearRampToValueAtTime(0, t + VAIHTO_S); q.stop(t + VAIHTO_S);
      loppu.g.setValueAtTime(0, t); loppu.g.linearRampToValueAtTime(1, t + VAIHTO_S);
      loppu.q.onended = () => sammutaSolmu(solmu);
    }

    // piilossa olevan välilehden peli ei päivity, joten se ei huomaisi töötin loppuvan
    const piiloon = () => { if (doc.hidden) { for (const q of [...aanet]) sammutaSolmu(q); pohjassa.clear(); } };
    if (doc.addEventListener) doc.addEventListener('visibilitychange', piiloon);

    function luoKupla() {
      const el = doc.createElement('div');
      el.className = 'a1259-tootti';
      el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;font:bold 11px/1 monospace;letter-spacing:1px;display:flex;align-items:center;gap:2px;will-change:transform,opacity;';
      const vasen = doc.createElement('span');
      vasen.textContent = '((';
      vasen.style.cssText = 'color:#ff7a18;text-shadow:1px 1px 0 #1b1b1b;';
      const teksti = doc.createElement('span');
      teksti.textContent = t('TÖÖT!');
      teksti.style.cssText = 'padding:2px 5px;background:#fff4cc;color:#1b1b1b;border:2px solid #1b1b1b;box-shadow:2px 2px 0 #1b1b1b;';
      const oikea = doc.createElement('span');
      oikea.textContent = '))';
      oikea.style.cssText = 'color:#ff7a18;text-shadow:1px 1px 0 #1b1b1b;';
      if (typeof el.appendChild === 'function') {
        el.appendChild(vasen);
        el.appendChild(teksti);
        el.appendChild(oikea);
      }
      if (kerros && typeof kerros.appendChild === 'function') kerros.appendChild(el);
      return { el, x: 0, y: 0, alku: null, transform: '', opacity: '', display: '' };
    }

    function asetaTyyli(ef, transform, opacity, display) {
      if (ef.display !== display) {
        ef.display = display;
        ef.el.style.display = display;
      }
      if (transform !== null && ef.transform !== transform) {
        ef.transform = transform;
        ef.el.style.transform = transform;
      }
      if (opacity !== null && ef.opacity !== opacity) {
        ef.opacity = opacity;
        ef.el.style.opacity = opacity;
      }
    }

    function poistaElementti(el) {
      if (!el) return;
      if (typeof el.remove === 'function') el.remove();
      else if (el.parentNode && typeof el.parentNode.removeChild === 'function') el.parentNode.removeChild(el);
    }

    const pohjassa = new Map();   // kuka -> { solmu, ef }: töötti, jota pidetään pohjassa

    const api = {
      // joka ruudunpäivityksellä, kun kuka pitää tööttiä pohjassa: tila = { x, y, voima, lib }, null = päästi irti
      pida(kuka, tila) {
        if (purettu) return;
        let q = pohjassa.get(kuka);
        if (!tila) { if (q) { pohjassa.delete(kuka); lopetaTootti(q.solmu); } return; }
        if (!q) { pohjassa.set(kuka, q = { solmu: soitaTootti(tila.voima, tila.lib), ef: vapaat.length ? vapaat.pop() : luoKupla() }); aktiiviset.push(q.ef); }
        q.ef.x = Math.round(tila.x); q.ef.y = Math.round(tila.y); q.ef.alku = null;   // kupla haihtuu vasta irti päästäessä
        const s = q.solmu;
        if (s && aanet.has(s) && Math.abs(s.voima - tila.voima) > 0.02 && !s.loppuu) { s.voima = tila.voima; s.gain.gain.setTargetAtTime(s.aani.taso * tila.voima, ac.currentTime, 0.05); }
      },

      toot({ x = 0, y = 0, voima = 1, lib = '' } = {}) {
        if (purettu) return;
        const v = Math.max(0, Math.min(1, Number.isFinite(voima) ? voima : 1));
        lopetaTootti(soitaTootti(v, lib));

        const ef = vapaat.length ? vapaat.pop() : luoKupla();
        ef.x = Math.round(x);
        ef.y = Math.round(y);
        ef.alku = viimeNyt;
        asetaTyyli(ef, `translate(${ef.x}px, ${ef.y}px) translate(-50%, -100%)`, '1', 'flex');
        aktiiviset.push(ef);
      },

      liekit(vaihe = 0, d = 2) {
        const v = mod(Math.floor(vaihe || 0), 4);
        const suunta = mod(Math.floor(d === undefined ? 2 : d), 8);
        const k = v + ':' + suunta;
        let kuva = liekkiKuvat.get(k);
        if (!kuva) {
          kuva = piirraLiekki(v, suunta, doc);
          liekkiKuvat.set(k, kuva);
        }
        return kuva;
      },

      paivita(nyt) {
        if (purettu) return;
        const t = Number.isFinite(nyt) ? nyt : 0;
        viimeNyt = t;
        for (let i = aktiiviset.length - 1; i >= 0; i--) {
          const ef = aktiiviset[i];
          if (ef.alku === null) ef.alku = t;
          const u = (t - ef.alku) / TOOTTI_MS;
          if (u >= 1) {
            asetaTyyli(ef, null, null, 'none');
            aktiiviset.splice(i, 1);
            vapaat.push(ef);
            continue;
          }
          const k = Math.max(0, u);
          const y = Math.round(ef.y - k * NOUSU_PX);
          const opa = k < 0.55 ? 1 : Math.max(0, 1 - (k - 0.55) / 0.45);
          asetaTyyli(ef, `translate(${ef.x}px, ${y}px) translate(-50%, -100%)`, opa.toFixed(2), 'flex');
        }
      },

      mykista(arvo) {
        const uusi = !!arvo;
        mykka = uusi;
        tallennaMykka(glob, mykka);
        paivitaNappi();
        if (mykka && aanet.size) {
          for (const solmu of [...aanet]) sammutaSolmu(solmu);
        }
      },

      get mykka() {
        return mykka;
      },

      pura() {
        if (purettu) return;
        purettu = true;
        if (doc.removeEventListener) doc.removeEventListener('visibilitychange', piiloon);
        for (const solmu of [...aanet]) sammutaSolmu(solmu);
        if (ac) {
          try { if (typeof ac.close === 'function') ac.close(); } catch (err) {}
          ac = null;
        }
        if (typeof nappi.removeEventListener === 'function') {
          for (const t of ['pointerdown', 'mousedown', 'mouseup']) nappi.removeEventListener(t, estaaKohdistus);
          nappi.removeEventListener('click', vaihdaMykka);
        }
        poistaElementti(nappi);
        for (const ef of aktiiviset) poistaElementti(ef.el);
        for (const ef of vapaat) poistaElementti(ef.el);
        aktiiviset.length = 0;
        vapaat.length = 0;
        poistaElementti(kerros);
        liekkiKuvat.clear();
      },
    };

    return api;
  }

  return { luo };
});
