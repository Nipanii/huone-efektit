// Huone 1167, peli v5: äänet WebAudiolla. TYNKÄ: rungon versio, jonka työ 4 korvaa (re-lab tmp/minecraft/v5-tyo-4-piirto.md kohta 7).
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== 1167) return () => {};
const api = window.mc5aanet = { tynka: true, mykista: () => {}, soita: () => {} };
return () => { if (window.mc5aanet === api) delete window.mc5aanet; };
