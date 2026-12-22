// Huone 1167: 3D-näkymän avaus (kp 22.12.2026 15:28 "ui juma makee, jatketaan sitä eteenpäin"). Vain katsojan oma näkymä.
//   Nappi on pelin nappirivissä (1167-hud.js, window.mc3d). Tässä tiedostossa on vain lataus: näkymä (1167-3d-nakyma.js), laskenta (1167-3d-laskenta.js) ja three.js (1167-3d-three.js, MIT)
//   haetaan vasta napista, eikä niitä ole huoneet.json:ssa. Konsoli: mc3d.avaa() · mc3d.sulje() · mc3d.nakyma.tila()
const HUONE = 1167;
const POHJA = window.__mc3dPohja || 'https://nipanii.github.io/huone-efektit/';   // moottori.js POHJA (testisivu vaihtaa paikalliseksi)
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (window.mc3d) window.mc3d.pois();

let suljettu = false, lataus = null, kirjasto = null;
const muuttui = () => { const m = window.mc5; if (m && m.emit) m.emit('3d'); };   // HUDin nappi päivittyy heti

const hae = async polku => { const v = await fetch(POHJA + 'huoneet/' + polku, { cache: 'no-cache' }); if (!v.ok) throw new Error('HTTP ' + v.status + ' ' + polku); return v.text(); };
const lataa = () => lataus || (lataus = (async () => {
  const [t, l, n] = await Promise.all(['1167-3d-three.js', '1167-3d-laskenta.js', '1167-3d-nakyma.js'].map(hae));
  const m = { exports: {} }; new Function('exports', 'module', 'define', t)(m.exports, m, undefined);   // three UMD: oma moduuliolio, ei globaalia
  return { THREE: m.exports, L: new Function(l)(), tee: new Function('THREE', 'L', 'ymparisto', n) };
})().catch(x => { lataus = null; throw x; }));

const api = window.mc3d = {
  nakyma: null, virhe: null, haetaan: false,
  async avaa() {
    if (suljettu || api.nakyma || kirjasto === 'haetaan') return api.nakyma;
    kirjasto = 'haetaan'; api.haetaan = true; muuttui();
    try {
      const k = await lataa();
      if (!suljettu) api.nakyma = k.tee(k.THREE, k.L, { e, HUONE, suljettu: () => { api.nakyma = null; muuttui(); } });
    } catch (x) { api.virhe = String(x && x.stack || x); console.error('mc3d', x); }
    kirjasto = null; api.haetaan = false; muuttui();
    return api.nakyma;
  },
  sulje() { if (api.nakyma) api.nakyma.sulje(); },
  pois() {
    if (suljettu) return;
    api.sulje(); suljettu = true;
    if (window.mc3d === api) delete window.mc3d;
    muuttui();
  },
};
muuttui();
return () => api.pois();
