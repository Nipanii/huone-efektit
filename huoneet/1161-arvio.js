// Huone 1161 (Robon Catwalk): arviopaneeli, yleisö antaa lavalla olevalle asulle 1-5 (Res 22.12. 11:14 "saisko gui missä
// klikkaa 1234 tai 5" · "deadlock feedback survey tyylillä" · "tai painaa ite 1-5" · "näppiksestä"; kp "hyvä idea").
// Näppäimet 1-5 = arvosana, 0 = ohita tämä asu. Ne toimivat vain kun paneeli näkyy eikä mikään tekstikenttä ole fokuksessa.
// Palvelin: re-lab vps/kupla-arvio.js. Sinne lähtee vain oma käyttäjä-id ja arvosana. Ei paketteja hotellin palvelimelle.
// Toimii moottorissa (new Function('kupla', koodi)(api)): palauttaa siivousfunktion. Konsolissa: arvio1161.pois()

const HUONE = 1161, PALVELIN = 'https://49-12-45-218.sslip.io/arvio/1161';
const MALLI = 'Klankku';          // näytöksen mannekiini, jonka pää näytetään paneelissa
const UUSINTA_MS = 3000;          // Chromen EventSourcen oma oletusväli; tarvitaan vain kun selain luovuttaa (ei-200-vastaus, esim. palvelin alhaalla)
const VALI = 8;                   // ulkoasu: paneelin rako reunoihin ja alapalkkiin, px

if (window.arvio1161) window.arvio1161.pois();   // uudelleenlataus korvaa vanhan
const e = window.NitroDevTools && window.NitroDevTools.roomEngine;
const huone = Number((typeof kupla !== 'undefined' && kupla && kupla.roomId && kupla.roomId()) || (e && e.activeRoomId));
if (!e || huone !== HUONE) { console.warn('arvio1161: toimii vain huoneessa ' + HUONE + ' (nyt ' + huone + ')'); return () => {}; }
const omaId = e._sessionDataManager && e._sessionDataManager.userId;

let paalla = true, suljettu = false, ohitettu = null, listaAuki = false, data = null, tulokset = [], virta = null, uusinta = 0, raf = 0, haku = 0;

const tyyli = document.createElement('style');
tyyli.textContent = `
#arvio1161{position:fixed;left:8px;bottom:80px;z-index:30;box-sizing:border-box;width:360px;overflow-y:auto;padding:8px 10px 9px;pointer-events:auto;
  background:linear-gradient(115deg,rgba(33,66,62,.97),rgba(30,48,60,.97));color:#e9e0cc;border:1px solid #35594d;border-radius:5px;
  box-shadow:0 6px 20px rgba(0,0,0,.55);font:13px/1.3 Ubuntu,system-ui,sans-serif;user-select:none;touch-action:manipulation}
#arvio1161 [hidden]{display:none!important}
#arvio1161 button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}
#arvio1161 .a-ylä{display:flex;align-items:center;gap:8px;font-size:11px;font-weight:700;letter-spacing:.6px;color:#5fae82}
#arvio1161 .a-ylä b{flex:1}
#arvio1161 .a-x{font-size:17px;line-height:1;width:22px;height:22px;color:#8fc9a8}
#arvio1161 .a-kysymys{display:flex;align-items:center;gap:8px;margin-top:2px}
#arvio1161 .a-kysymys b{flex:1;font-size:15px;color:#6ff0a6}
#arvio1161 .a-ohita{display:flex;align-items:center;gap:6px;padding:4px 8px;background:rgba(95,174,130,.2);font-size:11px;font-weight:700;color:#8fc9a8}
#arvio1161 .a-näppäin{display:inline-block;box-sizing:border-box;min-width:24px;height:26px;line-height:22px;text-align:center;border:2px solid #63bd8c;border-radius:5px;color:#a5f0c6;font-weight:700}
#arvio1161 .a-asu{display:flex;gap:10px;align-items:center;margin-top:6px}
#arvio1161 .a-pää{width:54px;height:62px;object-fit:contain;image-rendering:pixelated;flex:none}
#arvio1161 .a-oikea{flex:1;min-width:0}
#arvio1161 .a-nimi{font-size:21px;line-height:1.2;overflow-wrap:anywhere}
#arvio1161 .a-asteikko{display:flex;align-items:center;gap:6px;margin-top:6px;font-size:10px;font-weight:700;color:#5fae82}
#arvio1161 .a-arvo{width:30px;height:32px;line-height:28px;font-size:15px}
#arvio1161 .a-arvo:hover{background:rgba(99,189,140,.25)}
#arvio1161 .a-arvo[aria-pressed="true"]{background:#8ff5bd;border-color:#8ff5bd;color:#10281f}
#arvio1161 .a-rivi{margin-top:6px;color:#a5f0c6}
#arvio1161 .a-ala{display:flex;align-items:center;gap:8px;margin-top:6px;font-size:12px;color:#9db8ad}
#arvio1161 .a-ala span{flex:1;min-width:0}
#arvio1161 .a-nappi{padding:3px 9px;border:1px solid #4d8a6c;border-radius:4px;color:#a5f0c6;font-size:12px}
#arvio1161 .a-huomio{margin-top:5px;font-size:12px;color:#ffcb78}
#arvio1161 .a-otsikko{margin-top:8px;font-weight:700;color:#6ff0a6}
#arvio1161 ol{margin:4px 0 0;padding:0;list-style:none;max-height:200px;overflow-y:auto;overscroll-behavior:contain}
#arvio1161 li{display:flex;gap:8px;height:20px;line-height:20px;white-space:nowrap}
#arvio1161 li i{width:24px;text-align:right;font-style:normal;color:#5fae82}
#arvio1161 li span{flex:1;overflow:hidden;text-overflow:ellipsis}
#arvio1161 li small{font-size:11px;color:#9db8ad}
`;
document.head.appendChild(tyyli);

