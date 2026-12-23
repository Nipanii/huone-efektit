// Kalusteet kappaleina 3D-näkymään (1167-3d-nakyma.js): kuvien keruu clientista, laskenta taustasäikeessä ja verkko näkymän atlakseen.
//
// kytke({ K, koodi, muodot, hae }) -> ymparisto.kalusteet
//   K = 3d-kalusteet.js:n rajapinta, koodi = saman tiedoston teksti (taustasäie ajaa sen), muodot = 3d-kalusteet-muodot.json (valmiiksi lasketut
//   muodot lajeittain, luettelo valmiista kappaleista ja kynnys), hae(polku huoneet-kansiosta) -> tiedoston teksti.
// Järjestys: 1) valmis kappale tiedostosta kappaleet/ (kuva ja verkko, ei laskentaa), 2) valmis muoto taulukosta (vain pinnat lasketaan),
//   3) tuntematon laji sovitetaan kerran. Taulukossa pelkkä luku = laji on hylätty ja jää pystykuvaksi.
// Näkymä kutsuu kerran ymparisto.kalusteet(apu) ja sitten joka kalusteelle piirra(r, kohde): true = kappale piirretty, false = pystykuva kuten ennen.
//   Mikään vika ei pysäytä näkymää: viallinen moduuli tai taulukko heittää jo kytkennässä (avaaja jättää kalusteet kuviksi), ja puuttuva
//   tai viallinen kappale jää yksin kuvaksi; syy on tila().virheet-listassa.
//   Kappale ilmestyy, kun taustasäie on valmis; siihen asti kaluste on pystykuva. Laji lasketaan kerran, tulos jää myös selaimen muistiin.
'use strict';

const MUISTI = 'kupla3d.muodot';   // localStorage: "luokka|tila" -> rivi; koskee vain lajeja, joita valmiissa taulukossa ei ole

