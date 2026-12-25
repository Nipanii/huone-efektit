// Kalusteet kappaleina 3D-näkymään (1167-3d-nakyma.js): kuvien keruu clientista, laskenta taustasäikeessä ja verkko näkymän atlakseen.
//
// kytke({ K, koodi, muodot, hae }) -> ymparisto.kalusteet
//   K = 3d-kalusteet.js:n rajapinta, koodi = saman tiedoston teksti (taustasäie ajaa sen), muodot = 3d-kalusteet-muodot.json (valmiiksi lasketut
//   muodot lajeittain, luettelo valmiista kappaleista ja kynnys), hae(polku huoneet-kansiosta) -> tiedoston teksti.
// Järjestys: 1) valmis kappale tiedostosta kappaleet/ (kuva ja verkko, ei laskentaa), 2) valmis muoto taulukosta (vain pinnat lasketaan),
//   3) tuntematon laji sovitetaan kerran. Taulukossa pelkkä luku = laji on hylätty ja jää pystykuvaksi.
// Näkymä kutsuu kerran ymparisto.kalusteet(apu) ja sitten joka kalusteelle piirra(r, kohde): true = kappale piirretty, false = pystykuva kuten ennen.
//   kohde.kaikki = huoneen kalusteet (Map); kohde.osumat on joka rakennuksessa uusi lista, joten siitä näkee, milloin huone rakennetaan alusta.
//   Mikään vika ei pysäytä näkymää: viallinen moduuli tai taulukko heittää jo kytkennässä (avaaja jättää kalusteet kuviksi), ja puuttuva
//   tai viallinen kappale jää yksin kuvaksi; syy on tila().virheet-listassa.
//   Kappale näyttää kalusteen todellisen tilan: tiedostossa on niiden hotellin kuvien nimet, joista se on tehty (k.kuvat), ja niitä verrataan
//   kalusteen omiin kuviin. Jos ne eroavat (paketti tai tila muuttunut), tiedostoa ei käytetä, vaan kappale lasketaan kalusteen kuvista.
//   Tiedosto, jossa on pinta (tyokalut/3d-pinnat.js), sisältää vain muodon: kuva otetaan aina kalusteen omista kuvista, hehku (lisäävä kerros) kulkee
//   samalla pinnalla, ja liikkuva kaluste saa oman kankaan, jonka kuva vaihtuu (liikkuva ja paivita).
//   Kappale ilmestyy, kun taustasäie on valmis; siihen asti kaluste on pystykuva. Laji lasketaan kerran, tulos jää myös selaimen muistiin.
'use strict';

const PYORISTYS = 0.005;   // sama kuva kahdella koostajalla (canvas ja node): väripyöristys vastaavuudessa
const MUISTI = 'kupla3d.muodot';   // localStorage: "luokka|tila" -> rivi; koskee vain lajeja, joita valmiissa taulukossa ei ole

