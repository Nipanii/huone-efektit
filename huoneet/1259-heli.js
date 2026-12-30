// Huone 1259 ajopeli: helikopterin kuva. Runko on oma kuva joka suuntaan (kuvat/1259/<lib>_<suunta>.png), lavat ja varjo piirretään koodilla.
// Mitat pikseleinä: runko = kuvan vasen yläkulma, roottori ja pyrsto = lapojen keskikohdat, kaikki siitä maan kohdasta, jonka päällä kopteri on.
'use strict';
(function () {
  const w = typeof window !== 'undefined' ? window : globalThis;
  const KORKEUS = 130, NOUSU = 110;   // lentokorkeus pikseleinä ja nousu pikseleinä sekunnissa
  const VAIHEITA = 6, VAIHE_MS = 40;  // lapojen eri asennot ja yhden asennon kesto
  const LAPA = 150, PERALAPA = 28;    // lapojen säteet

  const HELI = { js_r16_heli: {
    0: { runko: [-177, -208], roottori: [0, -194], pyrsto: [-139, -68] },
    1: { runko: [-194, -114], roottori: [0, -99], pyrsto: [-173, -96] },
    2: { runko: [-175, -205], roottori: [1, -130], pyrsto: [-161, -184] },
    3: { runko: [-56, -162], roottori: [1, -119], pyrsto: [1, -149] },
    4: { runko: [-133, -205], roottori: [-1, -130], pyrsto: [161, -184] },
    5: { runko: [-125, -114], roottori: [0, -99], pyrsto: [173, -96] },
    6: { runko: [-131, -208], roottori: [0, -194], pyrsto: [139, -68] },
    7: { runko: [-56, -145], roottori: [1, -119], pyrsto: [1, -30] },
  } };

  // osoite(nimi) = kuvan osoite, virhe(missä, err)
  function luo({ osoite, virhe }) {
    const doc = w.document, kuvat = new Map(), valmiit = new Map(), korkeudet = new Map();
    const uusi = (l, k) => { const c = doc.createElement('canvas'); c.width = l; c.height = k; return c; };
    function runko(lib, d) {
      const k = lib + '_' + d;
      if (!kuvat.has(k)) { kuvat.set(k, null); const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => kuvat.set(k, im); im.onerror = () => virhe('helikopteri', new Error(k)); im.src = osoite(k); }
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
      // id = kopterin tunnus, maassa = kuski on ulkona. Korkeus liukuu, ja lavat pysähtyvät, kun kopteri on maassa.
      kuva(lib, d, id, maassa, nyt) {
        let q = korkeudet.get(id); if (!q) korkeudet.set(id, q = { h: 0, nyt });
        const dt = Math.min(.25, Math.max(0, (nyt - q.nyt) / 1000)), kohde = maassa ? 0 : KORKEUS; q.nyt = nyt;
        q.h += Math.max(-NOUSU * dt, Math.min(NOUSU * dt, kohde - q.h));
        const k = kuva(lib, d, maassa && q.h === 0 ? null : Math.floor(nyt / VAIHE_MS) % VAIHEITA);
        return k && { c: k.c, x0: k.x0, y0: k.y0 - Math.round(q.h) };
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
