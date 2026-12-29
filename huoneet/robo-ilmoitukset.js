// @version 1.2.0
// Kaikki huoneet (huoneet.json "kaikki"): hotellin omien bottien (id 245 ja 426) ja toistaiseksi testaajan (id 282) "on nyt paikalla" ja "kirjautui ulos" -ilmoitukset piiloon.
// MIKSI: botin sivu ladataan testeissä monta kertaa peräkkäin, ja kaverit saavat joka kerralla ilmoituksen.
// MITEN: yhteyden subscribePacketInterceptor estää saapuvan paketin 3082 (FriendNotification: int tyyppi, int avatarId, string viesti)
//   vain, kun avatarId on botti ja tyyppi 6 (paikalla) tai 7 (ulos). Muut tyypit (8 maksupyyntö, 9 ulkoasu) ja muut kaverit kulkevat ennallaan.
//   Kaverilistan paikallaolo tulee toisesta paketista, joten se näkyy edelleen oikein.
if (window.__roboIlmoitukset) { try { window.__roboIlmoitukset.pois(); } catch (e) {} }
const BOTIT = [245, 426, 282], ILMOITUS = 3082, PIILOON = [6, 7];
const tila = window.__roboIlmoitukset = { versio: '1.2.0', estetty: 0, yhteydet: 0, pois() {} };

const estetaan = tila.estetaan = p => {
  if (!p || p.direction !== 'IN' || p.header !== ILMOITUS || !p.buffer || p.buffer.byteLength < 8) return false;
  const d = new DataView(p.buffer);
  return PIILOON.includes(d.getInt32(0)) && BOTIT.includes(d.getInt32(4));
};
const sieppari = p => { if (!estetaan(p)) return; tila.estetty++; return { blocked: true }; };

// Yhteys etsitään samalla tavalla kuin temp-tavara-esto.js:ssä.
const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const yhteys = () => {
  const e0 = window.NitroDevTools && window.NitroDevTools.roomEngine; if (!e0) return null;
  const nahty = new Set(); let c = null;
  const etsi = (o, d) => { if (!o || c || d > 4 || typeof o !== 'object' || nahty.has(o)) return; nahty.add(o);
    if (Object.getOwnPropertyDescriptor(o, '_cryptoState')) { c = o; return; }
    for (const k of Object.getOwnPropertyNames(o)) { const x = dv(o, k); if (x && typeof x === 'object') etsi(x, d + 1); } };
  etsi(dv(e0, '_roomSessionManager'), 0); return c;
};
let ajastin = 0, irti = null;
const tarkista = () => {
  const c = yhteys(); if (irti || !c || typeof c.subscribePacketInterceptor !== 'function') return;
  irti = c.subscribePacketInterceptor(sieppari); tila.yhteydet++; clearInterval(ajastin);
};
ajastin = setInterval(tarkista, 3000);   // vain kunnes yhteys löytyy: sama yhteysolio hoitaa myös uudelleenyhdistyksen
tarkista();
tila.pois = () => { clearInterval(ajastin); if (irti) irti(); irti = null; if (window.__roboIlmoitukset === tila) delete window.__roboIlmoitukset; };
return tila.pois;