const juuri = document.createElement('div');
juuri.id = 'arvio1161';
juuri.style.display = 'none';
juuri.innerHTML = `
<div class="a-ylä"><b>CATWALK-ARVIO</b><span data-o="nro"></span><button type="button" class="a-x" data-o="x" title="Sulje tältä huonekäynniltä">×</button></div>
<div data-o="kysely">
  <div class="a-kysymys"><b>Miten hyvä asu tämä on?</b><button type="button" class="a-ohita" data-o="ohita" title="Ohita tämä asu"><span class="a-näppäin">0</span>OHITA</button></div>
  <div class="a-asu"><img class="a-pää" data-o="paa" alt="" hidden>
    <div class="a-oikea"><div class="a-nimi" data-o="nimi"></div>
      <div class="a-asteikko">KAMALA${[1, 2, 3, 4, 5].map(n => `<button type="button" class="a-näppäin a-arvo" data-arvo="${n}" aria-pressed="false">${n}</button>`).join('')}UPEA</div>
    </div>
  </div>
  <div class="a-rivi" data-o="ka"></div>
</div>
<div class="a-ala"><span data-o="edellinen"></span><button type="button" class="a-nappi" data-o="listaNappi">Tulokset</button></div>
<div class="a-huomio" data-o="huomio" hidden></div>
<div data-o="lista" hidden><div class="a-otsikko" data-o="listaOtsikko"></div><ol data-o="rivit"></ol></div>`;
const osa = {};
for (const el of juuri.querySelectorAll('[data-o]')) osa[el.dataset.o] = el;
const napit = [...juuri.querySelectorAll('[data-arvo]')];
document.body.appendChild(juuri);

const luku = x => x.toFixed(1).replace('.', ',');
const aania = n => n + (n === 1 ? ' ääni' : ' ääntä');
const huomio = t => { osa.huomio.textContent = t; osa.huomio.hidden = !t; };

const paa = () => {
  let kuva = '';
  try { const s = e._roomSessionManager.getSession(HUONE); const u = s.userDataManager.getRoomUserListSnapshot().find(x => x.name === MALLI);
    if (u && u.figure) kuva = '/avatarimage?headonly=1&direction=2&head_direction=2&size=m&figure=' + encodeURIComponent(u.figure); } catch (x) {}
  if (!kuva) { osa.paa.hidden = true; return; }
  if (osa.paa.getAttribute('src') !== kuva) { osa.paa.hidden = false; osa.paa.setAttribute('src', kuva); }
};
osa.paa.onerror = () => { osa.paa.hidden = true; };

