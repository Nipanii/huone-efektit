// Huone 1167, peli v5: HUD (sydämet, nälkä, kuolema, tulostaulu) ja taistelun klikkaukset. TYNKÄ: rungon versio, jonka työ 5 korvaa
//   (re-lab tmp/minecraft/v5-tyo-5-pelaaja.md). Rajapinta window.mc5hud.alue() pikapalkille (työ 6).
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== 1167 || !window.mc5) return () => {};
const api = window.mc5hud = { tynka: true, alue: () => null };
return () => { if (window.mc5hud === api) delete window.mc5hud; };