function kytke({ K, koodi, muodot, hae }) {
  // Rakennuspalikat: muodot.rakennus luettelee lajit, koska kivi ja jääkaappi ovat muodoltaan samanlaisia eikä hotellin kalustetieto erota niitä.
  //   Muut lajit piirretään täsmälleen kuten sovitettiin.
  const rakennus = new Set(muodot.rakennus || []), onRakennus = nimi => rakennus.has(String(nimi).split('*')[0]);
  // Rakennuspalikka, jonka jokin osa nousee lattiasta ja täyttää koko jalanjäljen
  const onPalikka = (k, nimi) => onRakennus(nimi) && !k.levy && !k.pinta && !k.pyora && k.laatikot.some(b => b[2] === 0 && K.tayttaa(b, k.mitat));
  // Lasketun palikan pinnat ilman pistereikiä: läpinäkyvä kohta saa viereisen värin sovitusaskeleen syvyydeltä (2 kuvapistettä, kuten 3d-kalusteet.js varilahde kuvan reunalla). Isompi aukko on kalusteen oma ja jää.
  const tayta = k => {
    const { w: W, h: H, paikat } = k.arkki, data = new Uint8ClampedArray(k.arkki.data);
    k.tahot.forEach((f, i) => {
      const [X, Y] = paikat[i];
      for (let kerta = 0; kerta < K.ASKEL * 32; kerta++) {   // 32 = kuvapistettä ruudun reunaa pitkin
        const lisaa = [];
        for (let y = 0; y < f.h; y++) for (let x = 0; x < f.w; x++) {
          const m = ((Y + y) * W + X + x) * 4; if (data[m + 3] >= 128) continue;   // 128 = 3d-kalusteet.js PEITTAA
          const q = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].find(([a, b]) => a >= 0 && b >= 0 && a < f.w && b < f.h && data[((Y + b) * W + X + a) * 4 + 3] >= 128); if (q) lisaa.push(m, ((Y + q[1]) * W + X + q[0]) * 4);
        }
        for (let n = 0; n < lisaa.length; n += 2) data.copyWithin(lisaa[n], lisaa[n + 1], lisaa[n + 1] + 4);
      }
    });
    return data;
  };
  for (const f of ['laske', 'pakkaa', 'pura', 'tiedosto', 'neliot', 'tayttaa']) if (!K || typeof K[f] !== 'function') throw new Error('3d-kalusteet.js: puuttuu ' + f);
  if (!muodot || !Number.isFinite(muodot.kynnys) || !Array.isArray(muodot.valmiit) || !muodot.lajit) throw new Error('3d-kalusteet-muodot.json: väärä sisältö');
  const kynnys = muodot.kynnys, valmiit = new Set(muodot.valmiit);
  const kuvina = new Set(muodot.kuvina || []);   // pallo (kuu) näyttää samalta joka suunnasta: kuva on parempi kuin mikään pinta
  const taulu = muodot.lajit, versio = muodot.versio;
  let omat = null;
  const lueOmat = () => {
    if (omat) return omat;
    try { const q = JSON.parse(localStorage.getItem(MUISTI)); omat = q && q.versio === versio ? q : null; } catch (x) { omat = null; }
    return omat || (omat = { versio, lajit: {} });
  };
  const talleta = (avain, rivi) => { lueOmat().lajit[avain] = rivi; try { localStorage.setItem(MUISTI, JSON.stringify(omat)); } catch (x) { /* muisti täynnä tai estetty: lasketaan ensi kerralla uudestaan */ } };

  return apu => {
    const { uusiKanvas, uusiKopio, paivitaKopio, klooni, vapautaKloonit, kooste, mittakaava, valmis } = apu;
    const lajit = new Map();   // "typeId|tila" -> { vaihe: 'laskussa' | 'ei' | 'valmis', kanvas, neliot: Map(asento -> [...]) }
    const jono = [], odottaa = new Map(), virheet = [], eriKuvat = new Set();   // eriKuvat: valmiit kappaleet, joiden kuvat eivät ole enää kalusteen kuvat
    let saie = null, nro = 0, suljettu = false, haussa = 0;

    // ---- taustasäie (jos selain ei salli sitä, sama laskenta tehdään näkymän säikeessä yksi laji kerrallaan) ----
    const lahde = 'const K=(function(){' + koodi + '\n})();onmessage=ev=>{const q=ev.data;let r=null,v=null;try{r=K.laske(q);}catch(x){v=String(x&&x.stack||x);}postMessage({id:q.id,r,v},r&&r.arkki&&r.arkki.data?[r.arkki.data.buffer]:[]);};';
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
      if (r && r.pinta) { pintamuodot.set(q.avain, r); lajit.delete(q.avain); }   // kuva piirretään seuraavassa rakennuksessa kalusteen omista kuvista
      else if (r && r.arkki) {
        const c = l.kanvas = uusiKanvas(r.arkki.w, r.arkki.h); c.getContext('2d').putImageData(new ImageData(onPalikka(r, q.nimi) ? tayta(r) : r.arkki.data, r.arkki.w, r.arkki.h), 0, 0);
        l.kpl = r; l.neliot = new Map(); l.vaihe = 'valmis';
      } else l.vaihe = 'ei';
      // huone rakennetaan uudestaan, kun tutut lajit ovat valmiina, ja toisen kerran, kun kaikki uudetkin ovat (ei joka lajin kohdalla: iso huone maksaa sekunteja, 1219 6,9 s)
      if (q.muoto && !jono.some(o => o.muoto) || !jono.length) valmis();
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
      const asennot = Object.values(k.kierto); if (k.pinta ? !k.kuvat || !asennot.length || !K.neliot(k, asennot[0]).neliot.length : !k.kuvat || c.width !== k.arkki.w || c.height !== k.arkki.h || !asennot.length || !K.neliot(k, asennot[0]).neliot.length) throw new Error('väärä sisältö');
      for (const g of asennot) for (const n of ((q => q.neliot.concat(q.hehku || []))(K.neliot(k, g)))) if (![...n.kulmat.flat(), ...n.uv, ...n.n].every(Number.isFinite)) throw new Error('viallinen verkko');
    };
    // Kalusteen kuvien nimet tilassaan (kerros_suunta_ruutu, "a_4_0") puhtaasta kopiosta: oma visualisointi voi olla kesken siirtymäanimaation.
    //   null = nimiä ei ole (huonekopio), silloin vertailua ei voi tehdä. Animoituvan kerroksen ruutu on tiedostossa *.
    const kuvanimet = (r, d) => {
      const c = klooni(r.o, d), n = (c && c.sprites || []).filter(s => s && s.visible && s.texture).map(s => s.name); vapautaKloonit(r.o);
      return n.length && n.every(q => /_\d+_[a-z]+_\d+_\d+$/.test(q || '')) ? n.map(q => q.split('_').slice(-3).join('_')).filter(q => !q.startsWith('sd_')).sort() : null;
    };
    const samatKuvat = (r, k) => {
      const s = suunta(r), d = s && s(asento(r)), n = s && k.kuvat[d] && kuvanimet(r, d); if (!n) return true;
      const t = k.kuvat[d]; return n.length === t.length && t.every((q, i) => q === n[i] || (q.endsWith('_*') && n[i].startsWith(q.slice(0, -1))));
    };
    // Pinnan kuva: kalusteen kuvat pinnan omista suunnista alueilleen. q = { c, lisa }; vain vaihtuneet kuvat piirretään (kooste: undefined = sama kuin
    //   viimeksi, null = purkautuu vielä). Palauttaa { kesken, vaihtui }.
    const pintaKuva = (k, r, q, muistiin) => {
      let kesken = false, vaihtui = false;
      for (const [d, [l, t, w, h, x, y]] of Object.entries(k.pinta.alueet)) {
        const c = klooni(r.o, +d), kuva = c && kooste(c, muistiin); if (kuva === undefined || kuva && q.viime[d] === kuva) continue; if (!kuva) { kesken = true; continue; }
        q.viime[d] = kuva;
        if (kuva.lisa && !q.lisa) q.lisa = uusiKanvas(k.arkki.w, k.arkki.h);
        for (const [kanvas, lahde] of [[q.c, kuva.c], [q.lisa, kuva.lisa]]) {
          if (!kanvas) continue; const g = kanvas.getContext('2d'); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.clearRect(x, y, w, h); if (lahde) g.drawImage(lahde, x + kuva.l - l, y + kuva.t - t); g.restore();
        }
        vaihtui = true;
      }
      return { kesken, vaihtui };
    };
    const eiPintaa = new Set();      // liikkuvat lajit, joiden tiedosto on laatikko
    const pintamuodot = new Map();   // avain -> muoto taustasäikeestä tai tiedostosta: kuva voi olla vielä purkautumassa, kun muoto on jo valmis
    const otaPinta = (r, avain, k) => {   // true = valmis, false = jokin kuva purkautuu vielä (näkymä rakentaa huoneen uudestaan, kun se on purkautunut)
      const q = { c: uusiKanvas(k.arkki.w, k.arkki.h), lisa: null, viime: {} }, kesken = pintaKuva(k, r, q, !r.elava).kesken; vapautaKloonit(r.o);
      if (kesken && !r.elava) return false;
      lajit.set(avain, { kanvas: q.c, lisa: q.lisa, kpl: k, sama: k.sama, neliot: new Map(), vaihe: 'valmis' }); return true;
    };
    const lataa = async (r, avain, tiedosto) => {
      const l = { vaihe: 'laskussa' }; lajit.set(avain, l); haussa++;
      try {
        const k = JSON.parse(await hae(tiedosto));
        if (k.pinta) {
          haussa--; if (suljettu) return; tarkista(k); lajit.delete(avain);
          if (samatKuvat(r, k)) pintamuodot.set(avain, k); else eriKuvat.add(r.nimi + '|' + r.tila);
          if (!haussa) valmis(); return;
        }
        if (avain.endsWith('|elava')) { haussa--; eiPintaa.add(r.nimi + '|' + r.tila); lajit.delete(avain); if (!haussa && !suljettu) valmis(); return; }   // laatikkotiedosto ei kelpaa liikkuvalle: muoto lasketaan ruuduista
        const kuva = new Image(); kuva.src = 'data:image/png;base64,' + k.png; await kuva.decode();
        const c = uusiKanvas(kuva.width, kuva.height); c.getContext('2d').drawImage(kuva, 0, 0);
        tarkista(k, c);
        if (!suljettu && !samatKuvat(r, k)) { eriKuvat.add(r.nimi + '|' + r.tila); lajit.delete(avain); if (!--haussa) valmis(); return; }   // seuraava rakennus laskee kappaleen kalusteen omista kuvista
        l.kanvas = c; l.kpl = k; l.sama = k.sama; l.tiedosto = true; l.neliot = new Map(); l.vaihe = 'valmis';
      } catch (x) { virheet.push(tiedosto + ': ' + (x && x.message || x)); l.vaihe = 'ei'; l.syy = 'tiedosto'; }   // jää kuvaksi
      if (!--haussa && !suljettu) valmis();
    };
    // Liikkuvan kalusteen kaikki animaatioruudut yhdeksi varjokuvaksi suuntaa kohti, omasta kopiosta: jokainen kerros kerran läpi (hotellin oma merkintä
    //   lastFramePlayed). Välissä luovutetaan vuoro, jotta kuva ei nyi.
    const yhdiste = async r => {
      const s = suunta(r), kuvat = {}, hehku = {}; let kesken = false;
      for (const d of [0, 2, 4, 6]) {
        if (s(d) !== d) continue; const c = uusiKopio(r.o); if (!c) continue; const osat = [], lisat = [];
        try {
          for (;;) {
            paivitaKopio(c, r.o, d); const k = kooste(c, false);
            if (k) { osat.push(pikselit(k)); if (k.lisa) lisat.push(pikselit({ c: k.lisa, l: k.l, t: k.t })); } else if (k === null && c.sprites.some(q => q && q.visible && q.texture && q.alpha > 0)) kesken = true;
            const a = c._animationData, n = c._animatedLayerCount; if (!a || typeof a.getLastFramePlayed !== 'function' || Array.from({ length: n || 0 }, (_, i) => a.getLastFramePlayed(i)).every(Boolean)) break;
            await new Promise(o => setTimeout(o, 0)); if (suljettu) return null;
          }
        } finally { c.asset = null; c.dispose(); }
        if (osat.length) kuvat[d] = yhteen(osat); if (lisat.length) hehku[d] = yhteen(lisat);
      }
      return kesken ? false : { kuvat, hehku: Object.keys(hehku).length ? hehku : null };
    };
    const yhteen = ks => {   // värit ensimmäisestä ruudusta, muualta sieltä, missä kohta näkyy
      const l = Math.min(...ks.map(k => k.l)), t = Math.min(...ks.map(k => k.t)), w = Math.max(...ks.map(k => k.l + k.w)) - l, h = Math.max(...ks.map(k => k.t + k.h)) - t, data = new Uint8ClampedArray(w * h * 4);
      for (const k of ks) for (let y = 0; y < k.h; y++) for (let x = 0; x < k.w; x++) { const o = (y * k.w + x) * 4, p = ((y + k.t - t) * w + x + k.l - l) * 4; if (k.data[o + 3] > data[p + 3]) data.set(k.data.subarray(o, o + 4), p); }
      return { w, h, l, t, data };
    };
    const mitatNyt = r => (asento(r) % 4 === 2 ? { x: r.sy, y: r.sx } : { x: r.sx, y: r.sy });
    const laskentaan = (r, avain, muistiAvain, q) => { lajit.set(avain, { vaihe: 'laskussa' }); jono.push(Object.assign({ id: ++nro, avain, muistiAvain, nimi: r.nimi, mitat: mitatNyt(r), kynnys, rakennus: onRakennus(r.nimi) }, q)); seuraava(); };
    const pyydaLiikkuva = (r, avain) => {   // muoto pintana: tiedostosta tai kaikkien ruutujen yhdisteestä
      const nimi = r.nimi + '|' + r.tila; if (valmiit.has(nimi) && !eriKuvat.has(nimi) && !eiPintaa.has(nimi)) { lataa(r, avain, K.tiedosto(r.nimi, r.tila)); return; }
      if (!suunta(r)) { lajit.set(avain, { vaihe: 'ei', syy: 'ei suuntia' }); return; }
      const luokka = String(r.nimi).split('*')[0], muistiAvain = luokka + '|' + r.tila + '|elava', rivi = lueOmat().lajit[muistiAvain], tuttu = rivi && K.pura(rivi);
      if (tuttu && tuttu.pinta && tuttu.pinta.valinta[0] === 'ei') { lajit.set(avain, { vaihe: 'ei', syy: 'kynnys', sama: tuttu.sama }); return; }
      lajit.set(avain, { vaihe: 'laskussa' }); haussa++;
      yhdiste(r).then(y => {
        haussa--; if (y === null) return; if (y === false || !Object.keys(y.kuvat).length) { if (y) lajit.set(avain, { vaihe: 'ei', syy: 'ei suoria suuntia' }); else lajit.delete(avain); return; }
        laskentaan(r, avain, muistiAvain, { kuvat: y.kuvat, hehku: y.hehku, pinta: tuttu ? tuttu.pinta : { muodosta: typeof taulu[luokka] !== 'number' } });
      }).catch(x => { haussa--; virheet.push(r.nimi + ': ' + (x && x.message || x)); lajit.set(avain, { vaihe: 'ei', syy: 'virhe' }); });
    };
    const pyyda = (r, avain) => {   // true = pyydetty tai hylätty, false = jokin kuva purkautuu vielä
      if (kuvina.has(String(r.nimi).split('*')[0])) { lajit.set(avain, { vaihe: 'ei', syy: 'kuvana' }); return true; }
      if (pintamuodot.has(avain)) return otaPinta(r, avain, pintamuodot.get(avain));
      if (valmiit.has(r.nimi + '|' + r.tila) && !eriKuvat.has(r.nimi + '|' + r.tila)) { lataa(r, avain, K.tiedosto(r.nimi, r.tila)); return true; }
      const s = suunta(r), kuvat = {}, hehku = {};   // kaikki kuvat kopioista: oma visualisointi voi näyttää vielä edellistä tilaa
      if (!s) { lajit.set(avain, { vaihe: 'ei', syy: 'ei suuntia' }); return true; }
      for (const d of [0, 2, 4, 6]) {
        if (s(d) !== d) continue;
        const c = klooni(r.o, d), k = c && kooste(c, true);
        if (!k) return false;
        if (k.lisa) hehku[d] = pikselit({ c: k.lisa, l: k.l, t: k.t });   // lisäävä kerros (valo) kulkee esineen pinnalla omana kuvanaan
        kuvat[d] = pikselit(k);
      }
      vapautaKloonit(r.o);
      if (!Object.keys(kuvat).length) { lajit.set(avain, { vaihe: 'ei', syy: 'ei suoria suuntia' }); return true; }
      const luokka = String(r.nimi).split('*')[0], muistiAvain = luokka + '|' + r.tila + (onRakennus(r.nimi) ? '|palikka' : ''), onLevy = !!taulu[luokka] && taulu[luokka][2] === -3, omaRivi = onLevy ? null : lueOmat().lajit[muistiAvain], rivi = omaRivi || taulu[luokka], tuttu = rivi ? K.pura(rivi) : null, hyvaksytty = !!taulu[luokka] && (!r.tila || onLevy);   // taulukon muodot on laskettu tilasta 0; pystylevy (aita, kirjain) on levy joka tilassa
      if (omaRivi && tuttu.pinta && tuttu.pinta.valinta[0] === 'ei') { lajit.set(avain, { vaihe: 'ei', syy: 'kynnys', sama: tuttu.sama }); return true; }
      // hylätty laatikko (taulukon pelkkä luku tai oma alle kynnyksen jäänyt rivi) lasketaan suoraan pinnoiksi
      const pinta = tuttu && (tuttu.pinta || (!tuttu.muoto || omaRivi && tuttu.sama < kynnys ? {} : undefined)), muoto = tuttu && !pinta ? tuttu.muoto : undefined;
      laskentaan(r, avain, muistiAvain, { kuvat, hehku: Object.keys(hehku).length ? hehku : null, pinta, muoto, kierto: muoto && tuttu.kierto, kynnys: hyvaksytty && muoto ? Math.min(kynnys, tuttu.sama - PYORISTYS) : kynnys });
      return true;
    };

    // Neliöt yhdelle asennolle kalusteen alkuruudun kulmasta; valmiina näkymän nelio-kutsua varten.
    const neliot = (l, g, r) => {
      let q = l.neliot.get(g);
      if (!q) { q = K.neliot(l.kpl, g); if (palikka(l, r)) q = l.kpl.laatikot.length > 1 ? Object.assign({ palikka: true }, q, { neliot: takaaValoon(l.kpl, q.neliot) }) : reunoihin(q, ...(g % 4 ? [l.kpl.mitat.y, l.kpl.mitat.x] : [l.kpl.mitat.x, l.kpl.mitat.y])); l.neliot.set(g, q); }
      return q;
    };

    // Pystylevy toisen kappaleen päällä: hotellissa ylempi kaluste piirtyy aina kokonaan alemman päälle, vaikka se olisi pinottu vähän yläpinnan
    //   alle (huone 698: kirjaimet korkeudella 4,4 ja kirjahyllyn yläpinta 4,625). 3D:ssä alareuna jäisi hyllyn sisään, joten levy nousee yläpinnalle,
    //   kun suurin osa siitä on yläpinnan yllä. Vierekkäiset samanlaiset levyt samalla linjalla nousevat yhdessä, jotta rivi pysyy suorana.
    const nostot = new Map();   // kalusteen id -> ruutua ylöspäin

    // Palikka = kappale, jonka jokin osa nousee lattiasta ja täyttää koko jalanjäljen (laatikko tai porras). Kuvasta sovitettu reuna voi jäädä yhden sovitusaskeleen
    //   (K.ASKEL = 2 hotellin pikseliä) vajaaksi, ja silloin vierekkäisten väliin jää rako: pelkän laatikon reuna viedään jalanjäljen reunaan. Vain piirto muuttuu, ei muoto eikä vastaavuus.
    const palikka = (l, r) => l.palikka !== undefined ? l.palikka : (l.palikka = onPalikka(l.kpl, r.nimi));
    // Portaan takasivut. Hotellin valo pysyy huoneessa: sama sivu on toisessa suunnassa edessä varjossa ja toisessa takana, joten sen oma kuva olisi takana
    //   tummempi kuin viereisen kiven takasivu, joka on valoisan etusivun kuva. Siksi takasivu (huoneen -x ja -y) saa tässäkin valoisan etusivun kuvan:
    //   pala, johon sivun leveys ja korkeus mahtuvat, muuten suurin pala venytettynä.
    const takaaValoon = (kpl, neliot) => {
      const { data, w: W } = kpl.arkki; if (!data) return neliot;
      const ala = n => [Math.min(n.uv[0], n.uv[2]), Math.min(n.uv[1], n.uv[3]), Math.abs(n.uv[2] - n.uv[0]), Math.abs(n.uv[3] - n.uv[1])], edessa = [0, 2].map(a => neliot.filter(n => n.n[a] > 0.5));
      const valo = lista => { let s = 0, maara = 0; for (const n of lista) { const [x, y, w, h] = ala(n); for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const m = (j * W + i) * 4; if (data[m + 3] >= 128) { s += data[m] + data[m + 1] + data[m + 2]; maara++; } } } return maara ? s / maara : 0; };
      const lahteet = valo(edessa[0]) > valo(edessa[1]) ? edessa[0] : edessa[1]; if (!lahteet.length) return neliot;
      return neliot.map(n => {
        if (n.n[0] > -0.5 && n.n[2] > -0.5) return n;
        const [, , w, h] = ala(n), koko = q => { const [, , a, b] = ala(q); return a * b; }, mahtuu = lahteet.filter(q => { const [, , a, b] = ala(q); return a >= w && b >= h; }), q = (mahtuu.length ? mahtuu : lahteet).reduce((a, b) => (koko(b) > koko(a) ? b : a));
        const [x, y, a, b] = ala(q), u0 = x, u1 = x + (mahtuu.length ? w : a), v0 = y, v1 = y + (mahtuu.length ? h : b), k = n.uv;
        return Object.assign({}, n, { uv: [k[0] <= k[2] ? u0 : u1, k[1] <= k[3] ? v0 : v1, k[0] <= k[2] ? u1 : u0, k[1] <= k[3] ? v1 : v0] });
      });
    };
    const reunoihin = (q, sx, sy) => {
      const vie = (v, L) => (v <= K.ASKEL ? 0 : v >= L - K.ASKEL ? L : v), x = [q.a[0], q.b[0]], y = [q.a[2], q.b[2]];
      return { palikka: true, a: [vie(x[0], sx), q.a[1], vie(y[0], sy)], b: [vie(x[1], sx), q.b[1], vie(y[1], sy)], neliot: q.neliot.map(n => Object.assign({}, n, { kulmat: n.kulmat.map(p => [vie(p[0], sx), p[1], vie(p[2], sy)]) })) };
    };
    // Pinottu palikka: kuvan korkeus voi olla suurempi kuin korkeus, jolle hotelli pinoaa seuraavan (laatta 0,4375 ja 0,3). Hotellissa ylempi peittää alemman yläosan,
    //   joten alempi piirretään vain ylemmän pohjaan asti; enintään askeleen vajaa (3,9375 ja 4) venytetään siihen. Ilman ylempää koko kuvan korkeus.
    const huiput = new Map();   // kalusteen id -> piirretty korkeus
    const huippuun = (q, H) => {
      const vie = y => (y >= H - K.ASKEL ? H : y), neliot = [];
      for (const n of q.neliot) {
        const Y = n.kulmat.map(p => p[1]), yla = Math.max(...Y), ala = Math.min(...Y), [u0, v0, u1, v1] = n.uv; if (!n.n[1] && vie(yla) <= vie(ala)) continue;   // kokonaan ylemmän sisällä
        neliot.push(Object.assign({}, n, { kulmat: n.kulmat.map(p => [p[0], vie(p[1]), p[2]]), uv: n.n[1] ? n.uv : [u0, v1 - (v1 - v0) * Math.min(1, (vie(yla) - ala) / (yla - ala)), u1, v1] }));
      }
      return { palikka: true, a: q.a, b: [q.b[0], H, q.b[2]], neliot };
    };
    let rakennus = null;   // tämän rakennuksen osumalista: sijoitukset lasketaan kerran rakennusta kohti
    const kappaleena = r => {
      if (r.laji !== 'levy' || !r.kuva || r.elava) return null;
      const l = lajit.get(r.typeId + '|' + r.tila + '|' + r.nimi), s = l && l.vaihe === 'valmis' && suunta(r), g = s ? l.kpl.kierto[s(asento(r))] : null;
      return g === undefined || g === null ? null : { r, levy: !!l.kpl.levy, q: neliot(l, g, r) };
    };
    const sijoita = kaikki => {   // rakennuksen ensimmäisessä piirra-kutsussa tai näkymän pyynnöstä ennen irtaimia
      nostot.clear(); huiput.clear();
      const levyt = [], alla = new Map(), rivit = new Map(), ruudut = (r, f) => { for (let i = 0; i < r.sx; i++) for (let j = 0; j < r.sy; j++) f(Math.round(r.x + i) + ',' + Math.round(r.y + j)); };
      for (const r of kaikki) {
        const k = kappaleena(r); if (!k) continue;
        if (k.levy) levyt.push(k); else ruudut(r, a => { const v = alla.get(a); if (v) v.push(k); else alla.set(a, [k]); });
      }
      const palikat = new Set(); for (const v of alla.values()) for (const k of v) if (k.q.palikka) palikat.add(k);
      for (const k of palikat) {   // joka ruudulla alin palikka, joka alkaa tämän sisältä tai enintään askeleen yläpuolelta ja yltää yhtä ylös askeleen tarkkuudella
        const { r } = k, yla = r.z + k.q.b[1]; let pohja = -Infinity;
        ruudut(r, a => { let p = Infinity; for (const o of alla.get(a)) if (o.q.palikka && o.r.z > r.z && o.r.z <= yla + K.ASKEL && o.r.z + o.q.b[1] >= yla - K.ASKEL) p = Math.min(p, o.r.z); pohja = Math.max(pohja, p); });
        if (pohja < Infinity) huiput.set(r.id, pohja - r.z);
      }
      for (const k of levyt) {
        const { r, q } = k, x0 = r.x + q.a[0], x1 = r.x + q.b[0], y0 = r.y + q.a[2], y1 = r.y + q.b[2], puoli = r.z + q.b[1] / 2; let yla = r.z;
        ruudut(r, a => { for (const o of alla.get(a) || []) if (o.r.z < r.z) for (const n of o.q.neliot) {
          const z = o.r.z + n.kulmat[0][1]; if (n.n[1] !== 1 || z <= yla || z >= puoli) continue;
          const xs = n.kulmat.map(p => o.r.x + p[0]), ys = n.kulmat.map(p => o.r.y + p[2]);
          if (Math.min(...xs) < x1 && Math.max(...xs) > x0 && Math.min(...ys) < y1 && Math.max(...ys) > y0) yla = z;
        } });
        k.nosto = yla - r.z; k.pitkinX = x1 - x0 > y1 - y0;
        const a = [r.nimi, r.z, k.pitkinX, k.pitkinX ? r.y : r.x].join('|'), v = rivit.get(a); if (v) v.push(k); else rivit.set(a, [k]);
      }
      for (const v of rivit.values()) {
        const alku = k => k.pitkinX ? k.r.x : k.r.y, loppu = k => alku(k) + (k.pitkinX ? k.r.sx : k.r.sy); v.sort((a, b) => alku(a) - alku(b));
        for (let i = 0, j; i < v.length; i = j) {
          let n = v[i].nosto; for (j = i + 1; j < v.length && alku(v[j]) <= loppu(v[j - 1]); j++) n = Math.max(n, v[j].nosto);
          if (n > 0) for (let m = i; m < j; m++) nostot.set(v[m].r.id, n);
        }
      }
    };

    // Neliöt näkymän verkkoon; uv = koko kuvan paikka tekstuurissa [u0, v0, u1, v1]
    const verkkoon = (b, nelio, r, z, neliot, uv, W, H) => {
      const du = (uv[2] - uv[0]) / W, dv = (uv[3] - uv[1]) / H;
      for (const n of neliot) { const [p, q, s, t] = n.uv; nelio(b, n.kulmat.map(c => [r.x + c[0], z + c[1], r.y + c[2]]), [uv[0] + p * du, uv[1] + q * dv, uv[0] + s * du, uv[1] + t * dv], n.n, 0.95); }   // 0.95 = sama valo kuin pystykuvilla: hotellin sivuvarjot ovat jo kuvassa
    };
    const osuma = (r, z, q) => ({ a: [r.x + q.a[0], z + q.a[1], r.y + q.a[2]], b: [r.x + q.b[0], z + q.b[1], r.y + q.b[2]], kohde: { kaluste: r.id, ruutu: { x: Math.round(r.x), y: Math.round(r.y), z: r.z } } });
    // Liikkuva kaluste (näkymä piirtäisi sen muuten kameraan kääntyvänä): sama muoto, kuva omalla kankaallaan. null = ei pintaa, jää kuvaksi.
    const liikkeet = new Map();   // kalusteen id -> { avain, o, c, lisa }
    const liikkuva = (r, { nelio, tyhja, osumat }) => {
      if (r.laji !== 'levy' || !r.kuva || kuvina.has(String(r.nimi).split('*')[0])) return null;
      const avain = r.typeId + '|' + r.tila + '|' + r.nimi + '|elava'; let l = lajit.get(avain); if (!l) { if (pintamuodot.has(avain)) otaPinta(r, avain, pintamuodot.get(avain)); else pyydaLiikkuva(r, avain); l = lajit.get(avain); }
      r.kesken = !l || l.vaihe === 'laskussa'; if (!l || l.vaihe !== 'valmis' || !l.kpl.pinta) return null;
      const s = suunta(r), g = s && l.kpl.kierto[s(asento(r))]; if (g === undefined || g === null) return null;
      let m = liikkeet.get(r.id);
      if (!m || m.avain !== avain || m.o !== r.o) { vapautaKloonit(r.o); const A = l.kpl.arkki; liikkeet.set(r.id, m = { avain, o: r.o, k: l.kpl, c: uusiKanvas(A.w, A.h), lisa: l.kpl.pinta.hehku.length ? uusiKanvas(A.w, A.h) : null, viime: {} }); pintaKuva(l.kpl, r, m, false); }
      const q = neliot(l, g, r), A = l.kpl.arkki, pinta = tyhja(), hehku = tyhja(); verkkoon(pinta, nelio, r, r.z, q.neliot, [0, 0, 1, 1], A.w, A.h); if (m.lisa) verkkoon(hehku, nelio, r, r.z, q.hehku, [0, 0, 1, 1], A.w, A.h);
      osumat.push(osuma(r, r.z, q)); return { pinta, hehku, c: m.c, lisa: m.lisa };
    };
    const paivita = r => { const m = liikkeet.get(r.id); return m && m.o === r.o && pintaKuva(m.k, r, m, false).vaihtui ? m : null; };

    const piirra = (r, { verkko, nelio, atlas, osumat, pinnat, hehku }) => {
      r.palikka = false; if (r.laji !== 'levy' || !r.kuva) return false;
      const avain = r.typeId + '|' + r.tila + '|' + r.nimi; let l = lajit.get(avain);
      if (!l) { if (!pyyda(r, avain)) return false; l = lajit.get(avain); }
      r.kesken = l.vaihe === 'laskussa'; if (l.vaihe !== 'valmis') return false;
      const s = suunta(r), g = s && l.kpl.kierto[s(asento(r))]; if (g === undefined || g === null) return false;
      if (l.kpl.pinta) {
        const q = neliot(l, g, r), A = l.kpl.arkki; verkkoon(pinnat, nelio, r, r.z, q.neliot, atlas('k:' + avain, () => l.kanvas), A.w, A.h);
        if (l.lisa) verkkoon(hehku, nelio, r, r.z, q.hehku, atlas('kl:' + avain, () => l.lisa), A.w, A.h);
        osumat.push(osuma(r, r.z, q)); return true;
      }
      const uv = atlas('k:' + avain, () => l.kanvas), W = l.kanvas.width, H = l.kanvas.height, du = (uv[2] - uv[0]) / W, dv = (uv[3] - uv[1]) / H, taysi = neliot(l, g, r), q = huiput.has(r.id) ? huippuun(taysi, huiput.get(r.id)) : taysi, z = r.z + (nostot.get(r.id) || 0); r.palikka = !!q.palikka;   // näkymän kohoumat
      for (const n of q.neliot) {
        const [a, b, c, d] = n.uv;
        nelio(verkko, n.kulmat.map(p => [r.x + p[0], z + p[1], r.y + p[2]]), [uv[0] + a * du, uv[1] + b * dv, uv[0] + c * du, uv[1] + d * dv], n.n, 0.95);   // 0.95 = sama valo kuin pystykuvilla: hotellin sivuvarjot ovat jo kuvassa
      }
      osumat.push({ a: [r.x + q.a[0], z + q.a[1], r.y + q.a[2]], b: [r.x + q.b[0], z + q.b[1], r.y + q.b[2]], kohde: { kaluste: r.id, ruutu: { x: Math.round(r.x), y: Math.round(r.y), z: r.z } } });
      return true;
    };
    return {
      // Sijoitukset uudestaan (vuoro = sama olio kuin seuraavien piirra-kutsujen kohde.rakennus). Palauttaa kalusteet, joiden korkeus tai nosto muuttui.
      sijoita(kaikki, vuoro) {
        const ennen = [new Map(huiput), new Map(nostot)]; rakennus = vuoro;
        try { sijoita(kaikki.values()); } catch (x) { nostot.clear(); virheet.push('sijoitus: ' + (x && x.message || x)); }
        const ulos = new Set(); [huiput, nostot].forEach((nyt, i) => { for (const m of [nyt, ennen[i]]) for (const id of m.keys()) if (nyt.get(id) !== ennen[i].get(id)) ulos.add(id); }); return [...ulos];
      },
      piirra(r, kohde) {
        const vuoro = kohde.rakennus || kohde.osumat; if (kohde.kaikki && vuoro !== rakennus) { rakennus = vuoro; try { sijoita(kohde.kaikki.values()); } catch (x) { nostot.clear(); virheet.push('sijoitus: ' + (x && x.message || x)); } }
        try { return piirra(r, kohde); } catch (x) { virheet.push(r.nimi + ': ' + (x && x.message || x)); lajit.set(r.typeId + '|' + r.tila + '|' + r.nimi, { vaihe: 'ei', syy: 'virhe' }); return false; }
      },
      liikkuva(r, kohde) { try { return liikkuva(r, kohde); } catch (x) { virheet.push(r.nimi + ': ' + (x && x.message || x)); return null; } },
      paivita(r) { try { return paivita(r); } catch (x) { virheet.push(r.nimi + ': ' + (x && x.message || x)); liikkeet.delete(r.id); return null; } },
      tila: () => ({ liikkuvia: liikkeet.size, eriKuvat: [...eriKuvat], saie: !!saie, jonossa: jono.length + odottaa.size + haussa, virheet, lajit: Object.fromEntries([...lajit].map(([k, l]) => [k, { vaihe: l.vaihe, sama: l.sama, syy: l.syy, tiedosto: l.tiedosto, kolmioita: l.kpl && [...l.neliot.values()].map(q => q.neliot.length * 2)[0] }])) }),
      sulje() { suljettu = true; if (saie) saie.terminate(); saie = null; jono.length = 0; odottaa.clear(); lajit.clear(); liikkeet.clear(); },
    };
  };
}

const api = { kytke };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
return api;
