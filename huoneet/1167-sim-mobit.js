// Huone 1167, peli v5: mobit (synty, zombi, luuranko, creeper, hämähäkki, nuolet, räjähdys, eläimet). TYNKÄ: rungon versio,
//   jonka työ 3 korvaa (re-lab tmp/minecraft/v5-tyo-3-mobit.md). Tynkä ei synnytä mitään; muoto ja muiden käyttämä api ovat valmiina.
'use strict';
(function (juuri) {
  const MC5SIM = juuri.MC5SIM = juuri.MC5SIM || {};
  MC5SIM.moduulit = MC5SIM.moduulit || {};

  MC5SIM.moduulit.mobit = ctx => {
    const mobit = new Map();   // id -> mobi; julkinen muoto [id, laji, x,y,z, tx,ty,tz, alku, kesto, tila, suunta, hp]
    return {
      api: {
        vahinko: () => false, lahella: () => [], nuoli: () => null, elain: () => null,
        kaikki: () => [...mobit.values()],
      },
      teot: {},
      tila: () => ({ mobit: [...mobit.values()].map(m => [m.id, m.laji, m.x, m.y, m.z, m.tx, m.ty, m.tz, m.alku, m.kesto, m.tila, m.suunta, m.hp]) }),
      aamu: () => {},
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MC5SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
