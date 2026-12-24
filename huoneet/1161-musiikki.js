// Huone 1161 (Robon Catwalk): yleisön oma musiikkinappi näytöksen ajaksi (kp 22.12. 15:11: "opt-in. joku nappi mist tajuu heti
// et siit tulee musat. ja sama nappi laittaa pois. selkeet ikonit.").
// Kappale: BSlick - Runway (Dress To Impress OST), virallinen YouTube-video. Se on kaupallinen julkaisu, joten ääntä ei kopioida
// repoon eikä palvelimelle. YouTubea ei ladata ennen painallusta, eikä valintaa muisteta: uudella käynnillä musiikki on pois.
// Vain tässä clientissä, ei paketteja hotellin palvelimelle.
// Toimii moottorissa (new Function('kupla', koodi)(api)): palauttaa siivousfunktion. Konsolissa: musiikki1161.pois()

const HUONE = 1161;
const VIDEO = 'aA9OF8aSf9I';   // "Runway", kanava "BSlick - Topic"
const SOITIN = 200;            // YouTuben soittimen vähimmäiskoko 200x200 px: developers.google.com/youtube/iframe_api_reference
// ulkoasu: pelkkä kuvake arvioikkunan tyyliin (kp 22.12. 16:06 "toi nappi on liian esillä/iso"); kosketusnäytöllä sama 32 px kuin arvioikkunan napeissa
const NAPPI = window.matchMedia('(pointer: coarse)').matches ? 32 : 26;
const VALI = 8;                // ulkoasu: rako reunoihin ja muihin osiin, px (sama kuin 1161-arvio.js)

if (window.musiikki1161) window.musiikki1161.pois();   // uudelleenlataus korvaa vanhan
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) { console.warn('musiikki1161: toimii vain huoneessa ' + HUONE + ' (nyt ' + huone + ')'); return () => {}; }

let paalla = true, soi = false, raf = 0;
let korkein = 0, ankkuri = 0, ruutu = '';   // napin paikka: korkein nähty arvioikkunan yläreuna, ettei nappi hypi asun vaihtuessa
let soittimenPaikka = null;

const tyyli = document.createElement('style');
tyyli.textContent = `
#musiikki1161 button,#musiikki1161 .m-soitin{position:fixed;box-sizing:border-box;pointer-events:auto;box-shadow:0 2px 8px rgba(0,0,0,.4)}
#musiikki1161 button{z-index:31;display:flex;align-items:center;justify-content:center;width:${NAPPI}px;height:${NAPPI}px;margin:0;padding:0;border:1px solid #35594d;border-radius:5px;
  background:#1e303c;color:#a5f0c6;cursor:pointer;user-select:none;touch-action:manipulation}
#musiikki1161 button:hover{background:#2b4452}
#musiikki1161 button[aria-pressed="true"]{border-color:#ffcb78;color:#ffcb78}
#musiikki1161 svg{width:16px;height:16px;flex:none;fill:currentColor}
#musiikki1161 [aria-pressed="false"] .m-palkit,#musiikki1161 [aria-pressed="true"] .m-nuotti{display:none}
#musiikki1161 .m-palkit rect{transform-box:fill-box;transform-origin:50% 100%;animation:m1161 .9s ease-in-out infinite alternate}
#musiikki1161 .m-palkit rect:nth-child(2){animation-duration:.6s;animation-delay:-.4s}
#musiikki1161 .m-palkit rect:nth-child(3){animation-duration:.75s;animation-delay:-.2s}
#musiikki1161 .m-palkit rect:nth-child(4){animation-duration:.5s;animation-delay:-.1s}
@keyframes m1161{from{transform:scaleY(.25)}to{transform:scaleY(1)}}
@media (prefers-reduced-motion:reduce){#musiikki1161 .m-palkit rect{animation:none}}
#musiikki1161 .m-soitin{z-index:31;width:${SOITIN}px;background:#1e303c;color:#a5f0c6;outline:1px solid #35594d;text-align:center}
#musiikki1161 iframe{display:block;width:${SOITIN}px;height:${SOITIN}px;border:0;background:#000}
#musiikki1161 a{display:block;font:12px/18px Ubuntu,system-ui,sans-serif;color:#a5f0c6;text-decoration:underline}
`;
document.head.appendChild(tyyli);

const juuri = document.createElement('div');
juuri.id = 'musiikki1161';
// Pois: nuotti ja toistokolmio. Päällä: äänipalkit.
juuri.innerHTML = `<button type="button" aria-pressed="false">
<svg class="m-nuotti" viewBox="0 0 28 28" aria-hidden="true"><path d="M9 3 21 1v5L11.500 7.600V20.500C11.500 23 9.300 25 6.500 25S2 23.400 2 21.200 4.200 17 7 17q1.100 0 2 .300Z"/><path d="M16 14v13l11-6.500Z"/></svg>
<svg class="m-palkit" viewBox="0 0 28 28" aria-hidden="true"><rect x="2" y="8" width="4" height="18" rx="1.500"/><rect x="9" y="3" width="4" height="23" rx="1.500"/><rect x="16" y="11" width="4" height="15" rx="1.500"/><rect x="23" y="6" width="4" height="20" rx="1.500"/></svg></button>`;
const nappi = juuri.querySelector('button');
let soitin = null;

