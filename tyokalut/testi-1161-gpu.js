'use strict';
// node tyokalut/testi-1161-gpu.js — huoneet/1161.js oikealla Pixillä ja WebGL:llä omassa päättömässä Chromessa (peliin ei kosketa).
// Sama huone piirretään kahdella versiolla ja ruutukaappaukset verrataan pikseleittäin: VERTAA=<polku> on vertailuversio (oletus: sama tiedosto 2D-polulla).
// SKRIPTI=<polku> vaihtaa testattavan version, PIXI=<polku pixi.min.js> pelin Pixin (8.19), CHROME=<polku> selaimen, KUVAT=<kansio> tallentaa kuvat.
// overlay-ok: kaappaus on tämän testin omasta tyhjästä sivusta, jossa ei ole pelin lisäosia piilotettavaksi
const fs = require('fs'), path = require('path'), os = require('os'), { spawn, execFileSync } = require('child_process');
const KOODI = fs.readFileSync(process.env.SKRIPTI || path.join(__dirname, '../huoneet/1161.js'), 'utf8');
const VERTAA = process.env.VERTAA ? fs.readFileSync(process.env.VERTAA, 'utf8') : null;
// Viimeinen julkaistu 2D-versio: pelaajan sivulla on tämä, kun näytönohjainversio julkaistaan.
const JULKAISTU = execFileSync('git', ['show', 'a79e6d5:huoneet/1161.js'], { cwd: __dirname, encoding: 'utf8', maxBuffer: Infinity });
const PIXI_POLKU = process.env.PIXI || 'D:/kupla-lahde/kupla-cc/client/DarkUI/node_modules/pixi.js/dist/pixi.min.js';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const W = 1602, H = 900;   // jaollinen kolmella (verhon tarkkuus): 2D-polku venyttää muuten verhoa 1-2 pikseliä ikkunan yli, ja vertailu näyttäisi sen erona

