// @peili
// Huone 1167, peli v5: piirto (mobit, nuolet, räjähdykset, soihdut, koho, halkeamat, malmien piilotus) ja huonechat-sivun lukuyhteys.
//   TYNKÄ: rungon versio, jonka työ 4 korvaa (re-lab tmp/minecraft/v5-tyo-4-piirto.md). Rajapinta window.mc5piirto: v5-suunnitelma.md 3.4.
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== 1167) return () => {};
const api = window.mc5piirto = {
  tynka: true, tilasto: { kehyksia: 0, piirtoMsYht: 0, piirtoMsMax: 0, olioita: 0 },
  olio: () => null, siirra: () => false, poista: () => false, mobiPisteessa: () => null, kuvake: () => null,
};
return () => { if (window.mc5piirto === api) delete window.mc5piirto; };