const merkitse = () => {
  nappi.setAttribute('aria-pressed', String(soi));
  nappi.title = soi ? 'Lopeta näytöksen musiikki' : 'Soita näytöksen musiikki (BSlick: Runway, YouTube)';
  nappi.setAttribute('aria-label', soi ? 'Musiikki pois' : 'Musiikki');
};

const luoSoitin = () => {
  soitin = document.createElement('div');
  soitin.className = 'm-soitin';
  const kehys = document.createElement('iframe');
  kehys.title = 'BSlick: Runway (YouTube)';
  kehys.allow = 'autoplay; encrypted-media';
  kehys.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');   // ilman viittaajaa YouTuben upotus antaa virheen 153
  kehys.src = 'https://www.youtube-nocookie.com/embed/' + VIDEO + '?autoplay=1&loop=1&playlist=' + VIDEO + '&playsinline=1';
  const linkki = document.createElement('a');
  linkki.href = 'https://www.youtube.com/watch?v=' + VIDEO;
  linkki.target = '_blank'; linkki.rel = 'noopener';
  linkki.textContent = 'Avaa YouTubessa';
  soitin.append(kehys, linkki);
  juuri.appendChild(soitin);
};

nappi.addEventListener('click', () => {
  soi = !soi;
  merkitse();
  if (soi) luoSoitin(); else { soitin.remove(); soitin = soittimenPaikka = null; }   // iframen poisto lopettaa äänen heti
  viime = ''; aseta();
});
// Klikkaus ei mene huoneeseen eikä vie fokusta chat-kentästä.
for (const laji of ['pointerdown', 'mousedown', 'click', 'touchstart', 'wheel']) juuri.addEventListener(laji, ev => ev.stopPropagation(), { passive: true });
juuri.addEventListener('mousedown', ev => { if (ev.target.closest('button')) ev.preventDefault(); });

// ---- Paikka. Esteet kuten 1161-arvio.js:n sijoita(): alapalkki, chat-kenttä, huonekortti, kukkaro, pystypalkki.
// Esteiden elementit elävinä kokoelmina: selain pitää ne ajan tasalla, joten dokumentista ei haeta mitään joka ruudulla.
const luokka = c => document.getElementsByClassName(c);
const RAIL = luokka('hud-rail'), PALKKI = luokka('nitro-toolbar'), CHATTI = luokka('nitro-chat-input-container'), KORTTI = luokka('hud-room-card'),
  MUUT = ['hud-rail__reveal', 'hud-room-card__hide', 'hud-room-card__reveal', 'hud-purse'].map(luokka);
const chat = () => { const el = document.getElementById('toolbar-chat-input-container'); return el ? [el] : []; };
const rektit = elementit => [...new Set(elementit)].map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
const OSIOT = ['lista', 'oma', 'ohje']; let arvioMuisti = null, osiot = [], viime = '';
const neliö = (x, y, w, h) => ({ left: x, top: y, right: x + w, bottom: y + h });
const paallekkain = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

// Ensimmäinen ehdokas [x, y], joka on kokonaan ruudulla eikä osu yhteenkään esteeseen; muuten se, joka peittää vähiten.
const valitse = (ehdokkaat, w, h, esteet) => {
  let paras = null;
  for (const [x0, y0] of ehdokkaat) {
    const x = Math.max(0, Math.min(x0, window.innerWidth - w)), y = Math.max(0, Math.min(y0, window.innerHeight - h));
    const laatikko = neliö(x, y, w, h), peitto = esteet.reduce((s, r) => s + paallekkain(laatikko, r), 0);
    if (!paras || peitto < paras.peitto) paras = { ...laatikko, peitto };
    if (!peitto) break;
  }
  return paras;
};
// Vapaat paikat, jos mikään luonteva ei käy: esteiden reunoihin kiinnitetyt kohdat, vasemmalta alhaalta alkaen.
const reunat = (esteet, w, h) => {
  const xs = [VALI, window.innerWidth - w - VALI, ...esteet.map(r => r.right + VALI), ...esteet.map(r => r.left - w - VALI)];
  const ys = [VALI, window.innerHeight - h - VALI, ...esteet.map(r => r.top - h - VALI), ...esteet.map(r => r.bottom + VALI)];
  const kaikki = [];
  for (const x of xs) for (const y of ys) if (x >= VALI && y >= VALI && x + w <= window.innerWidth - VALI && y + h <= window.innerHeight - VALI) kaikki.push([x, y]);
  const H = window.innerHeight;
  return kaikki.sort((a, b) => Math.hypot(a[0], H - a[1] - h) - Math.hypot(b[0], H - b[1] - h));
};
const tyylita = (el, paikka) => { const l = paikka.left + 'px', t = paikka.top + 'px'; if (el.style.left !== l) el.style.left = l; if (el.style.top !== t) el.style.top = t; };