const piirra = () => {
  if (!paalla) return;
  const nyt = data && data.nyt;
  const nakyy = !suljettu && !!data && (nyt ? ohitettu !== nyt.nimi : tulokset.length > 0);
  juuri.style.display = nakyy ? '' : 'none';
  if (!nakyy) return;
  osa.kysely.hidden = !nyt;
  osa.nro.textContent = nyt ? 'ASU ' + nyt.nro + ' / ' + nyt.yht : 'NÄYTÖS PÄÄTTYI';
  if (nyt) {
    osa.nimi.textContent = nyt.nimi;
    for (const b of napit) b.setAttribute('aria-pressed', String(Number(b.dataset.arvo) === data.oma));
    const aanesti = !!data.oma && data.n > 0;
    osa.ka.hidden = !aanesti; osa.ka.textContent = aanesti ? 'keskiarvo ' + luku(data.ka) + ' · ' + aania(data.n) : '';
    paa();
  }
  const ed = nyt && data.edellinen;
  osa.edellinen.textContent = ed ? 'Edellinen: ' + ed.nimi + ' ' + (ed.n ? luku(ed.ka) : '(ei ääniä)') : '';
  osa.listaNappi.hidden = !nyt;
  osa.listaNappi.textContent = listaAuki ? 'Piilota tulokset' : 'Tulokset';
  const lista = !nyt || listaAuki;
  osa.lista.hidden = !lista;
  if (lista) {
    osa.listaOtsikko.textContent = 'Tulokset';
    const avain = JSON.stringify(tulokset);
    if (osa.rivit.dataset.avain !== avain) {
      osa.rivit.dataset.avain = avain;
      osa.rivit.replaceChildren(...tulokset.map((t, i) => {
        const li = document.createElement('li'), n = document.createElement('i'), nimi = document.createElement('span'), ka = document.createElement('b'), aanet = document.createElement('small');
        n.textContent = (i + 1) + '.'; nimi.textContent = t.nimi; ka.textContent = t.n ? luku(t.ka) : '–'; aanet.textContent = aania(t.n);
        li.append(n, nimi, ka, aanet); return li;
      }));
    }
  }
};

const haeTulokset = async () => {
  const oma = ++haku;
  try {
    const r = await fetch(PALVELIN + '/tulokset');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const t = await r.json();
    if (paalla && oma === haku) { tulokset = t; piirra(); }
  } catch (x) { if (paalla && oma === haku && (listaAuki || !(data && data.nyt))) huomio('Tuloksia ei saatu haettua.'); }
};

const ota = uusi => {
  data = uusi;
  if (ohitettu !== null && (!data.nyt || data.nyt.nimi !== ohitettu)) ohitettu = null;
  piirra();
  if (!data.nyt || listaAuki) haeTulokset();
};

const yhdista = () => {
  if (!paalla || suljettu) return;
  virta = new EventSource(PALVELIN + '/virta' + (omaId ? '?id=' + omaId : ''));
  virta.onmessage = ev => { let d; try { d = JSON.parse(ev.data); } catch (x) { return; } huomio(''); ota(d); };
  virta.onerror = () => {
    huomio('Yhteys katkesi, yhdistetään…');
    if (virta.readyState === 2) { clearTimeout(uusinta); uusinta = setTimeout(yhdista, UUSINTA_MS); }   // selain ei enää yritä itse
  };
};

const aanesta = async arvo => {
  const nyt = data && data.nyt;
  if (!nyt) return;
  huomio('');
  try {
    const r = await fetch(PALVELIN + '/aani', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: omaId, arvo, nimi: nyt.nimi }) });
    if (r.status === 409) return;   // asu ehti vaihtua, virta tuo uuden
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const d = await r.json();
    if (paalla && data.nyt && d.nyt && data.nyt.nimi === d.nyt.nimi) { data = d; piirra(); }
  } catch (x) { if (paalla) huomio('Ääni ei mennyt perille, yritä uudestaan.'); }
};

