'use strict';
// VERTAA=<kansio, jossa vanhat 1161-arvio.js ja 1161-musiikki.js> node tyokalut/testi-1161-paikat.js
// Molemmat skriptit ajetaan omassa päättömässä Chromessa keksityn alapalkin ja huonekortin kanssa (verkko estetty, peliin ei kosketa):
// nappi, soitin ja arvioikkuna pysyvät samoissa paikoissa kuin vertailuversiossa, eikä paikallaan oleva ruutu hae dokumentista mitään.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const lue = kansio => ['1161-arvio.js', '1161-musiikki.js'].map(n => fs.readFileSync(path.join(kansio, n), 'utf8'));
const UUSI = lue(path.join(__dirname, '../huoneet')), VANHA = process.env.VERTAA ? lue(process.env.VERTAA) : null;

async function ajo(koodit) {
  const ruudut = async n => { for (let i = 0; i < n; i++) await new Promise(o => requestAnimationFrame(o)); };
  window.EventSource = class { close() {} addEventListener() {} };
  window.fetch = () => new Promise(() => {});
  window.NitroDevTools = { roomEngine: { activeRoomId: 1161, _sessionDataManager: { userId: 1 }, getRoomObjects: () => [] } };
  const el = (id, luokat, l, t, w, h) => { const d = document.createElement('div'); if (id) d.id = id; d.className = luokat; d.style.cssText = 'position:fixed;left:' + l + 'px;top:' + t + 'px;width:' + w + 'px;height:' + h + 'px'; document.body.appendChild(d); return d; };
  document.body.style.margin = '0';
  const chat = el('toolbar-chat-input-container', '', 300, 640, 600, 40), rail = el('', 'hud-rail', 0, 690, 1200, 60);
  for (const k of koodit) new Function('kupla', k)({ roomId: () => 1161 });
  const arvio = document.getElementById('arvio1161'); arvio.style.display = '';
  const paikat = () => ['#arvio1161', '#musiikki1161 button', '#musiikki1161 .m-soitin'].map(s => { const x = document.querySelector(s); if (!x) return '-'; const r = x.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(' '); }).join(' | ');
  const tulos = []; let kortti, kukkaro, este;
  const askel = async (nimi, f) => { f(); await ruudut(4); tulos.push([nimi, paikat()]); };
  await askel('alapalkki ja chat', () => {});
  await askel('pystypalkki ja huonekortti', () => { el('', 'hud-rail is-rail', 0, 100, 60, 500); kortti = el('', 'hud-room-card', 70, 560, 250, 80); });
  await askel('kortti siirtyy pelkällä tyylillä', () => { kortti.style.top = '420px'; });
  await askel('kortti pois, kukkaro ylös', () => { kortti.remove(); kukkaro = el('', 'hud-purse', 0, 0, 500, 60); el('', 'hud-room-card__reveal', 60, 610, 30, 30); });
  await askel('oma asu -osio auki', () => { arvio.querySelector('[data-o="oma"]').hidden = false; });
  await askel('oma asu kiinni', () => { arvio.querySelector('[data-o="oma"]').hidden = true; });
  await askel('arvioikkuna pienenä', () => arvio.classList.add('a-pieni'));
  await askel('arvioikkuna auki', () => arvio.classList.remove('a-pieni'));
  await askel('soitin päälle', () => document.querySelector('#musiikki1161 button').click());
  await askel('este soittimen päälle', () => { const r = document.querySelector('#musiikki1161 .m-soitin').getBoundingClientRect(); este = el('', 'nitro-toolbar', r.left, r.top, 120, 120); });
  await askel('este pois', () => este.remove());
  await askel('soitin pois', () => document.querySelector('#musiikki1161 button').click());
  await askel('alapalkista pystypalkki', () => { rail.classList.add('is-rail'); Object.assign(rail.style, { width: '80px', top: '0px', height: '750px' }); chat.style.left = '100px'; });
  // paikallaan 100 ruutua: montako hakua dokumentista
  let haut = 0; const omat = [];
  for (const [p, n] of [[Document.prototype, 'querySelector'], [Document.prototype, 'querySelectorAll'], [Element.prototype, 'querySelector'], [Element.prototype, 'querySelectorAll']]) {
    const oma = p[n]; omat.push([p, n, oma]); p[n] = function (...a) { haut++; return oma.apply(this, a); }; }
  await ruudut(100);
  for (const [p, n, oma] of omat) p[n] = oma;
  return { tulos, haut };
}

const sleep = ms => new Promise(o => setTimeout(o, ms));
(async () => {
  const profiili = fs.mkdtempSync(path.join(os.tmpdir(), 'paikat1161-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profiili, '--no-first-run', '--host-resolver-rules=MAP * ~NOTFOUND', 'about:blank'], { stdio: 'ignore' });
  let koodi = 1;
  try {
    const tiedosto = path.join(profiili, 'DevToolsActivePort');
    while (!fs.existsSync(tiedosto) || !fs.readFileSync(tiedosto, 'utf8').includes('\n')) { if (chrome.exitCode !== null) throw new Error('Chrome sulkeutui'); await sleep(100); }
    const juuri = 'http://127.0.0.1:' + fs.readFileSync(tiedosto, 'utf8').split('\n')[0];
    const yksi = async (koodit, leveys) => {
      const t = await (await fetch(juuri + '/json/new?about:blank', { method: 'PUT' })).json();
      const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(o => ws.addEventListener('open', o));
      let id = 0; const jono = new Map();
      ws.addEventListener('message', m => { const x = JSON.parse(m.data); if (jono.has(x.id)) jono.get(x.id)(x); });
      const cdp = (method, params = {}) => new Promise(o => { const i = ++id; jono.set(i, o); ws.send(JSON.stringify({ id: i, method, params })); });
      await cdp('Emulation.setDeviceMetricsOverride', { width: leveys, height: 750, deviceScaleFactor: 1, mobile: false });
      await cdp('Page.bringToFront');
      const r = (await cdp('Runtime.evaluate', { expression: '(' + ajo + ')(' + JSON.stringify(koodit) + ')', returnByValue: true, awaitPromise: true })).result;
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description);
      ws.close(); await fetch(juuri + '/json/close/' + t.id);
      return r.result.value;
    };
    let kaikki = true;
    for (const leveys of [1200, 390]) {
      const u = await yksi(UUSI, leveys), v = VANHA && await yksi(VANHA, leveys);
      console.log('leveys ' + leveys);
      u.tulos.forEach(([nimi, p], i) => { const sama = !v || v.tulos[i][1] === p; kaikki = kaikki && sama; console.log(' ', sama ? 'ok  ' : 'FAIL', nimi, '·', p, sama ? '' : ' VANHA: ' + v.tulos[i][1]); });
      console.log('  hakuja dokumentista 100 paikallaan olevan ruudun aikana: ' + u.haut + (v ? ' (vertailuversio ' + v.haut + ')' : ''));
      kaikki = kaikki && u.haut === 0;
    }
    console.log(kaikki ? 'ok kaikki' : 'FAIL'); koodi = kaikki ? 0 : 1;
  } catch (x) { console.error(x); }
  if (chrome.exitCode === null) await new Promise(o => { chrome.once('exit', o); chrome.kill(); });
  try { fs.rmSync(profiili, { recursive: true, force: true }); } catch (x) { console.warn('profiili jäi: ' + profiili + ' ' + x.message); }
  process.exit(koodi);
})();
