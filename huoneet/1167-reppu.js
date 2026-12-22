// Huone 1167, peli v5: reppu- ja crafting-ikkuna, pikapalkki ja tavaroiden klikkaukset. TYNKÄ: rungon versio, jonka työ 6b korvaa
//   (re-lab tmp/minecraft/v5-tyo-6-talous.md kohdat 8-9). Tynkä tekee vain arkun klikkauksen (liittyminen + puumiekka, suunnitelma P5).
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
const mc5 = window.mc5;
if (!e || huone !== 1167 || !mc5) return () => {};
const pura = mc5.klikki.lisaa({ nimi: 'arkku', jarjestys: 100, kohde: (ev, k) => {
  for (const a of mc5.kalusteet('arkku')) {
    if (mc5.paikat.miekkaArkku != null && a.id !== mc5.paikat.miekkaArkku) continue;
    if (mc5.vierella(k.p, a.ruudut) && mc5.osuu(ev, a.id, 10)) return { niele: false, teko: () => mc5.laheta({ laji: 'arkku', kaluste: a.id }) };
  }
  return null;
} });
return () => { pura(); };
