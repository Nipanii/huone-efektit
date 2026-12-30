// Huone 1259 ajopeli: helikopterin kuva. Runko on oma kuva joka suuntaan (kuvat/1259/<lib>_<suunta>.png), lavat ja varjo piirretään koodilla.
// Mitat pikseleinä: runko = kuvan vasen yläkulma, roottori ja pyrsto = lapojen keskikohdat, kaikki siitä maan kohdasta, jonka päällä kopteri on.
'use strict';
(function () {
  const w = typeof window !== 'undefined' ? window : globalThis;
  const KORKEUS = 130, YLI = 220, NOUSU = 110;   // lentokorkeus pikseleinä, korkeus puiden ja talojen yllä (EHDOTUS) ja nousu pikseleinä sekunnissa
  const VAIHEITA = 6, VAIHE_MS = 40;  // lapojen eri asennot ja yhden asennon kesto
  const UUSINTA_MS = 3000;            // epäonnistunut kuva haetaan uudelleen
  const LAPA = 150, PERALAPA = 28;    // lapojen säteet

  const HELI = { js_r16_heli: {
    0: { runko: [-182, -155], roottori: [0, -141], pyrsto: [-152, -20] },
    1: { runko: [-195, -114], roottori: [0, -99], pyrsto: [-174, -96] },
    2: { runko: [-176, -205], roottori: [0, -130], pyrsto: [-162, -184] },
    3: { runko: [-57, -162], roottori: [0, -119], pyrsto: [0, -149] },
    4: { runko: [-132, -205], roottori: [0, -130], pyrsto: [162, -184] },
    5: { runko: [-124, -114], roottori: [0, -99], pyrsto: [174, -96] },
    6: { runko: [-126, -155], roottori: [0, -141], pyrsto: [152, -20] },
    7: { runko: [-57, -145], roottori: [0, -119], pyrsto: [0, -30] },
  } };

  // osoite(nimi) = kuvan osoite, virhe(missä, err)
  function luo({ osoite, virhe }) {
    const doc = w.document, kuvat = new Map(), valmiit = new Map(), korkeudet = new Map();
    const uusi = (l, k) => { const c = doc.createElement('canvas'); c.width = l; c.height = k; return c; };
    function runko(lib, d) {
      const k = lib + '_' + d;
      if (!kuvat.has(k)) { kuvat.set(k, null); const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => kuvat.set(k, im); im.onerror = () => { virhe('helikopteri', new Error(k)); setTimeout(() => kuvat.delete(k), UUSINTA_MS); }; im.src = osoite(k); }
      return kuvat.get(k);
    }
    // läpikuultavat lavat kiekkona: litteä = huoneen vaakataso (leveys kaksi kertaa korkeus)
    function lavat(g, x, y, sade, litteys, kulma, pyorii) {
      for (let i = 0; i < 4; i++) {
        const a = kulma + Math.PI / 4 + i * Math.PI / 2, leveys = pyorii ? .5 : .05;
        g.beginPath(); g.moveTo(x, y); g.ellipse(x, y, sade, sade * litteys, 0, a, a + leveys); g.closePath();
        g.fillStyle = pyorii ? 'rgba(170,172,175,.38)' : 'rgba(60,62,66,.95)'; g.fill();
      }
    }
    // -> { c, x0, y0 } maan kohdasta mitattuna, tai null, kunnes kuva on ladattu. vaihe null = lavat paikallaan
    function kuva(lib, d, vaihe) {
      const im = runko(lib, d), m = HELI[lib][d]; if (!im) return null;
      const k = lib + ':' + d + ':' + vaihe;
      if (!valmiit.has(k)) {
        const [bx, by] = m.runko, [rx, ry] = m.roottori, [px, py] = m.pyrsto, R = LAPA + 2;
        const x0 = Math.floor(Math.min(bx, rx - R, px - PERALAPA)), x1 = Math.ceil(Math.max(bx + im.width, rx + R, px + PERALAPA));
        const y0 = Math.floor(Math.min(by, ry - R / 2, py - PERALAPA)), y1 = Math.ceil(Math.max(by + im.height, ry + R / 2, py + PERALAPA));
        const c = uusi(x1 - x0, y1 - y0), g = c.getContext('2d'), a = (vaihe || 0) / VAIHEITA * Math.PI / 2;
        g.drawImage(im, bx - x0, by - y0);
        lavat(g, px - x0, py - y0, PERALAPA, 1, a, vaihe !== null); lavat(g, rx - x0, ry - y0, LAPA, .5, a, vaihe !== null);
        valmiit.set(k, { c, x0, y0 });
      }
      return valmiit.get(k);
    }
    let varjokuva = null;
    return {
      KORKEUS, NOUSUAIKA: (YLI - KORKEUS) / NOUSU,   // sekuntia lentokorkeudesta puiden ylle
      // id = kopterin tunnus, maassa = kuski on ulkona. Korkeus liukuu, ja lavat pysähtyvät, kun kopteri on maassa.
      kuva(lib, d, id, maassa, nyt, korkealle) {
        let q = korkeudet.get(id); if (!q) korkeudet.set(id, q = { h: 0, nyt });
        const dt = Math.min(.25, Math.max(0, (nyt - q.nyt) / 1000)), kohde = maassa ? 0 : korkealle ? YLI : KORKEUS; q.nyt = nyt;
        q.h += Math.max(-NOUSU * dt, Math.min(NOUSU * dt, kohde - q.h));
        const vaihe = maassa && q.h === 0 ? null : Math.floor(nyt / VAIHE_MS) % VAIHEITA;
        for (let i = 0; i < 8; i++) runko(lib, i);   // kaikki suunnat valmiiksi, ettei kopteri katoa kääntyessä
        let k = kuva(lib, d, vaihe);
        if (k) q.d = d; else if (q.d !== undefined) k = kuva(lib, q.d, vaihe);
        return k && { c: k.c, x0: k.x0, y0: k.y0 - Math.round(q.h), ilmassa: q.h > 0 };
      },
      nayte: lib => kuva(lib, 2, null),
      varjo() {
        if (varjokuva) return varjokuva;
        const c = uusi(120, 60), g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,.28)'; g.beginPath(); g.ellipse(60, 30, 58, 28, 0, 0, Math.PI * 2); g.fill();
        return varjokuva = { c, ox: -60, oy: -30 };
      },
      unohda(id) { korkeudet.delete(id); },
    };
  }
  w.A1259Heli = { luo, KORKEUS };
})();
