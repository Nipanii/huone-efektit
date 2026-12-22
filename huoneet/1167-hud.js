// Huone 1167, peli v5: HUD (sydämet, nälkäpalkki, pikapalkin paikka, välähdys, kuolemanäkymä, tulostaulu, vihje) ja taistelun
//   klikkaukset (lyönti, jousi, kaverin herätys, eläimet). Omistaja: työ 5. Säännöt päättää simulaatio (1167-sim-pelaaja.js).
// Vaatii window.mc5 (1167-ydin.js); window.mc5piirto (työ 4) antaa kuvakkeet ja mobiPisteessa-osuman, ilman sitä piirretään tynkäkuvake.
// Pikapalkille (työ 6): window.mc5hud.alue() -> elementti, johon reppu lisää paikat (leveys:korkeus 9:1, pointer-events asetettava itse).
// Ei chattia, ei komentoja, ei kävelyä eikä kalustepaketteja pelaajan nimissä.

const HUONE = 1167;
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) return () => {};

const RUOAT = ['cooked_porkchop', 'cooked_mutton', 'cooked_chicken', 'cooked_cod', 'cooked_salmon', 'cooked_beef'];   // suunnitelma kohta 0
const KANTAMA = 3;            // Melee_attack.wiki rivi 283 (sama kuin 1167-sim-pelaaja.js)
const VALAHDYS_MS = 250;      // ulkonäköarvo (v4 1167.js valahda)
const KUOLEMA_MS = 1800;      // ulkonäköarvo: "YOU DIED" näkyvissä heti nousevalla (v4 kuolemaMakuu 1500 + 300)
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
const valahdys = luo('div', 'valahdys', 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;background:rgba(255,40,40,.28)', juuri);
const kuolema = luo('div', 'kuolema', 'position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;background:rgba(110,0,0,.45);color:#fff;text-align:center;font-family:monospace;text-shadow:2px 2px 0 #000', juuri);
const otsikko = luo('div', null, 'margin-top:30vh;font-size:40px;font-weight:bold', kuolema); otsikko.textContent = 'YOU DIED';
const alaOtsikko = luo('div', null, 'margin:12px auto 0;padding:0 16px;max-width:360px;font-size:15px', kuolema);
const taulu = luo('div', 'taulu', 'position:fixed;left:50%;top:26%;transform:translateX(-50%);pointer-events:none;white-space:pre;text-align:center;max-width:calc(100vw - 16px);overflow:hidden;padding:10px 20px;background:rgba(0,0,0,.75);color:#fff;font:bold 14px monospace;border-radius:8px', juuri);
const ala = luo('div', 'ala', 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);width:' + LEVEYS + ';pointer-events:none', juuri);   // bottom 64 px = v4 tavararivi
const vihje = luo('div', 'vihje', 'margin:0 auto;width:fit-content;padding:5px 12px;background:rgba(0,0,0,.65);color:#fff;font:13px sans-serif;border-radius:6px', ala);
vihje.textContent = 'Click the chest to play';
const palkit = luo('div', 'palkit', 'width:100%', ala);
const rivi = luo('div', null, 'display:flex;justify-content:space-between;margin-bottom:3px', palkit);
const puoli = 'display:flex;justify-content:space-between;width:49%';   // ulkonäköarvo
const sydanRivi = luo('div', null, puoli, rivi);
const nalkaRivi = luo('div', null, puoli + ';flex-direction:row-reverse', rivi);   // Minecraft: nälkäpalkki tyhjenee vasemmalta
const ikonit = (nimi, isa) => Array.from({ length: 10 }, () => {   // Health.wiki / Food.wiki: 10 kuvaketta, puolikkaat
  const c = luo('canvas', nimi, 'width:10%;max-width:18px;aspect-ratio:1/1;image-rendering:pixelated', isa); c.width = 16; c.height = 16; return c;
});
const sydamet = ikonit('sydan', sydanRivi), nalat = ikonit('nalka', nalkaRivi);
const pikapalkki = luo('div', 'pikapalkki', 'position:relative;width:100%;aspect-ratio:9/1', palkit);
for (const d of [valahdys, kuolema, taulu]) nayta(d, false);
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

// ---- paikka: hotellin alapalkin (DarkUI .hud-rail, .hud-social, chat-kenttä, huonekortti) päälle ei mennä. Vain kun suorakulmiot
//   leikkaavat oletuspaikassa, palkki nousee esteen yläpuolelle. Päivittyy resize-tapahtumassa ja 250 ms 'kehys'-välein (chat ja palkit
//   voivat ilmestyä ilman koon muutosta).
const ESTEET = '.hud-rail:not(.is-rail):not(.is-hidden), .hud-social, .nitro-chat-input-shell, .hud-room-card:not(.is-hidden)';
const POHJA = 64, VALI = 4;   // 64 = v4 tavararivi (ylempänä), 4 = ulkonäköarvo: rako esteen yläpuolella
let pohja = POHJA;
const asemoi = () => {
  const r = ala.getBoundingClientRect(); if (!(r.height > 0)) return;
  const H = window.innerHeight, esteet = [...document.querySelectorAll(ESTEET)].map(d => d.getBoundingClientRect()).filter(q => q.width > 0 && q.height > 0 && q.left < r.right && q.right > r.left);
  let b = POHJA;
  for (;;) {   // jokainen kierros nousee yhden esteen yli, joten kierroksia on enintään esteiden verran
    const osuvat = esteet.filter(q => q.top < H - b && q.bottom > H - b - r.height);
    if (!osuvat.length) break;
    b = H - Math.min(...osuvat.map(q => q.top)) + VALI;
  }
  if (b === pohja) return;
  pohja = b; ala.style.bottom = b + 'px';
  const s = mc5.ui() && mc5.ui().style; if (s && s.setProperty) s.setProperty('--mc5-nousu', (b - POHJA) + 'px');   // repun viestit ja napit nousevat mukana
};
kuuntele('resize', asemoi);

// ---- tila
const oma = () => mc5.oma() || {};
const kaatuneet = () => new Set(((mc5.tila() || {}).elama || []).filter(q => q[3]).map(q => q[0]));
const kadessa = () => { const o = oma(), q = o.paikat && o.paikat[o.valittu]; return q ? q.t : null; };
const onRuokaa = () => (oma().paikat || []).some(q => q && q.n > 0 && RUOAT.includes(q.t));

let kuoliAsti = 0;
const paivita = () => {
  if (suljettu) return;
  const o = oma(), mukana = !!o.liittynyt;
  nayta(vihje, !mukana);
  nayta(palkit, mukana);
  if (mukana) { palkki(sydamet, o.kuollut ? 0 : o.hp, 'heart'); palkki(nalat, o.nalka, 'hunger'); }
  // Myrkky tummankeltaiset sydämet (Poison.wiki rivi 33), Hunger vihertävä nälkäpalkki (Hunger_(effect).wiki); sävyarvot ulkonäköarvoja
  const V = o.vaikutukset || [];
  sydanRivi.style.filter = V.includes('myrkky') ? 'hue-rotate(50deg) brightness(.8)' : '';
  nalkaRivi.style.filter = V.includes('nalka') ? 'hue-rotate(60deg)' : '';
  const maassa = mukana && !!o.kuollut;
  nayta(kuolema, maassa || (mukana && Date.now() < kuoliAsti));
  alaOtsikko.textContent = maassa ? 'You are down. A friend with cooked food can revive you.' : '';
  const t = (mc5.tila() || {}).tulostaulu;
  nayta(taulu, mukana && !!t);
  if (t) {
    const teksti = 'MORNING\nNights survived: ' + t.n + '\n' + (t.kaadot.length ? t.kaadot.map(([, nimi, n]) => nimi + ': ' + n).join('\n') : 'No zombies killed');   // v4 taulunTeksti
    if (taulu.textContent !== teksti) taulu.textContent = teksti;
  }
  asemoi();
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
  if (!q.pelaaja) { const m = q.e === 'osuma' && /^e(\d+)$/.exec(q.id); if (m) valahdaElain(Number(m[1])); return; }   // eläimen id = 'e' + kalusteen id
  if (q.e === 'osuma') {
    valahdaHahmo(q.id);
    if (q.id === mc5.omaId()) { const n = ++valahdysNro; nayta(valahdys, true); myohemmin(() => { if (n === valahdysNro) nayta(valahdys, false); }, VALAHDYS_MS); }
  } else if (q.e === 'kuoli' && !q.maassa && q.id === mc5.omaId()) {   // maassa olevalla näkymä tulee oma.kuollut-tilasta
    kuoliAsti = Date.now() + KUOLEMA_MS; paivita();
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
    if (q.id === mina.id || !K.has(q.id) || !mc5.vierella(mina, [q]) || !mc5.osuu(ev, q.i, 100)) continue;
    return { niele: true, teko: () => mc5.laheta({ laji: 'herata', kohde: q.id }) };
  }
  return null;
});

