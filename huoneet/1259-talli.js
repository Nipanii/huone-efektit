// Huone 1259 ajopeli: talli. Näyttää rallirahat (vain tämän pelin sisäistä rahaa, ei hotellin kolikoita), auton osat ja korjaamon; ostot, vauriot ja rahat päättää palvelin (kupla-ajopeli.js), hinnat ja vaikutukset ovat 1259-sim.js:ssä (OSAT).
'use strict';
(function () {
  const w = typeof window !== 'undefined' ? window : globalThis;

  const t = (teksti, arvot) => (w.A1259Kieli ? w.A1259Kieli.t(teksti, arvot) : teksti);

  // laheta(o) = viesti palvelimelle
  function luo({ juuri, Ajo, laheta }) {
    const doc = w.document;
    let auki = false, tila = null;   // tila = palvelimen { rahat, osat, vaurio }
    const el = (tagi, luokka, tyyli, teksti) => { const q = doc.createElement(tagi); q.className = 'a1259-' + luokka; q.style.cssText = tyyli; if (teksti) q.textContent = teksti; return q; };
    const kirjoita = (q, t) => { if (q.textContent !== t) q.textContent = t; };
    const nappi = (teksti, teko) => {
      const b = el('button', 'talli-nappi', 'cursor:pointer;color:#fff;border:1px solid #555;border-radius:6px;background:rgba(60,64,68,.7);padding:4px 10px;font:13px Ubuntu,sans-serif;white-space:nowrap;min-width:92px;', teksti); b.type = 'button';
      for (const t of ['pointerdown', 'mousedown', 'mouseup']) b.addEventListener(t, ev => { ev.preventDefault(); ev.stopPropagation(); });   // kohdistus ei siirry napille
      b.addEventListener('click', ev => { ev.stopPropagation(); teko(); });
      return b;
    };
    const laatikko = el('div', 'talli', 'position:absolute;z-index:71;left:218px;top:220px;width:min(400px,calc(100% - 236px));display:none;box-sizing:border-box;padding:10px;background:rgba(24,26,28,.94);border:1px solid #555;border-radius:6px;color:#fff;font:13px Ubuntu,sans-serif;pointer-events:auto;');
    const ylos = el('div', 'talli-otsikko', 'display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-weight:bold;font-size:15px;'), rahat = el('span', 'talli-rahat', 'color:#ffd23a;'), kiinni = nappi(t('Sulje'), () => vaihda(false));
    ylos.append(t('Talli'), rahat, kiinni); laatikko.append(ylos);
    const rivit = Object.entries(Ajo.OSAT).map(([osa, o]) => {
      const r = el('div', 'talli-osa', 'display:flex;align-items:center;gap:8px;padding:7px 0;border-top:1px solid #444;'), txt = el('div', 'talli-teksti', 'flex:1;min-width:0;');
      const taso = el('span', 'talli-taso', 'color:#7df3ff;letter-spacing:2px;margin-left:6px;'), nimi = el('div', 'talli-nimi', 'font-weight:bold;', t(o.nimi)), b = nappi('', () => laheta({ t: 'osta', osa }));
      nimi.append(taso); txt.append(nimi, el('div', 'talli-kuvaus', 'opacity:.85;', t(o.kuvaus))); r.append(txt, b); laatikko.append(r);
      return { osa, taso, b };
    });
    const korjaamo = el('div', 'talli-korjaamo', 'display:flex;align-items:center;gap:8px;padding:7px 0;border-top:1px solid #444;'), kt = el('div', 'talli-teksti', 'flex:1;min-width:0;');
    const kunto = el('span', 'talli-kunto', 'margin-left:6px;'), kn = el('div', 'talli-nimi', 'font-weight:bold;', t('Korjaamo')), kb = nappi('', () => laheta({ t: 'korjaa' }));
    kn.append(kunto); kt.append(kn, el('div', 'talli-kuvaus', 'opacity:.85;', t('Kolarit kolhivat autoa ja hidastavat sitä enintään {pct} %. 1v1:ssä ja rallissa ei tule vaurioita.', { pct: Math.round(Ajo.VAURIO.hidastus * 100) }))); korjaamo.append(kt, kb); laatikko.append(korjaamo);
    const kaytossa = (b, on) => { b.disabled = !on; b.style.opacity = on ? '1' : '.5'; b.style.cursor = on ? 'pointer' : 'default'; };
    laatikko.append(el('div', 'talli-ohje', 'border-top:1px solid #444;padding-top:7px;opacity:.85;', t('Kierros maaliin tuo {lap}, oma ennätys {pb} lisää, ja kisassa jokainen voitettu kuski {win}. 1v1 ja ralli ajetaan vakioautoilla. Rallirahaa on vain tässä pelissä, eikä sillä ole mitään tekemistä kolikoiden kanssa.', { lap: Ajo.PALKKIO.kierros, pb: Ajo.PALKKIO.ennatys, win: Ajo.PALKKIO.voitettu })));
    juuri.append(laatikko);
    function vaihda(on = !auki) { auki = on; laatikko.style.display = on ? 'block' : 'none'; }
    return {
      vaihda, get auki() { return auki; }, get osat() { return tila ? tila.osat : {}; },
      viesti(m) {
        tila = m; kirjoita(rahat, t('{rahat} rallirahaa', { rahat: m.rahat }));
        for (const { osa, taso, b } of rivit) {
          const n = m.osat[osa] || 0, hinta = Ajo.HINNAT[n];
          kirjoita(taso, '■'.repeat(n) + '□'.repeat(Ajo.HINNAT.length - n));
          kirjoita(b, hinta === undefined ? t('Täysi') : t('Osta {hinta}', { hinta }));
          kaytossa(b, hinta !== undefined && m.rahat >= hinta);
        }
        const v = m.vaurio || 0, h = Ajo.korjausHinta(v);
        kirjoita(kunto, t('kunto {pct} %', { pct: 100 - v })); kunto.style.color = v > 50 ? '#ff6b5e' : v ? '#ffd23a' : '#7dff9a';
        kirjoita(kb, !v ? t('Kunnossa') : m.rahat >= h || !m.rahat ? t('Korjaa {hinta}', { hinta: h }) : t('Korjaa osa {rahat}', { rahat: m.rahat })); kaytossa(kb, v > 0 && m.rahat > 0);
      },
      nollaa() { tila = null; vaihda(false); },
      pura() { laatikko.remove(); },
    };
  }
  w.A1259Talli = { luo };
})();