// Ajetaan sivulla. Keksitty huone oikeilla Pixi-kuvilla: rc on kuten pelin RoomSpriteCanvas (master, display, mask, displaySprites, render).
function sivulla(W, H) {
  const kuva = (w, h, piirra) => { const c = document.createElement('canvas'); c.width = w; c.height = h; piirra(c.getContext('2d')); return c; };
  const geo = p => ({ x: (p.x - p.y) * 32, y: (p.x + p.y) * 16 - p.z * 32 - 300 });
  const monikulmio = (x, pisteet, vari) => { x.fillStyle = vari; x.beginPath(); for (const p of pisteet) x.lineTo(p.x, p.y); x.fill(); };
  const HAHMO = kuva(90, 130, x => { x.fillStyle = '#201008'; x.fillRect(33, 20, 24, 24); x.fillStyle = '#c02040'; x.fillRect(30, 44, 30, 34); x.fillStyle = '#103060'; x.fillRect(34, 78, 22, 34); x.fillStyle = '#101010'; x.fillRect(32, 112, 26, 8); });
  const SAVU = kuva(90, 130, x => { x.drawImage(HAHMO, 0, 0); x.fillStyle = 'rgba(200,16,48,0.5)'; x.fillRect(4, 30, 20, 60); });
  const PYLVAS = kuva(20, 120, x => { x.fillStyle = '#303030'; x.fillRect(0, 0, 20, 120); }), PORTAAT = kuva(60, 60, x => { x.fillStyle = '#303030'; x.fillRect(0, 0, 60, 60); }), LAMPPU = kuva(40, 90, x => { x.fillStyle = '#806040'; x.fillRect(0, 0, 40, 90); }), KEILA = kuva(500, 300, x => { x.fillStyle = '#fff0a0'; x.fillRect(0, 0, 500, 300); });
  const LATTIA = kuva(1400, 1000, x => { x.translate(700, 340); monikulmio(x, [[-0.5, -0.5], [19.5, -0.5], [19.5, 19.5], [-0.5, 19.5]].map(([a, b]) => geo({ x: a, y: b, z: 0 })), '#e0d8d0'); for (const l of [[5.5, 4.5, 15.5, 5.5], [9.5, 5.5, 11.5, 13.5], [6.5, 13.5, 14.5, 15.5]]) monikulmio(x, [[l[0], l[1]], [l[2], l[1]], [l[2], l[3]], [l[0], l[3]]].map(([a, b]) => geo({ x: a, y: b, z: 0.8 })), '#aac8d7'); });
  let renderer = null;
  return { async alku() { renderer = new PIXI.WebGLRenderer(); await renderer.init({ width: W, height: H, backgroundAlpha: 0, antialias: false });
      document.body.style.cssText = 'margin:0;background:#000;overflow:hidden'; const d = document.createElement('div'); d.className = 'roomView-background'; d.append(renderer.canvas); document.body.append(d); renderer.canvas.onmousedown = () => {}; renderer.canvas.style.cssText = 'display:block;position:absolute;left:0;top:0'; const g = renderer.gl.getExtension('WEBGL_debug_renderer_info'); return g && renderer.gl.getParameter(g.UNMASKED_RENDERER_WEBGL); },
    maailma(koodi, { hahmot = [], zoom = 1, scale = 1, siirto = [0, 0], saadot = {}, kaksiD = false, keila = false } = {}) {
      const rw = W / zoom, rh = H / zoom; renderer.resize(rw, rh); Object.assign(renderer.canvas.style, { width: W + 'px', height: H + 'px' });
      const master = new PIXI.Container(), display = new PIXI.Container(), mask = new PIXI.Sprite(PIXI.Texture.WHITE), tausta = new PIXI.Sprite(PIXI.Texture.WHITE), stage = new PIXI.Container(); display.isRenderGroup = true; mask.width = tausta.width = rw; mask.height = tausta.height = rh; tausta.tint = 0x0a0a0a; master.addChild(tausta, display, mask); display.mask = mask; stage.addChild(master);
      // Kuvat ovat render-tekstuureja kuten pelissä: suoraan kankaasta tehdyn tekstuurin lukeminen (extract) lukisi näytön.
      const omaan = (c, frame) => { const rt = PIXI.RenderTexture.create({ width: c.width, height: c.height }), sp = PIXI.Sprite.from(PIXI.Texture.from(c)); renderer.render({ container: sp, target: rt }); return frame ? new PIXI.Texture({ source: rt.source, frame }) : rt; };
      // hahmon ruudut ovat pelissä samassa isossa tekstuurissa (4 x 2), muut kuvat omissaan
      const levy = k => { const c = kuva(360, 260, x => { x.fillStyle = '#0f0'; x.fillRect(0, 0, 360, 260); x.clearRect(90, 130, 90, 130); x.drawImage(k, 90, 130); }); return omaan(c, new PIXI.Rectangle(90, 130, 90, 130)); };
      const tex = new Map(), T = k => { if (!tex.has(k)) tex.set(k, k === HAHMO || k === SAVU ? levy(k) : omaan(k)); return tex.get(k); };
      const olio = (id, type, L, dir, k, ox, oy, lisa = {}) => { const sp = k && Object.assign({ visible: true, alpha: 255, blendMode: 'normal', offsetX: ox, offsetY: oy, updateCounter: 1, flipH: false, texture: T(k) }, lisa), m = {}; const o = { id, type, updateCounter: 1, L, dir, tilaNro: 1, sp, k,
        model: { getValue: n => m[n], setValue: (n, v) => { m[n] = v; } }, getLocation: () => o.L, getDirection: () => ({ x: o.dir }), getState: () => o.tilaNro,
        visualization: sp && { totalSprites: 1, updateSpriteCounter: 1, getSprite: () => sp, getBoundingRectangle: () => ({ x: sp.offsetX, y: sp.offsetY, width: k.width, height: k.height }) } }; o.siirra = (x, y, z = o.L.z) => { o.L = { x, y, z }; o.updateCounter++; }; return o; };
      const P = (x, y, z = 0) => ({ x, y, z }), kalusteet = [[9, 6, 90], [9, 9, 90], [9, 12, 90], [12, 6, 0], [12, 9, 270], [15, 12, 270], [6, 11, 180], [9, 17, 0], [11, 17, 0], [13, 17, 0]].map((q, i) => olio(i + 1, 'spotlight', P(q[0], q[1]), q[2], LAMPPU, -20, -80))
        .concat([[8, 8], [13, 8], [11, 18], [2, 2], [17, 6]].map((q, i) => olio(20 + i, 'runway_umbrellalight', P(q[0], q[1]), 90, LAMPPU, -20, -80)), [olio(40, 'usva4_lamp', P(16, 16), 0, LAMPPU, -20, -200), olio(41, 'ads_idol_tube', P(3, 16), 0, LAMPPU, -20, -80),
          olio(50, 'cine_curtain_red', P(5, 5), 0, null), olio(51, 'habbox_vennuz_mur_noir', P(3, 9), 180, null), olio(60, 'pylvas', P(12, 10), 0, PYLVAS, -10, -110), olio(61, 'portaat', P(9, 11), 0, PORTAAT, -30, -20), olio(62, 'pylvas', P(8, 16), 0, PYLVAS, -10, -110, { alpha: 128 }), olio(63, 'ads_idol_desk', P(11, 16), 0, PORTAAT, -30, -50), olio(64, 'runway_chair_2', P(11.5, 17), 0, PYLVAS, -10, -110)]);
      // Spotin oma valokeila pelin tapaan (kerros, jonka sekoitus on 'add'): skripti himmentää sen, ja siivous palauttaa sen.
      if (keila) { const o = olio(70, 'spotlight', P(12, 9), 270, KEILA, -250, -200, { blendMode: 'add' }); o.sp.increaseUpdateCounter = () => { o.sp.updateCounter++; }; Object.assign(o.visualization, { _layerCount: 1, _spriteAlphas: [255] }); Object.setPrototypeOf(o.visualization, { getLayerAlpha: () => 255, getLayerBlendMode: () => 'add' }); kalusteet.push(o); }
      const hah = hahmot.map((h, i) => olio(-1 - i, 'user', P(h.x, h.y, h.z === undefined ? 0.8 : h.z), 0, h.savu ? SAVU : HAHMO, h.kaanna ? 45 : -45, -114, { flipH: !!h.kaanna })), huoneOlio = olio(-1, 'room', P(0, 0), 0, LATTIA, -700, -340 + 300);
      const korkeus = new Map(), rc = { _master: master, _display: display, _mask: mask, _displaySprites: new WeakMap(), _width: rw, _height: rh, scale, get width() { return rw * rc.scale; }, get height() { return rh * rc.scale; }, screenOffsetX: siirto[0], screenOffsetY: siirto[1],
        render() { display.position.set(Math.floor(rc.screenOffsetX), Math.floor(rc.screenOffsetY)); display.scale.set(rc.scale); const oliot = [huoneOlio, ...[...kalusteet, ...hah].filter(o => o.sp).sort((a, b) => a.L.x + a.L.y - b.L.x - b.L.y)]; while (display.children.length < oliot.length) display.addChild(new PIXI.Sprite());
          oliot.forEach((o, i) => { const s = display.children[i], p = geo(o.L); s.texture = o.sp.texture; s.blendMode = o.sp.blendMode; s.scale.x = o.sp.flipH ? -1 : 1; s.alpha = o.sp.alpha / 255 * (o.model.getValue('furniture_alpha_multiplier') === 0 ? 0 : 1); s.x = Math.round(p.x + o.sp.offsetX) + Math.trunc(rc._width / 2); s.y = Math.round(p.y + o.sp.offsetY) + Math.trunc(rc._height / 2); s.objectSprite = o.sp; rc._displaySprites.set(o.sp, s); }); } };
      const e = { activeRoomId: 1161, _activeRoomActiveCanvas: 1, updateObjectRoomColor() {}, getRoomOwnObject: () => null, getRoomObject: (r, id, l) => l === 0 ? huoneOlio : null, getRoomObjects: (r, c) => c === 100 ? hah : c === 10 ? kalusteet : c === 0 ? [huoneOlio] : [],
        getRoomObjectBoundingRectangle: (r, id) => { const o = kalusteet.find(q => q.id === id); if (!o.sp) return null; const p = geo(o.L); return { x: ((Math.round(p.x) + o.sp.offsetX) * rc.scale + Math.round(rw * scale / 2) + rc.screenOffsetX) * zoom, y: ((Math.round(p.y) + o.sp.offsetY) * rc.scale + Math.round(rh * scale / 2) + rc.screenOffsetY) * zoom, width: o.k.width * rc.scale * zoom, height: o.k.height * rc.scale * zoom }; },
        getFurnitureStackingHeightMap: () => ({ width: 20, height: 20, getTileHeight: (x, y) => korkeus.get(x + ',' + y) || 0 }), getLegacyWallGeometry: () => ({ isRoomTile: () => true, getHeight: () => 0 }), getRoomInstanceGeometry: () => ({ getScreenPoint: geo }), getRoomInstanceRenderingCanvas: () => rc };
      const rafit = []; let aika = 1000; window.NitroDevTools = { roomEngine: e }; rc.render(); renderer.render(stage); if (kaksiD) delete rc._mask;   // ilman pelin Sprite-luokkaa skripti käyttää 2D-polkua
      const kaynnista = k => new Function('kupla', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance', k)({ roomId: () => 1161 }, f => rafit.push(f), () => {}, { now: () => aika }); let pura = kaynnista(koodi); const t = window.valot1161; Object.assign(t, { lavaHaivytys: 1, spottiHaivytys: 1 }, saadot);
      const askel = (ms = 16) => { aika += ms; for (const f of rafit.splice(0)) f(aika); rc.render(); renderer.render(stage); };
      for (let i = 0; i < 30; i++) askel(100);
      // Pelin järjestys: ensin pelin oma piirto, sitten skriptin ruutukutsu. piirto = false: näyttö pyytää ruudun, jota peli ei piirrä (peli piirtää enintään 60 kertaa sekunnissa).
      const peliruutu = (piirto = true) => { aika += 16; if (piirto) { rc.render(); renderer.render(stage); } for (const f of rafit.splice(0)) f(aika); return this.kirkkaus(); };
      const huonePois = () => { e.getRoomInstanceRenderingCanvas = () => null; stage.removeChild(master); }, huoneTakaisin = () => { e.getRoomInstanceRenderingCanvas = () => rc; stage.addChild(master); };
      window.__m = { rc, e, t, kalusteet, hah, korkeus, askel, stage, peliruutu, huonePois, huoneTakaisin, kaynnista: k => { pura = kaynnista(k); }, vaihda: k => { pura(); pura = kaynnista(k); }, pois() { pura(); renderer.render(stage); }, tuhoa() { pura(); stage.destroy({ children: true }); for (const x of tex.values()) x.destroy(true); } }; return { piirto: t.piirto || '2D', loki: t.loki, dom: !!document.getElementById('valot1161') }; },
    // Näytön kuva numeroina: pelin kangas luetaan heti piirron perään ja päälle skriptin mahdolliset 2D-kerrokset
    lue() { __m.askel(); return this.naytto(); },
    kirkkaus() { const d = this.naytto(); let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] + d[i + 1] + d[i + 2]; return +(n / (d.length / 4 * 3)).toFixed(2); },
    naytto() { const c = kuva(renderer.canvas.width, renderer.canvas.height, () => {}), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(renderer.canvas, 0, 0); const G = renderer.canvas.width / W;
      for (const k of document.querySelectorAll('#valot1161 canvas')) if (k.style.display !== 'none' && k.width && k.height) { const r = k.getBoundingClientRect(); if (r.width) x.drawImage(k, r.left * G, r.top * G, r.width * G, r.height * G); } return x.getImageData(0, 0, c.width, c.height).data; },
    async kuvat(a, b) { const lataa = async u => { const i = new Image(); i.src = 'data:image/png;base64,' + u; await i.decode(); return kuva(i.width, i.height, x => x.drawImage(i, 0, 0)).getContext('2d').getImageData(0, 0, i.width, i.height).data; }, A = await lataa(a), B = await lataa(b), h = new Array(256).fill(0); let summa = 0, px = -1, suurin = -1;
      for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); h[d]++; summa += d; if (d > suurin) { suurin = d; px = i / 4; } }
      const yli = n => +(100 * h.slice(n + 1).reduce((p, q) => p + q, 0) / (A.length / 4)).toFixed(4); return { suurin, kohta: [px % W, Math.floor(px / W)], arvot: [[...A.slice(px * 4, px * 4 + 3)], [...B.slice(px * 4, px * 4 + 3)]], keskiero: +(summa / (A.length / 4)).toFixed(3), yli2: yli(2), yli4: yli(4), yli10: yli(10), yli30: yli(30), erokuva: kuva(W, H, x => { const q = x.createImageData(W, H); for (let i = 0; i < A.length; i += 4) { const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2])); q.data[i] = q.data[i + 1] = q.data[i + 2] = Math.min(255, d * 12); q.data[i + 3] = 255; } x.putImageData(q, 0, 0); }).toDataURL().split(',')[1] }; } };
}