// mobit: miekalla/nyrkillä kantaman sisällä, jousella mistä vain (veto = painalluksen kesto)
let veto = null;   // painalluksen alkuhetki
kuuntele('contextmenu', ev => { if (veto !== null) ev.preventDefault(); });   // puhelimen pitkä painallus ei avaa valikkoa vedon aikana
const liianKaukana = id => {
  const r = ((mc5.tila() || {}).mobit || []).find(q => q[0] === id), p = mc5.pelaajat().find(q => q.id === mc5.omaId());
  if (!r || !p) return false;   // tuntematon: palvelin päättää
  const d = (x, y, z) => Math.hypot(x - p.x, y - p.y, z - p.z);
  return Math.min(d(r[2], r[3], r[4]), d(r[5], r[6], r[7])) > KANTAMA;   // askeleen lähtö tai kohde
};
const jousiveto = kohde => ({
  niele: true,
  alas: () => { veto = Date.now(); },
  ylos: () => { if (veto === null) return; const ms = Date.now() - veto; veto = null; if (!e._activeRoomWasDragged) mc5.laheta(Object.assign({ laji: 'ammu' }, kohde, { vetoMs: ms })); },
  peru: () => { veto = null; },
});
tarjoaja('mc5-mobi', 10, ev => {
  if (!toimii()) return null;
  const P = window.mc5piirto, m = P && P.mobiPisteessa && P.mobiPisteessa(ev); if (!m) return null;
  if (kadessa() === 'bow') return jousiveto({ kohde: m.id });
  if (liianKaukana(m.id)) return null;   // klikkaus menee pelille: pelaaja kävelee itse lähemmäs
  return { niele: true, teko: () => mc5.laheta({ laji: 'lyo', kohde: m.id }) };
});

// eläimet ovat kalusteita (työ 3: ctx.mobit.elain)
tarjoaja('mc5-elain', 40, ev => {
  if (!toimii()) return null;
  if (kadessa() === 'bow') {   // nuoli lentää: ei kantamarajaa
    const k = mc5.kalusteet('elain').find(q => mc5.osuu(ev, q.id, 10));
    return k ? jousiveto({ elain: k.id }) : null;
  }
  const p = mc5.pelaajat().find(q => q.id === mc5.omaId()); if (!p) return null;
  for (const k of mc5.kalusteet('elain')) {
    if ((k.ruudut || [k]).some(r => Math.hypot(r.x - p.x, r.y - p.y, k.z - p.z) <= KANTAMA) && mc5.osuu(ev, k.id, 10)) return { niele: true, teko: () => mc5.laheta({ laji: 'lyo', elain: k.id }) };   // ei kalustekorttia lyönnin päälle
  }
  return null;
});

for (const n of ['oma', 'tila', 'muutos']) siivoukset.push(mc5.on(n, paivita));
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
