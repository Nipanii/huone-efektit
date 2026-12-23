// Huone 1167, peli v5: HUD (sydämet, nälkäpalkki, pikapalkin paikka, välähdys, kuolemanäkymä, tulostaulu, Play-nappi) ja taistelun
//   klikkaukset (lyönti, jousi, kaverin herätys, eläimet). Omistaja: työ 5. Säännöt päättää simulaatio (1167-sim-pelaaja.js).
// Vaatii window.mc5 (1167-ydin.js); window.mc5piirto (työ 4) antaa kuvakkeet ja mobiPisteessa-osuman, ilman sitä piirretään tynkäkuvake.
// Pikapalkille (työ 6): window.mc5hud.alue() -> elementti, johon reppu lisää paikat (leveys:korkeus 9:1, pointer-events asetettava itse).
// Ei chattia, ei komentoja, ei kävelyä eikä kalustepaketteja pelaajan nimissä.

const HUONE = 1167;
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};

const RUOAT = ['cooked_porkchop', 'cooked_mutton', 'cooked_chicken', 'cooked_cod', 'cooked_salmon', 'cooked_beef'];   // suunnitelma kohta 0
const VALAHDYS_MS = 250;      // ulkonäköarvo (v4 1167.js valahda)
const PUNA = 0xff5050;        // ulkonäköarvo (v4 valahdys)
const LEVEYS = 'min(364px, calc(100vw - 8px))';   // ulkonäköarvo: Minecraftin hotbar 182 px x 2