const sleep = ms => new Promise(o => setTimeout(o, ms));
(async () => {
  const profiili = fs.mkdtempSync(path.join(os.tmpdir(), 'testi1161g-')), chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profiili, '--no-first-run', '--window-size=' + W + ',' + (H + 200), 'about:blank'], { stdio: 'ignore' }); let koodi = 1;
  try {
    const pt = path.join(profiili, 'DevToolsActivePort'); while (!fs.existsSync(pt) || !fs.readFileSync(pt, 'utf8').includes('\n')) { if (chrome.exitCode !== null) throw new Error('Chrome sulkeutui'); await sleep(100); }
    const t = (await (await fetch('http://127.0.0.1:' + fs.readFileSync(pt, 'utf8').split('\n')[0] + '/json/list')).json()).find(x => x.type === 'page'), ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(o => ws.addEventListener('open', o));
    let id = 0; const jono = new Map(); ws.addEventListener('message', m => { const x = JSON.parse(m.data); if (jono.has(x.id)) jono.get(x.id)(x); });
    const cdp = (method, params = {}) => new Promise(o => { const i = ++id; jono.set(i, o); ws.send(JSON.stringify({ id: i, method, params })); });
    const ev = async s => { const r = (await cdp('Runtime.evaluate', { expression: s, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) throw new Error('sivu: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text)); return r.result.value; };
    const J = JSON.stringify, T = [], vaite = (nimi, ok, luvut) => { T.push(ok); console.log(ok ? 'ok' : 'FAIL', nimi, luvut === undefined ? '' : J(luvut)); };
    await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false }); await ev(fs.readFileSync(PIXI_POLKU, 'utf8') + ';1'); console.log('näytönohjain:', await ev(`(window.S=(${sivulla})(${W},${H})).alku()`));
    const kaappaa = async () => { await ev('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))'); return (await cdp('Page.captureScreenshot', { format: 'png' })).result.data; };
    const tallenna = (nimi, data) => { if (process.env.KUVAT) fs.writeFileSync(path.join(process.env.KUVAT, nimi.replace(/[^a-z0-9]+/gi, '_') + '.png'), Buffer.from(data, 'base64')); };
    const MALLIT = [{ x: 11, y: 8.4 }], RYHMA = [{ x: 10, y: 14 }, { x: 11, y: 13.2, savu: true }, { x: 10.6, y: 9.5, kaanna: true }, { x: 8, y: 7, z: 0 }, { x: 16, y: 13, z: 0 }], P = { spottiPoly: 0 };
    const KOHTAUKSET = [['tyhjä lava', { }], ['yksi malli', { hahmot: MALLIT }], ['verholla', { hahmot: [{ x: 10, y: 5 }] }], ['ryhmä ja savu', { hahmot: RYHMA }], ['ryhmä ilman pölyä', { hahmot: RYHMA, saadot: P }], ['kamera siirretty', { hahmot: RYHMA, siirto: [137, -61], saadot: P }], ['zoom 0,5', { hahmot: RYHMA, zoom: 0.5, siirto: [40, 30], saadot: P }], ['zoom 2', { hahmot: RYHMA, scale: 2, siirto: [-801, -450], saadot: P }]];
    // Rajat: mitattu 25.12. 2D-versiota vastaan keskiero enintään 0,55 tasoa, yli 10 tason ero enintään 0,038 % pikseleistä (lavan ja hahmojen reunaviivat) ja yli 30 tason 0,0051 %
    // (zoom 0,5: selain pienensi ennen valokerroksen erikseen, nyt valo ja huone pienenevät yhdessä).
    for (const [nimi, o] of KOHTAUKSET) { const a = await ev(`S.maailma(${J(VERTAA || KOODI)}, ${J({ ...o, kaksiD: !VERTAA })})`), ka = await kaappaa(); await ev('__m.tuhoa(),1'); const b = await ev(`S.maailma(${J(KOODI)}, ${J(o)})`), kb = await kaappaa(); await ev('__m.tuhoa(),1');
      const { erokuva, ...r } = await ev(`S.kuvat(${J(ka)}, ${J(kb)})`); tallenna(nimi + ' a', ka); tallenna(nimi + ' b', kb); tallenna(nimi + ' ero', erokuva); vaite('sama kuva: ' + nimi, b.piirto === 'näytönohjain' && !b.dom && !b.loki.length && !a.loki.length && r.keskiero < 1 && r.yli10 < 0.05 && r.yli30 < 0.01, { piirto: [a.piirto, b.piirto], loki: [...a.loki, ...b.loki], ...r }); }
    // ---- Muutoksen jälkeinen ruutu on sama kuin puhtaasta piirrosta: [suurin ero, montako arvoa eroaa yli 2 tasoa]. Kaksi tasoa 255:stä tulee siitä, että selain
    // sumentaa osan kuvasta hieman eri pyöristyksellä kuin koko kuvan (mitattu 25.12.). Vanhassa versiossa jälkihehku oli 13-151 tasoa.
    const ALKU = J({ hahmot: MALLIT }), sama = async (nimi, muutos, puhdas = muutos) => { const r = await ev(`(()=>{S.maailma(${J(KOODI)}, ${ALKU});const ennen=S.lue();${muutos};const heti=S.lue(),laskut=__m.t.lamppuLaskut;for(let i=0;i<60;i++)__m.askel(20);const myohemmin=S.lue();const loki=__m.t.loki.slice();__m.tuhoa();
        S.maailma(${J(KOODI)}, ${ALKU});${puhdas};const t=__m.t;t.resoluutio=2;__m.askel();t.resoluutio=3;for(let i=0;i<60;i++)__m.askel(20);const oikea=S.lue();__m.tuhoa();
        const e=(a,b)=>{let m=0,n=0;for(let i=0;i<a.length;i++){const d=Math.abs(a[i]-b[i]);if(d>m)m=d;if(d>2)n++}return [m,n]};return {muuttui:e(ennen,oikea),heti:e(heti,oikea),myohemmin:e(myohemmin,oikea),loki}})()`);
      vaite('seuraava ruutu on oikein: ' + nimi, r.muuttui[1] > 100 && r.heti[1] === 0 && r.myohemmin[1] === 0 && !r.loki.length, r); };
    const K = id => `__m.kalusteet.find(q=>q.id===${id})`;
    await sama('valo kääntyy', K(5) + '.dir=90;' + K(5) + '.updateCounter++');
    await sama('valo siirtyy', K(5) + '.siirra(13,11)');
    await sama('valo sammuu', K(21) + '.tilaNro=0;' + K(21) + '.updateCounter++');
    await sama('lavan edessä oleva kaluste siirtyy (valon aukko)', K(60) + '.siirra(13,9)');
    await sama('korkea kaluste siirtyy (varjo lattiassa)', "__m.korkeus.set('12,8',3);" + K(62) + '.siirra(12,8)');
    await sama('kädessä oleva valo, jonka peli piilottaa', K(5) + ".model.setValue('furniture_alpha_multiplier',0);" + K(5) + '.updateCounter++', K(5) + ".model.setValue('furniture_alpha_multiplier',0);" + K(5) + '.tilaNro=0;' + K(5) + '.updateCounter++');
    await sama('malli liikkuu', '__m.hah[0].siirra(10.4,7.1)');
    await sama('kamera ja zoom', '__m.rc.screenOffsetX=64;__m.rc.screenOffsetY=-90;__m.rc.scale=0.5');
    // ---- Työn määrä: kääntö laskee vain käännetyn lampun, mallin liike ei yhtään, eikä kuvia lueta näytönohjaimelta takaisin.
    const tyo = await ev(`(()=>{S.maailma(${J(KOODI)}, ${ALKU});const t=__m.t,o=${K(5)};let luettu=0;const P=WebGL2RenderingContext.prototype,Q=CanvasRenderingContext2D.prototype,rp=P.readPixels,gi=Q.getImageData;P.readPixels=function(...a){luettu++;return rp.apply(this,a)};Q.getImageData=function(...a){luettu++;return gi.apply(this,a)};
      const L=t.lamppuLaskut,p=t.piirrot;for(let i=0;i<40;i++){__m.hah[0].siirra(11,8.4+i*.05);__m.hah[0].sp.updateCounter++;__m.askel()}const kavely=[t.lamppuLaskut-L,t.piirrot-p];for(let i=1;i<=8;i++){o.dir=(o.dir+90)%360;o.updateCounter++;__m.askel()}const kaanto=t.lamppuLaskut-L-kavely[0];P.readPixels=rp;Q.getImageData=gi;const piirto=t.piirto;__m.tuhoa();return {kavely,kaantoja:8,kaanto,luettu,piirto}})()`);
    vaite('kävely ei laske lamppuja, 8 kääntöä laskee 8 lamppua, mitään ei lueta takaisin', tyo.piirto === 'näytönohjain' && !tyo.kavely[0] && !tyo.kavely[1] && tyo.kaanto === 8 && tyo.luettu === 0, tyo);
    // ---- Skripti vaihtuu tai käynnistyy pelaajan ollessa huoneessa: yksikään ruutu ei saa välähtää. Kuvan keskikirkkaus luetaan heti vaihdon jälkeen ja joka ruudulla pelin
    // piirtojärjestyksessä. Sallittu väli on vanhan ja uuden tason väli, ja vara on yksi sävytaso 255:stä (näytön pienin ero). Versiossa 3ff2727 ensimmäinen ruutu oli 62, kun tasot olivat 38 ja 46.
    const vaihto = async (nimi, a, tee, o = {}, ruudut = [true, true, true, true, true, true, true, true], sallittu = null) => { const r = await ev(`(()=>{S.maailma(${J(a)}, ${J({ keila: true, ...o })});let ennen;const v=[];${tee};const t=window.valot1161;for(const p of ${J(ruudut)})v.push(__m.peliruutu(p));const r={ennen,ruudut:v,piirto:t.piirto||'2D',loki:t.loki.slice(),dom:!!document.getElementById('valot1161')};__m.tuhoa();return r})()`);
      const uusi = r.ruudut[r.ruudut.length - 1], lo = Math.min(r.ennen, uusi) - 1, hi = Math.max(r.ennen, uusi) + 1; vaite('ei välähdystä: ' + nimi, r.ruudut.every(k => k >= lo && k <= hi) && r.piirto === 'näytönohjain' && !r.dom && r.loki.every(x => sallittu && sallittu.test(x.virhe)), r); };
    const VAIHTO = `ennen=__m.peliruutu();__m.vaihda(${J(KOODI)});v.push(S.kirkkaus())`, OHITUS = [false, false, true, true, true, true];
    for (const [nimi, o] of [['tyhjä lava', {}], ['malli lavalla', { hahmot: MALLIT }]]) { await vaihto('julkaistu 2D-versio -> tämä, ' + nimi, JULKAISTU, VAIHTO, o); await vaihto('tämä -> tämä, ' + nimi, KOODI, VAIHTO, o); }
    await vaihto('julkaistu 2D-versio -> tämä, peli ohittaa kaksi ruutua', JULKAISTU, VAIHTO, {}, OHITUS); await vaihto('tämä -> tämä, peli ohittaa kaksi ruutua', KOODI, VAIHTO, {}, OHITUS);
    await vaihto('huoneeseen tulo tyhjästä', KOODI, `__m.pois();__m.huonePois();ennen=__m.peliruutu();__m.kaynnista(${J(KOODI)});v.push(S.kirkkaus(),__m.peliruutu(),__m.peliruutu());__m.huoneTakaisin()`, {}, undefined, /reading 'scale'\)\s+at zoomi/);   // sallittu: 2D-polku kirjaa saman virheen julkaistussakin versiossa, kun skripti käynnistyy ennen huonekangasta
    // ---- Muuttuneiden alueiden lista on vain 2D-polun käytössä: liikkuva kaluste ei saa kasvattaa sitä.
    const koukku = 'tila.pois = pois;', MITTA = KOODI.replace(koukku, () => koukku + ' tila.muutoksia = () => maskiMuutokset.length;'), lista = MITTA === KOODI ? null : await ev(`(()=>{S.maailma(${J(MITTA)}, ${ALKU});const o=${K(60)},v=[__m.t.muutoksia()];for(let i=1;i<=200;i++){o.sp.offsetX=-10+i%2;o.visualization.updateSpriteCounter++;o.sp.updateCounter++;__m.askel();if(i%50===0)v.push(__m.t.muutoksia())}__m.tuhoa();return v})()`);
    vaite('muutosten lista ei kasva, kun kaluste liikkuu 200 ruutua', !!lista && lista.every(n => n === 0), lista);
    // ---- Siivous ja varatie
    const siivous = await ev(`(()=>{S.maailma(${J(KOODI)}, ${ALKU});const n=__m.rc._master.children.length;__m.pois();const r={ennen:n,jalkeen:__m.rc._master.children.length,koukku:Object.prototype.hasOwnProperty.call(__m.rc,'_x'),muuttuja:!!window.valot1161};__m.stage.destroy({children:true});return r})()`);
    vaite('pois() poistaa kuvat pelin näyttämöltä', siivous.ennen === 4 && siivous.jalkeen === 3 && !siivous.muuttuja, siivous);
    const varalla = await ev(`(()=>{S.maailma(${J(KOODI)}, ${ALKU});const g=__m.t;const D=WebGL2RenderingContext.prototype,o=D.drawArraysInstanced;D.drawArraysInstanced=()=>{throw new Error('testivika')};__m.hah[0].siirra(11,9);__m.askel();__m.askel();D.drawArraysInstanced=o;for(let i=0;i<5;i++)__m.askel();const r={piirto:g.piirto,virheita:g.loki.length,dom:!!document.getElementById('valot1161'),valoPiirrot:g.valoPiirrot,lapsia:__m.rc._master.children.length};__m.tuhoa();return r})()`);
    vaite('virheen jälkeen valot jatkuvat 2D-polulla', varalla.piirto === '2D' && varalla.virheita === 1 && varalla.dom && varalla.lapsia === 3, varalla);
    console.log(T.filter(x => x).length + '/' + T.length + ' ok'); koodi = T.every(x => x) ? 0 : 1; await cdp('Browser.close');
  } catch (e) { console.error(e); }
  if (chrome.exitCode === null) await new Promise(o => { chrome.once('exit', o); chrome.kill(); });
  try { fs.rmSync(profiili, { recursive: true, force: true }); } catch (e) { console.warn('profiili jäi: ' + profiili + ' ' + e.message); }
  process.exit(koodi);
})();