const aseta = () => {
  if (!paalla) return;
  const W = window.innerWidth, H = window.innerHeight;
  if (W + 'x' + H !== ruutu) { ruutu = W + 'x' + H; korkein = ankkuri = 0; soittimenPaikka = null; }
  const esteet = rektit([...RAIL, ...PALKKI, ...chat(), ...CHATTI, ...KORTTI, ...MUUT.flatMap(k => [...k])]);
  const arvio = document.getElementById('arvio1161');
  const a = arvio && rektit([arvio])[0];
  if (arvio !== arvioMuisti) { arvioMuisti = arvio; osiot = arvio ? OSIOT.map(n => arvio.querySelector('[data-o="' + n + '"]')).filter(Boolean) : []; }
  const auki = osiot.some(o => !o.hidden), pieni = !!a && arvio.classList.contains('a-pieni');
  // Paikat lasketaan uudelleen vain, kun ruutu, esteet, arvioikkuna tai soitin muuttuvat.
  const nyt = [W, H, auki, pieni, soitin ? soitin.offsetHeight : -1].concat(...esteet.concat(a ? [a] : []).map(r => [r.left, r.top, r.right, r.bottom])).join();
  if (nyt === viime) return;
  viime = nyt;

  // Sama vasen reuna ja alareuna kuin arvioikkunalla (myös silloin kun sitä ei ole).
  let vasen = VALI, ala = VALI;
  const rail = [...RAIL];
  for (const r of rektit(rail.filter(el => el.classList.contains('is-rail')))) vasen = Math.max(vasen, r.right + VALI);
  for (const r of rektit([...rail.filter(el => !el.classList.contains('is-rail')), ...PALKKI, ...chat(), ...CHATTI, ...KORTTI]))
    if (r.left < vasen + 288 && r.right > vasen && (r.top + r.bottom) / 2 > H / 2) ala = Math.max(ala, H - r.top + VALI);   // 288 = arvioikkunan leveys (1161-arvio.js LEVEYS 360 * KOKO 0.8)

  if (a) {
    vasen = a.left;
    const korkeus = H - a.top + VALI;
    if (pieni) { korkein = 0; ankkuri = korkeus; }
    else if (auki) ankkuri = Math.max(korkein, korkeus);   // avattu top-lista, oma asu tai ohje nostaa nappia vain avaamisen ajan
    else ankkuri = korkein = Math.max(korkein, korkeus);   // kommenttikenttä tulee ja menee joka asulla: nappi pysyy ylimmässä kohdassa
  }
  const pohja = ankkuri || ala;   // ohitettu asu piilottaa ikkunan hetkeksi: nappi pysyy paikallaan
  const kaikki = a ? [...esteet, a] : esteet;

  const napinPaikat = [[vasen, H - pohja - NAPPI]];
  if (a) napinPaikat.push([a.right + VALI, a.top], [a.right + VALI, a.bottom - NAPPI]);
  const paikka = valitse([...napinPaikat, ...reunat(kaikki, NAPPI, NAPPI)], NAPPI, NAPPI, kaikki);
  tyylita(nappi, paikka);

  if (!soitin) return;
  const sw = SOITIN, sh = soitin.offsetHeight || SOITIN + 18;
  const muut = [...kaikki, paikka];
  // Soitin ei siirry turhaan: vanha paikka kelpaa niin kauan kuin se ei peitä mitään.
  if (!soittimenPaikka || soittimenPaikka.right > W || soittimenPaikka.bottom > H || muut.some(r => paallekkain(soittimenPaikka, r))) {
    const ehdokkaat = [[paikka.left, paikka.top - sh - VALI], [paikka.right + VALI, paikka.bottom - sh]];
    if (a) ehdokkaat.push([a.right + VALI, a.bottom - sh]);
    soittimenPaikka = valitse([...ehdokkaat, ...reunat(muut, sw, sh)], sw, sh, muut);
  }
  tyylita(soitin, soittimenPaikka);
};
const silmukka = () => { if (!paalla) return; raf = requestAnimationFrame(silmukka); aseta(); };

function pois() {
  if (!paalla) return;
  paalla = false; soi = false;
  cancelAnimationFrame(raf);
  juuri.remove(); tyyli.remove();
  if (window.musiikki1161 && window.musiikki1161.pois === pois) delete window.musiikki1161;
}
window.musiikki1161 = { pois };

merkitse();
document.body.appendChild(juuri);
silmukka();
return pois;