const alusta = () => {
const mc5 = window.mc5;
let suljettu = false;
const siivoukset = [], ajastimet = new Set();
const myohemmin = (fn, ms) => { const a = setTimeout(() => { ajastimet.delete(a); if (!suljettu) fn(); }, ms); ajastimet.add(a); };
const kuuntele = (nimi, fn) => { addEventListener(nimi, fn, true); siivoukset.push(() => removeEventListener(nimi, fn, true)); };

// ---- DOM
const luo = (tag, nimi, tyyli, isa) => {
  const d = document.createElement(tag); if (nimi) d.setAttribute('data-mc5', nimi); if (tyyli) d.style.cssText = tyyli; if (isa) isa.appendChild(d); return d;
};
const nayta = (d, v, tapa) => { d.style.display = v ? (tapa || 'block') : 'none'; };
const juuri = luo('div', 'hud', 'pointer-events:none', mc5.ui());
// z-index: osuma ja kuolema näkyvät myös reppu- ja uuni-ikkunan päällä (robon pelitesti 22.12.).
const valahdys = luo('div', 'valahdys', 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:3;pointer-events:none;background:rgba(255,40,40,.28)', juuri);
const kuolema = luo('div', 'kuolema', 'position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:2;pointer-events:none;background:rgba(110,0,0,.45);color:#fff;text-align:center;font-family:monospace;text-shadow:2px 2px 0 #000', juuri);
const otsikko = luo('div', null, 'margin-top:30vh;font-size:40px;font-weight:bold', kuolema); otsikko.textContent = 'YOU DIED';
const alaOtsikko = luo('div', null, 'margin:12px auto 0;padding:0 16px;max-width:360px;font-size:15px', kuolema);
const menetys = luo('div', 'menetys', 'margin:8px auto 0;padding:0 16px;max-width:360px;font-size:15px', kuolema);
// Minecraftin kuolinruutu: kuollut pysyy kuolleena, kunnes painaa Respawn (teko 'nouse'). Nappi näkyy, kun palvelin sallii nousun (oma.nousu).
const respawn = luo('button', 'respawn', 'margin-top:18px;padding:8px 22px;pointer-events:auto;cursor:pointer;font:bold 15px monospace;color:#fff;background:#6f6f6f;border:2px solid #000', kuolema); respawn.textContent = 'Respawn';
const taulu = luo('div', 'taulu', 'position:fixed;left:50%;top:26%;transform:translateX(-50%);pointer-events:none;white-space:pre;text-align:center;width:max-content;box-sizing:border-box;max-width:calc(100vw - 16px);overflow:hidden;padding:10px 20px;background:rgba(0,0,0,.75);color:#fff;font:bold 14px monospace;border-radius:8px', juuri);
const ala = luo('div', 'ala', 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);width:' + LEVEYS + ';pointer-events:none', juuri);   // bottom 64 px = v4 tavararivi
// Play-nappi liittymättömälle (teko 'liity', kp 23.12.2026): peliin siitä ruudusta, jossa pelaaja seisoo. Ulkonäkö kuten Respawn.
//   Peilisivulla (huonechat) ei näy: tässä tiedostossa ei ole // @peili -merkintää.
const pelaa = luo('button', 'pelaa', 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);padding:8px 22px;pointer-events:auto;cursor:pointer;touch-action:manipulation;font:bold 15px monospace;color:#fff;background:#6f6f6f;border:2px solid #000', juuri);
// Kameralukon nappi (tila 1167-kamera.js:stä, window.mc5kamera); näkyy kaikille, myös peliin liittymättömille.
const kameraNappi = luo('button', 'kamera', 'position:fixed;box-sizing:border-box;padding:4px;pointer-events:auto;cursor:pointer;touch-action:manipulation;border:2px solid #000;border-radius:6px;display:none', juuri);   // ulkonäköarvot
const KUVA = '<svg viewBox="0 0 24 24" width="100%" height="100%" aria-hidden="true" style="display:block;pointer-events:none" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/>';   // ulkonäköarvot
kameraNappi.addEventListener('click', () => { const k = window.mc5kamera; if (k) k.vaihda(); if (kameraNappi.blur) kameraNappi.blur(); });
// 3D-näkymän nappi (1167-3d.js, window.mc3d) kameranapin vieressä samassa tyylissä ja koossa; näkyy kaikille.
const kolmeDNappi = luo('button', null, 'position:fixed;box-sizing:border-box;padding:0;pointer-events:auto;cursor:pointer;touch-action:manipulation;border:2px solid #000;border-radius:6px;display:none;color:#fff;font:bold 15px monospace', juuri);
kolmeDNappi.setAttribute('data-mc3d', 'nappi'); kolmeDNappi.title = '3D view'; kolmeDNappi.setAttribute('aria-label', '3D view');
kolmeDNappi.addEventListener('click', ev => { ev.stopPropagation(); if (kolmeDNappi.blur) kolmeDNappi.blur(); const k = window.mc3d; if (k) { if (k.nakyma) k.sulje(); else k.avaa(); } });
// Silmätilan nappi 3D-napin vieressä; näkyy vain, kun 3D on päällä.
const silmaNappi = luo('button', null, 'position:fixed;box-sizing:border-box;padding:0;pointer-events:auto;cursor:pointer;touch-action:manipulation;border:2px solid #000;border-radius:6px;display:none;color:#fff;background:#5a5a5a;font:bold 11px monospace', juuri);
silmaNappi.setAttribute('data-mc3d', 'silmat'); silmaNappi.title = 'Camera: through your eyes or behind you';
silmaNappi.addEventListener('click', ev => { ev.stopPropagation(); if (silmaNappi.blur) silmaNappi.blur(); const n = window.mc3d && window.mc3d.nakyma; if (n) n.vaihdaSilmat(ev); paivitaKamera(); });
const palkit = luo('div', 'palkit', 'width:100%', ala);
const rivi = luo('div', 'elamarivi', 'display:flex;justify-content:space-between;margin-bottom:3px', palkit);
// Ikkunan (reppu, uuni) ollessa auki sydämet ja nälkä ovat ikkunan omana ylärivinä, joka pysyy paikallaan ikkunaa vieritettäessä. Näytön
//   yläreunassa ne menisivät hotellin rahalaskurin, "Kupla nyt" -napin tai huonekortin päälle. width 0 + min-width: ei levennä ikkunaa.
const ylhaalla = luo('div', 'ylhaalla', 'position:sticky;top:0;z-index:4;width:0;min-width:100%;height:21px;background:#c6c6c6;pointer-events:none', juuri);
let ikkunassa = false;   // sydänrivi on avoimen ikkunan sisällä
const puoli = 'display:flex;justify-content:space-between;width:49%';   // ulkonäköarvo
const sydanRivi = luo('div', null, puoli, rivi);
const nalkaRivi = luo('div', null, puoli + ';flex-direction:row-reverse', rivi);   // Minecraft: nälkäpalkki tyhjenee vasemmalta
const ikonit = (nimi, isa) => Array.from({ length: 10 }, () => {   // Health.wiki / Food.wiki: 10 kuvaketta, puolikkaat
  const c = luo('canvas', nimi, 'width:10%;max-width:18px;aspect-ratio:1/1;image-rendering:pixelated', isa); c.width = 16; c.height = 16; return c;
});
const sydamet = ikonit('sydan', sydanRivi), nalat = ikonit('nalka', nalkaRivi);
const pikapalkki = luo('div', 'pikapalkki', 'position:relative;width:100%;aspect-ratio:9/1', palkit);
for (const d of [valahdys, kuolema, taulu, ylhaalla]) nayta(d, false);
const hud = window.mc5hud = { alue: () => pikapalkki };

// ---- kuvakkeet (tynkäkuvake, kunnes työn 4 arkki on ladattu)
const tynkaKuva = (g, nimi) => {
  const taysi = nimi.endsWith('full'), puolikas = nimi.endsWith('half'), sydan = nimi.startsWith('heart');
  const muoto = () => {
    if (sydan) { g.fillRect(2, 3, 5, 5); g.fillRect(9, 3, 5, 5); g.fillRect(3, 7, 10, 3); g.fillRect(5, 10, 6, 2); g.fillRect(7, 12, 2, 2); }
    else { g.fillRect(6, 2, 8, 8); g.fillRect(4, 8, 4, 4); g.fillRect(2, 11, 4, 4); }
  };
  g.fillStyle = '#3a3a3a'; muoto();
  if (!taysi && !puolikas) return;
  g.save(); if (puolikas) { g.beginPath(); g.rect(sydan ? 0 : 8, 0, 8, 16); g.clip(); }
  g.fillStyle = sydan ? '#d8262c' : '#b5732f'; muoto(); g.restore();
};
const piirra = (c, nimi) => {
  const P = window.mc5piirto, kuva = (P && P.kuvake && P.kuvake(nimi)) || null, avain = nimi + (kuva ? ':arkki' : ':tynka');
  if (c.getAttribute('data-piirretty') === avain) return;
  c.setAttribute('data-piirretty', avain); c.setAttribute('data-kuva', nimi);
  const g = c.getContext('2d'); if (!g) return; g.clearRect(0, 0, 16, 16); g.imageSmoothingEnabled = false;
  if (kuva) g.drawImage(kuva, 0, 0, 16, 16); else tynkaKuva(g, nimi);
};
// arvo 0..20 -> 10 kuvaketta; ylöspäin kokonaiseen pisteeseen (Health.wiki "Health bar")
const palkki = (lista, arvo, nimi) => {
  const v = Math.ceil(arvo);
  lista.forEach((c, i) => piirra(c, nimi + (v >= 2 * i + 2 ? '_full' : v === 2 * i + 1 ? '_half' : '_empty')));
};

// ---- paikka: hotellin kiinteiden osien (DarkUI: alapalkki, chat-rivi, huonekortti, rahalaskuri, "Kupla nyt") päälle ei mennä. Vain kun
//   suorakulmiot leikkaavat oletuspaikassa, palkki nousee esteen yläpuolelle. Piilossa olevan osan suorakulmio on tyhjä.
//   Päivittyy resize-tapahtumassa ja 250 ms 'kehys'-välein (chat ja palkit voivat ilmestyä ilman koon muutosta).
const ESTEET = '.hud-rail, .hud-social, .nitro-chat-input-shell, .hud-room-card, .nitro-purse-container, .hud-live-chip';
const POHJA = 64, VALI = 4;   // 64 = v4 tavararivi (ylempänä), 4 = ulkonäköarvo: rako esteen yläpuolella
let pohja = POHJA;
const esteetValilla = (vasen, oikea, omat = []) => [...document.querySelectorAll(ESTEET), ...omat].map(d => d.getBoundingClientRect()).filter(q => q.width > 0 && q.height > 0 && q.left < oikea && q.right > vasen);
// Pohja, jolla suorakulmio [vasen, oikea] x korkeus ei leikkaa esteitä (hotellin osat ja annetut omat elementit), alkaen arvosta b.
const vapaaPohja = (vasen, oikea, korkeus, b, omat) => {
  const H = window.innerHeight, esteet = esteetValilla(vasen, oikea, omat);
  for (;;) {   // jokainen kierros nousee yhden esteen yli, joten kierroksia on enintään esteiden verran
    const osuvat = esteet.filter(q => q.top < H - b && q.bottom > H - b - korkeus);
    if (!osuvat.length) return b;
    b = H - Math.min(...osuvat.map(q => q.top)) + VALI;
  }
};
// Kameranappi: pikapalkin oikealle puolelle; jos se ei mahdu (puhelin), palkin yläpuolelle oikeaan reunaan. Paikka lasketaan palkin
//   mitoista (ei sen näkymästä), joten liittymättömällä nappi on täsmälleen samassa kohdassa.
const sijoitaKamera = () => {
  const W = window.innerWidth, L = Math.min(364, W - 8), koko = L / 9, palkinVasen = (W - L) / 2;   // sama kuin LEVEYS ja pikapalkin 9:1
  const palkinKorkeus = koko + Math.min(18, L * 0.049) + 3;   // pikapalkki + sydänrivi (kuvake 10 % puolikkaasta 49 %, enintään 18 px, 3 px väli)
  const viereen = palkinVasen + L + VALI + koko <= W - VALI;
  const x = viereen ? palkinVasen + L + VALI : palkinVasen + L - koko;
  const palkinPohja = vapaaPohja(palkinVasen, palkinVasen + L, palkinKorkeus, POHJA);
  const y = vapaaPohja(x, x + koko, koko, viereen ? palkinPohja : palkinPohja + palkinKorkeus + VALI);
  const aseta = (d, x0, y0) => { const s = d.style; s.left = x0 + 'px'; s.bottom = y0 + 'px'; s.width = koko + 'px'; s.height = koko + 'px'; };
  aseta(kameraNappi, x, y);
  // 3D- ja Eyes-napit samaan riviin: edellisen oikealle puolelle, jos mahtuu; palkin yläpuolisessa rivissä vasemmalle;
  //   muuten (leveä palkki, kapea reuna) edellisen päälle.
  if (window.mc3d) {
    const rivinPohja = viereen ? palkinPohja : palkinPohja + palkinKorkeus + VALI;
    let px = x, py = y, varattu = !!window.mc5kamera;
    for (const d of window.mc3d.nakyma ? [kolmeDNappi, silmaNappi] : [kolmeDNappi]) {
      if (!varattu) { aseta(d, px, py); varattu = true; continue; }
      if (viereen && px + 2 * koko + VALI <= W - VALI) { px += koko + VALI; py = vapaaPohja(px, px + koko, koko, rivinPohja); }
      else if (!viereen) { px -= koko + VALI; py = vapaaPohja(px, px + koko, koko, rivinPohja); }
      else py += koko + VALI;
      aseta(d, px, py);
    }
  }
  return viereen ? 0 : koko + VALI;   // palkin yläpuolella oleva nappi: repun viestit ja napit väistävät tämän verran
};
const paivitaKamera = () => {
  const k = window.mc5kamera, kd = window.mc3d;
  nayta(kameraNappi, !!k);
  nayta(kolmeDNappi, !!kd);
  nayta(silmaNappi, !!(kd && kd.nakyma));
  if (kd && kd.nakyma) { const s = kd.nakyma.cam.silmat ? 'Behind' : 'Eyes'; if (silmaNappi.textContent !== s) silmaNappi.textContent = s; }
  if (kd) {
    const teksti = kd.haetaan ? '...' : kd.nakyma ? '2D' : '3D';
    if (kolmeDNappi.textContent !== teksti) { kolmeDNappi.textContent = teksti; kolmeDNappi.style.background = kd.nakyma ? '#3f7f2f' : '#5a5a5a'; kolmeDNappi.setAttribute('aria-pressed', kd.nakyma ? 'true' : 'false'); }
  }
  const paalla = !!k && k.paalla(), tila = paalla ? 'true' : 'false';
  if (kameraNappi.getAttribute('aria-pressed') !== tila) {
    kameraNappi.setAttribute('aria-pressed', tila);
    kameraNappi.innerHTML = KUVA + (paalla ? '' : '<path d="M3 3l18 18" stroke="#ff6b6b" stroke-width="3"/>') + '</svg>';
    kameraNappi.title = 'Camera follows you: ' + (paalla ? 'on' : 'off') + ' (Alt+K)';
    kameraNappi.setAttribute('aria-label', 'Camera lock');
    kameraNappi.style.background = paalla ? '#3f7f2f' : '#5a5a5a';
    kameraNappi.style.boxShadow = paalla ? '0 0 0 2px #fff' : 'none';
  }
  const yla = k || kd ? sijoitaKamera() : 0;
  const u = mc5.ui() && mc5.ui().style;   // repun viestit ja napit nousevat esteiden ja kameranapin verran
  if (u && u.setProperty) u.setProperty('--mc5-nousu', (vihjeenPohja(pohja - POHJA + (oma().liittynyt ? yla : 0) + YLLA) - YLLA) + 'px');
};
// Repun vihje, viestit ja napit (1167-reppu.js .mc5r-ylla, bottom = YLLA + --mc5-nousu): pohja, jolla ne eivät ole hotellin osien eivätkä omien
//   nappien päällä. Jos ylhäältä loppuu tila (puhelin vaakasuunnassa), rivit tiivistetään taso kerrallaan (data-tiivis, tyylit repussa).
const YLLA = 132, TIIVIIN = 4;
const vihjeenPohja = b => {
  const d = document.querySelector('[data-mc5=ylla]');
  if (!d) return b;
  d.style.left = '';
  if (ikkunassa) return b;   // ikkunan aikana ne ovat ikkunan sisällä
  for (let taso = 0; taso <= TIIVIIN; taso++) {
    if (d.getAttribute('data-tiivis') !== String(taso)) d.setAttribute('data-tiivis', String(taso));
    const r = d.getBoundingClientRect(); if (!(r.height > 0)) return b;
    const p = vapaaPohja(r.left, r.right, r.height, b, [kameraNappi, kolmeDNappi, silmaNappi]);
    if (p + r.height <= window.innerHeight) return p;
  }
  // napit eivät mahdu keskelle edes tiiviinä: lähin vapaa paikka, myös sivusuunnassa
  const r = d.getBoundingClientRect(), H = window.innerHeight;
  const p = vapaaPaikka(r.width, r.height, r.left, H - b - r.height, esteetValilla(-Infinity, Infinity, [ala, kameraNappi, kolmeDNappi, silmaNappi]));
  if (!p) return b;
  d.style.left = (p[0] + r.width / 2) + 'px';
  return H - p[1] - r.height;
};
// Lähin vapaa paikka [x, y] suorakulmiolle w x h kohdan (x0, y0) ympäriltä: ehdokkaat ovat kohta itse ja esteiden reunat. null = ei mahdu.
const vapaaPaikka = (w, h, x0, y0, esteet) => {
  const W = window.innerWidth, H = window.innerHeight, xs = [x0], ys = [y0]; let paras = null, matka = Infinity;
  for (const q of esteet) { xs.push(q.left - w - VALI, q.right + VALI); ys.push(q.top - h - VALI, q.bottom + VALI); }
  for (const x of xs) for (const y of ys) {
    const m = Math.hypot(x - x0, y - y0);
    if (m < matka && x >= 0 && y >= 0 && x + w <= W && y + h <= H && !esteet.some(q => q.left < x + w && q.right > x && q.top < y + h && q.bottom > y)) { paras = [x, y]; matka = m; }
  }
  return paras;
};
// Aamun tulostaulu: oletuspaikka 26 % ylhäältä keskellä. Jos siinä on hotellin osa tai pelin oma rivi, lähin vapaa paikka. Jos taulu ei mahdu
//   mihinkään (puhelin vaakasuunnassa), sama teksti matalana rivinä; jos sekään ei mahdu, taulu on piilossa.
let tauluTeksti = '';
const sijoitaTaulu = () => {
  if (taulu.style.display === 'none') return;
  const esteet = esteetValilla(-Infinity, Infinity, [ala, kameraNappi, kolmeDNappi, silmaNappi, document.querySelector('[data-mc5=ylla]')].filter(Boolean));
  for (const matala of [false, true]) {
    const teksti = matala ? tauluTeksti.split('\n').join(' \u00b7 ') : tauluTeksti;
    if (taulu.textContent !== teksti) taulu.textContent = teksti;
    taulu.style.whiteSpace = matala ? 'normal' : 'pre'; taulu.style.padding = matala ? '4px 8px' : '10px 20px';
    const r = taulu.getBoundingClientRect(); if (!(r.height > 0)) return;
    const p = vapaaPaikka(r.width, r.height, (window.innerWidth - r.width) / 2, window.innerHeight * 0.26, esteet);
    if (p) { taulu.style.left = (p[0] + r.width / 2) + 'px'; taulu.style.top = p[1] + 'px'; return; }
  }
  nayta(taulu, false);
};
const asemoi = () => {
  if (!oma().liittynyt) {   // Play-nappi väistää esteet oman kokonsa mukaan
    const p = pelaa.getBoundingClientRect(); if (p.height > 0) pelaa.style.bottom = vapaaPohja(p.left, p.right, p.height, POHJA) + 'px';
  }
  const r = ala.getBoundingClientRect(); if (!(r.height > 0)) return;
  const b = vapaaPohja(r.left, r.right, r.height, POHJA);
  if (b !== pohja) { pohja = b; ala.style.bottom = b + 'px'; }
};
kuuntele('resize', () => { asemoi(); paivitaKamera(); sijoitaTaulu(); });

// ---- tila
const oma = () => mc5.oma() || {};
const kaatuneet = () => new Set(((mc5.tila() || {}).elama || []).filter(q => q[3]).map(q => q[0]));
const kadessa = () => { const o = oma(), q = o.paikat && o.paikat[o.valittu]; return q ? q.t : null; };
const onRuokaa = () => (oma().paikat || []).some(q => q && q.n > 0 && RUOAT.includes(q.t));

// Yksi painallus = yksi liittyminen: vastausta odottaessa nappi on pois käytöstä (nielee myös tuplaklikkauksen). Jos palvelin ei vastaa,
//   nappi palautuu yhteyden uusintavälin (mc5.asetus.uudelleenMs, ydin) jälkeen; virhe palauttaa heti.
let liittyy = false, painallus = 0;
const vapautaNappi = () => { liittyy = false; paivita(); };
pelaa.addEventListener('click', ev => {
  ev.stopPropagation(); if (pelaa.blur) pelaa.blur();
  if (liittyy || oma().liittynyt) return;
  liittyy = true; const n = ++painallus; myohemmin(() => { if (n === painallus) vapautaNappi(); }, mc5.asetus.uudelleenMs);
  mc5.laheta({ laji: 'liity' }); paivita();
});
siivoukset.push(mc5.on('virhe', () => { if (liittyy) vapautaNappi(); }));

let kuoli = false, menetetyt = [];   // viimeisin oma kuolema: ruutu näkyvissä ja mitä katosi
// Kuolemaruudun ajaksi clientin oma liikkumisesto. sendWalkUpdate-kääre (alempana) ei riitä: KuplaFixin WASD-kävely
//   (main-live DarkUI moveAvatar.ts:50) lähettää RoomUnitWalkComposerin suoraan, mutta rivillä 41 se kysyy moveBlockedia, samoin
//   lattiaklikkaus ja walkToTile (Nitro_Render_V3 RoomObjectEventHandler.ts 1280, 1844, 2042). Palautetaan vain oma esto.
let esto = null;   // null = emme estä; muuten arvo ennen estoa
const estaKavely = paalle => {
  if (paalle) { if (esto === null) esto = !!e.moveBlocked; e.moveBlocked = true; }
  else if (esto !== null) { e.moveBlocked = esto; esto = null; }
};
siivoukset.push(() => estaKavely(false));
respawn.addEventListener('click', () => { kuoli = false; if (oma().kuollut) mc5.laheta({ laji: 'nouse' }); paivita(); });
const nimeksi = t => String(t).split('_').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' ');
const paivita = () => {
  if (suljettu) return;
  const o = oma(), mukana = !!o.liittynyt;
  if (!mukana) kuoli = false; else liittyy = false;
  nayta(pelaa, !mukana);
  pelaa.disabled = liittyy; pelaa.style.opacity = liittyy ? '0.6' : '1';
  const nimike = liittyy ? 'Joining...' : 'Play'; if (pelaa.textContent !== nimike) pelaa.textContent = nimike;
  nayta(palkit, mukana);
  if (mukana) { palkki(sydamet, o.kuollut ? 0 : o.hp, 'heart'); palkki(nalat, o.nalka, 'hunger'); }
  // Myrkky tummankeltaiset sydämet (Poison.wiki rivi 33), Hunger vihertävä nälkäpalkki (Hunger_(effect).wiki); sävyarvot ulkonäköarvoja
  const V = o.vaikutukset || [];
  sydanRivi.style.filter = V.includes('myrkky') ? 'hue-rotate(50deg) brightness(.8)' : '';
  nalkaRivi.style.filter = V.includes('nalka') ? 'hue-rotate(60deg)' : '';
  const kuollut = mukana && !!o.kuollut, maassa = kuollut && !o.nousu;   // maassa = odottaa auttajaa
  nayta(kuolema, mukana && (kuollut || kuoli));
  estaKavely(mukana && (kuollut || kuoli));
  nayta(respawn, !maassa, 'inline-block');
  menetys.textContent = menetetyt.length ? 'You lost: ' + menetetyt.map(nimeksi).join(', ') : '';
  alaOtsikko.textContent = maassa ? 'You are down. A friend with cooked food can revive you.' : '';
  const t = (mc5.tila() || {}).tulostaulu;
  nayta(taulu, mukana && !!t);
  if (t) {
    const teksti = 'MORNING\nNights survived: ' + t.n + '\n' + (t.kaadot.length ? t.kaadot.map(([, nimi, n]) => nimi + ': ' + n).join('\n') : 'No zombies killed');   // v4 taulunTeksti
    tauluTeksti = teksti;
  }
  asemoi();
  paivitaKamera();
  sijoitaTaulu();
};

// ---- asennot: kuollut makaa omassa näkymässä kaikilla (v4 kuolemaTick)
const makaavat = new Map();   // käyttäjä-id -> roomIndex
const asento = (i, a) => { try { e.updateRoomObjectUserPosture(huone, i, a, ''); } catch (x) {} };
const asennot = () => {
  const K = kaatuneet(), id0 = mc5.omaId();
  for (const q of mc5.pelaajat()) {
    const kuollut = K.has(q.id) || (q.id === id0 && !!oma().kuollut);
    if (kuollut) { asento(q.i, 'lay'); makaavat.set(q.id, q.i); }
    else if (makaavat.delete(q.id)) asento(q.i, 'std');
  }
};

// ---- välähdys osumasta: hahmo tai eläin (kaluste) punaiseksi, itsellä myös näkymä
const vareissa = new Map();   // sprite -> { v: väri ilman valaistusta, k: kaluste-olio }; 1167-taivas.js sävyttää: valkoista tai sävytettyä väriä ei palauteta
const pohjavari = s => { const T = window.taivas1167; return T && T.pohjavari ? T.pohjavari(s) : s.color; };
const vari = (s, v) => { s.color = v; if (s.increaseUpdateCounter) s.increaseUpdateCounter(); };
// Kalusteen sävyä ei lasketa joka ruudussa (taivas savytaKaluste), joten se pyydetään palautuksen jälkeen uudestaan.
const palautaVarit = () => {
  const kalusteet = new Set();
  for (const [s, q] of vareissa) { vari(s, q.v); if (q.k) kalusteet.add(q.k); }
  vareissa.clear();
  const T = window.taivas1167;
  if (T && T.savyta) for (const o of kalusteet) { try { T.savyta(o); } catch (x) {} }
};
const punaiseksi = (o, kaluste) => {
  for (const s of (o && o.visualization && o.visualization.sprites) || []) {
    if (s.alpha !== 255 || s.blendMode === 'add' || vareissa.has(s)) continue;
    vareissa.set(s, { v: pohjavari(s), k: kaluste ? o : null }); vari(s, PUNA);
  }
};
const valahdaHahmo = id => {
  const q = mc5.pelaajat().find(p => p.id === id); if (!q) return;
  try { punaiseksi(e.getRoomObject(huone, q.i, 100), false); } catch (x) {}
  myohemmin(palautaVarit, VALAHDYS_MS);
};
const valahdaElain = kaluste => {
  try { punaiseksi(e.getRoomObject(huone, kaluste, 10), true); } catch (x) {}
  myohemmin(palautaVarit, VALAHDYS_MS);
};
let valahdysNro = 0;
const tapahtuma = q => {
  if (!q) return;
  // noussut (nappi, kaveri tai aamu): ruutu pois ja kävely auki. 'herasi' tulee ilman pelaaja-kenttää, joten ennen sen tarkistusta.
  if (q.e === 'herasi') { if (q.id === mc5.omaId()) { kuoli = false; paivita(); } return; }
  if (!q.pelaaja) { const m = q.e === 'osuma' && /^e(\d+)$/.exec(q.id); if (m) valahdaElain(Number(m[1])); return; }   // eläimen id = 'e' + kalusteen id
  if (q.e === 'osuma') {
    valahdaHahmo(q.id);
    if (q.id === mc5.omaId()) { const n = ++valahdysNro; nayta(valahdys, true); myohemmin(() => { if (n === valahdysNro) nayta(valahdys, false); }, VALAHDYS_MS); }
  } else if (q.e === 'kuoli' && q.id === mc5.omaId()) {   // maassa olevalla näkymä tulee oma.kuollut-tilasta
    // ruudun ollessa jo auki (vanha palvelin nostaa heti ja hahmo voi kuolla uudelleen) lista säilyy
    menetetyt = kuoli ? [...new Set([...menetetyt, ...(q.menetti || [])])] : q.menetti || []; kuoli = !q.maassa; paivita();
  }
};

// ---- kuolleena ei kävellä (v4: sendWalkUpdate-kääre; mitään ei lähetetä pelaajan nimissä)
{
  const h = e.objectEventHandler;
  if (h && typeof h.sendWalkUpdate === 'function') {
    const alku = h.sendWalkUpdate;
    const kaare = function (...a) { return !suljettu && oma().kuollut ? undefined : alku.apply(this, a); };
    h.sendWalkUpdate = kaare;
    siivoukset.push(() => { if (h.sendWalkUpdate === kaare) h.sendWalkUpdate = alku; });
  }
}

// ---- klikkaukset (mc5.klikki: teko click-tapahtumassa; alas/ylos/peru jousen vetoa varten)
const toimii = () => { const o = oma(); return !!o.liittynyt && !o.kuollut; };
const tarjoaja = (nimi, jarjestys, kohde) => siivoukset.push(mc5.klikki.lisaa({ nimi, jarjestys, kohde }));

// kaverin herätys: viereltä, paistettu ruoka mukana
tarjoaja('mc5-herata', 5, ev => {   // ennen lyöntiä: mobi voi seistä kaatuneen päällä
  if (!toimii() || !onRuokaa()) return null;
  const K = kaatuneet(), mina = mc5.pelaajat().find(p => p.id === mc5.omaId()); if (!mina) return null;
  for (const q of mc5.pelaajat()) {
    if (q.id === mina.id || !K.has(q.id) || !mc5.osuu(ev, q.i, 100)) continue;
    return mc5.yltaa(mina, q, 'lyonti') ? { niele: true, tapa: 'kaytto', teko: () => mc5.laheta({ laji: 'herata', kohde: q.id }) } : mc5.liianKaukana(q, 'lyonti');
  }
  return null;
});

// mobit: miekalla/nyrkillä kantaman sisällä, jousella mistä vain (veto = painalluksen kesto)
let veto = null;   // painalluksen alkuhetki
kuuntele('contextmenu', ev => { if (veto !== null) ev.preventDefault(); });   // puhelimen pitkä painallus ei avaa valikkoa vedon aikana
// Mobi lyöntimatkan ulkopuolella: palauttaa sen hitboxin (kävelyä varten), muuten null.
const kaukanaOlevaMobi = id => {
  const r = ((mc5.tila() || {}).mobit || []).find(q => q[0] === id), p = mc5.pelaajat().find(q => q.id === mc5.omaId());
  if (!r || !p) return null;   // tuntematon: palvelin päättää
  const S = window.MC5SIM, d = (x, y, z) => S.etaisyys(p, S.mobit.hitbox(r[1], x, y, z));
  if (Math.min(d(r[2], r[3], r[4]), d(r[5], r[6], r[7])) <= S.YLTYY.lyonti) return null;   // askeleen lähtö tai kohde
  return S.mobit.hitbox(r[1], r[5], r[6], r[7]);
};
const jousiveto = (kohde, suora) => ({   // suora = 3D: hotellin kameran raahauslippu ei koske sitä
  niele: true,
  alas: () => { veto = Date.now(); },
  ylos: () => { if (veto === null) return; const ms = Date.now() - veto; veto = null; if (suora || !e._activeRoomWasDragged) mc5.laheta(Object.assign({ laji: 'ammu' }, kohde, { vetoMs: ms })); },
  peru: () => { veto = null; },
});
tarjoaja('mc5-mobi', 10, ev => {
  if (!toimii()) return null;
  const P = window.mc5piirto, m = P && P.mobiPisteessa && P.mobiPisteessa(ev); if (!m) return null;
  // jousi jännitetään oikealla (sormella pitämällä); vasen lyö kuten muutkin
  if (kadessa() === 'bow' && ev.nappi !== 0) return jousiveto({ kohde: m.id }, !!ev.kohde3d || ev.nappi === 2);
  const kaukana = kaukanaOlevaMobi(m.id); if (kaukana) return mc5.liianKaukana(kaukana, 'lyonti');
  return { niele: true, tapa: 'isku', teko: () => mc5.laheta({ laji: 'lyo', kohde: m.id }) };
});

// eläimet ovat kalusteita (työ 3: ctx.mobit.elain)
tarjoaja('mc5-elain', 40, ev => {
  if (!toimii()) return null;
  const osuvat = mc5.klikatut(ev, 'elain', new Set((mc5.tila() || {}).piilotetutElaimet || []));
  if (kadessa() === 'bow' && ev.nappi !== 0) {   // nuoli lentää: ei kantamarajaa
    const k = osuvat[0];
    return k ? jousiveto({ elain: k.id }, !!ev.kohde3d || ev.nappi === 2) : null;
  }
  const p = mc5.pelaajat().find(q => q.id === mc5.omaId()); if (!p) return null;
  const S = window.MC5SIM; let kaukana = null;
  for (const k of osuvat) {
    const laatikko = S.mobit.hitbox(k.luokka, k.x, k.y, k.z);
    if (S.etaisyys(p, laatikko) <= S.YLTYY.lyonti) return { niele: true, tapa: 'isku', teko: () => mc5.laheta({ laji: 'lyo', elain: k.id }) };   // ei kalustekorttia lyönnin päälle
    kaukana = kaukana || laatikko;
  }
  return kaukana ? mc5.liianKaukana(kaukana, 'lyonti') : null;
});

// Ikkuna auki (arvo = ikkunan elementti): sydänrivi sen ylimmäksi riviksi; kiinni: takaisin pikapalkin päälle.
siivoukset.push(mc5.on('ikkuna', w => {
  ikkunassa = !!(w && w.insertBefore); nayta(ylhaalla, ikkunassa);
  if (ikkunassa) { ylhaalla.appendChild(rivi); w.insertBefore(ylhaalla, w.firstChild); }
  else { palkit.insertBefore(rivi, pikapalkki); juuri.appendChild(ylhaalla); }
}));
siivoukset.push(() => ylhaalla.remove());   // ikkuna on repun elementti ja jää, jos vain tämä tiedosto vaihtuu
for (const n of ['oma', 'tila', 'muutos', 'kamera', '3d']) siivoukset.push(mc5.on(n, paivita));
siivoukset.push(mc5.on('tapahtuma', tapahtuma));
siivoukset.push(mc5.on('kehys', () => { asennot(); paivita(); }));
paivita(); asennot();
mc5.emit('hud', hud);   // reppu siirtää paikkansa uuteen pikapalkkiin

const pois = () => {
  if (suljettu) return;
  mc5.emit('hud', null);
  suljettu = true;
  for (const a of ajastimet) clearTimeout(a);
  ajastimet.clear();
  for (const f of siivoukset.splice(0).reverse()) { try { f(); } catch (x) {} }
  palautaVarit();
  for (const i of makaavat.values()) asento(i, 'std');
  makaavat.clear();
  juuri.remove();
  if (window.mc5hud === hud) delete window.mc5hud;
};
if (mc5.siivous) mc5.siivous(pois);
return pois;
};
// ---- osarekisteri: ydin käynnistää osan uudelleen aina, kun uusi ydin syntyy (moottori päivittää vain muuttuneen tiedoston)
const osat = window.mc5Osat = window.mc5Osat || {};
let pura = null;
const pysayta = () => { const f = pura; pura = null; if (f) f(); };
const kaynnista = () => { pysayta(); pura = alusta(); };
osat.hud = kaynnista;
if (window.mc5) kaynnista();
return () => { if (osat.hud === kaynnista) delete osat.hud; pysayta(); if (window.mc5Osat === osat && !Object.keys(osat).length) delete window.mc5Osat; };