const ohita = () => { if (data && data.nyt) { ohitettu = data.nyt.nimi; piirra(); } };
const sulje = () => { suljettu = true; clearTimeout(uusinta); if (virta) virta.close(); piirra(); };

juuri.addEventListener('click', ev => {
  const b = ev.target.closest('button');
  if (!b) return;
  if (b.dataset.arvo) aanesta(Number(b.dataset.arvo));
  else if (b === osa.ohita) ohita();
  else if (b === osa.x) sulje();
  else if (b === osa.listaNappi) { listaAuki = !listaAuki; piirra(); if (listaAuki) haeTulokset(); }
});
// Klikkaus paneeliin ei mene huoneeseen eikä vie fokusta chat-kentästä.
for (const laji of ['pointerdown', 'mousedown', 'click', 'touchstart', 'wheel']) juuri.addEventListener(laji, ev => ev.stopPropagation(), { passive: true });
juuri.addEventListener('mousedown', ev => ev.preventDefault());

// Kuplan client vie näppäimet chat-kenttään (document, bubble), joten kuunnellaan window-tasolla capture-vaiheessa
// ja pysäytetään vain näppäin joka käytettiin.
const KENTTA = 'input,textarea,select,[contenteditable]:not([contenteditable="false"]),[role="dialog"],[aria-modal="true"],[data-kuplafix-keyboard-block="true"]';
const nappain = ev => {
  if (ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey || ev.isComposing || !/^[0-5]$/.test(ev.key)) return;
  if (juuri.style.display === 'none' || !(data && data.nyt)) return;
  for (const el of [document.activeElement, ev.target]) if (el && el.closest && (el.isContentEditable || el.closest(KENTTA))) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  if (ev.repeat) return;
  if (ev.key === '0') ohita(); else aanesta(Number(ev.key));
};
window.addEventListener('keydown', nappain, true);

// Paikka: vasen alakulma alapalkin ja chat-kentän yläpuolella; jos työkalupalkki on vasempana pystypalkkina, sen viereen.
const sijoita = () => {
  if (!paalla) return;
  raf = requestAnimationFrame(sijoita);
  if (juuri.style.display === 'none') return;
  const W = window.innerWidth, H = window.innerHeight;
  const laatikko = s => [...document.querySelectorAll(s)].map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0);
  let vasen = VALI, ala = VALI;
  for (const r of laatikko('.hud-rail.is-rail')) vasen = Math.max(vasen, r.right + VALI);
  const leveys = Math.min(360, W - vasen - VALI);
  // Esteet (client main-live: hud/HudViews.tsx, hud/Hud.scss): alapalkki, chat-kenttä ja huoneen tietokortti palkin yläpuolella.
  // Pienennettynä kortti on display:none ja tilalla reunakieleke (__reveal); auki sen oikealla puolella on kieleke (__hide).
  // Puhelimella kortti ja kukkaro ovat ylhäällä, jolloin ne rajaavat vain paneelin korkeutta.
  let ylä = 0;
  for (const r of laatikko('.hud-rail:not(.is-rail), .nitro-toolbar, #toolbar-chat-input-container, .nitro-chat-input-container, .hud-room-card, .hud-room-card__hide, .hud-room-card__reveal, .hud-purse')) {
    if (r.left >= vasen + leveys || r.right <= vasen) continue;
    if ((r.top + r.bottom) / 2 > H / 2) ala = Math.max(ala, H - r.top + VALI); else ylä = Math.max(ylä, r.bottom);
  }
  const uusi = { left: vasen + 'px', bottom: ala + 'px', width: leveys + 'px', maxHeight: Math.max(0, H - ala - ylä - VALI) + 'px' };
  for (const k in uusi) if (juuri.style[k] !== uusi[k]) juuri.style[k] = uusi[k];
};

function pois() {
  if (!paalla) return;
  paalla = false;
  cancelAnimationFrame(raf); clearTimeout(uusinta);
  if (virta) virta.close();
  window.removeEventListener('keydown', nappain, true);
  juuri.remove(); tyyli.remove();
  if (window.arvio1161 && window.arvio1161.pois === pois) delete window.arvio1161;
}
window.arvio1161 = { pois };

yhdista();
raf = requestAnimationFrame(sijoita);
return pois;
