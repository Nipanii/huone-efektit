// Huone 1167, peli v5: pelaaja (hp, nälkä, taistelu, kuolema, sängyt, tulostaulu). TYNKÄ: rungon versio, jonka työ 5 korvaa
//   (re-lab tmp/minecraft/v5-tyo-5-pelaaja.md). Tynkä osaa vain liittymisen ja hp:n kirjanpidon ilman sääntöjä.
'use strict';
(function (juuri) {
  const MC5SIM = juuri.MC5SIM = juuri.MC5SIM || {};
  MC5SIM.moduulit = MC5SIM.moduulit || {};
  const HP = 20;   // Minecraft Wiki "Health": pelaajalla 20 hp

  MC5SIM.moduulit.pelaaja = ctx => {
    const tila = new Map();   // id -> { liittynyt, hp, kuollut }
    const t = id => { let q = tila.get(id); if (!q) tila.set(id, q = { liittynyt: false, hp: HP, kuollut: false }); return q; };
    const api = {
      liita: id => { t(id).liittynyt = true; ctx.merkitse(); },
      liittynyt: id => !!(tila.get(id) && tila.get(id).liittynyt),
      elossa: id => !t(id).kuollut,
      kohteet: () => [...ctx.pelaajat.values()].filter(p => p.yhteys && !p.idle && api.liittynyt(p.id) && api.elossa(p.id)),
      vahinko: (id, maara) => { const q = t(id); q.hp = Math.max(0, q.hp - maara); ctx.merkitse(); },
      paranna: (id, hp) => { const q = t(id); q.hp = Math.min(HP, q.hp + hp); },
      ruoki: () => {},
    };
    return {
      api,
      teot: { poistu: (c, p) => { t(p.id).liittynyt = false; return { ok: true }; } },
      tila: () => ({ elama: [...tila].filter(([id]) => ctx.pelaajat.get(id) && ctx.pelaajat.get(id).yhteys).map(([id, q]) => [id, q.liittynyt ? 1 : 0, q.hp, q.kuollut ? 1 : 0]) }),
      oma: (c, id) => ({ hp: t(id).hp, liittynyt: api.liittynyt(id) }),
      // poistui (yhteys katkesi) EI lopeta peliä: kohteet() suodattaa yhteydettömät jo pois. Lopetus = teko 'poistu' (ydin lähettää huoneesta lähtiessä).
      tallenne: () => [...tila].map(([id, q]) => [id, q.hp, q.liittynyt ? 1 : 0]),
      palauta: (c, d) => { for (const [id, hp, l] of d || []) { t(id).hp = hp; t(id).liittynyt = !!l; } },
    };
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MC5SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
