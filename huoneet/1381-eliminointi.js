// Eliminointitaulu telkkariin: salmiakkiruudukko pelaajien naamoista ja numeroista, eliminoidut harmaantuvat.
// Puhdas piirto: ei ajastimia, ei DOMia, ei pelin tilaa. Kutsuja antaa kankaan kontekstin, koon, pelaajat ja ajan.
//
// Käyttö:
//   const E = window.squidEliminointi;                       // node: require('./eliminointi.js')
//   const naama = E.teeNaama(hahmonKangas, (w, h) => ...);   // kerran per pelaaja, kun asu muuttuu
//   const kesto = E.laskeKesto(pelaajat, eliminoidut);
//   E.piirra(cx, { w: 480, h: 345, pelaajat, eliminoidut, ms: nyt - alku });
//
//   pelaajat: [{ id, numero: '067', naama, elossa }] koko pelin alkujoukko, myös kuolleet: silloin ruudut pysyvät paikoillaan
//   eliminoidut: [id, ...] tällä kierroksella kuolleet. Lista voittaa elossa-kentän, joten pelaajan saa merkitä kuolleeksi jo ennen taulua.
//
// Animaatio (omistaja 1.1.2027 08:19-08:22): koko taulu ensin. 1-3 eliminoitua nousee isoina vierekkäin, harmaantuu ja palaa
// kerralla ruutuihinsa. 4 tai enemmän harmaantuu koko taulussa yhtä aikaa. Vain pehmeitä siirtymiä, ei välkettä.
'use strict';

