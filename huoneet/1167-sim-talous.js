// Huone 1167, peli v5: tavarat, reseptit, louhinta, uuni, ruoka, kalastus, soihdut. TYNKÄ: rungon versio, jonka työ 6a korvaa
//   (re-lab tmp/minecraft/v5-tyo-6-talous.md). Tynkä osaa vain arkun (puumiekka + liittyminen, v4) ja tavaralaskurit.
'use strict';
(function (juuri) {
  const MC5SIM = juuri.MC5SIM = juuri.MC5SIM || {};
  MC5SIM.moduulit = MC5SIM.moduulit || {};

  MC5SIM.moduulit.talous = ctx => {
    const reput = new Map();   // id -> { tavara: määrä }
    const r = id => { let q = reput.get(id); if (!q) reput.set(id, q = {}); return q; };
    const api = {
      anna: (id, tavara, n = 1) => { const q = r(id); q[tavara] = (q[tavara] || 0) + n; ctx.merkitse(); },
      ota: (id, tavara, n = 1) => { const q = r(id); if ((q[tavara] || 0) < n) return false; q[tavara] -= n; if (!q[tavara]) delete q[tavara]; ctx.merkitse(); return true; },
      maara: (id, tavara) => r(id)[tavara] || 0,
      kasi: id => { const q = r(id); return q.wooden_sword ? 'wooden_sword' : null; },
      pudota: () => {},
    };
    return {
      api,
      teot: {
        arkku: (c, p, teko) => {   // v4: miekka-arkku antaa puumiekan; v5: arkku on myös peliin liittyminen (suunnitelma P5)
          const arkut = ctx.maailma ? ctx.maailma.paikat('arkku') : [];
          if (arkut.length && !arkut.some(a => a.id === teko.kaluste)) return { ok: false, syy: 'ei arkku' };
          if (!api.maara(p.id, 'wooden_sword')) api.anna(p.id, 'wooden_sword', 1);
          if (ctx.pelaaja) ctx.pelaaja.liita(p.id);
          return { ok: true };
        },
      },
      oma: (c, id) => ({ tavarat: Object.assign({}, r(id)) }),
      tallenne: () => [...reput],
      palauta: (c, d) => { for (const [id, q] of d || []) reput.set(id, q); },
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MC5SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
