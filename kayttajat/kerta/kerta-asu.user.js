// ==UserScript==
// @name     kerta-asu
// @version  1.0.0
// ==/UserScript==
// Vaihtaa yhden pelaajan asun hotellin oletusasuksi KERRAN hänen omasta pyynnöstään ja lopettaa itsensä.
// Lähetystapa sama kuin huoneet/1161-puku.js:ssä (clientin oma viesti 2730). Vanha asu jää talteen: localStorage 'kertaAsu:vanha'.
(() => {
  const KENELLE = 555, ASU = 'hr-115-42.hd-195-19.ch-3030-82.lg-275-1408.fa-1201.ca-1804-64';
  const AVAIN = 'kertaAsu:tehty', VANHA = 'kertaAsu:vanha', VIESTI = 2730;
  const S = window.__kertaAsu = { versio: '1.0.0', tila: 'alku', pois() { S.tila = S.tila === 'tehty' ? 'tehty' : 'pois'; } };
  try {
    const e = window.NitroDevTools && window.NitroDevTools.roomEngine, sdm = e && e._sessionDataManager;
    if (!sdm || Number(sdm.userId) !== KENELLE) { S.tila = 'ei tälle pelaajalle'; return; }
    if (localStorage.getItem(AVAIN)) { S.tila = 'tehty'; return; }
    const nahty = new Set(); let c = null;
    const etsi = (o, d) => {
      if (!o || c || d > 4 || typeof o !== 'object' || nahty.has(o)) return;
      nahty.add(o);
      if (Object.getOwnPropertyDescriptor(o, '_cryptoState')) { c = o; return; }
      for (const k of Object.getOwnPropertyNames(o)) { const p = Object.getOwnPropertyDescriptor(o, k); if (p && !p.get && p.value && typeof p.value === 'object') etsi(p.value, d + 1); }
    };
    etsi(e._roomSessionManager, 0);
    let C = null;
    if (c) for (const [k, v] of c._messages._messageIdByComposer) if (v === VIESTI && !C) C = k;
    if (!C || !sdm.figure || !sdm.gender) { S.tila = 'viestiä tai asua ei löytynyt'; return; }
    localStorage.setItem(VANHA, JSON.stringify({ asu: sdm.figure, sp: sdm.gender }));   // talteen ennen vaihtoa; virhe tässä estää vaihdon
    localStorage.setItem(AVAIN, '1');   // merkitään ennen lähetystä: ei koskaan kahdesti
    S.tila = c.send(new C(String(sdm.gender).toUpperCase(), ASU)) === false ? 'lähetys ei onnistunut' : 'tehty';
  } catch (x) { S.tila = 'virhe: ' + x; }
})();
