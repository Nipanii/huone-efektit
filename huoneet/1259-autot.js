// Huone 1259 ajopeli: autovalikko. Näyttää pelin ajettavat autot kuvina; valinta menee pelille (valitse), joka tuo auton pelaajan kohdalle.
'use strict';
(function () {
  const w = typeof window !== 'undefined' ? window : globalThis;

  const t = (teksti, arvot) => (w.A1259Kieli ? w.A1259Kieli.t(teksti, arvot) : teksti);

  // kuva(lib) = auton valmis kuva { c } tai null latauksen ajan, valitse(lib) -> lupaus: true, kun pelaaja on ratissa
  function luo({ juuri, Ajo, kuva, valitse }) {
    const doc = w.document;
    let auki = false, teko = null, kesken = false;
    const el = (tagi, luokka, tyyli) => { const q = doc.createElement(tagi); q.className = 'a1259-' + luokka; q.style.cssText = tyyli; return q; };
    const laatikko = el('div', 'autot', 'position:absolute;z-index:71;left:218px;top:220px;width:min(560px,calc(100% - 236px));max-height:calc(100% - 330px);overflow-y:auto;display:none;box-sizing:border-box;padding:8px;background:rgba(24,26,28,.94);border:1px solid #555;border-radius:6px;color:#fff;font:13px Ubuntu,sans-serif;pointer-events:auto;');
    const otsikko = el('div', 'autot-otsikko', 'display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;font-weight:bold;');
    otsikko.append(t('Valitse auto'));
    const tapit = b => { for (const t of ['pointerdown', 'mousedown', 'mouseup']) b.addEventListener(t, ev => { ev.preventDefault(); ev.stopPropagation(); }); };   // kohdistus ei siirry napille
    const nappi = (luokka, tyyli, klikki) => { const b = el('button', luokka, 'cursor:pointer;color:#fff;border:1px solid #555;border-radius:6px;background:rgba(60,64,68,.7);' + tyyli); b.type = 'button'; tapit(b); b.addEventListener('click', ev => { ev.stopPropagation(); klikki(); }); return b; };
    const kiinni = nappi('autot-kiinni', 'padding:2px 8px;font:13px Ubuntu,sans-serif;', () => sulje()); kiinni.textContent = t('Sulje'); otsikko.append(kiinni);
    const ruudukko = el('div', 'autot-lista', 'display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:6px;');
    const ruudut = Ajo.ISTUTTAVAT.map(lib => {
      const b = nappi('auto', 'height:84px;padding:4px;display:flex;align-items:center;justify-content:center;overflow:hidden;', () => ota(lib)); b.dataset.lib = lib;
      ruudukko.append(b); return { lib, b, piirretty: false };
    });
    laatikko.append(otsikko, ruudukko); juuri.append(laatikko);

    function avaa(jalkeen = null) { auki = true; teko = jalkeen; laatikko.style.display = 'block'; }
    function sulje() { auki = false; teko = null; laatikko.style.display = 'none'; }
    async function ota(lib) {
      if (kesken) return;
      kesken = true;
      const t = teko;
      try { if (await valitse(lib)) { sulje(); if (t) t(); } } finally { kesken = false; }
    }
    return {
      get auki() { return auki; },
      avaa, sulje, vaihda() { if (auki) sulje(); else avaa(); },
      // joka kuvassa: kuvat paikalleen sitä mukaa kuin ne latautuvat, oma auto korostettuna
      paivita(oma) {
        if (!auki) return;
        for (const r of ruudut) {
          const reuna = r.lib === oma ? '#ffd34d' : '#555'; if (r.reuna !== reuna) { r.reuna = reuna; r.b.style.borderColor = reuna; }
          if (r.piirretty) continue;
          const k = kuva(r.lib); if (!k) continue;
          const c = doc.createElement('canvas'); c.width = k.c.width; c.height = k.c.height; c.getContext('2d').drawImage(k.c, 0, 0);
          c.style.cssText = 'max-width:100%;max-height:100%;pointer-events:none;'; r.b.append(c); r.piirretty = true;
        }
      },
      pura() { laatikko.remove(); },
    };
  }
  w.A1259Autot = { luo };
})();
