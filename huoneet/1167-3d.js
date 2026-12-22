// Huone 1167: nappi "3D" (kp 22.12.2026 15:28 "ui juma makee, jatketaan sitä eteenpäin"). Vain katsojan oma näkymä.
//   Tässä tiedostossa on vain nappi: näkymä (1167-3d-nakyma.js), laskenta (1167-3d-laskenta.js) ja three.js (1167-3d-three.js, MIT)
//   haetaan vasta napista, eikä niitä ole huoneet.json:ssa. Konsoli: mc3d.avaa() · mc3d.sulje() · mc3d.nakyma.tila()
const HUONE = 1167;
const POHJA = window.__mc3dPohja || 'https://nipanii.github.io/huone-efektit/';   // moottori.js POHJA (testisivu vaihtaa paikalliseksi)
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
if (window.mc3d) window.mc3d.pois();

let suljettu = false, lataus = null, kirjasto = null;
const nappi = document.createElement('button');
nappi.type = 'button'; nappi.textContent = '3D'; nappi.title = '3D view'; nappi.setAttribute('data-mc3d', 'nappi');
nappi.style.cssText = 'position:fixed;right:8px;top:40%;z-index:10000;padding:8px 12px;cursor:pointer;font:bold 15px monospace;color:#fff;background:#3a6fb0;border:2px solid #000;border-radius:6px';   // ulkonäköarvot
document.body.appendChild(nappi);

const hae = async polku => { const v = await fetch(POHJA + 'huoneet/' + polku, { cache: 'no-cache' }); if (!v.ok) throw new Error('HTTP ' + v.status + ' ' + polku); return v.text(); };
const lataa = () => lataus || (lataus = (async () => {
  const [t, l, n] = await Promise.all(['1167-3d-three.js', '1167-3d-laskenta.js', '1167-3d-nakyma.js'].map(hae));
  const m = { exports: {} }; new Function('exports', 'module', 'define', t)(m.exports, m, undefined);   // three UMD: oma moduuliolio, ei globaalia
  return { THREE: m.exports, L: new Function(l)(), tee: new Function('THREE', 'L', 'ymparisto', n) };
})().catch(x => { lataus = null; throw x; }));

const api = window.mc3d = {
  nakyma: null, virhe: null,
  async avaa() {
    if (suljettu || api.nakyma || kirjasto === 'haetaan') return api.nakyma;
    kirjasto = 'haetaan'; nappi.textContent = '...';
    try {
      const k = await lataa();
      if (!suljettu) api.nakyma = k.tee(k.THREE, k.L, { e, HUONE, suljettu: () => { api.nakyma = null; nappi.textContent = '3D'; } });
      nappi.textContent = api.nakyma ? '2D' : '3D';
    } catch (x) { api.virhe = String(x && x.stack || x); console.error('mc3d', x); nappi.textContent = '3D'; }
    kirjasto = null;
    return api.nakyma;
  },
  sulje() { if (api.nakyma) api.nakyma.sulje(); },
  pois() {
    if (suljettu) return;
    api.sulje(); suljettu = true; nappi.remove();
    if (window.mc3d === api) delete window.mc3d;
  },
};
nappi.addEventListener('click', ev => { ev.stopPropagation(); nappi.blur(); if (api.nakyma) api.sulje(); else api.avaa(); });
return () => api.pois();
