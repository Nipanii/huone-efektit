// Huone 1259 ajopeli: töötti (pikselikupla + WebAudio) ja boostin liekit (valmiiksi piirretyt kanvakset).
//   Ei riippuvuuksia eikä tiedostoja. Kaikki DOM-elementit, kuuntelijat ja äänisolmut vapautetaan purussa.
(function (juuri, tehdas) {
  if (typeof module === 'object' && module.exports) module.exports = tehdas();
  juuri.A1259Tehosteet = tehdas();
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const AVAIN = 'a1259.mykka';
  const TOOTTI_MS = 800;     // visuaalisen efektin kesto ms
  const AANI_S = 0.35;       // töötin äänen kesto s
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

  function tootSavel(lib) {
    const nimi = String(lib || '');
    if (nimi === 'hween_c25_ambulance') return [466, 622];
    if (ISO_PAKUT.test(nimi)) return [220, 277];
    return [392, 494];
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
    const aanet = new Set();       // aktiiviset { osc1, osc2, gain }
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
      nappi.textContent = mykka ? 'Töötti: pois' : 'Töötti: päällä';
      const teksti = mykka ? 'Töötti mykistetty, ota ääni käyttöön' : 'Mykistä töötti';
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
      try { if (solmu.osc1 && solmu.osc1.stop) solmu.osc1.stop(); } catch (err) {}
      try { if (solmu.osc2 && solmu.osc2.stop) solmu.osc2.stop(); } catch (err) {}
      try { if (solmu.osc1 && solmu.osc1.disconnect) solmu.osc1.disconnect(); } catch (err) {}
      try { if (solmu.osc2 && solmu.osc2.disconnect) solmu.osc2.disconnect(); } catch (err) {}
      try { if (solmu.gain && solmu.gain.disconnect) solmu.gain.disconnect(); } catch (err) {}
    }

    // pitka = soi, kunnes lopetaTootti; muuten AANI_S
    function soitaTootti(voima, lib, pitka) {
      if (purettu || mykka || audioEstetty || voima <= 0) return;
      const AC = glob.AudioContext || glob.webkitAudioContext;
      if (!AC) return;
      try {
        if (!ac) ac = new AC();
        if (ac.state === 'suspended' && typeof ac.resume === 'function') {
          const p = ac.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        }
        const t = Number(ac.currentTime) || 0;
        const [f1, f2] = tootSavel(lib);
        const taso = 0.12 * voima;
        const gain = ac.createGain();
        if (gain.gain) {
          gain.gain.setValueAtTime(0.0001, t);
          gain.gain.linearRampToValueAtTime(taso, t + 0.015);
          if (!pitka) {
            gain.gain.setValueAtTime(taso, t + AANI_S - 0.07);
            gain.gain.exponentialRampToValueAtTime(0.0001, t + AANI_S);
          }
        }
        if (typeof gain.connect === 'function') gain.connect(ac.destination);

        const osc1 = ac.createOscillator();
        const osc2 = ac.createOscillator();
        osc1.type = 'sawtooth';
        osc2.type = 'triangle';
        if (osc1.frequency && osc1.frequency.setValueAtTime) osc1.frequency.setValueAtTime(f1, t);
        if (osc2.frequency && osc2.frequency.setValueAtTime) osc2.frequency.setValueAtTime(f2, t);
        if (typeof osc1.connect === 'function') osc1.connect(gain);
        if (typeof osc2.connect === 'function') osc2.connect(gain);

        const solmu = { osc1, osc2, gain, voima, alku: t };
        aanet.add(solmu);
        osc1.onended = () => sammutaSolmu(solmu);

        if (typeof osc1.start === 'function') osc1.start(t);
        if (typeof osc2.start === 'function') osc2.start(t);
        if (!pitka) {
          if (typeof osc1.stop === 'function') osc1.stop(t + AANI_S);
          if (typeof osc2.stop === 'function') osc2.stop(t + AANI_S);
        }
        return solmu;
      } catch (err) {
        if (!ac) audioEstetty = true;
      }
    }

    // lyhytkin painallus soi AANI_S:n ajan
    function lopetaTootti(solmu) {
      if (!solmu || !aanet.has(solmu) || !ac) return;
      const loppu = Math.max(ac.currentTime + 0.07, solmu.alku + AANI_S);
      solmu.gain.gain.setTargetAtTime(0.0001, loppu - 0.07, 0.015);
      solmu.osc1.stop(loppu); solmu.osc2.stop(loppu);
    }

    function luoKupla() {
      const el = doc.createElement('div');
      el.className = 'a1259-tootti';
      el.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;white-space:nowrap;font:bold 11px/1 monospace;letter-spacing:1px;display:flex;align-items:center;gap:2px;will-change:transform,opacity;';
      const vasen = doc.createElement('span');
      vasen.textContent = '((';
      vasen.style.cssText = 'color:#ff7a18;text-shadow:1px 1px 0 #1b1b1b;';
      const teksti = doc.createElement('span');
      teksti.textContent = 'TÖÖT!';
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
        if (!q) { pohjassa.set(kuka, q = { solmu: soitaTootti(tila.voima, tila.lib, true), ef: vapaat.length ? vapaat.pop() : luoKupla() }); aktiiviset.push(q.ef); }
        q.ef.x = Math.round(tila.x); q.ef.y = Math.round(tila.y); q.ef.alku = null;   // kupla haihtuu vasta irti päästäessä
        const s = q.solmu;
        if (s && aanet.has(s) && Math.abs(s.voima - tila.voima) > 0.02 && ac.currentTime > s.alku + 0.015) { s.voima = tila.voima; s.gain.gain.setTargetAtTime(0.12 * tila.voima, ac.currentTime, 0.05); }
      },

      toot({ x = 0, y = 0, voima = 1, lib = '' } = {}) {
        if (purettu) return;
        const v = Math.max(0, Math.min(1, Number.isFinite(voima) ? voima : 1));
        soitaTootti(v, lib);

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
