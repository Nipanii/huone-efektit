// Huone 1167, peli v5: pikapalkki, reppu- ja crafting-ikkuna, uuni-ikkuna, syönti ja tavaroiden klikkaukset (työ 6b).
//   Säännöt päättää simulaatio (1167-sim-talous.js, sopimus re-lab tmp/minecraft/v5/talous-rajapinta.md); tämä näyttää tilan ja lähettää teot.
// Vaatii window.mc5 (1167-ydin.js) ja MC5SIM.talous (vakiot); window.mc5piirto antaa kuvakkeet, window.mc5hud pikapalkin paikan,
//   window.mc5aanet mykistyksen. Ei chattia, ei komentoja, ei kävelyä eikä kalustepaketteja pelaajan nimissä.

const HUONE = 1167;
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};
const alusta = () => {
const mc5 = window.mc5;
const S = (window.MC5SIM && window.MC5SIM.talous) || null;
if (!S) return mc5.on('kehys', () => { if (window.MC5SIM && window.MC5SIM.talous) kaynnista(); });   // simulaatio latautuu myöhemmin

const PIKAPALKKI = S.PIKAPALKKI, PAIKKOJA = S.PAIKKOJA;   // talous-rajapinta.md: paikat 0..8 = pikapalkki, 9..35 = varasto
const NALKA_TAYSI = 20;         // Food.wiki: nälän enimmäisarvo 20; rivi 17: täydellä nälällä ei voi syödä
const SULATUS_MS = 10000;       // talous-rajapinta.md: "kesto 10000 ms" (Smelting.wiki rivi 9)
const VIESTI_MS = 2500;         // ulkonäköarvo: virheviesti näkyvissä
const NIMI_MS = 2000;           // ulkonäköarvo: kädessä olevan tavaran nimi näkyvissä (kuten Minecraftissa)
const TYOKALUTAVARAT = ['torch', 'crafting_table', 'furnace'];
// sim-talous uusiRuutu/varattu: näiden päälle ei voi asettaa
const VARAAVAT = ['malmi', 'kivi', 'puu', 'uuni', 'arkku', 'sanky', 'elain', 'hamahakki', 'soihtu'];
const SYYT = {   // talous-rajapinta.md "syy-koodit"
  ei_liittynyt: 'Press Play to join', kuollut: 'You are dead', ei_sijaintia: 'Move one step first', ei_vieressa: 'Too far away',
  tuntematon_kohde: 'Nothing to use there', tuntematon_resepti: 'Unknown recipe', aineet_puuttuu: 'Missing items',
  tyopoyta_puuttuu: 'You need a crafting table', reppu_taynna: 'Your inventory is full', ei_kadessa: 'Hold the right item first',
  ei_voi: "That can't go there", ruutu_varattu: 'That spot is taken', louhittu: 'Already mined', nalka_taynna: "You're not hungry",
  vedessa: "You can't place that in water", ei_vetta: 'No water there', liian_kaukana: 'Too far away', koho_vedessa: 'Your line is already out', ei_kohoa: 'Nothing to reel in',
  virhe_parametri: "That didn't work", vain_yolla: 'You can only sleep at night', hirvioita: 'You may not rest now; there are monsters nearby',
};

let suljettu = false;
const siivoukset = [], ajastimet = new Set();
const myohemmin = (fn, ms) => { const a = setTimeout(() => { ajastimet.delete(a); if (!suljettu) fn(); }, ms); ajastimet.add(a); return a; };
const peru = a => { if (a != null) { clearTimeout(a); ajastimet.delete(a); } };
const kuuntele = (nimi, fn) => { addEventListener(nimi, fn, true); siivoukset.push(() => removeEventListener(nimi, fn, true)); };

// ---- tila
const oma = () => mc5.oma() || {};
const tila = () => mc5.tila() || {};
const mukana = () => !!oma().liittynyt;
const paikat = () => oma().paikat || [];
const kadessa = () => { const q = paikat()[oma().valittu]; return q ? q.t : null; };
const maara = t => paikat().reduce((s, q) => s + (q && q.t === t ? q.n : 0), 0);
const nimeksi = t => String(t || '').split('_').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');
const omatNrot = new Set();
const laheta = teko => { const n = mc5.laheta(teko); omatNrot.add(n); return n; };

// ---- DOM ja tyyli (ulkonäköarvot: Minecraftin inventaarion harmaat viistetyt ruudut, ei Mojangin kuvia)
const luo = (tag, nimi, luokka, isa) => {
  const d = document.createElement(tag); if (nimi) d.setAttribute('data-mc5', nimi); if (luokka) d.setAttribute('class', luokka); if (isa) isa.appendChild(d); return d;
};
const nayta = (d, v, tapa) => { d.style.display = v ? (tapa || '') : 'none'; };
const aseta = (d, k, v) => { if (d.getAttribute(k) !== v) d.setAttribute(k, v); };
const kirjoita = (d, t) => { if (d.textContent !== t) d.textContent = t; };
const juuri = luo('div', 'reppu-juuri', 'mc5r', mc5.ui());
const tyyli = luo('style', null, null, juuri);
tyyli.textContent = `
.mc5r{--s:min(40px,calc((100vw - 34px) / 9));font-family:monospace;-webkit-user-select:none;user-select:none}
.mc5r button{font:bold 13px monospace;cursor:pointer;pointer-events:auto;color:#fff;background:#6f6f6f;border:2px solid #000;box-shadow:inset 2px 2px 0 #a8a8a8,inset -2px -2px 0 #464646;text-shadow:1px 1px 0 #333;padding:7px 14px;touch-action:manipulation}
.mc5r button:hover{background:#7b86b8}
.mc5r-ikkuna{position:fixed;left:0;top:0;right:0;bottom:0;margin:auto;width:max-content;height:max-content;max-width:calc(100vw - 8px);max-height:calc(100vh - 8px);overflow:auto;box-sizing:border-box;padding:8px;pointer-events:auto;background:#c6c6c6;color:#3f3f3f;border:2px solid #000;border-radius:4px;box-shadow:inset 3px 3px 0 #fff,inset -3px -3px 0 #555}
.mc5r-otsake{display:flex;justify-content:space-between;align-items:center;margin:0 0 6px;font:bold 15px monospace}
.mc5r .mc5r-x{padding:2px 10px}
.mc5r-sarakkeet{display:flex;flex-wrap:wrap;justify-content:center;align-items:flex-start;gap:12px}
.mc5r-sarake{width:calc(9 * var(--s))}
.mc5r-rivi{display:flex;flex-wrap:wrap;width:calc(9 * var(--s))}
.mc5r-teksti{font:bold 13px monospace;min-height:18px;margin:2px 0}
.mc5r-s{position:relative;width:var(--s);height:var(--s);box-sizing:border-box;flex:none;background:#8b8b8b;border:2px solid;border-color:#373737 #fff #fff #373737;pointer-events:auto;cursor:pointer;touch-action:none}
.mc5r-s>*{pointer-events:none}
.mc5r-s canvas{position:absolute;left:10%;top:10%;width:80%;height:80%;image-rendering:pixelated}
.mc5r-s .mc5r-lyhenne{position:absolute;left:0;top:0;right:0;bottom:0;display:flex;align-items:center;justify-content:center;text-align:center;font:bold 7px/8px monospace;letter-spacing:-.3px;color:#fff;text-shadow:1px 1px 0 #000}
.mc5r-s .mc5r-kesto{position:absolute;left:12%;bottom:6%;width:76%;height:8%;background:#000}
.mc5r-kesto div{height:50%}
.mc5r-s .mc5r-maara{position:absolute;right:1px;bottom:0;font:bold 13px/13px monospace;color:#fff;text-shadow:2px 2px 0 #3f3f3f}
@media (hover:hover){.mc5r-s:hover{background:#a9a9a9}.mc5r-pp .mc5r-s:hover{background:rgba(90,90,90,.7)}}
.mc5r-s[data-valittu="1"]{background:#c9c9a0;border-color:#fff}
.mc5r-pp{position:absolute;left:0;top:0;width:100%;height:100%;display:flex;pointer-events:none}
.mc5r-pp .mc5r-s{width:10%;height:100%;background:rgba(40,40,40,.62);border-color:#8b8b8b}
.mc5r-pp .mc5r-s[data-valittu="1"]{background:rgba(120,120,120,.7);border:3px solid #fff;box-shadow:0 0 0 2px #000;z-index:1}
.mc5r-pp .mc5r-nappi{width:10%;height:100%;box-sizing:border-box;padding:0;margin:0;position:relative}
.mc5r-nappi span{position:absolute;top:43%;width:14%;height:14%;pointer-events:none;background:#fff;box-shadow:2px 2px 0 #222}
.mc5r-kirja .mc5r-s[data-voi="0"]{opacity:.38}
.mc5r-kirja .mc5r-s[data-valittu="1"]{opacity:1;background:#c9c9a0;border-color:#fff}
.mc5r-tiedot{min-height:128px;margin-top:6px;padding:6px;box-sizing:border-box;background:#b0b0b0;border:2px solid;border-color:#373737 #fff #fff #373737;font:bold 13px monospace}
.mc5r-aine{display:flex;align-items:center;gap:8px;margin:3px 0}
.mc5r-aine .mc5r-s{width:28px;height:28px;cursor:default}
.mc5r-puute{color:#a40000}
.mc5r-poyta{color:#a40000;min-height:16px;margin:3px 0}
.mc5r-alanapit{display:flex;justify-content:space-between;gap:8px;margin-top:8px}
.mc5r-uuni{display:flex;justify-content:center;align-items:center;gap:18px;margin:4px 0 12px}
.mc5r-pysty{display:flex;flex-direction:column;align-items:center;gap:4px}
.mc5r-mittari{position:relative;background:#8b8b8b;overflow:hidden}
.mc5r-mittari div{position:absolute;left:0;bottom:0}
.mc5r-liekki{width:28px;height:28px;clip-path:polygon(50% 0,66% 30%,80% 18%,100% 62%,84% 100%,16% 100%,0 62%,22% 22%,34% 42%)}
.mc5r-liekki div{width:100%;background:linear-gradient(#ffd21f,#ff6a00)}
.mc5r-nuoli{width:48px;height:32px;clip-path:polygon(0 32%,60% 32%,60% 0,100% 50%,60% 100%,60% 68%,0 68%)}
.mc5r-nuoli div{height:100%;background:#fff}
.mc5r-uuni .mc5r-tulos{width:calc(var(--s) * 1.4);height:calc(var(--s) * 1.4)}
.mc5r-ylla{position:fixed;left:50%;bottom:calc(132px + var(--mc5-nousu,0px));transform:translateX(-50%);width:max-content;max-width:calc(100vw - 16px);display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none}
/* data-tiivis (1167-hud.js): 1 = rivit vierekkäin, 2 = lisäksi vihje pois, 3 = tavaran nimi pois, 4 = viesti pois; napit jäävät aina */
.mc5r-ylla:is([data-tiivis="1"],[data-tiivis="2"],[data-tiivis="3"],[data-tiivis="4"]){flex-flow:row wrap;justify-content:center}
.mc5r-ylla:is([data-tiivis="2"],[data-tiivis="3"],[data-tiivis="4"])>.mc5r-vihje,.mc5r-ylla:is([data-tiivis="3"],[data-tiivis="4"])>.mc5r-nimi,.mc5r-ylla[data-tiivis="4"]>.mc5r-viesti{display:none!important}
.mc5r-ikkuna>.mc5r-ylla{position:sticky;left:auto;bottom:auto;top:21px;transform:none;width:0;min-width:100%;z-index:4}
.mc5r-vihje{max-width:calc(100vw - 16px);box-sizing:border-box;padding:4px 10px;background:rgba(0,0,0,.6);color:#fff;font:bold 12px monospace;border-radius:4px;text-align:center}
.mc5r-viesti{padding:6px 12px;background:rgba(0,0,0,.78);color:#ff8a8a;font:bold 14px monospace;border-radius:4px;text-align:center}
.mc5r-ikkuna>.mc5r-ylla>.mc5r-vihje{max-width:100%;margin-bottom:4px;background:#4f4f4f}
.mc5r-ikkuna>.mc5r-ylla>.mc5r-viesti{position:absolute;left:0;right:0;top:0;background:#222}
.mc5r-nimi{color:#fff;font:bold 14px monospace;text-shadow:2px 2px 0 #000}
.mc5r .mc5r-syo{position:relative;overflow:hidden;min-width:120px}
.mc5r-syo span{position:relative;z-index:1;pointer-events:none}
.mc5r-syo div{position:absolute;left:0;top:0;bottom:0;background:#3f8f2f;pointer-events:none}
.mc5r-haamu{position:fixed;width:32px;height:32px;margin:-16px 0 0 -16px;pointer-events:none}
.mc5r-haamu canvas{width:100%;height:100%;image-rendering:pixelated}
`;

// ---- kuvakkeet ja ruudut
const piirra = (c, t) => {
  const P = window.mc5piirto, kuva = (t && P && P.kuvake && P.kuvake(t)) || null, avain = (t || '') + (kuva ? ':1' : ':0');
  if (c.getAttribute('data-piirretty') === avain) return !!kuva;
  c.setAttribute('data-piirretty', avain);
  const g = c.getContext('2d');
  if (g) { g.clearRect(0, 0, 16, 16); g.imageSmoothingEnabled = false; if (kuva) g.drawImage(kuva, 0, 0, 16, 16); }
  return !!kuva;
};
// Ruutu: kuvake (tai nimi tekstinä, kun arkissa ei ole kuvaa) ja määrä oikeassa alakulmassa.
const uusiRuutu = (nimi, luokka, isa, tag) => {
  const el = luo(tag || 'div', nimi, 'mc5r-s' + (luokka ? ' ' + luokka : ''), isa);
  const c = luo('canvas', null, null, el); c.width = 16; c.height = 16;
  const lyhenne = luo('span', null, 'mc5r-lyhenne', el), luku = luo('span', 'maara', 'mc5r-maara', el);
  // Kestopalkki (Durability.wiki rivit 3, 10 ja 276): vain kuluneella, lyhenee oikealta, vihreästä punaiseen, musta tausta.
  const kesto = luo('div', 'kesto', 'mc5r-kesto', el), kestoTaytto = luo('div', null, null, kesto);
  nayta(kesto, false);
  return { el, aseta: (t, n, kulunut) => {
    const max = kulunut && S.KESTO && S.KESTO[t];
    nayta(kesto, !!max);
    if (max) { const osa = Math.max(0, 1 - kulunut / max); aseta(kesto, 'data-osa', osa.toFixed(3)); kestoTaytto.style.width = (osa * 100).toFixed(1) + '%'; kestoTaytto.style.background = 'hsl(' + Math.round(osa * 120) + ',100%,50%)'; }
    aseta(el, 'data-tavara', t || '');
    const kuva = piirra(c, t);
    nayta(c, kuva); kirjoita(lyhenne, t && !kuva ? nimeksi(t) : ''); kirjoita(luku, t && n > 1 ? String(n) : '');
    el.title = t ? nimeksi(t) : '';
  } };
};

// ---- pikapalkki (HUDin pikapalkin paikkaan): 9 paikkaa ja repun nappi kymmenentenä, mahtuu kapeaankin näyttöön
const hudAlue = window.mc5hud && window.mc5hud.alue();
const rivi = luo('div', 'pp-rivi', 'mc5r mc5r-pp', hudAlue || juuri);
let pyydetty = null;   // lähetetty valinta, jota palvelin ei ole vielä vahvistanut (rulla etenee ilman odotusta)
const valittu = () => (pyydetty != null ? pyydetty : oma().valittu || 0);
const valitse = i => { if (!mukana()) return; pyydetty = i; laheta({ laji: 'valitse', paikka: i }); paivita(); };
const palkki = Array.from({ length: PIKAPALKKI }, (_, i) => {
  const q = uusiRuutu('pp', null, rivi);
  q.el.addEventListener('click', () => valitse(i));
  return q;
});
const reppunappi = luo('button', 'reppunappi', 'mc5r-nappi', rivi);
reppunappi.setAttribute('aria-label', 'Inventory'); reppunappi.title = 'Inventory (E)';
for (const vasen of ['18%', '43%', '68%']) luo('span', null, null, reppunappi).style.left = vasen;   // kolme pistettä (Minecraft Bedrockin reppunappi)
let rullattu = 0;
const rulla = ev => {
  if (!mukana() || !ev.deltaY) return;
  ev.preventDefault(); ev.stopPropagation();
  // Yksi pykälä = 120 (Windows WHEEL_DELTA, wheelDeltaY ei riipu zoomista); kosketuslevy antaa pieniä osia, jotka lasketaan yhteen. Ilman wheelDeltaY:tä 100 px.
  rullattu += ev.wheelDeltaY ? -ev.wheelDeltaY / 120 : ev.deltaY / 100;
  const n = Math.trunc(rullattu); if (!n) return; rullattu -= n;
  valitse((((valittu() + n) % PIKAPALKKI) + PIKAPALKKI) % PIKAPALKKI);
};
rivi.addEventListener('wheel', rulla, { passive: false });
siivoukset.push(mc5.on('rulla3d', rulla));   // 3D:n silmätilassa sama rulla koko näkymässä (1167-3d-nakyma.js)

// ---- reppu-ikkuna
const ikkunaPohja = (nimi, otsikko) => {
  const w = luo('div', nimi, 'mc5r-ikkuna', juuri), o = luo('div', null, 'mc5r-otsake', w);
  luo('span', null, null, o).textContent = otsikko;
  const x = luo('button', 'sulje', 'mc5r-x', o); x.textContent = 'X'; x.setAttribute('aria-label', 'Close');
  x.addEventListener('click', () => sulje());
  w.otsake = o;
  nayta(w, false);
  return w;
};
const avoinIkkuna = () => (avoin === 'reppu' ? reppu : avoin === 'uuni' ? uuniIkkuna : null);
let avoin = null;         // null | 'reppu' | 'uuni'
let valittuPaikka = null; // repussa valittu paikka (odottaa toista klikkausta)
let osoitettu = null;     // osoittimen alla olevan tavaran nimi
let uuniKohde = null;     // avoimen uunin id (huoneen kaluste: numero, asetettu: merkkijono)
const ruutuTieto = new Map();   // elementti -> { paikka } | { uuni }
const nimirivit = [];
const reppuruudut = isa => {   // 27 varastopaikkaa, väli, 9 pikapalkin paikkaa
  const lista = [], varasto = luo('div', null, 'mc5r-rivi', isa), alin = luo('div', null, 'mc5r-rivi', isa);
  alin.style.marginTop = '6px';
  const yksi = (i, isa2) => {
    const q = uusiRuutu('ruutu', null, isa2); q.el.setAttribute('data-paikka', String(i)); lista[i] = q;
    ruutuTieto.set(q.el, { paikka: i }); hover(q.el, () => { const s = paikat()[i]; return s ? s.t : null; });
  };
  for (let i = PIKAPALKKI; i < PAIKKOJA; i++) yksi(i, varasto);
  for (let i = 0; i < PIKAPALKKI; i++) yksi(i, alin);
  return lista;
};
const hover = (el, mika) => {
  el.addEventListener('pointerenter', () => { osoitettu = mika(); paivitaNimet(); });
  el.addEventListener('pointerleave', () => { osoitettu = null; paivitaNimet(); });
};
const paivitaNimet = () => {
  const s = valittuPaikka != null && paikat()[valittuPaikka], t = osoitettu || (s ? s.t : null);
  for (const d of nimirivit) kirjoita(d, t ? nimeksi(t) : 'Inventory');
};

const reppu = ikkunaPohja('reppu', 'Crafting');
const sarakkeet = luo('div', null, 'mc5r-sarakkeet', reppu);
const vasen = luo('div', null, 'mc5r-sarake', sarakkeet), oikea = luo('div', null, 'mc5r-sarake', sarakkeet);
luo('div', null, 'mc5r-teksti', vasen).textContent = 'Recipe book';
const kirja = luo('div', null, 'mc5r-rivi mc5r-kirja', vasen);
let resepti = null;   // valittu resepti
const tee = () => { if (resepti) laheta({ laji: 'tee', resepti: resepti.id }); };
const reseptit = S.RESEPTIT.map(r => {
  const q = uusiRuutu('resepti', null, kirja); q.el.setAttribute('data-resepti', r.id);
  q.el.addEventListener('click', () => { if (resepti === r) tee(); else { resepti = r; paivita(); } });   // uusi klikkaus tekee
  return { r, q };
});
const tiedot = luo('div', 'resepti-tiedot', 'mc5r-tiedot', vasen);
const tOtsikko = luo('div', null, null, tiedot);
const aineRivit = Array.from({ length: Math.max(...S.RESEPTIT.map(r => Object.keys(r.aineet).length)) }, () => {
  const d = luo('div', null, 'mc5r-aine', tiedot);
  return { d, kuva: uusiRuutu(null, null, d), nimi: luo('span', null, null, d), luku: luo('span', null, null, d) };
});
const poytaTeksti = luo('div', null, 'mc5r-poyta', tiedot);
const craft = luo('button', 'craft', null, tiedot); craft.textContent = 'Craft';
craft.addEventListener('click', tee);
const reppuNimi = luo('div', 'nimi', 'mc5r-teksti', oikea); nimirivit.push(reppuNimi);
const repunRuudut = reppuruudut(oikea);
const alanapit = luo('div', null, 'mc5r-alanapit', oikea);
const mute = luo('button', 'mute', null, alanapit);
mute.addEventListener('click', () => { const a = window.mc5aanet; if (a) { a.mykista(!a.mykistetty()); paivita(); } });
const leave = luo('button', 'leave', null, alanapit); leave.textContent = 'Leave game';
leave.addEventListener('click', () => { laheta({ laji: 'poistu' }); sulje(); });

// ---- uuni-ikkuna
const uuniIkkuna = ikkunaPohja('uuni', 'Furnace');
const uuniYla = luo('div', null, 'mc5r-uuni', uuniIkkuna), pysty = luo('div', null, 'mc5r-pysty', uuniYla);
const uuniRuutu = (osa, isa, luokka) => {
  const q = uusiRuutu('u-' + osa, luokka, isa); ruutuTieto.set(q.el, { uuni: osa });
  hover(q.el, () => { const s = uuniTila()[osa]; return s ? s.t : null; });
  return q;
};
const uSisaan = uuniRuutu('sisaan', pysty);
const liekki = luo('div', 'liekki', 'mc5r-mittari mc5r-liekki', pysty), liekkiTaytto = luo('div', null, null, liekki);
const uPoltto = uuniRuutu('polttoaine', pysty);
const nuoli = luo('div', 'nuoli', 'mc5r-mittari mc5r-nuoli', uuniYla), nuoliTaytto = luo('div', null, null, nuoli);
const uTulos = uuniRuutu('tulos', uuniYla, 'mc5r-tulos');
const uuniNimi = luo('div', 'nimi', 'mc5r-teksti', uuniIkkuna); nimirivit.push(uuniNimi);
const uunisarake = luo('div', null, 'mc5r-sarake', uuniIkkuna);
const uuninRuudut = reppuruudut(uunisarake);
const uuniTila = () => (uuniKohde != null && (oma().uunit || {})[String(uuniKohde)]) || {};
const uuniRuudut = () => {   // uunin ruudut huoneessa; null = uunia ei ole
  if (typeof uuniKohde === 'string') return (tila().asetetut || []).find(q => q.id === uuniKohde) || null;
  return mc5.kalusteet('uuni').find(q => q.id === uuniKohde) || null;
};
const uuniin = (paikka, osa) => {   // repun paikasta uuniin; osa puuttuu = sulatettava tai polttoaine tavaran mukaan
  const s = paikat()[paikka]; if (!s) return;
  const kohta = osa || (S.SULATUS[s.t] ? 'sisaan' : S.POLTTO[s.t] ? 'polttoaine' : null);
  if (!kohta || kohta === 'tulos') return viesti(SYYT.ei_voi);
  const siella = uuniTila()[kohta];
  const n = Math.min(s.n, S.PINO(s.t) - (siella && siella.t === s.t ? siella.n : 0));
  if (n <= 0 || (siella && siella.t !== s.t)) return viesti(SYYT.ei_voi);
  laheta({ laji: 'uuni', kohde: uuniKohde, [kohta]: { tavara: s.t, n } });
  return { tavara: s.t, n, kohta };
};
let siirretty = null;   // edellisen klikkauksen suora siirto uuniin
let liekkiLoppu = null, liekkiKesto = 0;   // mittarin täysi = pisin havaittu jäljellä oleva aika tälle palolle
const mittarit = () => {
  const u = uuniTila(), nyt = mc5.nyt();
  const jaljella = u.loppuu ? Math.max(0, u.loppuu - nyt) : 0;
  if (u.loppuu !== liekkiLoppu) { liekkiLoppu = u.loppuu; liekkiKesto = jaljella; }
  const l = liekkiKesto ? Math.min(1, jaljella / liekkiKesto) : 0, a = u.valmis ? Math.max(0, Math.min(1, 1 - (u.valmis - nyt) / SULATUS_MS)) : 0;
  aseta(liekki, 'data-osa', l.toFixed(3)); liekkiTaytto.style.height = (l * 100).toFixed(1) + '%';
  aseta(nuoli, 'data-osa', a.toFixed(3)); nuoliTaytto.style.width = (a * 100).toFixed(1) + '%';
};

// ---- ikkunoiden avaus ja sulku
const sulje = () => { if (avoin) mc5.emit('ikkuna', false); siirretty = null; avoin = null; valittuPaikka = null; osoitettu = null; uuniKohde = null; lopetaRaahaus(); nayta(reppu, false); nayta(uuniIkkuna, false); paivita(); };
const avaaReppu = () => { if (!mukana()) return; tehty('reppu'); sulje(); avoin = 'reppu'; nayta(reppu, true); mc5.emit('ikkuna', reppu); paivita(); };
const avaaUuni = kohde => {
  if (!mukana()) return;
  sulje(); avoin = 'uuni'; uuniKohde = kohde; liekkiLoppu = null; nayta(uuniIkkuna, true); mc5.emit('ikkuna', uuniIkkuna);
  laheta({ laji: 'uuni', kohde }); paivita(); animoi();
};
reppunappi.addEventListener('click', () => (avoin ? sulje() : avaaReppu()));
// HUD voi käynnistyä uudelleen (tai vasta tämän jälkeen): pikapalkki seuraa sen aluetta
siivoukset.push(mc5.on('hud', h => { (h ? h.alue() : juuri).appendChild(rivi); if (h && avoin) mc5.emit('ikkuna', avoinIkkuna()); }));

// ---- repun klikkaus ja raahaus (pointer-tapahtumat: hiiri ja kosketus samalla koodilla)
let raahaus = null;   // { el, tieto, id, haamu }
const lopetaRaahaus = () => { if (raahaus && raahaus.haamu) raahaus.haamu.remove(); raahaus = null; };
const ruutuKohdassa = ev => {
  let el = document.elementFromPoint ? document.elementFromPoint(ev.clientX, ev.clientY) : ev.target;   // kosketus: kohde jää aloitusruutuun
  while (el && !ruutuTieto.has(el)) el = el.parentNode;
  return el || null;
};
const tavaraRuudussa = tieto => { const s = tieto.uuni ? uuniTila()[tieto.uuni] : paikat()[tieto.paikka]; return s ? s.t : null; };
const napautus = tieto => {
  const juuri_siirretty = siirretty; siirretty = null;
  if (tieto.uuni) {
    // Minecraftin tapa (tavara, sitten kolo): tavara meni koloon jo ensimmäisellä klikkauksella, joten seuraava kolon klikkaus ei ota sitä pois;
    //   toisen kolon klikkaus siirtää sen sinne (tukki polttoaineeksi).
    if (juuri_siirretty) {
      const { tavara, n, kohta } = juuri_siirretty;
      if (tieto.uuni === kohta) return;
      if (tieto.uuni === 'polttoaine' ? S.POLTTO[tavara] : tieto.uuni === 'sisaan' ? S.SULATUS[tavara] : false) {
        laheta({ laji: 'uuni', kohde: uuniKohde, ota: kohta });
        laheta({ laji: 'uuni', kohde: uuniKohde, [tieto.uuni]: { tavara, n } });
        return;
      }
    }
    if (tavaraRuudussa(tieto)) laheta({ laji: 'uuni', kohde: uuniKohde, ota: tieto.uuni }); return;
  }
  if (avoin === 'uuni') { siirretty = uuniin(tieto.paikka); return; }
  if (valittuPaikka == null) { if (paikat()[tieto.paikka]) valittuPaikka = tieto.paikka; }
  else { if (valittuPaikka !== tieto.paikka) laheta({ laji: 'siirra', mista: valittuPaikka, mihin: tieto.paikka }); valittuPaikka = null; }
};
kuuntele('pointerdown', ev => {
  const el = ruutuTieto.has(ev.target) ? ev.target : null;
  if (!el || ev.button > 0 || !avoin) return;
  ev.preventDefault();
  raahaus = { el, tieto: ruutuTieto.get(el), id: ev.pointerId, haamu: null };
});
kuuntele('pointermove', ev => {
  if (!raahaus || ev.pointerId !== raahaus.id) return;
  const t = tavaraRuudussa(raahaus.tieto); if (!t) return;
  if (!raahaus.haamu) {
    if (ruutuKohdassa(ev) === raahaus.el) return;
    raahaus.haamu = luo('div', 'haamu', 'mc5r-haamu', juuri);
    const c = luo('canvas', null, null, raahaus.haamu); c.width = 16; c.height = 16;
    if (!piirra(c, t)) kirjoita(raahaus.haamu, nimeksi(t));
  }
  raahaus.haamu.style.left = ev.clientX + 'px'; raahaus.haamu.style.top = ev.clientY + 'px';
});
kuuntele('pointerup', ev => {
  if (!raahaus || ev.pointerId !== raahaus.id) return;
  const { el, tieto } = raahaus, loppu = ruutuKohdassa(ev);
  lopetaRaahaus();
  if (loppu === el) napautus(tieto);
  else if (loppu && tavaraRuudussa(tieto)) {
    const k = ruutuTieto.get(loppu);
    if (!tieto.uuni && !k.uuni) { laheta({ laji: 'siirra', mista: tieto.paikka, mihin: k.paikka }); valittuPaikka = null; }
    else if (!tieto.uuni) uuniin(tieto.paikka, k.uuni);
    else if (!k.uuni) laheta({ laji: 'uuni', kohde: uuniKohde, ota: tieto.uuni });
  }
  paivita();
});
kuuntele('pointercancel', () => lopetaRaahaus());

// ---- viestit, kädessä olevan nimi, syönti ja onki (pikapalkin yläpuolella)
const ylla = luo('div', 'ylla', 'mc5r-ylla', juuri);
let yllanKoti = juuri;
// Aloitusohje Minecraftin tapaan (minecraft.wiki "Tutorial hints"): yksi vihje kerrallaan, poistuu kun teko on tehty kerran; muistetaan selaimessa.
const VIHJEET = [   // [teko, hiiri ja näppäimistö, kosketus]
  ['louhi', 'Left click: hit \u00b7 Hold left click on a block: mine it', 'Tap: hit \u00b7 Press and hold a block: mine it'],
  ['reppu', 'Press E to open your inventory', 'Tap the inventory button by the hotbar'],
  ['kaytto', 'Right click: use or place', 'Tap: use or place'],
];
const KAYTTOTEOT = ['aseta', 'soihtu', 'uuni', 'nuku', 'syo', 'onki'];
const vihjeD = luo('div', 'aloitusohje', 'mc5r-vihje', ylla);
const vihjeAvain = () => 'mc1167-vihjeet-' + mc5.omaId();
const tehdyt = () => { try { return JSON.parse(localStorage.getItem(vihjeAvain())) || {}; } catch (x) { return {}; } };
let tehdytNyt = null, kuoltu = false;   // kuoltu = kuollut tämän latauksen aikana eikä uutta miekkaa vielä
const paivitaVihje = () => {
  if (!tehdytNyt) tehdytNyt = tehdyt();
  const v = VIHJEET.find(q => !tehdytNyt[q[0]]), sormi = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  if (oma().kuollut) kuoltu = true; else if (paikat().some(s => s && s.t.endsWith('_sword'))) kuoltu = false;
  kirjoita(vihjeD, kuoltu ? (sormi ? 'Tap' : 'Click') + ' a chest to get a new sword' : v ? (kolmeD() ? (sormi ? 'Drag: look \u00b7 ' : 'WASD: walk \u00b7 ') : '') + v[sormi ? 2 : 1] : '');
  nayta(vihjeD, (kuoltu || !!v) && !oma().kuollut);
};
const tehty = teko => {
  if (!mukana()) return;
  if (!tehdytNyt) tehdytNyt = tehdyt();
  if (tehdytNyt[teko]) return;
  tehdytNyt[teko] = 1;
  try { localStorage.setItem(vihjeAvain(), JSON.stringify(tehdytNyt)); } catch (x) {}
  paivitaVihje();
};
const viestiD = luo('div', 'viesti', 'mc5r-viesti', ylla);
const nimiD = luo('div', 'kadessa-nimi', 'mc5r-nimi', ylla);
const syoNappi = luo('button', 'syo', 'mc5r-syo', ylla);
const syoTeksti = luo('span', null, null, syoNappi), syoTaytto = luo('div', null, null, syoNappi);
const vedaNappi = luo('button', 'veda', null, ylla);
const sankyTeksti = luo('div', 'nukkuu', 'mc5r-nimi', ylla); sankyTeksti.textContent = 'Sleeping... walk to get up'; nayta(sankyTeksti, false);
nayta(viestiD, false); nayta(nimiD, false);
let viestiAjastin = null, nimiAjastin = null, nimiAvain = '';
const viesti = t => {
  if (suljettu) return;
  kirjoita(viestiD, t); nayta(viestiD, true); peru(viestiAjastin);
  viestiAjastin = myohemmin(() => { nayta(viestiD, false); kirjoita(viestiD, ''); }, VIESTI_MS);
};
syoNappi.addEventListener('click', () => laheta(oma().syonti ? { laji: 'syo', loppu: true } : { laji: 'syo' }));
vedaNappi.addEventListener('click', () => laheta({ laji: 'onki', veda: true }));
const edistyminen = () => {
  const s = oma().syonti, osa = s ? Math.max(0, Math.min(1, (mc5.nyt() - s.alku) / s.kesto)) : 0;
  aseta(syoNappi, 'data-osa', osa.toFixed(3)); syoTaytto.style.width = (osa * 100).toFixed(1) + '%';
};
let rafId = null;
const animoi = () => {   // mittarit vain silloin kun jotain etenee
  if (rafId !== null || suljettu) return;
  rafId = requestAnimationFrame(() => {
    rafId = null;
    if (oma().syonti) edistyminen();
    if (avoin === 'uuni') mittarit();
    if (oma().syonti || avoin === 'uuni') animoi();
  });
};

// ---- näkymän päivitys tilasta
const poytaVieressa = () => { const p = mc5.omaPelaaja(); return !!p && (tila().asetetut || []).some(a => a.tavara === 'crafting_table' && mc5.yltaa(p, a, 'kaytto')); };
const paivita = () => {
  if (suljettu) return;
  const o = oma(), m = !!o.liittynyt;
  if (avoin && (!m || o.kuollut)) { sulje(); return; }
  if (avoin === 'uuni') { const r = uuniRuudut(), p = mc5.omaPelaaja(); if (!r || (p && !mc5.yltaa(p, r, 'kaytto'))) { sulje(); return; } }
  nayta(rivi, m, 'flex'); nayta(ylla, m, 'flex');
  if (!m) return;
  paivitaVihje();
  const v = valittu();
  palkki.forEach((q, i) => { const s = paikat()[i]; q.aseta(s && s.t, s && s.n, s && s.kulunut); aseta(q.el, 'data-valittu', i === v ? '1' : ''); });
  const t = paikat()[v] ? paikat()[v].t : null, avain = v + ':' + (t || '');
  if (avain !== nimiAvain) {
    nimiAvain = avain; peru(nimiAjastin); kirjoita(nimiD, t ? nimeksi(t) : ''); nayta(nimiD, !!t);
    if (t) nimiAjastin = myohemmin(() => nayta(nimiD, false), NIMI_MS);
  }
  // ikkunan aikana vihje ja viestit ovat ikkunan sisällä otsikon yläpuolella: näytön yläreunassa ne menisivät hotellin osien päälle
  const koti = avoinIkkuna() || juuri;
  if (yllanKoti !== koti) { yllanKoti = koti; aseta(ylla, 'data-tiivis', '0'); koti.insertBefore(ylla, koti.otsake || null); }
  if (avoin) nayta(nimiD, false);   // ikkunassa nimi näkyy ruudukon otsikossa
  const kasi = kadessa(), ruoka = !!(kasi && S.RUUAT[kasi]);
  nayta(syoNappi, !avoin && (!!o.syonti || (ruoka && o.nalka < NALKA_TAYSI)));
  kirjoita(syoTeksti, o.syonti ? 'Eating... (stop)' : 'Eat');
  edistyminen(); if (o.syonti) animoi();
  nayta(sankyTeksti, !avoin && !!o.nukkuu);
  nayta(vedaNappi, !avoin && !!o.kalastus);
  kirjoita(vedaNappi, o.kalastus && o.kalastus.vaihe === 'nykays' ? 'Reel in!' : 'Reel in');
  if (!avoin) return;
  const ruudut = avoin === 'reppu' ? repunRuudut : uuninRuudut;
  if (valittuPaikka != null && !paikat()[valittuPaikka]) valittuPaikka = null;
  ruudut.forEach((q, i) => { const s = paikat()[i]; q.aseta(s && s.t, s && s.n, s && s.kulunut); aseta(q.el, 'data-valittu', i === valittuPaikka ? '1' : ''); });
  paivitaNimet();
  if (avoin === 'uuni') {
    const u = uuniTila();
    for (const [q, s] of [[uSisaan, u.sisaan], [uPoltto, u.polttoaine], [uTulos, u.tulos]]) q.aseta(s && s.t, s && s.n);
    mittarit(); return;
  }
  const voi = o.voi || [];
  for (const { r, q } of reseptit) {
    const k = voi.includes(r.id);
    q.aseta(r.ulos, r.n); q.el.title = nimeksi(r.ulos);
    aseta(q.el, 'data-voi', k ? '1' : '0'); aseta(q.el, 'data-valittu', resepti === r ? '1' : '');
    q.el.style.order = k ? '0' : '1';   // nyt tehtävissä olevat ensin
  }
  kirjoita(tOtsikko, resepti ? nimeksi(resepti.ulos) + (resepti.n > 1 ? ' x' + resepti.n : '') : 'Pick a recipe');
  const aineet = resepti ? Object.entries(resepti.aineet) : [];
  aineRivit.forEach((a, i) => {
    const [at, an] = aineet[i] || [null, 0];
    nayta(a.d, !!at, 'flex'); a.kuva.aseta(at, 0);
    kirjoita(a.nimi, at ? nimeksi(at) : ''); kirjoita(a.luku, at ? maara(at) + '/' + an : '');
    aseta(a.luku, 'class', at && maara(at) < an ? 'mc5r-puute' : '');
  });
  kirjoita(poytaTeksti, resepti && resepti.poyta && !poytaVieressa() ? 'Needs a crafting table' : '');
  nayta(craft, !!resepti);
  if (resepti) craft.style.opacity = voi.includes(resepti.id) ? '1' : '.5';
  const a = window.mc5aanet;
  nayta(mute, !!a); if (a) kirjoita(mute, a.mykistetty() ? 'Unmute' : 'Mute');
};

// ---- näppäimet (capture): kupla-client ohjaa näppäilyn chattiin, joten käytetyt näppäimet pysäytetään tässä. Vain liittyneenä.
const kirjoittaa = () => {
  const a = document.activeElement;
  return !!a && (['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) || !!a.isContentEditable);
};
// Clientin chat-kenttä (main-live ChatInputView.tsx, id darkui-chat-input).
const chatKentta = () => document.querySelector('.nitro-chat-input-control');
const onChat = a => !!(a && a.closest && a.closest('.nitro-chat-input-control'));
// KuplaFixin WASD-tila päällä: clientin oma valintaruutu (KuplaFixGameModeController.tsx), näkyy vain kun tila on käytössä.
const wasdRuutu = () => document.querySelector('.kuplafix-game-mode-toggle input');
const wasdPaalla = () => { const r = wasdRuutu(); return !!r && !!r.checked; };
const kolmeD = () => !!(window.mc3d && window.mc3d.nakyma);
// KuplaFix kuuntelee keydownia ikkunan kaappausvaiheessa ja on rekisteröitynyt ennen tätä skriptiä, joten se veisi E:n ja numerot
//   chattiin. Se rekisteröi kuuntelijansa uudestaan (eli tämän perään), kun tilan päällä-arvo vaihtuu: vaihdetaan se ja heti takaisin.
let vaihdossa = false;
const kuplaFixPeraan = () => {
  const r = wasdRuutu(); if (!r || vaihdossa) return;
  const oli = !!r.checked, aseta = armed => window.dispatchEvent(new CustomEvent('kuplafix.game-mode.toggle', { detail: { armed } }));
  // ruutu kertoo, että client on piirtänyt vaihdon; vasta sitten takaisin, muuten client yhdistää nämä kaksi eikä rekisteröi uudestaan
  const takaisin = () => { if (r.isConnected !== false && !!r.checked === oli) { myohemmin(takaisin, 0); return; } vaihdossa = false; aseta(oli); };
  vaihdossa = true; aseta(!oli); myohemmin(takaisin, 0);
};
// 3D:n omat näppäinkuuntelijat (WASD) rekisteröityvät avauksessa, joten KuplaFix siirretään silloinkin niiden perään.
siivoukset.push(mc5.on('3d', () => { if (kolmeD()) kuplaFixPeraan(); }));
// 2D:ssä chattiin voi alkaa kirjoittaa klikkaamatta kenttää: jos E avasi repun ja heti perään tulee muu kirjain, pelaaja kirjoitti
//   sanaa ("ei", "että"). Silloin reppu kiinni ja E ja kirjain chat-kenttään. Klikkaus tai muu näppäin unohtaa E:n.
let avausE = null;
const chattiin = teksti => {
  const i = chatKentta(); if (!i || i.disabled) return false;
  const arvo = i.value + teksti, proto = window.HTMLInputElement && window.HTMLInputElement.prototype;
  const aseta = proto && Object.getOwnPropertyDescriptor(proto, 'value');
  if (aseta) aseta.set.call(i, arvo); else i.value = arvo;   // Reactin kenttä huomaa vain prototyypin asettimen
  i.dispatchEvent(new Event('input', { bubbles: true }));
  i.focus(); if (i.setSelectionRange) i.setSelectionRange(arvo.length, arvo.length);
  return true;
};
kuuntele('pointerdown', () => { avausE = null; });
kuuntele('keydown', ev => {
  if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
  const syo = () => {
    ev.preventDefault(); ev.stopImmediatePropagation();
    // Kävely ei näe nieltyä näppäintä, jos se kuuntelee tämän jälkeen (3D avattiin, 1167-kavely.js käynnistyi uudestaan), joten se kerrotaan.
    const k = kolmeD() ? window.mc3d.nakyma.kavely : window.mc5kavely; if (k && k.muuNappain) k.muuNappain(ev);
  };
  const e1 = avausE;
  if (!ev.repeat && ev.key !== 'Shift' && ev.key !== 'CapsLock') avausE = null;
  if (ev.key === 'Escape') { if (avoin) { syo(); sulje(); } return; }
  if (!mukana()) return;
  const a = document.activeElement, peliTila = kolmeD() || wasdPaalla();
  // Lähetetty viesti vapauttaa kentän (Minecraftin tapa), jolloin E ja 1-9 ovat heti taas pelin; client tyhjentää kentän lähettäessään.
  //   Kenttä jää valituksi, jos siihen jäi tekstiä (kuiskauksen kohde, hylätty vastaus) tai lainaus on yhä valittuna (.nitro-chat-reply-card).
  if (ev.key === 'Enter' && onChat(a)) {
    const vapauta = () => { if (a.disabled) myohemmin(vapauta, 0); else if (!a.value && !document.querySelector('.nitro-chat-reply-card')) a.blur(); };   // disabled = vastaus on lähdössä
    myohemmin(vapauta, 0);
    return;
  }
  // WASD-tilassa KuplaFix pitää chat-kentänkin näppäimiä pelin näppäiminä, joten siellä E ja 1-9 ovat pelin.
  if (kirjoittaa() && !(wasdPaalla() && onChat(a))) return;
  if (e1 && avoin === 'reppu' && /^\p{L}$/u.test(ev.key) && ev.key !== 'e' && ev.key !== 'E' && chattiin(e1 + ev.key)) { syo(); sulje(); return; }
  if (ev.shiftKey) return;
  // Enter vie chat-kenttään (numerolla alkavaa viestiä varten); T vain 3D:ssä ja WASD-tilassa, muualla client vie kirjaimen kenttään itse.
  if (!avoin && !kirjoittaa() && ((peliTila && (ev.key === 't' || ev.key === 'T')) || (ev.key === 'Enter' && !(a && a.closest && a.closest('button, a'))))) {
    const i = chatKentta(); if (i) { syo(); i.focus(); }
    return;
  }
  // E avaa ja sulkee repun (Minecraft Java -oletus); Tab toimii niille, jotka oppivat sen. Pohjassa pitäminen ei vilkuta ikkunaa.
  if (ev.key === 'Tab' || ev.key === 'e' || ev.key === 'E') {
    syo(); if (ev.repeat) return;
    if (avoin) sulje(); else { avaaReppu(); if (ev.key !== 'Tab' && !peliTila) avausE = ev.key; }
    return;
  }
  if (/^[1-9]$/.test(ev.key)) { syo(); valitse(Number(ev.key) - 1); }
});
kuplaFixPeraan();

// ---- klikkaukset huoneessa
const toimii = k => k.liittynyt && !oma().kuollut;
const tarjoaja = (nimi, jarjestys, kohde) => siivoukset.push(mc5.klikki.lisaa({ nimi, jarjestys, kohde }));
// Onko osoitin kuution kuvan (kuusikulmio) päällä: laatikon kulmat eivät kuulu kuutioon.
const kuutiossa = (ev, id) => {
  if (ev.kohde3d) return ev.kohde3d.kaluste === id;
  const p = mc5.kanvasPiste(ev); if (!p) return false;
  const b = mc5.laatikko(id, 10); if (!b || !(b.width > 0)) return false;
  const dx = Math.abs(p.x - (b.x + b.width / 2)), dy = Math.abs(p.y - (b.y + b.height / 2));
  return dx <= b.width / 2 && dy <= b.height / 2 - dx * b.height / (2 * b.width);
};
// Etummainen käytettävä kohde osoittimen alla: { laji, x, y, z, ruudut, id }
const kohdeKohdassa = ev => {
  let paras = null, syvyys = -Infinity;
  const ehdokas = q => { const d = q.x + q.y + q.z; if (d > syvyys) { syvyys = d; paras = q; } };
  const piilossa = new Set(tila().piilotetut || []);
  for (const laji of ['malmi', 'kivi', 'puu', 'uuni']) for (const k of mc5.kalusteet(laji)) if (!piilossa.has(k.id) && kuutiossa(ev, k.id)) ehdokas({ laji, id: k.id, x: k.x, y: k.y, z: k.z, ruudut: k.ruudut, alue: k });
  const ruudussa = (q, korkeudet) => mc5.ruutuNaytolla(ev, korkeudet.map(h => ({ x: q.x, y: q.y, z: q.z + h })));
  for (const a of tila().asetetut || []) if (ruudussa(a, [0, 0.5, 1])) ehdokas({ laji: a.tavara === 'furnace' ? 'uuni' : 'poyta', id: a.id, x: a.x, y: a.y, z: a.z + 0.1, ruudut: [a], alue: a });
  for (const s of tila().soihdut || []) if (ruudussa(s, [0, 0.5])) ehdokas({ laji: 'soihtu', x: s.x, y: s.y, z: s.z + 0.1, ruudut: [s], alue: s });
  return paras;
};

// Arkku, sänky tai elävä eläin päällimmäisenä: klikkaus on sen, ei takana olevan palikan (elävä koe 22.12. 14:28: kivi vei arkun klikkauksen).
const edessa = ev => {
  const id = mc5.paallimmainen(ev); if (id === null || (tila().piilotetutElaimet || []).includes(id)) return false;
  return ['arkku', 'sanky', 'elain'].some(l => mc5.kalusteet(l).some(q => q.id === id));
};

// Onko klikattu kohta palikan yläpinta, jolla voi seistä (palikka on ruudun ylin).
const lattiaKlikkaus = (ev, q) => {
  const hm = e.getFurnitureStackingHeightMap(huone); if (!hm || q.alue.tavara) return false;
  const h = Number(hm.getTileHeight(q.x, q.y)) || 0;
  return Math.floor(h + 0.01) === Math.floor(q.alue.z) + 1 && !!mc5.ruutuNaytolla(ev, [{ x: q.x, y: q.y, z: h }]);
};

// louhinta: painallus pohjassa; irrotus, osoittimen siirto pois, raahaus, nipistys tai ikkunan jättö lopettaa
let louhinta = null;   // { kaluste, id }
const aloitaLouhinta = id => { louhinta = { kaluste: id }; laheta({ laji: 'louhi', kaluste: id, alku: true }); };
const lopetaLouhinta = () => { if (!louhinta) return; louhinta = null; laheta({ laji: 'louhi', loppu: true }); };
// 3D: tähtäin tai sormi siirtyi (mc5 'kohde3d' = suora kohde); sama ehto kuin hiiren siirrolla.
siivoukset.push(mc5.on('kohde3d', q => { if (!louhinta) return; const k = q && kohdeKohdassa({ kohde3d: q }); if (!k || k.id !== louhinta.kaluste) lopetaLouhinta(); }));
kuuntele('pointermove', ev => {
  if (!louhinta) return;
  if (ev.target && ev.target.closest && ev.target.closest('[data-mc3d=kerros]')) return;   // 3D-kanvaksen liike tulee 'kohde3d'-tapahtumana
  const k = !e._activeRoomWasDragged && ev.target === mc5.kanvas() ? kohdeKohdassa(ev) : null;
  if (!k || k.id !== louhinta.kaluste) lopetaLouhinta();
});
kuuntele('pointerdown', ev => { if (ev.isPrimary === false) lopetaLouhinta(); });
kuuntele('pointerup', () => lopetaLouhinta());
kuuntele('touchstart', ev => { if (ev.touches && ev.touches.length >= 2) lopetaLouhinta(); });
kuuntele('blur', () => lopetaLouhinta());
kuuntele('contextmenu', ev => { if (louhinta) ev.preventDefault(); });

tarjoaja('mc5r-kohde', 20, (ev, k) => {
  if (!toimii(k) || edessa(ev)) return null;
  const q = kohdeKohdassa(ev); if (!q) return null;
  // Kaukaa: soihtu (sen ruudussa kävellään) ja maana toimivan palikan yläpinta ovat tavallinen kävelyklikkaus; muut "Too far away".
  if (!mc5.yltaa(k.p, q.alue, 'kaytto')) return q.laji === 'soihtu' || lattiaKlikkaus(ev, q) ? null : mc5.liianKaukana(q.alue, 'kaytto');
  if (q.laji === 'soihtu') return { niele: true, tapa: 'isku', teko: () => laheta({ laji: 'soihtu', x: q.x, y: q.y, pois: true }) };
  if (q.laji === 'uuni' || q.laji === 'poyta') {
    const avaa = q.laji === 'uuni' ? () => avaaUuni(q.id) : avaaReppu;
    const asetettu = () => (tila().asetetut || []).some(a => a.id === q.id);
    if (!asetettu()) return { niele: true, teko: avaa };   // huoneen oma uuni: sitä ei voi poimia
    // Maahan asetettu: painallus pohjassa louhii sen takaisin; irrotus ennen valmista = avaus (ei aikarajaa).
    return { niele: true, alas: () => aloitaLouhinta(q.id), ylos: lopetaLouhinta, peru: lopetaLouhinta, teko: () => { if (asetettu()) avaa(); } };
  }
  return { niele: true, tapa: 'isku', alas: () => aloitaLouhinta(q.id), ylos: lopetaLouhinta, peru: lopetaLouhinta };
});
// soihdun isku ja työpöydän tai uunin asetus viereiseen vapaaseen ruutuun
tarjoaja('mc5r-aseta', 30, (ev, k) => {
  const t = kadessa(); if (!toimii(k) || !TYOKALUTAVARAT.includes(t) || edessa(ev)) return null;
  const naapurit = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (dx || dy) naapurit.push({ x: k.p.x + dx, y: k.p.y + dy });
  const q = mc5.ruutuNaytolla(ev, naapurit); if (!q) return null;
  const tassa = r => r.x === q.x && r.y === q.y;
  if ((tila().soihdut || []).some(tassa) || (tila().asetetut || []).some(tassa) || mc5.kalusteet(f => f.ruudut.some(tassa) && VARAAVAT.some(l => mc5.luokat[l] ? mc5.luokat[l].includes(f.luokka) : false)).length) return null;
  return { niele: true, tapa: 'kaytto', teko: () => laheta(t === 'torch' ? { laji: 'soihtu', x: q.x, y: q.y } : { laji: 'aseta', tavara: t, x: q.x, y: q.y }) };
});
// onki: klikkaus veteen heittää, uusi klikkaus veteen vetää
tarjoaja('mc5r-onki', 31, (ev, k) => {
  if (!toimii(k) || kadessa() !== 'fishing_rod' || edessa(ev)) return null;
  const kk = mc5.karttaValmis(), vesi = (kk && kk.paikat.vesi) || [];
  const q = mc5.ruutuNaytolla(ev, vesi.map(v => ({ x: v.x, y: v.y, z: v.z + 1 }))); if (!q) return null;
  return { niele: true, tapa: 'kaytto', teko: () => laheta(oma().kalastus ? { laji: 'onki', veda: true } : { laji: 'onki', heita: { x: q.x, y: q.y } }) };
});
// sänky: klikkaus viereltä tai lyöntimatkan päästä; hahmon ei tarvitse päästä sängyn ruutuun
const sankyTeko = (ev, k) => {
  if (!toimii(k)) return null;
  // 3D: sängyn kuvan läpi osuva säde osuu sen alla olevan palikan yläpintaan: koko sängyn ala kelpaa
  const r = ev.kohde3d && ev.kohde3d.tahko && ev.kohde3d.tahko[2] > 0 ? ev.kohde3d.ruutu : null;
  const s = mc5.klikatut(ev, 'sanky')[0] || (r && mc5.kalusteet('sanky').find(q => Math.abs(q.z - r.z) < 1 && q.ruudut.some(t => t.x === r.x && t.y === r.y)));
  if (!s) return null;
  if (!mc5.yltaa(k.p, s, 'sanky')) return mc5.liianKaukana(s, 'sanky');
  return { niele: true, teko: () => laheta({ laji: 'nuku', sanky: s.id }) };
};
// Hiirellä sänkyyn mennään oikealla (2D ja 3D), sormella napauttamalla. Vasen klikkaus sänkyyn on tavallinen klikkaus.
tarjoaja('mc5r-sanky', 35, (ev, k) => (ev.nappi === 0 ? null : sankyTeko(ev, k)));
// miekka-arkku (liittyminen; myös liittymättömälle)
tarjoaja('arkku', 100, (ev, k) => {
  for (const a of mc5.klikatut(ev, 'arkku')) {
    if (mc5.paikat.miekkaArkut && !mc5.paikat.miekkaArkut.includes(a.id)) continue;
    return mc5.yltaa(k.p, a, 'kaytto') ? { niele: true, teko: () => laheta({ laji: 'arkku', kaluste: a.id }) } : mc5.liianKaukana(a, 'kaytto');   // pelin oma kalustekortti ei aukea
  }
  return null;
});

// Hiiren oikea nappi ruoka kädessä syö (2D ja 3D, sama ehto ja viesti kuin Eat-napilla); sormella syödään napista.
tarjoaja('mc5r-syo', 200, (ev, k) => {
  if (ev.nappi !== 2 || !toimii(k)) return null;
  const o = oma(), t = kadessa();
  if (!o.syonti && !(t && S.RUUAT[t] && o.nalka < NALKA_TAYSI)) return null;
  return { niele: true, tapa: 'kaytto', teko: () => laheta(oma().syonti ? { laji: 'syo', loppu: true } : { laji: 'syo' }) };
});

// ---- tapahtumat ytimeltä
siivoukset.push(
  mc5.on('tila', () => { pyydetty = null; louhinta = null; paivita(); }),
  mc5.on('oma', m => { if (m && m.valittu === pyydetty) pyydetty = null; paivita(); }),
  mc5.on('muutos', paivita),
  mc5.on('kehys', paivita),
  mc5.on('virhe', m => {
    const omani = omatNrot.delete(m.nro);
    if (omani) { pyydetty = null; }
    const t = SYYT[m.syy] || (omani ? "That didn't work" : null);
    if (t) viesti(t);
    paivita();
  }),
  mc5.on('teko', t => { if (KAYTTOTEOT.includes(t.laji) && !t.pois) tehty('kaytto'); }),
  mc5.on('tapahtuma', q => { if (q && q.e === 'louhittu' && q.id === mc5.omaId()) tehty('louhi'); }),
  mc5.on('3d', paivita),
  mc5.on('omaTapahtuma', q => {
    if (q && q.e === 'tyokalu_puuttuu') viesti('You need ' + (/^[aeiou]/.test(q.tyokalu) ? 'an ' : 'a ') + q.tyokalu.replace(/_/g, ' ') + ' to get ' + q.nimi.replace(/_/g, ' '));
  }),
  mc5.on('omaTapahtuma', q => { if (q && q.e === 'taynna') viesti(SYYT.reppu_taynna); if (q && q.e === 'ei_lepoa') viesti(SYYT.hirvioita); }),
  // kuolema sulkee ikkunat (myös kun nousee heti eikä jää maahan)
  mc5.on('tapahtuma', q => { if (q && q.e === 'kuoli' && q.id === mc5.omaId() && avoin) sulje(); }),
  // lohko, joka ei katoa (puu, mukulakivi): painallus pohjassa jatkaa seuraavaan, kuten Minecraftissa
  mc5.on('tapahtuma', q => {
    if (!louhinta || !q || q.e !== 'louhittu' || q.id !== mc5.omaId() || q.kaluste !== louhinta.kaluste) return;
    if (q.piiloon) louhinta = null; else aloitaLouhinta(q.kaluste);
  }),
);
paivita();

const pois = () => {
  if (suljettu) return;
  lopetaLouhinta(); lopetaRaahaus();
  suljettu = true;
  for (const a of ajastimet) clearTimeout(a);
  ajastimet.clear();
  if (rafId !== null) cancelAnimationFrame(rafId);
  if (avoin) mc5.emit('ikkuna', false);   // HUDin sydänrivi pois ikkunasta ennen kuin ikkuna poistuu
  for (const f of siivoukset.splice(0).reverse()) { try { f(); } catch (x) {} }
  rivi.removeEventListener('wheel', rulla, { passive: false });
  rivi.remove(); juuri.remove();
  ruutuTieto.clear(); omatNrot.clear();
};
if (mc5.siivous) mc5.siivous(pois);
return pois;
};
// ---- osarekisteri: ydin käynnistää osan uudelleen aina, kun uusi ydin syntyy (moottori päivittää vain muuttuneen tiedoston)
const osat = window.mc5Osat = window.mc5Osat || {};
let pura = null;
const pysayta = () => { const f = pura; pura = null; if (f) f(); };
const kaynnista = () => { pysayta(); pura = alusta(); };
osat.reppu = kaynnista;
if (window.mc5) kaynnista();
return () => { if (osat.reppu === kaynnista) delete osat.reppu; pysayta(); if (window.mc5Osat === osat && !Object.keys(osat).length) delete window.mc5Osat; };