(function (root) {
  const ISONA_ENINTAAN = 3; // omistaja 1.1.2027 08:22: "up to 3 pelaajaa", sitä useampi koko taulussa

  // Kestot ovat EHDOTUS: omistaja ei ole antanut lukuja.
  const KESTOT = {
    alkuMs: 400, // koko taulu näkyy ennen kuin mitään tapahtuu
    alkuKaikkiMs: 800, // sama, kun 4+ harmaantuu yhtä aikaa: enemmän katsottavaa
    nousuMs: 400,
    isonaMs: 500, // isona väreissä: ehtii tunnistaa naaman ja numeron
    harmaaMs: 600,
    harmaanaMs: 400, // isona harmaana
    paluuMs: 400,
    loppuMs: 600, // lopputila
    harmaaKaikkiMs: 1000, // 4+: kaikki yhtä aikaa taulussa
    loppuKaikkiMs: 1000,
  };

  const ULKOASU = {
    reuna: 7, // tyhjää kankaan reunaan, px
    ruutuEnintaan: 104, // pieni joukko ei saa niin isoja ruutuja, ettei isona nouseva enää erotu niistä
    rako: 0.1, // tumma rako ruutujen välissä, osuus ruudun leveydestä
    isoVara: 8,
    isoEnintaan: 290, // yhden eliminoidun leveys: taulu jää näkyviin sen ympärille
    naama: 0.39, // pään korkeus / ruudun korkeus
    naamaY: -0.145, // pään keskikohta ruudun keskeltä, osuus ruudun korkeudesta
    numero: 0.145, // kirjainkoko / ruudun korkeus
    numeroY: 0.235,
    fontti: 'Ubuntu, sans-serif',
    himmennys: 0.66, // taulu tummuu isojen ruutujen takana
    kuolleenTummuus: 0.5,
  };

  const TAUSTAT = {
    tumma: { yla: '#1f6a5c', ala: '#0c2c2b', reuna: '#58b8a0' },
    pinkki: { yla: '#f4a3bf', ala: '#f19ab8', reuna: '#000000' },
  };
  const POHJA = '#000000';
  const TYHJA_RUUTU = '#0e1116';

  // Habbo-hahmon vakiokangas on 90 x 130 (suunta 3, kasvot kameraan): päästä hartioihin.
  const HAHMO = { x: 15, y: 30, w: 60, h: 62, paaX: 46.5, paaY: 54, paaH: 32 };
  const NAAMAN_KERROIN = 4; // kokonaisluku: pikselit pysyvät terävinä myös välikoissa

  const rajaa = (v) => Math.max(0, Math.min(1, v));
  const pehmea = (v) => { const t = rajaa(v); return t * t * t * (t * (t * 6 - 15) + 10); };
  const vali = (a, b, t) => a + (b - a) * t;
  const avainTeksti = (v) => String(v);
  const numeroTeksti = (v) => String(v).padStart(3, '0'); // 54 -> 054 kuten takissa

  // ---- Asettelu ----

  // Rivien ruutumäärät: vierekkäiset rivit eroavat yhdellä, jolloin salmiakit lomittuvat ja jokainen rivi on keskellä.
  // Palauttaa n ruudun rivit, joissa vajaat rivit ovat mieluiten ylä- ja alareunassa, tai null.
  const etsiRivit = (n, riveja, leveys, peilaa) => {
    const pituus = peilaa ? (riveja + 1) / 2 : riveja;
    if (peilaa && riveja % 2 === 0) return null;
    const keski = (riveja - 1) / 2;
    let tilat = new Map(); // "ruutuja rivillä|summa" -> { hinta, rivit }
    for (let i = 0; i < pituus; i++) {
      const paino = peilaa && i < keski ? 2 : 1;
      const keskella = 1 - Math.abs(i - keski) / (keski + 1);
      const uudet = new Map();
      const lisaa = (maara, summa, hinta, rivit) => {
        if (maara < 1 || maara > leveys) return;
        const s = summa + maara * paino;
        if (s > n) return;
        // Yhden ruudun vajaus kuuluu lomitukseen, sitä suurempi keskellä tekisi muodosta tiimalasin.
        const vajaus = leveys - maara;
        const h = hinta + (Math.max(0, vajaus - 1) + vajaus * 0.01) * paino * keskella;
        const k = maara + '|' + s;
        const v = uudet.get(k);
        if (!v || h < v.hinta - 1e-9) uudet.set(k, { maara, summa: s, hinta: h, rivit: [...rivit, maara] });
      };
      if (i === 0) for (let m = leveys; m >= 1; m--) lisaa(m, 0, 0, []);
      else for (const t of tilat.values()) { lisaa(t.maara + 1, t.summa, t.hinta, t.rivit); lisaa(t.maara - 1, t.summa, t.hinta, t.rivit); }
      tilat = uudet;
    }
    let paras = null;
    for (const t of tilat.values()) if (t.summa === n && (!paras || t.hinta < paras.hinta)) paras = t;
    if (!paras) return null;
    const rivit = peilaa ? [...paras.rivit, ...paras.rivit.slice(0, -1).reverse()] : paras.rivit;
    return { rivit, hinta: paras.hinta };
  };

  const asetteluMuisti = new Map();
  // n ruudun paikat kankaalla: { koko, rivit, ruudut: [{ x, y }] } keskipisteinä, ylhäältä alas ja vasemmalta oikealle.
  const laskeAsettelu = (n, w, h, ulkoasu = ULKOASU) => {
    const avain = [n, w, h, ulkoasu.reuna, ulkoasu.ruutuEnintaan].join();
    const valmis = asetteluMuisti.get(avain);
    if (valmis) return valmis;
    const W = w - 2 * ulkoasu.reuna;
    const H = h - 2 * ulkoasu.reuna;
    const ehdokkaat = [];
    for (let r = 1; r <= n; r++) {
      for (let k = Math.ceil(n / r); k <= n && k <= Math.ceil(n / r) + r; k++) {
        ehdokkaat.push({ r, k, koko: Math.min(ulkoasu.ruutuEnintaan, W / k, (2 * H) / (r + 1)) });
      }
    }
    ehdokkaat.sort((a, b) => b.koko - a.koko || a.r - b.r || a.k - b.k);
    let paras = null;
    for (const q of ehdokkaat) {
      if (paras && q.koko <= paras.arvo) break;
      for (const peilaa of [true, false]) {
        const t = etsiRivit(n, q.r, q.k, peilaa);
        if (!t) continue;
        // Ylhäältä alas symmetrinen muoto saa olla vähän pienempi kuin epäsymmetrinen, ja täysi keskikohta voittaa tiimalasin.
        const arvo = q.koko * (peilaa ? 1 : 0.88) * (1 - 0.22 * t.hinta);
        if (!paras || arvo > paras.arvo + 1e-9) paras = { arvo, koko: q.koko, rivit: t.rivit };
      }
    }
    const tulos = { koko: 0, rivit: [], ruudut: [] };
    if (paras) {
      const levein = Math.max(...paras.rivit);
      const koko = Math.min(ulkoasu.ruutuEnintaan, W / levein, (2 * H) / (paras.rivit.length + 1));
      const y0 = h / 2 - ((paras.rivit.length - 1) * koko) / 4;
      tulos.koko = koko;
      tulos.rivit = paras.rivit;
      paras.rivit.forEach((maara, r) => {
        for (let i = 0; i < maara; i++) tulos.ruudut.push({ x: w / 2 + (i - (maara - 1) / 2) * koko, y: y0 + (r * koko) / 2 });
      });
    }
    asetteluMuisti.set(avain, tulos);
    return tulos;
  };

  // Numerojärjestys, tasatilanteessa tunniste: sama joukko on aina samoissa ruuduissa, tuli se missä järjestyksessä tahansa.
  const jarjesta = (pelaajat) => pelaajat.slice().sort((a, b) => {
    const na = Number(a.numero), nb = Number(b.numero);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb;
    const ia = Number(a.id), ib = Number(b.id);
    if (Number.isFinite(ia) && Number.isFinite(ib) && ia !== ib) return ia - ib;
    const ta = avainTeksti(a.id), tb = avainTeksti(b.id);
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  });

  // Isojen ruutujen paikat vierekkäin kankaan keskellä.
  const laskeIsot = (maara, w, h, ulkoasu = ULKOASU) => {
    const koko = Math.min(ulkoasu.isoEnintaan, (w - 2 * ulkoasu.isoVara) / maara, h - 2 * ulkoasu.isoVara);
    return Array.from({ length: maara }, (_, i) => ({ x: w / 2 + (i - (maara - 1) / 2) * koko, y: h / 2, koko }));
  };

  // ---- Aika ----

  const taulussaOlevat = (pelaajat, eliminoidut) => {
    const haetut = new Set((eliminoidut || []).map(avainTeksti));
    return pelaajat.filter((p) => haetut.has(avainTeksti(p.id)));
  };

  const valitseTapa = (maara) => (maara < 1 ? 'taulu' : maara <= ISONA_ENINTAAN ? 'isona' : 'kaikki');

  const kestoMaaralle = (maara, kestot) => {
    const k = Object.assign({}, KESTOT, kestot);
    const tapa = valitseTapa(maara);
    if (tapa === 'taulu') return k.alkuMs + k.loppuMs;
    if (tapa === 'kaikki') return k.alkuKaikkiMs + k.harmaaKaikkiMs + k.loppuKaikkiMs;
    return k.alkuMs + k.nousuMs + k.isonaMs + k.harmaaMs + k.harmaanaMs + k.paluuMs + k.loppuMs;
  };

  // Kokonaiskesto samoilla tiedoilla kuin piirra(): tuntemattomat ja kahteen kertaan annetut tunnisteet eivät vaikuta.
  const laskeKesto = (pelaajat, eliminoidut, kestot) => kestoMaaralle(taulussaOlevat(pelaajat || [], eliminoidut).length, kestot);

  // Hetken tila: nousu 0 = ruudussa, 1 = isona; harmaa 0 = väreissä, 1 = harmaa.
  const laskeVaihe = (maara, ms, kestot) => {
    const k = Object.assign({}, KESTOT, kestot);
    const tapa = valitseTapa(maara);
    let t = Math.max(0, Number(ms) || 0);
    if (tapa === 'taulu') return { tapa, nimi: 'taulu', nousu: 0, harmaa: 0 };
    const alku = tapa === 'kaikki' ? k.alkuKaikkiMs : k.alkuMs;
    if (t < alku) return { tapa, nimi: 'taulu', nousu: 0, harmaa: 0 };
    t -= alku;
    if (tapa === 'kaikki') {
      if (t < k.harmaaKaikkiMs) return { tapa, nimi: 'harmaantuu', nousu: 0, harmaa: pehmea(t / k.harmaaKaikkiMs) };
      return { tapa, nimi: 'loppu', nousu: 0, harmaa: 1 };
    }
    if (t < k.nousuMs) return { tapa, nimi: 'nousu', nousu: pehmea(t / k.nousuMs), harmaa: 0 };
    t -= k.nousuMs;
    if (t < k.isonaMs) return { tapa, nimi: 'isona', nousu: 1, harmaa: 0 };
    t -= k.isonaMs;
    if (t < k.harmaaMs) return { tapa, nimi: 'harmaantuu', nousu: 1, harmaa: pehmea(t / k.harmaaMs) };
    t -= k.harmaaMs;
    if (t < k.harmaanaMs) return { tapa, nimi: 'harmaana', nousu: 1, harmaa: 1 };
    t -= k.harmaanaMs;
    if (t < k.paluuMs) return { tapa, nimi: 'paluu', nousu: 1 - pehmea(t / k.paluuMs), harmaa: 1 };
    return { tapa, nimi: 'loppu', nousu: 0, harmaa: 1 };
  };

  // ---- Piirto ----

  // Naama pelin hahmokankaasta. luoKangas(w, h) -> kangas; ilman sitä naama piirretään suoraan lähteestä.
  // alue: pään paikka, jos kangas ei ole pelin vakiokokoinen seisova hahmo suunnassa 3.
  const teeNaama = (kuva, luoKangas, alue) => {
    if (!kuva || !(kuva.width > 0) || !(kuva.height > 0)) return null;
    const a = Object.assign({}, HAHMO, alue);
    const s = luoKangas ? NAAMAN_KERROIN : 1;
    const naama = { kuva, x: a.x, y: a.y, w: a.w, h: a.h, keskiX: a.paaX - a.x, keskiY: a.paaY - a.y, paaH: a.paaH, kerroin: 1 };
    if (!luoKangas) return naama;
    const c = luoKangas(a.w * s, a.h * s);
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(kuva, a.x, a.y, a.w, a.h, 0, 0, a.w * s, a.h * s);
    return Object.assign(naama, { kuva: c, x: 0, y: 0, w: a.w * s, h: a.h * s, kerroin: s });
  };

  const salmiakki = (cx, x, y, r) => {
    cx.beginPath();
    const q = r * 0.16, a = r * 0.16;
    cx.moveTo(x + a, y - r + a);
    cx.arcTo(x + r, y, x, y + r, q); cx.arcTo(x, y + r, x - r, y, q); cx.arcTo(x - r, y, x, y - r, q); cx.arcTo(x, y - r, x + r, y, q);
    cx.closePath();
  };

  const piirraSiluetti = (cx, x, y, koko) => {
    cx.fillStyle = 'rgba(214, 228, 226, 0.5)';
    cx.beginPath();
    cx.arc(x, y - koko * 0.19, koko * 0.12, 0, Math.PI * 2);
    cx.fill();
    cx.beginPath();
    cx.ellipse(x, y + koko * 0.18, koko * 0.25, koko * 0.22, 0, 0, Math.PI * 2);
    cx.fill();
  };

  const piirraNaama = (cx, naama, x, y, koko, u) => {
    const sk = (koko * u.naama) / naama.paaH; // kankaan pikseliä hahmon pikseliä kohti
    const s = sk / naama.kerroin;
    cx.imageSmoothingEnabled = s < 1;
    if (s < 1) cx.imageSmoothingQuality = 'high';
    cx.drawImage(naama.kuva, naama.x, naama.y, naama.w, naama.h,
      x - naama.keskiX * sk, y + koko * u.naamaY - naama.keskiY * sk, naama.w * s, naama.h * s);
    cx.imageSmoothingEnabled = true;
  };

  const piirraRuutu = (cx, p, x, y, koko, harmaa, vari, u) => {
    const r = (koko / 2) * (1 - u.rako);
    cx.save();
    salmiakki(cx, x, y, r);
    cx.clip();
    const g = cx.createLinearGradient(0, y - r, 0, y + r);
    g.addColorStop(0, vari.yla);
    g.addColorStop(1, vari.ala);
    cx.fillStyle = g;
    cx.fillRect(x - r, y - r, 2 * r, 2 * r);
    if (p.naama && p.naama.kuva) piirraNaama(cx, p.naama, x, y, koko, u);
    else piirraSiluetti(cx, x, y, koko);
    for (let i = 1; i <= 4; i++) { salmiakki(cx, x, y, r); cx.lineWidth = koko * 0.014 * i; cx.strokeStyle = 'rgba(0, 0, 0, 0.22)'; cx.stroke(); }
    // Numeron alle tumma liuku, jotta valkoinen erottuu vaaleastakin asusta.
    const v = cx.createLinearGradient(0, y + koko * 0.04, 0, y + koko * 0.42);
    v.addColorStop(0, 'rgba(0, 0, 0, 0)');
    v.addColorStop(1, 'rgba(0, 12, 8, 0.45)');
    cx.fillStyle = v;
    cx.fillRect(x - r, y, 2 * r, r);
    if (harmaa > 0) {
      cx.globalCompositeOperation = 'saturation';
      cx.globalAlpha = harmaa;
      cx.fillStyle = '#808080';
      cx.fillRect(x - r, y - r, 2 * r, 2 * r);
      cx.globalCompositeOperation = 'source-over';
      cx.globalAlpha = harmaa * u.kuolleenTummuus;
      cx.fillStyle = '#0a0b0e';
      cx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    cx.restore();
    cx.save();
    const viiva = Math.max(1, koko * 0.014);
    salmiakki(cx, x, y, r);
    cx.lineWidth = viiva;
    cx.globalAlpha = 1 - harmaa;
    cx.strokeStyle = vari.reuna;
    cx.stroke();
    cx.globalAlpha = harmaa;
    cx.strokeStyle = '#000';
    cx.stroke();
    cx.restore();
  };

  const SEG = { 0: 'abcdef', 1: 'bcy', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  const piirraNumero = (cx, numero, x, y, koko, harmaa, u) => {
    const H = koko * u.numero, B = H * 0.52, vali1 = H * 0.3, n = numero.length;
    const lev = (m) => (m === '1' ? B * 0.5 : B), x0 = x - ([...numero].reduce((a, m) => a + lev(m), 0) + (n - 1) * vali1) / 2, y0 = y + koko * u.numeroY - H / 2;
    const P = { a: [0, 0, 1, 0], b: [1, 0, 1, .5], c: [1, .5, 1, 1], d: [0, 1, 1, 1], e: [0, .5, 0, 1], f: [0, 0, 0, .5], g: [0, .5, 1, .5], y: [.5, .22, 1, 0] };
    cx.save(); cx.lineCap = 'round';
    const polku = () => { let o = x0; cx.beginPath(); [...numero].forEach((m) => { if (m === '1') o -= B * 0.5; for (const s of SEG[m] || '') { const q = P[s]; cx.moveTo(o + q[0] * B, y0 + q[1] * H); cx.lineTo(o + q[2] * B, y0 + q[3] * H); } o += B + vali1; }); };
    polku(); cx.lineWidth = H * 0.36; cx.strokeStyle = 'rgba(0, 24, 16, 0.5)'; cx.stroke();
    const vali2 = (a, b) => Math.round(vali(a, b, harmaa));
    polku(); cx.shadowColor = '#12b866'; cx.shadowBlur = H * 0.25 * (1 - harmaa); cx.lineWidth = H * 0.13; cx.strokeStyle = 'rgb(' + vali2(84, 92) + ',' + vali2(232, 92) + ',' + vali2(170, 95) + ')'; cx.stroke();
    cx.shadowBlur = 0;
    cx.restore();
  };

  // Himmeä tyhjä ruudukko koko kankaalle: taulu jatkuu reunoille, vaikka pelaajat eivät täytä sitä.
  const piirraPohja = (cx, w, h, asettelu, u) => {
    cx.fillStyle = POHJA;
    cx.fillRect(0, 0, w, h);
    const koko = asettelu.koko;
    if (!(koko > 0)) return;
    const eka = asettelu.ruudut[0];
    const r = (koko / 2) * (1 - u.rako);
    const rivit = Math.ceil(h / koko) * 2 + 2;
    const sarakkeet = Math.ceil(w / koko) + 2;
    cx.fillStyle = TYHJA_RUUTU;
    for (let j = -rivit; j <= rivit; j++) {
      const y = eka.y + (j * koko) / 2;
      if (y + r < 0 || y - r > h) continue;
      for (let i = -sarakkeet; i <= sarakkeet; i++) {
        const x = eka.x + (i + (Math.abs(j) % 2) / 2) * koko;
        if (x + r < 0 || x - r > w) continue;
        if (asettelu.ruudut.some((o) => Math.abs(o.x - x) < 1 && Math.abs(o.y - y) < 1)) continue;
        cx.save(); salmiakki(cx, x, y, r); cx.fillStyle = '#252527'; cx.fill(); cx.clip();
        let s = (Math.round(x) * 73 + Math.round(y) * 151) >>> 0; const arpa = () => (s = (s * 1103515245 + 12345) >>> 0) / 4294967296;
        cx.fillStyle = '#0b0b0c';
        const ox = x + (arpa() - 0.5) * koko * 0.12, oy = y - koko * 0.06;
        cx.beginPath(); cx.arc(ox, oy, koko * 0.1, 0, 7); cx.fill();
        for (let k = 0; k < 26; k++) { const v = arpa() * 6.283, d = koko * (0.07 + arpa() * arpa() * 0.3), q = koko * (0.008 + arpa() * 0.045) * (1 - d / koko * 1.6); cx.beginPath(); cx.arc(ox + Math.cos(v) * d, oy + Math.sin(v) * d, Math.max(0.5, q), 0, 7); cx.fill(); if (k % 5 === 0) cx.fillRect(ox + Math.cos(v) * d * 0.5 - koko * 0.008, oy, koko * 0.016, koko * (0.12 + arpa() * 0.18)); }
        for (let i = 1; i <= 3; i++) { salmiakki(cx, x, y, r); cx.lineWidth = koko * 0.016 * i; cx.strokeStyle = 'rgba(0, 0, 0, 0.3)'; cx.stroke(); }
        cx.restore();
      }
    }
  };

  // Piirtää yhden hetken. Palauttaa vaiheen, josta kutsuja näkee mitä ruudulla on.
  const piirra = (cx, { w, h, pelaajat, eliminoidut, ms, tausta = 'pinkki', kestot, ulkoasu }) => {
    const u = Object.assign({}, ULKOASU, ulkoasu);
    const vari = TAUSTAT[tausta];
    if (!vari) throw new Error('eliminointi: tuntematon tausta ' + tausta);
    const lista = jarjesta(pelaajat || []);
    const nyt = taulussaOlevat(lista, eliminoidut);
    const uudet = new Set(nyt);
    const vaihe = laskeVaihe(nyt.length, ms, kestot);
    const asettelu = laskeAsettelu(lista.length, w, h, u);
    const harmaus = (p) => (uudet.has(p) ? vaihe.harmaa : p.elossa === false ? 1 : 0);

    cx.save();
    piirraPohja(cx, w, h, asettelu, u);
    const nousevat = [];
    const taulussa = [];
    lista.forEach((p, i) => {
      const q = { p, x: asettelu.ruudut[i].x, y: asettelu.ruudut[i].y, koko: asettelu.koko };
      (vaihe.nousu > 0 && uudet.has(p) ? nousevat : taulussa).push(q);
    });
    for (const q of taulussa) piirraRuutu(cx, q.p, q.x, q.y, q.koko, harmaus(q.p), vari, u);
    for (const q of taulussa) piirraNumero(cx, numeroTeksti(q.p.numero), q.x, q.y, q.koko, harmaus(q.p), u);

    if (nousevat.length) {
      cx.globalAlpha = vaihe.nousu * u.himmennys;
      cx.fillStyle = '#000';
      cx.fillRect(0, 0, w, h);
      cx.globalAlpha = 1;
      // Vasemmanpuoleisin ruutu nousee vasemmalle: reitit eivät mene ristiin.
      nousevat.sort((a, b) => a.x - b.x || a.y - b.y);
      const isot = laskeIsot(nousevat.length, w, h, u);
      nousevat.forEach((q, i) => {
        const x = vali(q.x, isot[i].x, vaihe.nousu);
        const y = vali(q.y, isot[i].y, vaihe.nousu);
        const koko = vali(q.koko, isot[i].koko, vaihe.nousu);
        piirraRuutu(cx, q.p, x, y, koko, vaihe.harmaa, vari, u);
        piirraNumero(cx, numeroTeksti(q.p.numero), x, y, koko, vaihe.harmaa, u);
      });
    }
    cx.restore();
    return vaihe;
  };

  const api = { ISONA_ENINTAAN, KESTOT, ULKOASU, TAUSTAT, HAHMO, laskeAsettelu, laskeIsot, jarjesta, valitseTapa, laskeKesto, laskeVaihe, teeNaama, piirra };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.squidEliminointi = api;
})(typeof window !== 'undefined' ? window : globalThis);