function kytke({ K, koodi, muodot, hae }) {
  for (const f of ['laske', 'pakkaa', 'pura', 'tiedosto', 'neliot']) if (!K || typeof K[f] !== 'function') throw new Error('3d-kalusteet.js: puuttuu ' + f);
  if (!muodot || !Number.isFinite(muodot.kynnys) || !Array.isArray(muodot.valmiit) || !muodot.lajit) throw new Error('3d-kalusteet-muodot.json: väärä sisältö');
  const kynnys = muodot.kynnys, valmiit = new Set(muodot.valmiit);
  const taulu = muodot.lajit, versio = muodot.versio;
  let omat = null;
  const lueOmat = () => {
    if (omat) return omat;
    try { const q = JSON.parse(localStorage.getItem(MUISTI)); omat = q && q.versio === versio ? q : null; } catch (x) { omat = null; }
    return omat || (omat = { versio, lajit: {} });
  };
  const talleta = (avain, rivi) => { lueOmat().lajit[avain] = rivi; try { localStorage.setItem(MUISTI, JSON.stringify(omat)); } catch (x) { /* muisti täynnä tai estetty: lasketaan ensi kerralla uudestaan */ } };

  return apu => {
    const { uusiKanvas, klooni, vapautaKloonit, kooste, mittakaava, valmis } = apu;
    const lajit = new Map();   // "typeId|tila" -> { vaihe: 'laskussa' | 'ei' | 'valmis', kanvas, neliot: Map(asento -> [...]) }
    const jono = [], odottaa = new Map(), virheet = [];
    let saie = null, nro = 0, suljettu = false, haussa = 0;

    // ---- taustasäie (jos selain ei salli sitä, sama laskenta tehdään näkymän säikeessä yksi laji kerrallaan) ----
    const lahde = 'const K=(function(){' + koodi + '\n})();onmessage=ev=>{const q=ev.data;let r=null,v=null;try{r=K.laske(q);}catch(x){v=String(x&&x.stack||x);}postMessage({id:q.id,r,v},r&&r.arkki?[r.arkki.data.buffer]:[]);};';
    try {
      const url = URL.createObjectURL(new Blob([lahde], { type: 'text/javascript' }));
      saie = new Worker(url); URL.revokeObjectURL(url);
      saie.onmessage = ev => vastaus(ev.data);
      saie.onerror = ev => { virheet.push('säie: ' + ev.message); saie.terminate(); saie = null; for (const q of odottaa.values()) jono.unshift(q); odottaa.clear(); seuraava(); };
    } catch (x) { saie = null; virheet.push('säie: ' + x.message); }
    const seuraava = () => {   // yksi laji kerrallaan: jo lasketut muodot ensin
      if (suljettu || odottaa.size || !jono.length) return;
      const i = Math.max(0, jono.findIndex(q => q.muoto)), q = jono.splice(i, 1)[0]; odottaa.set(q.id, q);
      if (saie) saie.postMessage(q);
      else setTimeout(() => { if (suljettu) return; let r = null, v = null; try { r = K.laske(q); } catch (x) { v = String(x && x.stack || x); } vastaus({ id: q.id, r, v }); }, 0);
    };
    const vastaus = ({ id, r, v }) => {
      const q = odottaa.get(id); if (!q || suljettu) return; odottaa.delete(id);
      const l = lajit.get(q.avain); l.sama = r ? r.sama : 0;
      if (v) virheet.push(q.nimi + ': ' + v);
      if (r && (!q.muoto || r.laskettu)) talleta(q.muistiAvain, K.pakkaa(r));
      if (r && r.arkki) {
        const c = l.kanvas = uusiKanvas(r.arkki.w, r.arkki.h); c.getContext('2d').putImageData(new ImageData(r.arkki.data, r.arkki.w, r.arkki.h), 0, 0);
        l.kpl = r; l.neliot = new Map(); l.vaihe = 'valmis';
      } else l.vaihe = 'ei';
      // huone rakennetaan uudestaan, kun tutut lajit ovat valmiina, ja sen jälkeen joka uuden lajin kohdalla
      if (r && r.arkki && !jono.some(o => o.muoto) || !jono.length) valmis();
      seuraava();
    };

    // ---- kalusteen kuvat kaikista suunnista, 64 px:n mittakaavassa ----
    const pikselit = k => {
      const n = 64 / mittakaava(), w = k.c.width, h = k.c.height, d = k.c.getContext('2d').getImageData(0, 0, w, h).data;
      if (n === 1) return { w, h, l: k.l, t: k.t, data: d };
      const W = w * n, H = h * n, u = new Uint8ClampedArray(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = (Math.floor(y / n) * w + Math.floor(x / n)) * 4; u.set(d.subarray(p, p + 4), (y * W + x) * 4); }
      return { w: W, h: H, l: k.l * n, t: k.t * n, data: u };
    };
    const suunta = r => { const V = r.o.visualization, d = V && V._data; return d && typeof d.getValidDirection === 'function' ? a => d.getValidDirection(mittakaava(), a * 45) : null; };
    const asento = r => (Math.round(r.d / 45) % 8 + 8) % 8;
    // Tiedoston kappale kokeillaan ennen käyttöä: kaikki asennot, luvut ja kuvan koko.
    const tarkista = (k, c) => {
      const asennot = Object.values(k.kierto); if (c.width !== k.arkki.w || c.height !== k.arkki.h || !asennot.length || !K.neliot(k, asennot[0]).neliot.length) throw new Error('väärä sisältö');
      for (const g of asennot) for (const n of K.neliot(k, g).neliot) if (![...n.kulmat.flat(), ...n.uv, ...n.n].every(Number.isFinite)) throw new Error('viallinen verkko');
    };
    const lataa = async (r, avain, tiedosto) => {
      const l = { vaihe: 'laskussa' }; lajit.set(avain, l); haussa++;
      try {
        const k = JSON.parse(await hae(tiedosto)), kuva = new Image(); kuva.src = 'data:image/png;base64,' + k.png; await kuva.decode();
        const c = uusiKanvas(kuva.width, kuva.height); c.getContext('2d').drawImage(kuva, 0, 0);
        tarkista(k, c); l.kanvas = c; l.kpl = k; l.sama = k.sama; l.tiedosto = true; l.neliot = new Map(); l.vaihe = 'valmis';
      } catch (x) { virheet.push(tiedosto + ': ' + (x && x.message || x)); l.vaihe = 'ei'; l.syy = 'tiedosto'; }   // jää kuvaksi
      if (!--haussa && !suljettu) valmis();
    };
    const pyyda = (r, avain) => {   // true = pyydetty tai hylätty, false = jokin kuva purkautuu vielä
      if (valmiit.has(r.nimi + '|' + r.tila)) { lataa(r, avain, K.tiedosto(r.nimi, r.tila)); return true; }
      if (typeof taulu[String(r.nimi).split('*')[0]] === 'number') { lajit.set(avain, { vaihe: 'ei', syy: 'hylätty', sama: taulu[String(r.nimi).split('*')[0]] / 1000 }); return true; }
      const s = suunta(r), D = asento(r), kuvat = {};
      if (!s) { lajit.set(avain, { vaihe: 'ei', syy: 'ei suuntia' }); return true; }
      for (const d of [0, 2, 4, 6]) {
        if (s(d) !== d) continue;
        const c = d === D ? null : klooni(r.o, d), k = d === D ? r.kuva : c && kooste(c, true);
        if (!k) return false;
        if (k.lisa) { lajit.set(avain, { vaihe: 'ei', syy: 'hehku' }); return true; }   // lisäävä kerros (valo) ei ole pinta
        kuvat[d] = pikselit(k);
      }
      vapautaKloonit(r.o);
      if (!Object.keys(kuvat).length) { lajit.set(avain, { vaihe: 'ei', syy: 'ei suoria suuntia' }); return true; }
      const luokka = String(r.nimi).split('*')[0], muistiAvain = luokka + '|' + r.tila, omaRivi = lueOmat().lajit[muistiAvain], rivi = omaRivi || taulu[luokka], tuttu = rivi ? K.pura(rivi) : null, hyvaksytty = !!taulu[luokka] && !r.tila;   // taulukon muodot on laskettu tilasta 0
      if (omaRivi && tuttu.sama < kynnys) { lajit.set(avain, { vaihe: 'ei', syy: 'kynnys', sama: tuttu.sama }); return true; }
      const poikki = D % 4 === 2, q = { id: ++nro, avain, muistiAvain, nimi: r.nimi, kuvat, mitat: { x: poikki ? r.sy : r.sx, y: poikki ? r.sx : r.sy }, muoto: tuttu && tuttu.muoto, kierto: tuttu && tuttu.kierto, kynnys: hyvaksytty ? 0 : kynnys };
      lajit.set(avain, { vaihe: 'laskussa' }); jono.push(q); seuraava();
      return true;
    };

    // Neliöt yhdelle asennolle kalusteen alkuruudun kulmasta; valmiina näkymän nelio-kutsua varten.
    const neliot = (l, g) => {
      let q = l.neliot.get(g);
      if (!q) l.neliot.set(g, q = K.neliot(l.kpl, g));
      return q;
    };

    const piirra = (r, { verkko, nelio, atlas, osumat }) => {
      if (r.laji !== 'levy' || !r.kuva) return false;
      const avain = r.typeId + '|' + r.tila + '|' + r.nimi; let l = lajit.get(avain);
      if (!l) { if (!pyyda(r, avain)) return false; l = lajit.get(avain); }
      if (l.vaihe !== 'valmis') return false;
      const s = suunta(r), g = s && l.kpl.kierto[s(asento(r))]; if (g === undefined || g === null) return false;
      const uv = atlas('k:' + avain, () => l.kanvas), W = l.kanvas.width, H = l.kanvas.height, du = (uv[2] - uv[0]) / W, dv = (uv[3] - uv[1]) / H, q = neliot(l, g);
      for (const n of q.neliot) {
        const [a, b, c, d] = n.uv;
        nelio(verkko, n.kulmat.map(p => [r.x + p[0], r.z + p[1], r.y + p[2]]), [uv[0] + a * du, uv[1] + b * dv, uv[0] + c * du, uv[1] + d * dv], n.n, 0.95);   // 0.95 = sama valo kuin pystykuvilla: hotellin sivuvarjot ovat jo kuvassa
      }
      osumat.push({ a: [r.x + q.a[0], r.z + q.a[1], r.y + q.a[2]], b: [r.x + q.b[0], r.z + q.b[1], r.y + q.b[2]], kohde: { kaluste: r.id, ruutu: { x: Math.round(r.x), y: Math.round(r.y), z: r.z } } });
      return true;
    };
    return {
      piirra(r, kohde) {
        try { return piirra(r, kohde); } catch (x) { virheet.push(r.nimi + ': ' + (x && x.message || x)); lajit.set(r.typeId + '|' + r.tila + '|' + r.nimi, { vaihe: 'ei', syy: 'virhe' }); return false; }
      },
      tila: () => ({ saie: !!saie, jonossa: jono.length + odottaa.size + haussa, virheet, lajit: Object.fromEntries([...lajit].map(([k, l]) => [k, { vaihe: l.vaihe, sama: l.sama, syy: l.syy, tiedosto: l.tiedosto, kolmioita: l.kpl && [...l.neliot.values()].map(q => q.neliot.length * 2)[0] }])) }),
      sulje() { suljettu = true; if (saie) saie.terminate(); saie = null; jono.length = 0; odottaa.clear(); lajit.clear(); },
    };
  };
}

const api = { kytke };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
return api;
