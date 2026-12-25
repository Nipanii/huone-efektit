// Huone 1167: 3D-näkymä elävästä huoneesta. Vain katsojan oma ruutu. Ladataan napista (1167-3d.js), ajetaan
//   new Function('THREE', 'L', 'ymparisto', koodi); palauttaa näkymäolion { sulje(), tila() }.
//   Huone: roomEnginen oliot ja niiden spritet (clientin omat kuvat muistista, ei valmista kopiota). Valo: 1167-taivas.js (mcValo1167),
//   vuorokaudenaika taivas1167/mc1167. Peli: window.mc5 (tila, mobit, soihdut, asetetut, piilotetut). Liikkuminen: hotellin oma
//   walkToTile (sama kuin lattian klikkaus, main-live RoomObjectEventHandler.ts; client rajoittaa 100 ms väleihin). Ei omia paketteja.
//   Pelaaminen (lyönti, louhinta, käyttö): säteen lähin osuma annetaan suorana kohteena pelin omille klikkaustarjoajille
//   (mc5.klikki.kohde, 1167-ydin.js), joten säännöt ja palvelinviestit ovat samat kuin 2D:ssä. Efektit 1167-piirto.js:n tilasta.
'use strict';
const T = THREE, { e, HUONE, suljettu: ilmoitaSuljettu } = ymparisto;

// Mittakaava. Huoneessa 1167 palikat ovat kuutioita ja spriten pikseli on 1/39 palikkaa (demo build.py). Muut huoneet näyttävät avauskulmasta samalta
//   kuin hotellin 2D-kuva: ruudun sivu on 32 px vaakaan ja 16 px alas, korkeusyksikkö 32 px. Hotellin oma geometria saa sen puristamalla korkeuden
//   luvulla ZS (main-live RoomGeometry.ts _z_scale_internal); tässä sama tehdään kameran matriisissa, joten maailman koordinaatit eivät muutu.
//   MAA = yksi ruutu maata pitkin kohti katsojaa on avauskulmasta näin monta pikseliä alaspäin.
const HOTELLI = !!ymparisto.huone3d, SC = 1 / 39, ZS = HOTELLI ? Math.sqrt(2 / 3) : 1, SX = HOTELLI ? Math.SQRT1_2 / 32 : SC, SY = HOTELLI ? 1 / 32 : SC, MAA = 16 * Math.SQRT2;
const LUKU_MS = 250;            // huoneen ja pelin luku (1167-ydin.js ASETUS.kehysMs)
const TYO_MS = 8;               // hahmokuvien piirto kehystä kohti; jatkuu seuraavassa (1167-ydin.js PALA_MS: puolet 60 Hz:n kehyksestä)
const RAAHAUS_PX = 15;          // tätä pidempi liike on raahaus eikä klikkaus (main-live RoomEngine.ts:54 DRAG_THRESHOLD)
const KAVELYKUVA_MS = 125;      // kävelyn 4 kuvaa yhtä 500 ms askelta kohden (hotellin ruutuaskel)
const KUVAT = (window.__mc3dPohja || 'https://nipanii.github.io/huone-efektit/') + 'kuvat/';
const VALO = (window.taivas1167 && window.taivas1167.asetus && window.taivas1167.asetus.valo) ||
  { yoVari: [0.36, 0.42, 0.68], lamppuVari: [1, 0.87, 0.66], pohja: [0.2, 0.2, 0.25], kirkkaus: 0.5 };   // 1167-taivas.js VALO (kopio jos ei ladattu)

const dv = (o, k) => { const d = o && Object.getOwnPropertyDescriptor(o, k); return d && !d.get ? d.value : undefined; };
const nyt = () => performance.now();
// kaikki apukanvaasit CPU-puolella (willReadFrequently): niitä luetaan takaisin, ja GPU-kanvaasin luku pysäyttää pääsäikeen
const uusiKanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true }); return c; };
const luokkaNimi = o => String(o.type || '').split('*')[0];
const siivoukset = [], virheet = [];
const virhe = (missa, x) => { const v = missa + ': ' + String(x && x.stack || x); if (virheet.indexOf(v) < 0) { virheet.push(v); console.error('mc3d', v); } };
const kuuntele = (kohde, nimi, fn, opt) => { kohde.addEventListener(nimi, fn, opt); siivoukset.push(() => kohde.removeEventListener(nimi, fn, opt)); };
let kiinni = false;
const mittaus = { rakennuksia: 0, avausMs: 0, atlasMs: 0, geometriaMs: 0, valoMs: 0, valoLaskentoja: 0, kuvia: 0, fps: 0, piirtoMs: 0 };

let H3D = null;   // muu huone kuin 1167: lattia, seinät, matot ja kävely (3d-huone.js); 1167:ssä aina null

// ---- DOM: kerros huonekankaan päälle (heti kankaan jälkeen, z 0: hotellin widgetit ja UI jäävät päälle) -------------------------
const hotelliKanvas = document.querySelector('.roomView-background > canvas') || document.querySelector('canvas');
if (!hotelliKanvas || !hotelliKanvas.parentNode) throw new Error('huonekangasta ei löydy');
const kerros = document.createElement('div'); kerros.setAttribute('data-mc3d', 'kerros');
kerros.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:0;overflow:hidden;background:#000;touch-action:none;user-select:none';
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));   // demo.js
renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
const kuplaKerros = document.createElement('div'); kuplaKerros.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;overflow:hidden';
kerros.append(renderer.domElement, kuplaKerros);
hotelliKanvas.parentNode.insertBefore(kerros, hotelliKanvas.nextSibling);
siivoukset.push(() => { kerros.remove(); renderer.dispose(); renderer.forceContextLoss(); });

const scene = new T.Scene(), world = new T.Group(); scene.add(world);
const kamera = new T.PerspectiveCamera(70, 1, 0.1, 900);   // demo.js
if (ZS !== 1) {   // korkeuden puristus: kameran paikka on maailman koordinaateissa, suunta puristetussa
  const venytys = new T.Matrix4().makeScale(1, 1 / ZS, 1);
  kamera.updateMatrixWorld = kamera.updateWorldMatrix = function () {
    this.matrixWorld.makeRotationFromQuaternion(this.quaternion).premultiply(venytys).setPosition(this.position); this.matrixWorldInverse.copy(this.matrixWorld).invert();
  };
}
const katsoKohti = (x, y, z) => kamera.lookAt(x, kamera.position.y + (y - kamera.position.y) * ZS, z);

// ---- shaderi: atlas tai oma kuva + 3D-valotekstuuri (R = lohkovalo, G = taivaan valo), sama valokaava kuin 1167-taivas.js ---------
const U = {
  valo: { value: null }, valoKoko: { value: new T.Vector3(1, 1, 1) }, paiva: { value: 1 }, oikea: { value: new T.Vector3(1, 0, 0) },
  himmennys: { value: new T.Vector3(1, 1, 1) },   // koko kuvan kerroin (hotellin himmennin, 3d-huone.js)
  yoVari: { value: new T.Vector3(...VALO.yoVari) }, lamppuVari: { value: new T.Vector3(...VALO.lamppuVari) }, pohja: { value: new T.Vector3(...VALO.pohja) }, kirkkaus: { value: VALO.kirkkaus },
};
// Pystykuvan syvyys on eri asia kuin sen paikka: hotelli ratkaisee päällekkäisyyden järjestyksellä, tässä kuva siirtyy katsesädettä pitkin niin monta
//   ruutua h kohti katsojaa (negatiivinen = poispäin), eikä sen paikka ruudulla muutu. Poispäin siirtyvän kuvan alareuna pysyy maassa ja kuva nojaa
//   maata pitkin taakse, kunnes se on tasossaan (keskirivi, korkeus VARA - h * NOJA): muuten lattia peittäisi sen alaosan. VARA = näin paljon (korkeusyksikköä)
//   alustan pinta voi olla esineen omaa korkeutta ylempänä (kappaleet on sovitettu kuvasta) ilman, että se peittää nojaavan osan.
const SADE_NOUSU = Math.tan(Math.PI / 6) / ZS;   // näin paljon katselusäde nousee ruutua kohti avauskulmasta
const NOJA = MAA * SY, VARA = 0.15, SADE = 'vec4 sateella(vec3 w,float h,float y){ vec3 k=cameraPosition-w; float f=h/length(k.xz); if(h<0.0&&k.y>0.0) f=max(f,-0.98*max(0.0,y-' + VARA + ')/k.y); return projectionMatrix*vec4((viewMatrix*vec4(w,1.0)).xyz*(1.0-min(f,0.9)),1.0); } ';
const KULMAVARIT = {
  // nousu (kohouma): kappale samaan kohtaan ruudulla, mutta niin paljon lähemmäs kameraa kuin säde nousee siinä korkeutta; matalalta enintään sama matka maassa kuin avauskulmasta
  palikka: 'in vec3 normaali; in float varjo; in float nousu; void main(){ vUv=uv; vS=varjo; vec4 w=modelMatrix*vec4(position,1.0); vP=w.xyz+normaali*0.5; vec3 k=cameraPosition-w.xyz; float f=nousu>0.0&&k.y>0.0?min(nousu/k.y,nousu/(length(k.xz)*' + SADE_NOUSU.toFixed(6) + ')):0.0; gl_Position=projectionMatrix*vec4((viewMatrix*w).xyz*(1.0-min(f,0.9)),1.0); }',
  levyt: SADE + 'uniform vec3 oikea; in vec4 kulma; in float varjo; void main(){ vUv=uv; vS=varjo; vec3 w=position+oikea*kulma.x+vec3(-oikea.z*kulma.z,kulma.y,oikea.x*kulma.z); vP=position+vec3(0.0,0.5,0.0); gl_Position=sateella(w,kulma.w,kulma.y); }',
  // z-akselin pituus = 100 + h; 300 + h = koko kuva siirtyy yhtä paljon, vaikka h on negatiivinen. position.z = 1: keskirivi
  yksi: SADE + 'uniform vec3 oikea; uniform float omaVarjo; void main(){ vS=omaVarjo; vec3 c=modelMatrix[3].xyz; float k=length(modelMatrix[1].xyz), h=length(modelMatrix[2].xyz)-100.0; bool tasan=h>100.0; if(tasan) h-=200.0; float y=position.z>0.5?clamp((' + VARA + '-h*' + NOJA.toFixed(6) + ')/k,0.0,1.0):position.y; vUv=vec2(uv.x,1.0-y); vec3 w=c+oikea*position.x*length(modelMatrix[0].xyz)+vec3(0.0,y*k,0.0); vP=c+vec3(0.0,0.5,0.0); gl_Position=sateella(w,h,tasan?1e6:y*k); }',
  // makaava hahmo: kuvan akselit suoraan matriisissa. z-akselin pituus = 1 + eteen: kuva pysyy ruudulla paikallaan, syvyys tulee "eteen" ruutua lähempää kameraa.
  makaa: 'uniform float omaVarjo; void main(){ vUv=uv; vS=omaVarjo; vP=modelMatrix[3].xyz+vec3(0.0,0.5,0.0); vec4 q=viewMatrix*modelMatrix*vec4(position.xy,0.0,1.0); gl_Position=projectionMatrix*vec4(q.xyz*(1.0-(length(modelMatrix[2].xyz)-1.0)/length(q.xyz)),1.0); }',
};
const PALA = `precision highp sampler3D;
uniform sampler2D map; uniform sampler3D valo; uniform vec3 valoKoko; uniform float paiva; uniform float alfa; uniform vec3 yoVari; uniform vec3 lamppuVari; uniform vec3 pohja; uniform float kirkkaus; uniform vec3 himmennys;
uniform int kaista; uniform float peittava;
in vec2 vUv; in vec3 vP; in float vS; out vec4 ulos;
float kayra(float f){ float v=f/(4.0-3.0*f); return v+(1.0-pow(1.0-v,4.0)-v)*kirkkaus; }
// kaista: 0 = palikka, 1 = kuvan peittävät pikselit, 2 = kuvan läpikuultavat pikselit, 3 = lisäävä kerros. peittava = 1: läpinäkymätön vaihe.
// Kankaan alfa pysyy 1:nä (muuten sivun tausta näkyy läpi): peittävä vaihe kirjoittaa 1:n, sekoittavat vaiheet säilyttävät sen.
// Tekstuuri on esikerrottu, jotta mipmap ei tummenna reunoja läpinäkyvän mustalla: väri jaetaan takaisin alfalla.
void main(){ vec4 c=texture(map,vUv); if(c.a<(kaista==0?0.08:kaista==1?0.996:0.004) || (kaista==2&&c.a>=0.996)) discard; c.rgb/=c.a; vec3 l=vec3(1.0);
  if(vS>=0.0){ vec2 v=texture(valo,vP/valoKoko).rg; vec3 t=(yoVari+(1.0-yoVari)*paiva)*kayra(v.g); vec3 b=lamppuVari*kayra(v.r); l=(pohja+(1.0-pohja)*(1.0-(1.0-t)*(1.0-b)))*vS; }
  ulos=vec4(c.rgb*l*himmennys, mix(c.a*alfa, 1.0, peittava)); }`;
const materiaali = (tapa, tex, lisa = {}) => new T.ShaderMaterial(Object.assign({
  glslVersion: T.GLSL3, vertexShader: 'out vec2 vUv; out vec3 vP; out float vS; ' + KULMAVARIT[tapa], fragmentShader: PALA,
  uniforms: Object.assign({ map: { value: tex }, alfa: { value: 1 }, omaVarjo: { value: 0.95 }, kaista: { value: 0 }, peittava: { value: lisa.transparent ? 0 : 1 } }, U),
}, lisa));
// Jokainen kuva (kaluste, hahmo, mobi, esine, efekti) piirtyy kahtena: peittävät pikselit ja läpikuultavat sekoitettuina. Läpikuultavat ja lisäävät
//   (ink ADD: hehkut, valot) kerrokset: ei syvyyskirjoitusta, piirto veden ja lasin jälkeen.
const LAPI = { transparent: true, depthWrite: false }, LISA = { transparent: true, depthWrite: false, blending: T.AdditiveBlending };
const tekstuuri = (c, mip) => { const t = new T.CanvasTexture(c); t.flipY = false; t.magFilter = T.NearestFilter; t.minFilter = mip ? T.NearestMipmapLinearFilter : T.NearestFilter; t.generateMipmaps = !!mip; t.premultiplyAlpha = true; return t; };

// ---- clientin kuvat muistista ------------------------------------------------------------------------------------------------
// .nitro-arkin bitmap suljetaan GPU:lle viennin jälkeen (main-live utils/TextureSourceRelease.ts), PNG säilyy lähteessä: puretaan se.
const bitit = new WeakMap(); let kuvaSaapui = false;
// Live-clientin huoneatlas (room/renderer/utils/RoomTextureAtlas.ts) siirtää kalusteiden tekstuurit GPU:n renderöintitekstuuriin, jolla ei
// ole CPU-kuvaa. Sivu luetaan kerran takaisin clientin omalla renderöijällä: AvatarImage.processAsImageUrl (= generateCanvas + toDataURL).
const sivut = new WeakMap();   // lähde -> Image tai null (purkautuu)
const gpuSivu = t => {
  const src = t.source; let im = sivut.get(src); if (im !== undefined) return im;
  const u = (e.getRoomObjects(HUONE, 100) || []).find(o => o && o.visualization && o.visualization._avatarImage && o.visualization._avatarImage.processAsImageUrl);
  if (!u) return null;
  try {
    const koko = new t.constructor({ source: src });
    const url = u.visualization._avatarImage.processAsImageUrl.call({ processAsTexture: () => koko }, 'full', 1);
    koko.destroy(false);
    sivut.set(src, null);
    const k = new Image(); k.onload = () => { sivut.set(src, k); kuvaSaapui = true; }; k.src = url;
  } catch (x) { virhe('atlaksen luku', x); sivut.set(src, null); }
  return null;
};
const lahdeKuva = t => {
  const src = t.source;
  if (src.nitroPngBlob) {
    const b = bitit.get(src); if (b !== undefined) return b;
    bitit.set(src, null);
    createImageBitmap(src.nitroPngBlob).then(bm => { bitit.set(src, bm); kuvaSaapui = true; }, x => virhe('bitmap', x));
    return null;
  }
  const r = src.resource; return r && r.width ? r : gpuSivu(t);
};
const pohjavari = s => (window.taivas1167 && window.taivas1167.pohjavari ? window.taivas1167.pohjavari(s) : s.color);
const rajaa = c => {   // näkyvä alue pois: { c, x, y } (x, y = leikkauksen siirtymä), tai null kun kuva on tyhjä
  if (!c.width || !c.height) return null;
  const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const ulos = uusiKanvas(x1 - x0 + 1, y1 - y0 + 1); ulos.getContext('2d', { willReadFrequently: true }).drawImage(c, -x0, -y0);
  return { c: ulos, x: x0, y: y0 };
};
// Tavallinen ja lisäävä kerros samaan kuvaan (maan tasoon piirrettävät ja palikan tahkot).
const yhdista = k => {
  if (!k.lisa) return k.c;
  const c = uusiKanvas(k.c.width, k.c.height), g = c.getContext('2d'); g.drawImage(k.c, 0, 0); g.globalCompositeOperation = 'lighter'; g.drawImage(k.lisa, 0, 0);
  return c;
};
// Olion näkyvät spritet yhdeksi kuvaksi: { c, l, t } = kuva ja sen vasen ylänurkka olion ankkuriin nähden (64 px:n mittakaavassa).
const vanhaAvain = new WeakMap();
const koosteet = new Map(), idNro = new WeakMap(); let seuraavaId = 0;
const nro = o => { let n = idNro.get(o); if (n === undefined) idNro.set(o, n = ++seuraavaId); return n; };
let mittakaava = 64;
const kooste = (vis, muistiin = true, tausta = false) => {   // tausta: taustakalusteen kaukaiset kerrokset (3d-huone.js taivas), muuten ilman niitä; muistiin = false: animaatiokuvat eivät kerry muistiin eivätkä atlakseen
  const sp = (vis && vis.sprites || []).filter(s => s && s.visible && s.texture && s.alpha > 0 && !/_sd_/.test(s.name || '') && (!!H3D && H3D.onTausta(s)) === tausta);   // _sd_ = kalusteen varjokerros
  if (!sp.length) return null;
  sp.sort((a, b) => (b.relativeDepth || 0) - (a.relativeDepth || 0));
  const avain = sp.map(s => [nro(s.texture), s.offsetX, s.offsetY, +!!s.flipH, +!!s.flipV, s.alpha, s.blendMode, pohjavari(s)].join()).join(';') + '@' + mittakaava;
  let k = koosteet.get(avain); if (k !== undefined) return k;
  if (!muistiin && vanhaAvain.get(vis) === avain) return undefined;   // sama kuva kuin viimeksi
  const osat = [];
  for (const s of sp) {
    const t = s.texture, src = t.source, kuva = src && lahdeKuva(t); if (!kuva) return null;   // bitmap purkautuu: uusi yritys myöhemmin
    const res = src.resolution || 1, f = t.frame, trim = t.trim, orig = t.orig || f, w = Math.round(orig.width), h = Math.round(orig.height);
    const c = uusiKanvas(Math.max(1, w), Math.max(1, h)), g = c.getContext('2d'), tx = trim ? trim.x : 0, ty = trim ? trim.y : 0;
    if (t.rotate) { g.translate(tx, ty + f.width); g.rotate(-Math.PI / 2); g.drawImage(kuva, f.x * res, f.y * res, f.width * res, f.height * res, 0, 0, f.width, f.height); }
    else g.drawImage(kuva, f.x * res, f.y * res, f.width * res, f.height * res, tx, ty, f.width, f.height);
    const vari = pohjavari(s);
    if (vari !== undefined && vari !== 0xffffff) {
      const m = uusiKanvas(c.width, c.height), mg = m.getContext('2d'); mg.drawImage(c, 0, 0);
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'multiply'; g.fillStyle = '#' + vari.toString(16).padStart(6, '0'); g.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0);
    }
    osat.push({ c, x: s.flipH ? s.offsetX - c.width : s.offsetX, y: s.flipV ? s.offsetY - c.height : s.offsetY, s });
  }
  const x0 = Math.min(...osat.map(q => q.x)), y0 = Math.min(...osat.map(q => q.y)), x1 = Math.max(...osat.map(q => q.x + q.c.width)), y1 = Math.max(...osat.map(q => q.y + q.c.height));
  const z = 64 / mittakaava, ulos = uusiKanvas(Math.round((x1 - x0) * z), Math.round((y1 - y0) * z)), g = ulos.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false; g.scale(z, z);
  // Lisäävät kerrokset (kalusteen datan ink ADD -> spriten blendMode) omaan kuvaansa; niiden päällä oleva tavallinen kerros peittää ne.
  let lisa = null, lg = null;
  for (const q of osat) {
    const lisaava = q.s.blendMode === 'add' || q.s.blendMode === 'screen';
    if (lisaava && !lisa) { lisa = uusiKanvas(ulos.width, ulos.height); lg = lisa.getContext('2d'); lg.imageSmoothingEnabled = false; lg.scale(z, z); }
    for (const [h, tapa] of lisaava ? [[lg, 'lighter']] : [[g, 'source-over'], [lg, 'destination-out']]) {
      if (!h) continue;
      h.save(); h.globalAlpha = Math.min(1, q.s.alpha / 255); h.globalCompositeOperation = tapa;
      h.translate(q.x - x0 + (q.s.flipH ? q.c.width : 0), q.y - y0 + (q.s.flipV ? q.c.height : 0)); h.scale(q.s.flipH ? -1 : 1, q.s.flipV ? -1 : 1); h.drawImage(q.c, 0, 0); h.restore();
    }
  }
  const r = rajaa(lisa ? yhdista({ c: ulos, lisa }) : ulos);
  k = null;
  if (r) {
    const leikkaa = c => { const o = uusiKanvas(r.c.width, r.c.height); o.getContext('2d').drawImage(c, -r.x, -r.y); return o; };
    // syv = kuvan syvyys hotellin järjestyksessä: kerrosten syvyyksien mediaani pinta-alan mukaan (osat ovat järjestyksessä takaa eteen)
    let ala = osat.reduce((a, q) => a + q.c.width * q.c.height, 0) / 2, syv = 0; for (const q of osat) { syv = q.s.relativeDepth || 0; ala -= q.c.width * q.c.height; if (ala <= 0) break; }
    k = { c: lisa ? leikkaa(ulos) : r.c, lisa: lisa ? leikkaa(lisa) : null, l: Math.round(x0 * z) + r.x, t: Math.round(y0 * z) + r.y, syv, avain,
      kerrokset: osat.map(q => ({ x: q.x * z, y: q.y * z, w: q.c.width * z, h: q.c.height * z, syv: q.s.relativeDepth || 0 })) };
  }
  if (muistiin) koosteet.set(avain, k); else vanhaAvain.set(vis, avain);
  mittaus.kuvia++;
  return k;
};

// ---- kaluste kameran suunnasta -----------------------------------------------------------------------------------------------
// Toisen suunnan kuva tehdään clientin omalla visualisoinnilla: kalusteen visualisoinnin kopio (sama data ja sama olio) piirretään
//   geometrialla, jonka kameran kulma antaa halutun suunnan. Huoneen oliota ei muuteta. Suunnat luetaan kalusteen visualisointidatasta.
const kloonit = new Map();    // olio -> Map(suunta -> kopio)
const peilit = new WeakMap(); // kooste -> peilikuva
const peilaa = k => {
  let q = peilit.get(k);
  if (!q) {
    const kaanna = l => { const c = uusiKanvas(l.width, l.height), g = c.getContext('2d'); g.translate(c.width, 0); g.scale(-1, 1); g.drawImage(l, 0, 0); return c; };
    peilit.set(k, q = { c: kaanna(k.c), lisa: k.lisa ? kaanna(k.lisa) : null, l: -(k.l + k.c.width), t: k.t, syv: k.syv, avain: k.avain + 'p' });
  }
  return q;
};
const vapautaKloonit = o => { for (const c of (kloonit.get(o) || new Map()).values()) { try { c.asset = null; c.dispose(); } catch (x) { virhe('kopio', x); } } kloonit.delete(o); };
siivoukset.push(() => { for (const o of [...kloonit.keys()]) vapautaKloonit(o); });
const uusiKopio = o => {
  const v = o.visualization, c = new v.constructor(); c.asset = v.asset;
  if (!c.initialize(v._data)) { c.asset = null; return null; }
  c.object = o; return c;
};
const paivitaKopio = (c, o, d) => c.update({ scale: mittakaava, direction: { x: o.getDirection().x - d * 45 - 135 } }, 0, true, false);   // etenee samalla animaation seuraavaan ruutuun
const klooni = (o, d) => {
  let m = kloonit.get(o); if (!m) kloonit.set(o, m = new Map());
  let c = m.get(d);
  if (!c) { c = uusiKopio(o); if (!c) return null; m.set(d, c); }
  paivitaKopio(c, o, d);
  return c;
};
// Kuvan alareuna on hotellissa alas px ankkurin alapuolella. Kuva seisoo siinä kohdassa maata, joka näkyy avauskulmasta samassa paikassa: maa = ruutuina
//   ankkurista kohti katsojaa, nosto = px maasta (leijuva kuva). Näin alareuna ei jää lattian tai alustan sisään. 1167:ssä kuva seisoo ruudun keskellä.
const jalansija = alas => ({ maa: HOTELLI ? Math.max(0, alas) / MAA : 0, nosto: Math.max(0, -alas) });
// Kuvan taso hotellin järjestyksessä, ruutuina oman ruudun keskeltä kohti katsojaa: ruudun etukulmassa, jolloin kuva on oman ruutunsa kappaleiden edessä ja
//   seuraavan ruudun takana. Korkeampi on hiukan lähempänä kuten hotellissa (RoomGeometry.ts, syvyyssuunta 0,5 astetta: z * ZS * sin(0,5°)).
const tasoRuudusta = z => Math.SQRT1_2 + 0.005 + z * 0.00712;
// Kalusteen kuva tästä kamerasta: r.nakyma = { k, ox, maa, nosto, taso }; taso = tasoRuudusta jalanjäljen keskeltä mitattuna. ox = kuvan keskikohta jalanjäljen keskeltä (hotellin pikseleitä), jotta usean
//   ruudun kaluste pysyy ruuduillaan: ruudun (x, y) keskikohta on hotellissa ruudulla kohdassa (x - y) * 32.
const pinta = o => { const h = mallista(o, 'furniture_server_height'); return Number(h === undefined || h === null || h === '' ? mallista(o, 'furniture_size_z') : h) || 0; };   // kalusteen yläpinta, jolle seuraava pinoutuu (3d-huone.js korkeus)
let kappaleRuudut = new Map();   // ruutu -> kappaleina piirretyt kalusteet, joiden alkuruutu se on (rakennaMuut)
const katso = (r, anim, kierto = r.kierto) => {
  const oma = (Math.round(r.d / 45) % 8 + 8) % 8, d = (oma + 2 * kierto) % 8, V = r.o.visualization, data = V && V._data;
  let k = r.kuva, kaytetty = oma, kuvattu = data && typeof data.getValidDirection === 'function' ? data.getValidDirection(mittakaava, oma * 45) : oma, peili = false;
  if (d !== oma && data && typeof data.getValidDirection === 'function') {
    try {
      const q = L.valitseKuva(d, i => data.getValidDirection(mittakaava, i * 45) === i, r.sx === r.sy);
      if (q && (q.d !== oma || q.peili)) {
        let kk = r.kuva;
        if (q.d !== oma) {
          const c = klooni(r.o, q.d), uusi = c && kooste(c, !anim);
          if (c && uusi) c.mc3dKuva = uusi;
          kk = c && c.mc3dKuva; if (!kk) r.vajaa = true;
        }
        if (kk) { k = q.peili ? peilaa(kk) : kk; kaytetty = d; kuvattu = q.d; peili = q.peili; }   // kuva purkautuu vielä: oma kuva siihen asti
      }
    } catch (x) { virhe('suunta', x); }
  }
  if (!k) { r.nakyma = null; return; }
  const kaannetty = (kaytetty - oma + 8) % 4 === 2, sx = kaannetty ? r.sy : r.sx, sy = kaannetty ? r.sx : r.sy;
  const n = r.nakyma = Object.assign({ k, ox: k.l + k.c.width / 2 - (sx - sy) * 16, kuvattu, peili }, jalansija(k.t + k.c.height - (HOTELLI ? (sx + sy - 2) * 8 : 0)));
  const alku = -(sx + sy - 2) * Math.SQRT1_2 / 2;   // kalusteen taaimman ruudun keskikohta jalanjäljen keskeltä: siitä hotelli laskee syvyyden
  n.taso = HOTELLI ? Math.max(alku, alku + tasoRuudusta(r.z) - k.syv) : 0;
  // saman ruudun kappale, jonka hotelli piirtää tämän kuvan päälle: kuva ruudun takakulmaan, kappaleen taakse
  const samat = HOTELLI && kappaleRuudut.get(Math.round(r.x) + ',' + Math.round(r.y));
  if (samat && samat.some(q => q !== r && q.kuva && Math.round(q.x) === Math.round(r.x) && Math.round(q.y) === Math.round(r.y) && r.z < q.z + pinta(q.o) - 0.01 && r.z * 0.00712 - k.syv < q.z * 0.00712 - q.kuva.syv)) n.taso = Math.min(n.taso, -(sx + sy) * Math.SQRT1_2 / 2 + 0.01);
};

// ---- atlas (palikoiden tahkot, lattiatasot, aidat, kalustelevyt) --------------------------------------------------------------
let atlasKoko = 2048, atlasC = uusiKanvas(atlasKoko, atlasKoko), atlasG = atlasC.getContext('2d'), pakkaus = L.pakkaaja(atlasKoko), atlasTex = tekstuuri(atlasC, true), atlasVanha = true;
const atlasRuudut = new Map();   // avain -> { c, r: [x, y, w, h] | null }
const atlasMats = { kiintea: materiaali('palikka', atlasTex), vesi: materiaali('palikka', atlasTex, { transparent: true, depthWrite: false }),
  lasi: materiaali('palikka', atlasTex, { transparent: true, depthWrite: false }) };
// lattiatasot ja aidat (taso) sekä pystylevyt: peittävä, läpikuultava ja (levyillä) lisäävä vaihe
for (const [nimi, tapa, kaista, lisa] of [['taso', 'palikka', 1], ['tasoLapi', 'palikka', 2, LAPI], ['tasoLisa', 'palikka', 3, LISA], ['levytKiintea', 'levyt', 1], ['levytLapi', 'levyt', 2, LAPI], ['levytLisa', 'levyt', 3, LISA]]) {
  atlasMats[nimi] = materiaali(tapa, atlasTex, Object.assign({ side: T.DoubleSide }, lisa)); atlasMats[nimi].uniforms.kaista = { value: kaista };
}
atlasMats.vesi.uniforms.alfa = { value: 0.82 }; atlasMats.lasi.uniforms.alfa = { value: 0.6 };   // demo.js
const piirraAtlasiin = q => {
  const [x, y, w, h] = q.r, p = 4, c = q.c, g = atlasG;   // 4 px reunan toisto = demo build.py put()
  g.drawImage(c, x, y);
  g.drawImage(c, 0, 0, 1, h, x - p, y, p, h); g.drawImage(c, w - 1, 0, 1, h, x + w, y, p, h);
  g.drawImage(c, 0, 0, w, 1, x, y - p, w, p); g.drawImage(c, 0, h - 1, w, 1, x, y + h, w, p);
};
const atlas = (avain, tee) => {   // -> [u0, v0, u1, v1]
  let q = atlasRuudut.get(avain);
  if (!q) {
    const c = tee(); if (!c) return null;
    q = { c, r: null }; atlasRuudut.set(avain, q);
    const p = pakkaus.lisaa(c.width, c.height);
    if (p) { q.r = [p[0], p[1], c.width, c.height]; piirraAtlasiin(q); atlasVanha = true; }
    else kasvataAtlas();
  }
  const [x, y, w, h] = q.r;
  return [x / atlasKoko, y / atlasKoko, (x + w) / atlasKoko, (y + h) / atlasKoko];
};
let atlasKasvoi = false;
const kasvataAtlas = () => {
  for (;;) {
    atlasKoko *= 2; if (atlasKoko > renderer.capabilities.maxTextureSize) throw new Error('atlas ei mahdu näytönohjaimeen: ' + atlasKoko);
    atlasC = uusiKanvas(atlasKoko, atlasKoko); atlasG = atlasC.getContext('2d'); pakkaus = L.pakkaaja(atlasKoko);
    let ok = true;
    for (const q of atlasRuudut.values()) { const p = pakkaus.lisaa(q.c.width, q.c.height); if (!p) { ok = false; break; } q.r = [p[0], p[1], q.c.width, q.c.height]; piirraAtlasiin(q); }
    if (ok) break;
  }
  atlasTex.dispose(); atlasTex = tekstuuri(atlasC, true); for (const m of Object.values(atlasMats)) m.uniforms.map.value = atlasTex;
  lattiaMuisti = null;
  atlasVanha = true; atlasKasvoi = true;   // vanhat uv:t eivät päde: kaikki geometria uudestaan
};

if (ymparisto.huone3d) {
  H3D = ymparisto.huone3d({ T, e, HUONE, world, materiaali, tekstuuri, uusiKanvas, LAPI, LISA, lahdeKuva: t => lahdeKuva(t), kooste: v => kooste(v), taustakuva: v => kooste(v, true, true), lahde: ymparisto.lahde });
  siivoukset.push(() => H3D.sulje());
}

// ---- huoneen luku -----------------------------------------------------------------------------------------------------------
let W = 64, H = 64, ZK = 16;                    // huoneen leveys, syvyys ja korkeus palikoina (luetaan huoneesta)
const kalusteet = new Map();                    // id -> tietue
let taytto = new Map();                         // onttojen kohtien paikkaus (L.taytot): ruudukon indeksi -> solu, ei pelin kohde
let tunnisteet = new Map(), solut = new Map();  // solut: ruudukon indeksi -> { tyyppi, kind, id }
const tyypit = new Map();                       // "typeId|tila" -> { nimi, kind, tahkot: [3 kanvasta] | null, naytto: kanvas }
const idx = (x, y, z) => x + W * (y + H * z);
const mallista = (o, k) => (o && o.model ? o.model.getValue(k) : undefined);
const peli = () => (!H3D && window.mc5 && window.mc5.tila && window.mc5.tila()) || {};

const lumi = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) { s += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]; n++; } return n ? s / n : 0; };
const kirkasta = (c, k) => { const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height); for (let i = 0; i < d.data.length; i += 4) { d.data[i] *= k; d.data[i + 1] *= k; d.data[i + 2] *= k; } g.putImageData(d, 0, 0); };
let leivottu = null;   // [vasen/ylä, oikea/ylä]: pelin kuvaan leivottu sivuvarjostus, mitataan yksivärisistä palikoista ja poistetaan
const teeTahkot = k => {
  const n = 32, m = 0.035;   // demo build.py face(): inset
  return L.kuutionTahkot(k.c.width, k.c.height).map(([O, U2, V]) => {
    const c = uusiKanvas(n, n), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false;
    const O2 = [O[0] + (U2[0] + V[0]) * m, O[1] + (U2[1] + V[1]) * m], s = 1 - 2 * m;
    g.setTransform(...L.tahkoMuunnos(O2, [U2[0] * s, U2[1] * s], [V[0] * s, V[1] * s], n)); g.drawImage(k.c, 0, 0);
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-over'; g.drawImage(c, 0, 0);   // puoliläpinäkyvät reunat täyteen
    return c;
  });
};
const viimeistele = () => {   // sivuvarjostus pois uusista tyypeistä, kun mittapalikat on nähty
  if (!leivottu) {
    const uni = [...tyypit.values()].filter(t => t.raaka && /^bc_(block_wool|stone)/.test(t.nimi));
    if (!uni.length && !H3D) return;
    const med = a => a.sort((p, q) => p - q)[a.length >> 1];
    leivottu = !uni.length ? [0.858, 0.766] : [med(uni.map(t => lumi(t.raaka[1]) / (lumi(t.raaka[0]) || 1))), med(uni.map(t => lumi(t.raaka[2]) / (lumi(t.raaka[0]) || 1)))];   // muussa huoneessa ei ehkä ole mittapalikkaa: 1167:ssä mitatut luvut (22.12.)
  }
  for (const t of tyypit.values()) if (t.raaka) { kirkasta(t.raaka[1], 1 / leivottu[0]); kirkasta(t.raaka[2], 1 / leivottu[1]); t.tahkot = t.raaka; t.raaka = null; }
};
const kindi = n => /^bc_block_glass/.test(n) ? 'lasi' : /^bc_block_water/.test(n) ? 'vesi' : /^bc_lavarock/.test(n) ? 'laava' : 'kiintea';

let kuutiotVanhat = true, muutVanhat = true;
// Irtaimet: kun huone on kerran rakennettu, muuttunut kaluste irrotetaan koko huoneen verkosta omaksi verkokseen, ja vain se lasketaan uudestaan.
//   Koko huone maksaa satoja millisekunteja tai sekunteja (huone 1219: 1691 kalustetta, 6,9 s, 26.12.2026), ja hissi tai rakentaja muuttaa
//   kalusteita joka luvulla. Vain muissa huoneissa kuin 1167. Koko huoneen rakennus (atlas kasvoi, uudet kappaleet valmistuivat) kokoaa ne takaisin yhteen.
let rakennettu = false;
const irtaimet = new Map(), likaiset = new Set(), siivottavat = new Set();   // id -> oma ryhmä · rakennettavat · poistuneet tai vanhentuneet osumalistoissa
const irrota = r => { poistaVerkosta(r); siivottavat.add(r.id); likaiset.add(r.id); };
let talo = null;   // 1167-katot.js valinta3d: talo, jonka katto ja kameran puoleiset seinät jätetään pois; null = ei mitään
const paivitaTalo = () => {   // true = valinta vaihtui, huone luetaan heti eikä vasta LUKU_MS:n päästä
  const k = window.katot1167, vanha = talo ? talo.avain : '';
  talo = k && k.valinta3d && !cam.silmat ? k.valinta3d(cam.kulma, kamera.position.x, kamera.position.z, kamera.position.y) : null;
  return (talo ? talo.avain : '') !== vanha;
};
const luetut = new Map(), animoituneet = new Set(), elavat = new Map();   // elavat: id -> { c } oman spriten kanvas
const lue = () => {
  const geo = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1); mittakaava = (geo && geo.scale) || 64;
  const hm = e.getFurnitureStackingHeightMap(HUONE); if (hm) { W = hm.width; H = hm.height; }
  const t = peli(), poissa = new Set([...(t.piilotetut || []), ...(t.piilotetutElaimet || [])]);
  const uudet = new Map(), oliot = new Map();
  for (const o of e.getRoomObjects(HUONE, 10) || []) {
    if (!o || poissa.has(o.id) || (o.id < 0 && !mallista(o, 'mc1167_katto'))) continue;
    if (window.katot1167 && window.katot1167.pois3d(o, cam.silmat, talo)) continue;   // 1167-katot.js: katto ja kameran puoleiset seinät pois, kun hahmo on sisällä
    // kaluste, jonka laskurit eivät ole muuttuneet, pitää vanhan tunnisteensa (ei 6000 merkkijonoa joka luvulla)
    const w = luetut.get(o.id), ml = o.model && o.model.updateCounter;
    if (w && w.o === o && w.uc === o.updateCounter && w.ml === ml && (!w.anim || w.an === o.visualization.updateSpriteCounter)) { uudet.set(o.id, w.t); oliot.set(o.id, w.q); continue; }
    const loc = o.getLocation && o.getLocation(); if (!loc) continue;
    const d = (o.getDirection && o.getDirection() && o.getDirection().x) || 0, tila = o.getState ? o.getState(0) : 0, laji = L.laji(o.type);
    if (laji === 'ohita') continue;
    // levyillä animaatio vaihtaa kuvaa (updateSpriteCounter); palikoilla ei seurata sitä (valosävytys kasvattaisi sitä koko ajan)
    // palikka, jonka tyypiltä kuva vielä puuttuu, luetaan uudestaan kun sen spritet muuttuvat
    const ennen = kalusteet.get(o.id), vailla = !ennen || (ennen.tyyppi ? !(tyypit.get(ennen.tyyppi) || {}).tahkot : !ennen.kuva);
    const anim = o.visualization && (vailla || laji === 'levy' || laji === 'vilja') ? o.visualization.updateSpriteCounter : 0;
    const t_ = [laji, loc.x, loc.y, loc.z, d, tila, o.type].join(), q = { o, loc: { x: loc.x, y: loc.y, z: loc.z }, d, tila, laji };
    // vain kuvan muutos (animaatio): ei rakenneta huonetta uudestaan, vaan kaluste siirtyy omaksi spritekseen
    if (w && w.paikka === t_ && ennen && ennen.kuva && anim !== w.an) animoituneet.add(o.id);
    // sama paikka ja tila, kuva jo saatu: vanha tunniste jää, muuten jokainen kaluste näyttäisi kerran muuttuneelta, kun sen laskuri nousee
    uudet.set(o.id, HOTELLI && !vailla && w && w.paikka === t_ ? w.t : t_ + (vailla ? ',' + anim : '')); oliot.set(o.id, q);
    luetut.set(o.id, { o, uc: o.updateCounter, ml, anim: !!anim, an: anim, paikka: t_, t: uudet.get(o.id), q });
  }
  for (const id of animoituneet) {
    const rr = kalusteet.get(id); if (!rr) continue;
    const k = kooste(rr.o.visualization, false);
    if (k === undefined || k === rr.kuva) continue;   // laskuri nousee myös ilman uutta kuvaa (valosävytys, mallin päivitys): kaluste pysyy kappaleena
    const eka = !rr.elava; rr.elava = true;
    if (k) rr.kuva = k;
    if (eka) { if (HOTELLI && rakennettu) irrota(rr); else muutVanhat = true; }
  }
  for (const r of kalusteet.values()) if (r.elava && r.kuva && !paivitaLiike(r)) katso(r, true);   // animaation kopio samaan tahtiin kuin oma kuva
  const eka = animoituneet.size > 0; animoituneet.clear();
  const m = L.muutokset(tunnisteet, uudet), odottaa = r => r.vajaa || r.kesken || !r.kuva && !r.tyyppi, irto = HOTELLI && rakennettu && !atlasKasvoi && !(kuvaSaapui && [...kalusteet.values()].some(r => !irtaimet.has(r.id) && odottaa(r)));
  const uudestaan = (atlasKasvoi || kuvaSaapui) && !irto, saapui = kuvaSaapui && irto; atlasKasvoi = false; kuvaSaapui = false;
  tunnisteet = uudet;
  if (!m.n && !uudestaan && !saapui) return eka && muutVanhat;
  lattiaMuisti = null;
  for (const id of m.poistettu) { const v = kalusteet.get(id); if (v) vapautaKloonit(v.o); if ((v || {}).laji === 'kuutio') kuutiotVanhat = true; else if (irto) { if (v) poistaVerkosta(v); siivottavat.add(id); likaiset.delete(id); } else muutVanhat = true; kalusteet.delete(id); }
  const kasiteltavat = uudestaan ? [...oliot.keys()] : [...m.lisatty, ...m.muuttunut];
  if (saapui) { const on = new Set(kasiteltavat); for (const id of irtaimet.keys()) if (!on.has(id) && oliot.has(id) && odottaa(kalusteet.get(id))) kasiteltavat.push(id); }
  for (const id of kasiteltavat) {
    const q = oliot.get(id), o = q.o, vanha = kalusteet.get(id);
    const ruutuja = v => (Number.isFinite(+v) ? Math.max(1, Math.round(+v)) : 1), sx = ruutuja(mallista(o, 'furniture_size_x') || 1), sy = ruutuja(mallista(o, 'furniture_size_y') || 1), kaanto = Math.round(q.d / 45) % 4 === 2;
    if (vanha && vanha.o !== o) vapautaKloonit(vanha.o);
    const r = { id, o, laji: q.laji, nimi: luokkaNimi(o), x: q.loc.x, y: q.loc.y, z: q.loc.z, d: q.d, tila: q.tila, sx: kaanto ? sy : sx, sy: kaanto ? sx : sy, typeId: Number(mallista(o, 'furniture_type_id')) || 0, kuva: null, elava: !!(vanha && vanha.elava), kierto: vanha ? vanha.kierto : undefined };
    if (r.laji === 'kuutio') {
      r.tyyppi = r.typeId + '|' + r.tila + '|' + o.type;
      let ty = tyypit.get(r.tyyppi); if (!ty) tyypit.set(r.tyyppi, ty = { nimi: r.nimi, kind: kindi(r.nimi), tahkot: null, raaka: null });
      if (!ty.tahkot && !ty.raaka) { const k = kooste(o.visualization); if (k && k.c.width >= 48) ty.raaka = teeTahkot({ c: yhdista(k) }); }   // 64 px:n palikka; kapeampi = vajaa kuva
      kuutiotVanhat = true;
    } else {
      const k = kooste(o.visualization); r.vajaa = !k; r.kuva = k || (vanha && vanha.kuva) || null;
      if (H3D && r.laji === 'levy' && H3D.matto(r)) r.laji = 'lattia';
      if (irto) { if (vanha) poistaVerkosta(vanha); siivottavat.add(id); likaiset.add(id); } else muutVanhat = true;
    }
    kalusteet.set(id, r);
  }
  viimeistele();
  return true;
};
// Peittyvät palikat (1167-kevennys.js) eivät piirry hotellissa, joten niiden tyypiltä voi puuttua kuva: kevennys hetkeksi pois.
let kevennysAjettu = false, kevennysPalautus = false;
const haeKatkotut = () => {
  const k = window.kevennys1167; if (kevennysAjettu || !k || !k.paalle || !k.tila().paalla || ![...tyypit.values()].some(t => !t.tahkot)) return;
  kevennysAjettu = true; kevennysPalautus = true; k.paalle(false);
  requestAnimationFrame(() => requestAnimationFrame(() => { if (!kiinni) { kuvaSaapui = true; try { paivita(); } catch (x) { virhe('kevennys', x); } } if (kevennysPalautus) { kevennysPalautus = false; k.paalle(true); } }));
};
siivoukset.push(() => { if (kevennysPalautus && window.kevennys1167) window.kevennys1167.paalle(true); kevennysPalautus = false; });

// ---- 3D-mallit -----------------------------------------------------------------------------------------------------------------
// Mallin värit kalusteen omasta kuvasta: peitto = yleisin värillinen pikseli, valkoinen = yleisin vaalea harmaa. Sängyssä *9 mitattu
//   #d33e16 ja #f9f9f9; kirjavuuden ja vaaleuden rajat (60, 200) erottavat ne mustasta ääriviivasta ja varjosävyistä. null = ei löytynyt.
const varitMuisti = new WeakMap();
const mallivarit = k => {
  let q = varitMuisti.get(k.c);
  if (q !== undefined) return q;
  const d = k.c.getContext('2d').getImageData(0, 0, k.c.width, k.c.height).data, maarat = { peitto: new Map(), valkoinen: new Map() };
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 250) continue;
    const ala = Math.min(d[i], d[i + 1], d[i + 2]), m = Math.max(d[i], d[i + 1], d[i + 2]) - ala > 60 ? maarat.peitto : ala > 200 ? maarat.valkoinen : null;
    const v = '#' + ((1 << 24) | (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]).toString(16).slice(1);
    if (m) m.set(v, (m.get(v) || 0) + 1);
  }
  const yleisin = m => [...m].sort((a, b) => b[1] - a[1])[0];
  const p = yleisin(maarat.peitto), v = yleisin(maarat.valkoinen);
  varitMuisti.set(k.c, q = p && v ? { peitto: p[0], valkoinen: v[0] } : null);
  return q;
};
const variUv = vari => atlas('m:' + vari, () => { const c = uusiKanvas(8, 8), g = c.getContext('2d'); g.fillStyle = vari; g.fillRect(0, 0, 8, 8); return c; });
const mallina = r => { const m = L.malli(r.nimi), v = m && r.kuva && mallivarit(r.kuva); return v ? { m, v } : null; };
let malliOsumat = [];   // mallien osumalaatikot (koko kaluste): { a, b, kohde }

// ---- geometria ----------------------------------------------------------------------------------------------------------------
// Tahkot: normaali, neljä kulmaa (vas-ylä, oik-ylä, oik-ala, vas-ala), tekstuuri, suuntavarjostus (demo.js FACES)
const TAHKOT = [
  { n: [0, 1, 0], c: [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], t: 0, s: 1.0 },
  { n: [0, 0, 1], c: [[0, 1, 1], [1, 1, 1], [1, 0, 1], [0, 0, 1]], t: 1, s: 0.72 },
  { n: [1, 0, 0], c: [[1, 1, 1], [1, 1, 0], [1, 0, 0], [1, 0, 1]], t: 2, s: 0.84 },
  { n: [0, 0, -1], c: [[1, 1, 0], [0, 1, 0], [0, 0, 0], [1, 0, 0]], t: 1, s: 0.72 },
  { n: [-1, 0, 0], c: [[0, 1, 0], [0, 1, 1], [0, 0, 1], [0, 0, 0]], t: 2, s: 0.84 },
  { n: [0, -1, 0], c: [[0, 0, 1], [1, 0, 1], [1, 0, 0], [0, 0, 0]], t: 1, s: 0.55 },
];
const tyhja = () => ({ p: [], u: [], n: [], s: [], i: [], k: [] });
// Kasvava tyypitetty taulukko isoille verkoille (huone 1219: noin miljoona kolmiota): tavallinen taulukko maksoi lisätessä ja uudestaan puskuriksi muutettaessa.
//   Paikat 64-bittisinä: kohoumat vertaa korkeuksia 1e-6:n tarkkuudella.
class Lista {
  constructor(Tyyppi) { this.d = new Tyyppi(1024); this.length = 0; }
  tila(n) { const alku = this.length, loppu = alku + n; if (loppu > this.d.length) { const u = new this.d.constructor(Math.max(loppu, this.d.length * 2)); u.set(this.d.subarray(0, alku)); this.d = u; } this.length = loppu; return alku; }
  valmis() { return this.d.subarray(0, this.length); }
}
const iso = () => ({ p: new Lista(Float64Array), u: new Lista(Float32Array), n: new Lista(Float32Array), s: new Lista(Float32Array), i: new Lista(Uint32Array), k: [], iso: true });
const paikat = b => b.p.d || b.p;
const nelio = (b, kulmat, uv, n, s) => {
  if (b.iso) {
    const base = b.p.length / 3, p = b.p.tila(12), P = b.p.d, u = b.u.tila(8), U = b.u.d, m = b.n.tila(12), N = b.n.d, j = b.s.tila(4), i = b.i.tila(6), I = b.i.d;
    for (let k = 0; k < 4; k++) {
      const c = kulmat[k]; P[p + k * 3] = c[0]; P[p + k * 3 + 1] = c[1]; P[p + k * 3 + 2] = c[2]; N[m + k * 3] = n[0]; N[m + k * 3 + 1] = n[1]; N[m + k * 3 + 2] = n[2]; b.s.d[j + k] = s;
      U[u + k * 2] = k === 1 || k === 2 ? uv[2] : uv[0]; U[u + k * 2 + 1] = k > 1 ? uv[3] : uv[1];
    }
    I[i] = base; I[i + 1] = base + 2; I[i + 2] = base + 1; I[i + 3] = base; I[i + 4] = base + 3; I[i + 5] = base + 2; return;
  }
  const [u0, v0, u1, v1] = uv, base = b.p.length / 3, uvs = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  kulmat.forEach((p, k) => { b.p.push(...p); b.u.push(...uvs[k]); b.n.push(...n); b.s.push(s); });
  b.i.push(base, base + 2, base + 1, base, base + 3, base + 2);
};
const verkko = (ryhma, b, mat, levy) => {
  if (!b.i.length) return;
  let g = b.geometria;   // saman verkon eri vaiheet (peittävä, läpikuultava) piirtävät samat puskurit
  if (!g) {
    g = b.geometria = new T.BufferGeometry(); const f = (q, n) => new T.Float32BufferAttribute(q.valmis ? q.valmis() : q, n);
    g.setAttribute('position', f(b.p, 3)); g.setAttribute('uv', f(b.u, 2));
    if (levy) g.setAttribute('kulma', f(b.k, 4)); else g.setAttribute('normaali', f(b.n, 3));
    if (b.nousut) { const a = new Float32Array(b.p.length / 3); for (const [i, j, n] of b.nousut) a.fill(n, i, j); g.setAttribute('nousu', new T.BufferAttribute(a, 1)); }
    g.setAttribute('varjo', f(b.s, 1)); g.setIndex(b.i.valmis ? new T.BufferAttribute(b.i.d.slice(0, b.i.length), 1) : b.i); b.puskurit = [levy ? g.attributes.kulma : g.attributes.position];
  }
  const me = new T.Mesh(g, mat); me.frustumCulled = false; ryhma.add(me); return me;
};
const tyhjenna = r => { for (const m of [...r.children]) { r.remove(m); m.geometry.dispose(); } };
const kuutioRyhma = new T.Group(), muuRyhma = new T.Group(), irtoRyhma = new T.Group(); world.add(kuutioRyhma, muuRyhma, irtoRyhma);
// Verkkojen lähtölistat vapaaksi. Paikat jäävät näkyviin verkon omasta puskurista: kohoumat ja kalusteen irrotus tarvitsevat ne.
const tiivista = b => { if (b.puskurit) { b.p = b.puskurit[0].array; b.geometria = b.u = b.n = b.s = b.i = b.k = b.nousut = null; } };
const poistaIrtain = id => { const g = irtaimet.get(id); if (g) { tyhjenna(g); irtoRyhma.remove(g); irtaimet.delete(id); } };
// Kaluste pois verkosta: oma ryhmä kokonaan, koko huoneen verkossa sen kulmat samaan pisteeseen (muut kalusteet pysyvät paikoillaan puskurissa).
const poistaVerkosta = r => {
  if (irtaimet.has(r.id)) poistaIrtain(r.id);
  else {
    for (const [b, a, z] of r.palat || []) for (const q of b.puskurit || []) {
      const n = q.itemSize; q.array.fill(0, a * n, z * n);
      if (n === 3) q.addUpdateRange(a * n, (z - a) * n); else q.clearUpdateRanges();   // levyn puskuri viedään aina kokonaan (kaannaKuva)
      q.needsUpdate = true;
    }
    for (const m of [...muuRyhma.children]) if (m.kaluste === r.id) { muuRyhma.remove(m); m.geometry.dispose(); }
  }
  r.palat = null;
  for (const M of [kappaleRuudut, kplRuudut]) for (const a of jalanRuudut(r)) { const v = M.get(a), i = v ? v.indexOf(r) : -1; if (i >= 0) v.splice(i, 1); }
};
const rakennaKuutiot = () => {
  kuutiotVanhat = false; solut = new Map(); let zm = 1;
  const lista = [];
  for (const r of kalusteet.values()) {
    if (r.z + 1 > zm) zm = r.z + 1;
    if (r.laji !== 'kuutio') continue;
    const x = Math.round(r.x), y = Math.round(r.y), z = Math.round(r.z); if (x < 0 || y < 0 || z < 0 || x >= W || y >= H) continue;
    const ty = tyypit.get(r.tyyppi); solut.set(idx(x, y, z), { id: r.id, kind: ty.kind, x, y, z, Z: r.z, ty, avain: r.tyyppi, lapi: r.id < 0 });   // lapi: skriptin katto, klikkaus menee läpi
  }
  ZK = Math.ceil(zm) + 4;   // 4 = ilmaa ylimmän palikan yllä valotekstuurissa (hahmo on noin 3 palikkaa)
  // paikkaus: louhitutkin (piilotetut) palikat lasketaan mukaan, joten louhitun alta näkyy maa eikä tyhjä
  const palikat = [], vesi = n => kindi(n) === 'vesi';
  for (const r of kalusteet.values()) if (r.laji === 'kuutio') palikat.push({ x: Math.round(r.x), y: Math.round(r.y), z: Math.round(r.z), typeId: r.typeId, nimi: r.nimi, vesi: vesi(r.nimi), avain: r.tyyppi });
  for (const id of peli().piilotetut || []) {
    const o = e.getRoomObject && e.getRoomObject(HUONE, id, 10), l = o && o.getLocation();
    if (l && L.laji(o.type) === 'kuutio') palikat.push({ x: Math.round(l.x), y: Math.round(l.y), z: Math.round(l.z), typeId: Number(mallista(o, 'furniture_type_id')) || 0, nimi: luokkaNimi(o), vesi: vesi(luokkaNimi(o)), avain: null });
  }
  // veden, puulattian, lasin ja laavan alle tulee multaa (eivät ole maa-ainetta); multa otetaan ruohottomana (tila 1), ettei sivuihin tule ruohoraitoja
  const tyypista = ehto => [...tyypit].find(([k, t]) => t.tahkot && ehto(k, t));
  const multa = tyypista((k, t) => t.nimi === 'bc_terra' && k.split('|')[1] === '1') || tyypista((k, t) => t.nimi === 'bc_terra');
  const ruoho = tyypista((k, t) => t.nimi === 'bc_terra' && k.split('|')[1] === '0') || multa;   // ruohopintainen (tila 0)
  taytto = new Map();
  for (const q of L.taytot(palikat)) {
    const p = q.lahde, i = idx(q.x, q.y, q.z); if (solut.has(i) || q.x < 0 || q.y < 0 || q.x >= W || q.y >= H || q.z < 0) continue;
    const avain = q.pinta && ruoho ? ruoho[0] : (p.vesi || /^(bc_terra|woodblock|bc_block_glass|bc_lavarock)/.test(p.nimi) || !p.avain) && multa ? multa[0] : p.avain, ty = avain && tyypit.get(avain); if (!ty) continue;
    taytto.set(i, { kind: 'kiintea', x: q.x, y: q.y, z: q.z, Z: q.z, ty, avain });
  }
  const b = { kiintea: tyhja(), laava: tyhja(), vesi: tyhja(), lasi: tyhja() };
  const peittaa = s => !!s && (s.kind === 'kiintea' || s.kind === 'laava');
  const kuutioUv = new Map();
  const naapuri = (x, y, z) => x < 0 || y < 0 || z < 0 || x >= W || y >= H ? null : solut.get(idx(x, y, z)) || taytto.get(idx(x, y, z));
  for (const s of [...solut.values(), ...taytto.values()]) {
    if (!s.ty.tahkot) continue;
    let uv = kuutioUv.get(s.avain);
    if (!uv) kuutioUv.set(s.avain, uv = s.ty.tahkot.map((c, i) => atlas('t:' + s.avain + ':' + i, () => c)));
    for (const f of TAHKOT) {
      // maailman (x, y, z) = huoneen (x, z, y)
      const q = naapuri(s.x + f.n[0], s.y + f.n[2], s.z + f.n[1]);
      if (s.z + f.n[1] < 0 || peittaa(q) || (q && (s.kind === 'vesi' || s.kind === 'lasi') && q.kind === s.kind)) continue;
      nelio(b[s.kind], f.c.map(c => [s.x + c[0], s.Z + c[1], s.y + c[2]]), uv[f.t], f.n, s.kind === 'laava' ? -1 : f.s);
    }
  }
  tyhjenna(kuutioRyhma);
  verkko(kuutioRyhma, b.kiintea, atlasMats.kiintea); verkko(kuutioRyhma, b.laava, atlasMats.kiintea);
  const v = verkko(kuutioRyhma, b.vesi, atlasMats.vesi); if (v) v.renderOrder = 2;
  const l = verkko(kuutioRyhma, b.lasi, atlasMats.lasi); if (l) l.renderOrder = 3;
};
const lattiaKuva = r => {   // ruudun tason käänteisprojektio (demo build.py FLAT)
  const k = r.kuva, c = uusiKanvas(r.sx * 32, r.sy * 32), g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  const cx = -k.l, cy = -16 - k.t;
  g.setTransform(0.5, -0.5, 1, 1, -(0.5 * cx + cy), 0.5 * cx - cy); g.drawImage(yhdista(k), 0, 0);
  return c;
};
const aitaKuva = k => { const lahde = yhdista(k);   // aidan sarakkeet maan tasoon (demo build.py FENCE)
  const w = k.c.width, a = k.l > -32 ? 0.5 : -0.5, hs = [];
  for (let i = 0; i < w; i++) hs.push(a * (k.l + i) - 16 - k.t);
  const h = Math.max(1, Math.floor(Math.max(...hs)) + 1), c = uusiKanvas(w, h), g = c.getContext('2d');
  for (let i = 0; i < w; i++) g.drawImage(lahde, i, 0, 1, k.c.height, i, Math.round(h - 1 - hs[i]), 1, k.c.height);
  return c;
};
const elaimet = () => (window.mc5 && window.mc5.luokat && window.mc5.luokat.elain) || [];
// Kalusteet kappaleina (3d-kalusteet-kytkenta.js): vain kun avaaja antaa ymparisto.kalusteet; 1167:ssä null.
const KAPPALEET = ymparisto.kalusteet ? ymparisto.kalusteet({ uusiKanvas, uusiKopio, paivitaKopio, klooni, vapautaKloonit, kooste, mittakaava: () => mittakaava, valmis: () => {
  const odottavat = [...kalusteet.values()].filter(r => r.kesken || r.vajaa);
  if (!HOTELLI || !rakennettu || !odottavat.length || odottavat.some(r => !irtaimet.has(r.id))) muutVanhat = true; else for (const r of odottavat) likaiset.add(r.id);
} }) : null;
if (KAPPALEET) siivoukset.push(() => KAPPALEET.sulje()); siivoukset.push(() => { for (const id of [...irtaimet.keys()]) poistaIrtain(id); });
let esiLista = [];     // [tietue, kierto]: kuvat, jotka tehdään valmiiksi joutoajalla (esiJatka)
// Jokaisella litteällä kalusteella on oma suuntansa r.kierto (0..3) sen mukaan, mistä kamera katsoo juuri sitä. Kuvan pystysuora on ruudun
//   pystysuora, joten suunta on se lattian suunta, joka esineen kohdalla osoittaa ruudulla suoraan alas: linja esineestä kameraan, ja
//   ylhäältä katsottaessa kamera siirtyy laskussa taakse h * tan(kallistus) (suoraan ylhäältä kaikilla sama suunta). Kameran takana ei muutu.
let suuntaiset = [], levyVerkot = [], lisaVerkko = null, tasoVerkko = null, malliVerkko = null, kameraValmis = false;
const kiertoKamerasta = r => {
  const m = kamera.matrixWorld.elements, p = kamera.position, h = p.y - r.z, dx = p.x - r.x - r.sx / 2, dy = p.z - r.y - r.sy / 2;   // m[8..10] = kohti katsojaa
  if (!kameraValmis || dx * m[8] + h * m[9] * ZS * ZS + dy * m[10] <= 0) return r.kierto === undefined ? L.kameranKierto(cam.kulma) : r.kierto;
  const s = h * m[9] * ZS * ZS / (m[8] * m[8] + m[10] * m[10]);
  return L.esineenKierto(dx + m[8] * s, dy + m[10] * s, r.kierto);
};
const levynKulmat = (k, u, n, [u0, v0, u1, v1], w, h, nosto, sivu, maa, eteen) => {   // yhden levyn kuusi kulmaa (ylä-, keski- ja alarivi) taulukoihin kärjestä n alkaen
  const keski = Math.min(1, Math.max(0, (VARA - eteen * NOJA - nosto) / h));
  for (let i = 0; i < 6; i++) { const oik = i & 1, y = i < 2 ? 1 : i < 4 ? keski : 0, q = (n + i) * 2, p = (n + i) * 4; k[p] = (oik ? w / 2 : -w / 2) + sivu; k[p + 1] = nosto + y * h; k[p + 2] = maa; k[p + 3] = eteen; u[q] = oik ? u1 : u0; u[q + 1] = v1 + (v0 - v1) * y; }
};
// Suunta vaihtui: vain tämän kalusteen kuva vaihtuu paikallaan verkossa. true = huone pitää rakentaa uudestaan (atlas kasvoi tai lisäävä kerros tuli tai lähti).
const kaannaKuva = r => {
  if (r.kappale) return false;
  katso(r, !!r.elava); r.suunnat |= 1 << r.kierto;
  if (r.elava) return false;   // piirtyy omana spritenään (paivitaElavat)
  if (atlasKasvoi || !r.nakyma || !r.levy || !!r.nakyma.k.lisa !== (r.levy.lisa >= 0)) return true;
  const { k: n, ox, maa, nosto, taso } = r.nakyma, o = r.levy.osuma;
  esiAtlas('b:' + n.avain, n.c); if (n.lisa) esiAtlas('bl:' + n.avain, n.lisa);
  const uv = atlas('b:' + n.avain, () => n.c), luv = n.lisa && atlas('bl:' + n.avain, () => n.lisa); if (atlasKasvoi) return true;
  o.sivu = ox * SX; o.w = n.c.width * SX; o.h = n.c.height * SY; o.nosto = nosto * SY; o.maa = maa; o.c = n.c;
  const { levyt, lisa } = r.levy.verkot;
  for (const v of n.lisa ? [...levyt, lisa] : levyt) {
    const g = v.geometry.attributes, l = v === lisa; g.kulma.clearUpdateRanges();
    levynKulmat(g.kulma.array, g.uv.array, l ? r.levy.lisa : r.levy.alku, l ? luv : uv, o.w, o.h, o.nosto, o.sivu, maa, taso - maa); g.kulma.needsUpdate = g.uv.needsUpdate = true;
  }
  return false;
};
const paivitaSuunnat = () => {
  let uudestaan = false;
  for (let i = 0; i < suuntaiset.length; i++) { const r = suuntaiset[i], k = kiertoKamerasta(r); if (k !== r.kierto) { r.kierto = k; if (kaannaKuva(r)) { if (HOTELLI && !atlasKasvoi) irrota(r); else uudestaan = true; } } }
  if (uudestaan) { muutVanhat = true; if (atlasKasvoi) kuutiotVanhat = true; }
  if (uudestaan || likaiset.size) { if (rakenna(true)) paivitaValo(true); }
};
let levyOsumat = [];   // atlaksen levyt säteen osumaa varten: { id, p, w, h, nosto, c, ruutu }
// Liikkuva kaluste paikallaan pysyvänä pintana: oma verkko ja oma kangas, jonka kuva vaihtuu (3d-kalusteet-kytkenta.js liikkuva).
const pintaMats = new Map();   // kangas -> { tex, m: [materiaali kaistaa kohti] }
const pintaMat = (c, kaista) => {
  let q = pintaMats.get(c); if (!q) pintaMats.set(c, q = { tex: tekstuuri(c, false), m: [] });
  if (!q.m[kaista]) { q.m[kaista] = materiaali('palikka', q.tex, Object.assign({ side: T.DoubleSide }, kaista === 2 ? LAPI : kaista === 3 ? LISA : {})); q.m[kaista].uniforms.kaista = { value: kaista }; }
  return q.m[kaista];
};
const vapautaPinnat = kaytossa => { for (const [c, q] of pintaMats) if (!kaytossa.has(c)) { q.tex.dispose(); for (const m of q.m) if (m) m.dispose(); pintaMats.delete(c); } };
siivoukset.push(() => vapautaPinnat(new Set()));
function paivitaLiike(r) {   // true = kaluste on pinta, eikä siitä tarvita kameraan kääntyvää kuvaa
  if (!r.kappale || !KAPPALEET || !KAPPALEET.paivita) return false;   // vanha nappi (sivu auki ennen päivitystä) ei tunne liikkuvia: ne jäävät kuviksi
  const m = KAPPALEET.paivita(r); if (m) for (const c of [m.c, m.lisa]) { const q = c && pintaMats.get(c); if (q) q.tex.needsUpdate = true; }
  return true;
}
// Päällekkäiset kappaleet: hotelli piirtää ylemmän alemman päälle, mutta kappaleen muoto on arvio kuvasta, ja alemman reuna voi työntyä ylemmän eteen.
//   Kohouma = paljonko säteen pitää nousta, jotta ylempi (r) tulee avauskulmasta alemman (o) eteen siellä, missä ne osuvat samaan kohtaan ruudulla.
//   Alemman selkä tai katto, joka on avauskulmasta ylemmän takana, ei nosta mitään ja peittää sen siis takaa katsottuna.
const RASTI = 4;   // hotellin pikseliä: tällä tarkkuudella osumat etsitään
const jalki = r => {   // ruudun kohta -> kappaleen etäisyys kohti katsojaa: [taaimmainen, etummainen]
  if (r.jalki) return r.jalki; const M = r.jalki = new Map();
  for (const [b, a, z] of r.osat) for (let i = a, Q = paikat(b); i < z; i += 4) {
    const P = j => { const k = (i + j) * 3, x = Q[k], y = Q[k + 2]; return [(x - y) * 32, (x + y) * 16 - Q[k + 1] * 32, (x + y) * Math.SQRT1_2]; }, [p, q, t, u] = [P(0), P(1), P(2), P(3)];
    const n = Math.ceil(Math.max(Math.hypot(q[0] - p[0], q[1] - p[1]), Math.hypot(t[0] - u[0], t[1] - u[1])) / RASTI) || 1, m = Math.ceil(Math.max(Math.hypot(u[0] - p[0], u[1] - p[1]), Math.hypot(t[0] - q[0], t[1] - q[1])) / RASTI) || 1;
    for (let c = 0; c <= n; c++) for (let d = 0; d <= m; d++) {
      const g = c / n, h = d / m, [X, Y, S] = [0, 1, 2].map(j => (p[j] * (1 - g) + q[j] * g) * (1 - h) + (u[j] * (1 - g) + t[j] * g) * h), av = Math.floor(X / RASTI) * 65536 + Math.floor(Y / RASTI), e = M.get(av);
      if (!e) M.set(av, [S, S]); else { if (S < e[0]) e[0] = S; if (S > e[1]) e[1] = S; }
    }
  }
  return M;
};
const rajaY = r => {   // piirretyn kappaleen [alin, ylin] korkeus
  if (!r.rajaY) { let a = Infinity, y = -Infinity; for (const [b, i, z] of r.osat) for (let k = i, Q = paikat(b); k < z; k++) { const v = Q[k * 3 + 1]; if (v < a) a = v; if (v > y) y = v; } r.rajaY = [a, y]; }
  return r.rajaY;
};
// Kumpi on hotellissa päällä siinä, missä kuvat osuvat päällekkäin: kerrosten suorakaiteet hotellin syvyyksillä, suurempi yhteinen ala ratkaisee.
const paalla2D = (r, o) => {
  const sx = ((r.x - r.y) - (o.x - o.y)) * 32, sy = ((r.x + r.y) - (o.x + o.y)) * 16 - (r.z - o.z) * 32, ero = (r.x + r.y - o.x - o.y) * Math.SQRT1_2 + (r.z - o.z) * 0.00712; let ala = 0;
  for (const p of r.kuva.kerrokset) for (const q of o.kuva.kerrokset) {
    const w = Math.min(p.x + sx + p.w, q.x + q.w) - Math.max(p.x + sx, q.x), h = Math.min(p.y + sy + p.h, q.y + q.h) - Math.max(p.y + sy, q.y);
    if (w > 0 && h > 0) ala += ero - p.syv + q.syv > 0 ? w * h : -w * h;
  }
  return ala > 0;
};
const jalanRuudut = r => { const t = []; for (let i = 0; i < r.sx; i++) for (let j = 0; j < r.sy; j++) t.push(Math.round(r.x + i) + ',' + Math.round(r.y + j)); return t; };
let kplRuudut = new Map();   // ruutu -> kaikki kappaleet, joiden jalanjälki osuu siihen
const kohoumat = kpl => {
  const ruudut = kplRuudut, omat = jalanRuudut, avatut = new Set(kpl);
  kpl.sort((a, b) => a.z - b.z);
  for (const r of kpl) {
    let nousu = 0; const nahty = new Set();
    for (const a of omat(r)) for (const o of ruudut.get(a) || []) if (!nahty.has(o)) {
      nahty.add(o); if (!(o.z < r.z) || !paalla2D(r, o)) continue;
      if (r.palikka && o.palikka && !o.nousu && rajaY(o)[1] <= rajaY(r)[0] + 1e-6) continue;   // alempi loppuu ylemmän pohjaan: se ei voi olla edessä mistään yläpuolelta, ja torni kasvattaisi nousua kerros kerrokselta. 1e-6 = liukulukujen pyöristys
      avatut.add(o); const A = jalki(r), B = jalki(o); let ero = 0; for (const [k, e] of A) { const q = B.get(k); if (q && q[1] > e[1]) ero = Math.max(ero, q[1] - e[1]); }
      if (ero) nousu = Math.max(nousu, (ero + 0.02) * SADE_NOUSU + (o.nousu || 0));   // 0,02 ruutua: selvästi edessä, ei samassa tasossa
    }
    r.nousu = nousu; if (nousu) for (const [b, a, z] of r.osat) (b.nousut || (b.nousut = [])).push([a, z, nousu]);
    for (const a of omat(r)) { const q = ruudut.get(a); if (q) q.push(r); else ruudut.set(a, [r]); }
  }
  for (const r of avatut) { r.jalki = null; if (r.palikka) rajaY(r); }   // raja jää muistiin tarkkana: verkon puskuri on 32-bittinen
};
const rakennaMuut = () => {
  muutVanhat = false; levyOsumat = []; malliOsumat = []; suuntaiset = []; kappaleRuudut = new Map(); kplRuudut = new Map(); likaiset.clear(); siivottavat.clear();
  if (H3D) H3D.matot([...kalusteet.values()].filter(r => r.laji === 'lattia'));
  const { kaantyvat, verkot } = kokoa([...kalusteet.values()], muuRyhma, {});
  for (const id of [...irtaimet.keys()]) poistaIrtain(id);
  ({ levyt: levyVerkot, lisa: lisaVerkko, taso: tasoVerkko, malli: malliVerkko } = verkot); siivoaPinnat(); rakennettu = true; mittaus.rakennuksia++;
  // kappaleiden ollessa kesken ei vielä: ne korvaavat osan kuvista, ja valmistuminen rakentaa tämän uudestaan
  esiLista = KAPPALEET && (KAPPALEET.tila() || {}).jonossa ? [] : [1, 3, 2].flatMap(n => kaantyvat.map(r => [r, (r.kierto + n) % 4]).filter(([r, k]) => !(r.suunnat & 1 << k)));
};
const siivoaPinnat = () => vapautaPinnat(new Set([muuRyhma, ...irtaimet.values()].flatMap(g => g.pinnat || [])));
const rakennaIrtaimet = () => {
  const vuoro = {};   // sijoitukset lasketaan kerran koko vuorolle
  // pino muuttui: myös ne kalusteet, joiden korkeus tai nosto riippui muuttuneesta (alempi palikka piirretään ylemmän pohjaan asti)
  if (KAPPALEET && KAPPALEET.sijoita) for (const id of KAPPALEET.sijoita(kalusteet, vuoro)) { const r = kalusteet.get(id); if (r && !likaiset.has(id)) irrota(r); }
  const lista = [...likaiset].map(id => kalusteet.get(id)).filter(Boolean), pois = new Set([...siivottavat, ...likaiset]); likaiset.clear(); siivottavat.clear();
  const jaa = l => !pois.has(l.kohde.kaluste);
  levyOsumat = levyOsumat.filter(jaa); malliOsumat = malliOsumat.filter(jaa); suuntaiset = suuntaiset.filter(r => !pois.has(r.id)); esiLista = esiLista.filter(([r]) => !pois.has(r.id));
  if (H3D && lista.some(r => r.laji === 'lattia')) H3D.matot([...kalusteet.values()].filter(r => r.laji === 'lattia'));
  for (const r of lista.sort((a, b) => a.z - b.z)) {   // alhaalta ylös: ylempi lukee alemman kohouman
    poistaIrtain(r.id); const g = new T.Group(); kokoa([r], g, vuoro); irtoRyhma.add(g); irtaimet.set(r.id, g);
  }
  siivoaPinnat();
};
// Kalusteet yhteen ryhmään. Palauttaa kameraan kääntyvät kuvat ja verkot; r.palat = kalusteen kulmat kussakin verkossa (poistaVerkosta).
const kokoa = (lista, ryhma, vuoro) => {
  const liikkuvat = [], pintaLisat = tyhja(), tasot = lista.length > 1 ? iso() : tyhja(), levyt = tyhja(), lisat = tyhja(), mallit = lista.length > 1 ? iso() : tyhja(), el = elaimet(), kaantyvat = [];
  const levy = (p, uv, w, h, nosto, s, sivu = 0, b = levyt, maa = 0, eteen = 0) => {
    const base = b.p.length / 3; levynKulmat(b.k, b.u, base, uv, w, h, nosto, sivu, maa, eteen);
    for (let i = 0; i < 6; i++) { b.p.push(...p); b.s.push(s); }
    for (const a of [base, base + 2]) b.i.push(a, a + 3, a + 1, a, a + 2, a + 3); return base;
  };
  const kuvina = [], kpl = [], verkot = { levyt: [], lisa: null, taso: null, malli: null }, kaikki = [mallit, tasot, pintaLisat, levyt, lisat], karjet = () => kaikki.map(b => b.p.length / 3);   // ensin kappaleet, sitten kuvat
  const merkitse = (r, alku) => { kaikki.forEach((b, i) => { const z = b.p.length / 3; if (z > alku[i]) (r.palat || (r.palat = [])).push([b, alku[i], z]); }); };
  let edellinen = null, alku = null;
  for (const r of lista) {
    if (edellinen) merkitse(edellinen, alku); edellinen = r; alku = karjet(); r.palat = r.rajaY = null; r.kesken = false;
    const k = r.kuva; if (r.laji === 'kuutio' || !k || el.includes(r.nimi)) continue;
    r.osa = r.osaT = null;
    const q = mallina(r);
    if (q) {   // malli valaistaan ja varjostetaan kuten palikka
      const osat = L.mallinLaatikot(q.m, r);
      for (const o of osat) { const uv = variUv(q.v[o.vari]); for (const f of TAHKOT) nelio(mallit, f.c.map(c => [0, 1, 2].map(i => c[i] ? o.b[i] : o.a[i])), uv, f.n, f.s); }
      malliOsumat.push({ a: [0, 1, 2].map(i => Math.min(...osat.map(o => o.a[i]))), b: [0, 1, 2].map(i => Math.max(...osat.map(o => o.b[i]))), kohde: { kaluste: r.id, ruutu: { x: Math.round(r.x), y: Math.round(r.y), z: r.z } } });
      continue;
    }
    if (r.laji === 'levy') { r.kierto = kiertoKamerasta(r); suuntaiset.push(r); }
    if (KAPPALEET && r.laji === 'levy') r.kesken = true;   // 3d-kalusteet-kytkenta.js merkitsee, kun lajin muoto on ratkennut
    if (r.elava && !(H3D && r.laji === 'lattia')) { const q = KAPPALEET && KAPPALEET.liikkuva && KAPPALEET.liikkuva(r, { nelio, tyhja, osumat: malliOsumat }); r.kappale = !!q; if (q) { q.r = r; liikkuvat.push(q); r.osat = [[q.pinta, 0, q.pinta.p.length / 3], [q.hehku, 0, q.hehku.p.length / 3]]; kpl.push(r); } else if (!r.nakyma) katso(r, true); continue; }
    const karki = mallit.p.length / 3, karkiT = tasot.p.length / 3, karkiL = pintaLisat.p.length / 3;
    if (KAPPALEET && (r.kappale = KAPPALEET.piirra(r, { verkko: mallit, nelio, atlas, osumat: malliOsumat, pinnat: tasot, hehku: pintaLisat, kaikki: kalusteet, rakennus: vuoro }))) {
      const a = Math.round(r.x) + ',' + Math.round(r.y), q = kappaleRuudut.get(a); if (q) q.push(r); else kappaleRuudut.set(a, [r]);
      r.osa = [karki, mallit.p.length / 3]; r.osaT = [karkiT, tasot.p.length / 3];
      r.osat = [[mallit, ...r.osa], [tasot, ...r.osaT], [pintaLisat, karkiL, pintaLisat.p.length / 3]]; kpl.push(r); continue;
    }
    if (r.laji === 'lattia') {
      const uv = atlas('l:' + k.avain + ':' + r.sx + 'x' + r.sy, () => lattiaKuva(r)), h = r.z + 0.03 + (H3D ? H3D.mattotaso(r) : 0);
      nelio(tasot, [[r.x, h, r.y], [r.x + r.sx, h, r.y], [r.x + r.sx, h, r.y + r.sy], [r.x, h, r.y + r.sy]], uv, [0, 1, 0], 0.95);
    } else if (r.laji === 'aita') {
      const c = atlasRuudut.get('a:' + k.avain), kuva = c ? c.c : aitaKuva(k), uv = atlas('a:' + k.avain, () => kuva);
      const u0 = k.l / 32, u1 = (k.l + k.c.width) / 32, top = r.z + kuva.height / 32;
      const [a0, a1] = k.l > -32 ? [[r.x + u0, r.y], [r.x + u1, r.y]] : [[r.x, r.y - u0], [r.x, r.y - u1]];
      nelio(tasot, [[a0[0], top, a0[1]], [a1[0], top, a1[1]], [a1[0], r.z, a1[1]], [a0[0], r.z, a0[1]]], uv, [0, 1, 0], 0.95);
    } else if (r.laji === 'vilja') {   // viljapelto: useita levyjä rivissä, ei yksi iso (demo build.py)
      const osa = atlas('v:' + k.avain, () => { const c = uusiKanvas(32, 50); c.getContext('2d').drawImage(k.c, 33, 25, 32, 50, 0, 0, 32, 50); return c; });
      for (let i = 0; i < r.sx * 3; i++) for (let j = 0; j < r.sy * 3; j++) levy([r.x + (i + 0.5) / 3, r.z, r.y + (j + 0.5) / 3], osa, 32 * SX, 50 * SY, 0, 0.95);
    } else kuvina.push(r);
  }
  if (edellinen) merkitse(edellinen, alku);
  if (HOTELLI) kohoumat(kpl);
  for (const r of kuvina) {
    const alku = karjet();
    katso(r, false); r.suunnat = (r.suunnat || 0) | 1 << r.kierto; kaantyvat.push(r);
    const { k: n, ox, maa, taso } = r.nakyma, uv = atlas('b:' + n.avain, () => n.c);
    const p = [r.x + r.sx / 2, r.z, r.y + r.sy / 2], nosto = r.nakyma.nosto * SY, w = n.c.width * SX, h = n.c.height * SY;
    const valo = /torch|lava/i.test(r.nimi) ? -1 : 0.95;
    r.levy = { alku: levy(p, uv, w, h, nosto, valo, ox * SX, levyt, maa, taso - maa), lisa: -1, osuma: null, verkot };
    if (n.lisa) r.levy.lisa = levy(p, atlas('bl:' + n.avain, () => n.lisa), w, h, nosto, valo, ox * SX, lisat, maa, taso - maa);
    merkitse(r, alku); levyOsumat.push(r.levy.osuma = { p, sivu: ox * SX, w, h, nosto, maa, c: n.c, kohde: { kaluste: r.id, ruutu: { x: Math.round(r.x), y: Math.round(r.y), z: r.z } } });
  }
  if (atlasKasvoi) { muutVanhat = kuutiotVanhat = true; }
  tyhjenna(ryhma);
  verkot.taso = verkko(ryhma, tasot, atlasMats.taso); verkot.malli = verkko(ryhma, mallit, atlasMats.kiintea);
  const tl = verkko(ryhma, tasot, atlasMats.tasoLapi); if (tl) tl.renderOrder = 4;
  const tg = verkko(ryhma, pintaLisat, atlasMats.tasoLisa); if (tg) tg.renderOrder = 5;
  for (const q of liikkuvat) for (const [b, c, kaista, jarjestys] of [[q.pinta, q.c, 1, 1], [q.pinta, q.c, 2, 4], [q.hehku, q.lisa, 3, 5]]) { const m = c && verkko(ryhma, b, pintaMat(c, kaista)); if (m) { m.renderOrder = jarjestys; m.kaluste = q.r.id; } }
  ryhma.pinnat = liikkuvat.flatMap(q => [q.c, q.lisa]);
  for (const [b, mat, jarjestys] of [[levyt, atlasMats.levytKiintea, 1], [levyt, atlasMats.levytLapi, 4], [lisat, atlasMats.levytLisa, 5]]) {
    const m = verkko(ryhma, b, mat, true); if (m) { m.renderOrder = jarjestys; if (b === lisat) verkot.lisa = m; else verkot.levyt.push(m); }
  }
  for (const b of [...kaikki, ...liikkuvat.flatMap(q => [q.pinta, q.hehku])]) tiivista(b);
  return { kaantyvat, verkot };
};

// ---- kalusteiden kuvat muista kamerasuunnista valmiiksi, kun huone on jo näkyvissä ---------------------------------------------
// Ilman tätä ensimmäinen käännös uuteen neljännekseen tekee kaikki kuvat ja vie koko atlaksen yhdessä kehyksessä (mitattu 23.12.2026
//   4x-hidastuksella: 131-358 ms). Joutoajalla syntyy enintään yksi uusi kuva kerrallaan, ja näytönohjaimelle viedään vain se.
//   Jos atlas täyttyy, loput kuvat tehdään vasta käännettäessä.
let esiPyynto = 0;
const esiAtlas = (avain, c) => {   // true = uusi kuva vietiin (tai atlas on täynnä)
  if (atlasRuudut.has(avain)) return false;
  const p = pakkaus.lisaa(c.width, c.height); if (!p) { esiLista = []; return true; }
  const q = { c, r: [p[0], p[1], c.width, c.height] }; atlasRuudut.set(avain, q); piirraAtlasiin(q);
  const x = p[0] - 4, y = p[1] - 4, pala = uusiKanvas(c.width + 8, c.height + 8);   // 4 px = piirraAtlasiin reunan toisto
  pala.getContext('2d').drawImage(atlasC, x, y, pala.width, pala.height, 0, 0, pala.width, pala.height);
  // three.js (r160) ei vaihda tekstuuripaikkaa, jos atlas on jo sidottu paikkaan 0: ilman tätä kuva menee viimeksi käytettyyn paikkaan eikä atlakseen
  renderer.state.activeTexture(renderer.getContext().TEXTURE0);
  renderer.copyTextureToTexture({ x, y }, { image: pala }, atlasTex);
  return true;
};
const esiAskel = () => {   // yksi kaluste yhdestä suunnasta
  const [r, k] = esiLista.shift(), nakyma = r.nakyma;
  r.suunnat |= 1 << k;
  try {
    katso(r, false, k); const n = r.nakyma && r.nakyma.k; if (!n) return false;
    const uusi = esiAtlas('b:' + n.avain, n.c); return !!(n.lisa && esiAtlas('bl:' + n.avain, n.lisa)) || uusi;
  } finally { r.nakyma = nakyma; }
};
const esiTyo = aika => {
  esiPyynto = 0; if (kiinni) return;
  try { while (esiLista.length && !esiAskel() && aika.timeRemaining() > 0); } catch (x) { virhe('esikuvat', x); esiLista = []; }
};
const esiJatka = () => {   // kehyksen piirron jälkeen; Safarissa ei ole requestIdleCallbackia, ja kehyksiin jaettuna työ nyki paikallaan (mitattu): kuvat vasta käännettäessä
  if (!esiLista.length || esiPyynto || !window.requestIdleCallback) return;
  esiPyynto = window.requestIdleCallback(esiTyo);
};
siivoukset.push(() => { if (esiPyynto) window.cancelIdleCallback(esiPyynto); });

// ---- valo ---------------------------------------------------------------------------------------------------------------------
let valoTex = null, valoData = null, valoAvain = '', valot = new Map();
const valoJono = [];   // laskettavat laatikot { x0, y0, z0, x1, y1, z1, y, z }: jatkuu seuraavassa kehyksessä (TYO_MS)
const laatikko = (x0, y0, z0, x1, y1, z1) => {
  const q = { x0: Math.max(0, Math.floor(x0)), y0: Math.max(0, Math.floor(y0)), z0: Math.max(0, Math.floor(z0)), x1: Math.min(W - 1, Math.ceil(x1)), y1: Math.min(H - 1, Math.ceil(y1)), z1: Math.min(ZK - 1, Math.ceil(z1)) };
  q.y = q.y0; q.z = q.z0; if (q.x0 <= q.x1 && q.y0 <= q.y1 && q.z0 <= q.z1) valoJono.push(q);
};
const laskeValoa = raja => {
  if (!valoJono.length) return;
  const v = window.mcValo1167, t0 = nyt();
  while (valoJono.length) {
    const q = valoJono[0];
    for (let x = q.x0; x <= q.x1; x++) { const i = (x + W * (q.z + ZK * q.y)) * 2, l = v ? v.taso(x, q.y, q.z) : null; valoData[i] = l ? l.lohko * 17 : 0; valoData[i + 1] = l ? l.taivas * 17 : 255; }
    if (++q.z > q.z1) { q.z = q.z0; if (++q.y > q.y1) valoJono.shift(); }
    if (nyt() - t0 >= raja) break;
  }
  valoTex.needsUpdate = true;
  const ms = nyt() - t0; if (ms > mittaus.valoMs) mittaus.valoMs = ms;
};
const paivitaValo = geomMuuttui => {
  const v = window.mcValo1167;
  const avain = [W, H, ZK, v && v.tilasto ? v.tilasto.rakennuksia : 0].join('|'), uudet = new Map((v ? v.lahteet() : []).map(l => [l.tunnus, l]));
  const koko = avain !== valoAvain || geomMuuttui || !valoTex;
  if (!valoData || valoData.length !== W * ZK * H * 2) { valoData = new Uint8Array(W * ZK * H * 2); if (valoTex) valoTex.dispose(); valoTex = null; }
  const uusiTex = !valoTex;
  if (uusiTex) {
    valoTex = new T.Data3DTexture(valoData, W, ZK, H); valoTex.format = T.RGFormat; valoTex.minFilter = valoTex.magFilter = T.LinearFilter; valoTex.unpackAlignment = 1;
    U.valo.value = valoTex; U.valoKoko.value.set(W, ZK, H);
  }
  if (koko) { valoJono.length = 0; laatikko(0, 0, 0, W - 1, H - 1, ZK - 1); mittaus.valoLaskentoja++; }
  else {
    const muuttui = l => laatikko(l.x - l.taso, l.y - l.taso, l.z - l.taso, l.x + l.taso, l.y + l.taso, l.z + l.taso);
    for (const [k, l] of uudet) { const a = valot.get(k); if (!a || a.x !== l.x || a.y !== l.y || a.z !== l.z || a.taso !== l.taso) { muuttui(l); if (a) muuttui(a); } }
    for (const [k, a] of valot) if (!uudet.has(k)) muuttui(a);
  }
  valoAvain = avain; valot = uudet;
  if (uusiTex) laskeValoa(Infinity);   // ensimmäinen kerta kokonaan, ettei näkymä aukea pimeänä
};
siivoukset.push(() => { if (valoTex) valoTex.dispose(); });

// ---- yksittäiset kuvat (hahmot, eläimet, hirviöt, soihdut) ---------------------------------------------------------------------
const levyGeo = new T.BufferGeometry();
levyGeo.setAttribute('position', new T.Float32BufferAttribute([-0.5, 1, 0, 0.5, 1, 0, -0.5, 0.5, 1, 0.5, 0.5, 1, -0.5, 0, 0, 0.5, 0, 0], 3));
levyGeo.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 0.5, 1, 0.5, 0, 1, 1, 1], 2)); levyGeo.setIndex([0, 3, 1, 0, 2, 3, 2, 5, 3, 2, 4, 5]);
const kuvaMats = new Map();   // kanvas -> { tex, m: [materiaali kaistaa kohti] }
const kuvaMat = (c, itse, kaista, makaa = false) => {
  let q = kuvaMats.get(c);
  if (!q) kuvaMats.set(c, q = { tex: tekstuuri(c, false), m: [] });
  const i = kaista + (makaa ? 4 : 0); let m = q.m[i];
  if (!m) {
    m = q.m[i] = materiaali(makaa ? 'makaa' : 'yksi', q.tex, Object.assign({ side: T.DoubleSide }, kaista === 2 ? LAPI : kaista === 3 ? LISA : {}));
    m.uniforms.omaVarjo = { value: itse ? -1 : 0.95 }; m.uniforms.kaista = { value: kaista };
  }
  return m;
};
const spritet = new Map();   // avain -> mesh
let nahdyt = new Set();
// kuva = { c, ox (keskikohdan siirto pikseleinä oikealle), nosto (pikseleinä maasta), maa (ruutuina maata pitkin kohti katsojaa), eteen (ruutuina kohti katsojaa, vain syvyys: KULMAVARIT), tasan (koko kuva yhtä syvällä) }
const sprite = (avain, x, y, z, kuva, itse, k = 1, kohde = null, kaista = 1) => {
  if (!kuva) return null;
  let m = spritet.get(avain);
  if (!m) { m = new T.Mesh(levyGeo, kuvaMat(kuva.c, itse, kaista)); m.frustumCulled = false; spritet.set(avain, m); world.add(m); }
  m.matrixAutoUpdate = true; m.material = kuvaMat(kuva.c, itse, kaista); m.renderOrder = kaista === 2 ? 4 : kaista === 3 ? 5 : 0;
  const ox = (kuva.ox || 0) * SX * k, maa = kuva.maa || 0, { x: ax, z: az } = U.oikea.value;
  m.position.set(x + 0.5 + ax * ox - az * maa, z + (kuva.nosto || 0) * SY * k, y + 0.5 + az * ox + ax * maa);
  m.scale.set(kuva.c.width * SX * k, kuva.c.height * SY * k, (kuva.tasan ? 300 : 100) + (kuva.eteen || 0));
  m.visible = true; nahdyt.add(avain);
  m.userData.kohde = kohde; m.userData.c = kuva.c;
  if (kaista === 1) sprite(avain + '|lapi', x, y, z, kuva, itse, k, null, 2);
  if (kaista < 2 && kuva.lisa) sprite(avain + '|lisa', x, y, z, Object.assign({}, kuva, { c: kuva.lisa }), itse, k, null, 3);
  return m;
};
siivoukset.push(() => { for (const q of kuvaMats.values()) { q.tex.dispose(); for (const m of q.m) if (m) m.dispose(); } levyGeo.dispose(); for (const m of Object.values(atlasMats)) m.dispose(); atlasTex.dispose(); tyhjenna(kuutioRyhma); tyhjenna(muuRyhma); });

// Makaava hahmo ilman sängyn kuvaa: kuva kiinni vartalon akselissa (jalat maailman suuntaan f), kuva kääntyy akselin ympäri kohti kameraa.
//   Hotellilla on vain kaksi makuukuvaa (jalat oikealle alas ja niiden peilikuva), joten muista suunnista vartalo asettuu sängyn suuntaan näin.
const MAKUU = { x: 64, y: 43, ruutu: Math.hypot(32, 16) };   // vartalon keskiviiva 128 x 80 -kuvassa: pisteen (64, 43) kautta, kaltevuus 1:2; ruutu = askel (32, 16) px
const vV = new T.Vector3(), nV = new T.Vector3(), fV = new T.Vector3(), aV = new T.Vector3();
const makaava = (avain, x, y, z, kuva, f, oikealle, eteen, kohde, kaista = 1) => {
  let m = spritet.get(avain);
  if (!m) { m = new T.Mesh(levyGeo, kuvaMat(kuva.c, false, kaista, true)); m.frustumCulled = false; spritet.set(avain, m); world.add(m); }
  m.matrixAutoUpdate = false; m.material = kuvaMat(kuva.c, false, kaista, true); m.renderOrder = kaista === 2 ? 4 : 0;
  fV.set(f[0], 0, f[1]); aV.set(x + 0.5, z, y + 0.5); vV.copy(kamera.position).sub(aV); vV.y *= ZS; nV.crossVectors(fV, vV);
  if (nV.length() < 1e-3) nV.set(0, 1, 0); else nV.normalize(); if (nV.y < 0) nV.negate();
  // kuvan pikselit -> pitkin vartaloa (s, ruutuina) ja poikki siitä (n, palikoina)
  const p = oikealle ? 1 : -1, r5 = Math.sqrt(5), sX = p * 2 / r5 / MAKUU.ruutu, sY = -1 / r5 / MAKUU.ruutu, nX = p / r5 * SX, nY = 2 / r5 * SX;
  const X = kuva.x + kuva.c.width / 2 - (oikealle ? MAKUU.x : 124 - MAKUU.x), Y = MAKUU.y - kuva.y - kuva.c.height, w = kuva.c.width, h = kuva.c.height;   // alareunan keskikohta, y ylöspäin
  const e = (dx, dy) => [fV.x * (dx * sX + dy * sY) + nV.x * (dx * nX + dy * nY), nV.y * (dx * nX + dy * nY) / ZS, fV.z * (dx * sX + dy * sY) + nV.z * (dx * nX + dy * nY)];
  const a = e(w, 0), b = e(0, h), c = e(X, Y);
  m.matrix.set(a[0], b[0], 0, aV.x + c[0], a[1], b[1], 0, aV.y + c[1], a[2], b[2], 1 + eteen, aV.z + c[2], 0, 0, 0, 1); m.matrixWorldNeedsUpdate = true;
  m.visible = true; nahdyt.add(avain);
  // tähtäys: pystylevy samassa kohdassa
  m.userData.kohde = kohde; m.userData.c = kuva.c; m.position.set(aV.x, aV.y - h * SY / 2, aV.z); m.scale.set(w * SX, h * SY, 1);
  if (kaista === 1) makaava(avain + '|lapi', x, y, z, kuva, f, oikealle, eteen, null, 2);
};

// -- avatarit: pelin oma renderöijä (huoneet/1161-arvio.js piirraSuunta). Piirto uusitaan, kunnes kaksi peräkkäistä on samat. ----
const hahmoKuvat = new Map(), jono = new Set();
const pyydaHahmo = (figure, sex, asento, suunta, kehys) => {
  const avain = [figure, sex, asento, suunta, kehys].join('|');
  let q = hahmoKuvat.get(avain);
  if (!q) { hahmoKuvat.set(avain, q = { figure, sex, asento, suunta, kehys, url: '', kuva: null, valmis: false }); jono.add(q); }
  return q;
};
const piirtaja = () => {
  for (const o of e.getRoomObjects(HUONE, 100) || []) {
    const a = o && o.id >= 0 && o.visualization && o.visualization._avatarImage, rm = a && a._assets && a._assets._avatarRenderManager;
    if (rm) return rm;
  }
  return null;
};
const piirraHahmo = (rm, q) => {
  let k = null;
  try {
    k = rm.createAvatarImage(q.figure, 'h', q.sex);
    if (!k || (k.isPlaceholder && k.isPlaceholder())) return;
    k.setDirection('full', q.suunta); k.initActionAppends(); k.appendAction('posture', q.asento); k.endActionAppends();
    if (q.kehys && k.updateAnimationByFrames) k.updateAnimationByFrames(q.kehys);
    const url = k.processAsImageUrl('full', 1); if (!url) return;
    if (url === q.url && q.kuva) { q.valmis = true; jono.delete(q); return; }
    q.url = url;
    const im = new Image();
    im.onload = () => {
      if (kiinni || q.url !== url) return;
      const c = uusiKanvas(im.width, im.height); c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0);
      const r = rajaa(c); if (r) q.kuva = { c: r.c, ox: r.x + r.c.width / 2 - im.width / 2, nosto: 0, ala: im.height - r.y - r.c.height, x: r.x, y: r.y };   // ala = tyhjät rivit kuvan alla
    };
    im.src = url;
  } catch (x) { virhe('hahmo', x); jono.delete(q); }
  finally { try { if (k && k.dispose) k.dispose(); } catch (x) {} }
};
const tyoHahmot = () => {
  if (!jono.size) return;
  const rm = piirtaja(); if (!rm) return;
  const t0 = nyt();
  // kuvattomat ensin, sitten varmistuskierros
  for (const q of [...jono].filter(q => !q.url)) { if (nyt() - t0 >= TYO_MS) return; jono.delete(q); jono.add(q); piirraHahmo(rm, q); }   // perälle: kuva, jota client ei vielä anna, ei pidätä muita
};
const varmista = () => { const rm = piirtaja(); if (!rm) return; const t0 = nyt(); for (const q of [...jono]) { if (nyt() - t0 >= TYO_MS) break; if (q.url) { jono.delete(q); jono.add(q); piirraHahmo(rm, q); } } };

// -- pelaajat ja botit ----
const istunto = () => { const sm = dv(e, '_roomSessionManager'); return sm && sm.getSession && sm.getSession(HUONE); };
const omaId = () => { const s = dv(e, '_sessionDataManager'); return Number((s && (dv(s, '_userId') || s.userId)) || 0); };
const lemmikit = new WeakMap();
let oma = null, hahmot = new Map();   // hahmot: roomIndex -> { x, y, z, korkeus, tyyppi }
const ruutu = (x, y, z) => ({ x: Math.round(x), y: Math.round(y), z });   // spriten ruutu suoraa kohdetta varten
// Hahmon kuvan alareuna on hotellissa 16 px ankkurin alapuolella. Istuva ja makaava: palvelin antaa hahmon korkeudeksi istuimen pinnan, ja kuva tulee siitä
//   vielä (1 + istuinkorkeus) * 16 px alemmas (AvatarVisualization.ts _postureOffset, 64 px:n ruutu). ala = tyhjät rivit kuvan alla.
// pohja: 1167:ssä seisova hahmo on ruudun keskellä, muualla 16 px sen alapuolella.
const hahmoAlas = (kuva, istuu, o, pohja = 16) => pohja + (istuu ? (1 + (Number(mallista(o, 'figure_vertical_offset')) || 0)) * 16 : 0) - (kuva.ala || 0);
const ILMA = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
// Jalat ovat istuimen etureunan edessä eli puoli ruutua katseen suuntaan. Siirto tehdään vain kameran suunnassa, joten hahmo pysyy sivusta
//   katsottuna istuimen kohdalla ja selkänoja peittää sen takaa. 0,1 pitää kuvan irti samassa tasossa olevan tuolin kuvasta.
const istujanSiirto = (suunta, vx, vy) => { const [a, b] = ILMA[suunta]; return (a * vx + b * vy) / Math.hypot(a, b) * 0.5 + 0.1; };
// Istuin, jossa ei ole selkänojaa katsojan ja istujan välissä: istuja piirtyy koko istuimen päälle kuten hotellissa. Hotellin sääntö luetaan kalusteen
//   kerroksista: kerros peittää istujan, kun sen syvyys on istujan ruudun syvyyttä (0,01 + ruudut * sqrt(1/2)) lähempänä (RoomSpriteCanvas.ts,
//   FurnitureVisualization.ts, AvatarVisualization.ts). Penkin oma etureuna on myös sellainen kerros, joten kerroksen pitää nousta istuimen reunan yli:
//   379 istuimen kuvista 23.12.2026 penkit ja jakkarat jäävät vähintään 20,6 px istumakorkeuden alle, selkänojat ulottuvat vähintään 18,8 px:n päähän siitä.
const SELKA_PX = 20, selat = new Map();   // laji, tila ja suunta -> peittävien kerrosten yläreuna (px ruudun keskikohdasta) tai -Infinity
const selkaEdessa = (r, l, vara = SELKA_PX) => {   // vara: näin monta px hahmon korkeuden alapuolelle yltävä kerros ei vielä peitä häntä
  const V = r.o.visualization, data = V && V._data; if (!data || typeof data.getValidDirection !== 'function') return true;
  const oma = (Math.round(r.d / 45) % 8 + 8) % 8, d = (oma + 2 * r.kierto) % 8, q = L.valitseKuva(d, i => data.getValidDirection(mittakaava, i * 45) === i, r.sx === r.sy);
  const kuvattu = q ? q.d : data.getValidDirection(mittakaava, oma * 45), takaa = i => i % 6 === 0;
  if (r.kappale && takaa(kuvattu) !== takaa(d)) return true;   // kappaleella on tausta, vaikka hotellilla ei ole siitä kuvaa
  const avain = [r.typeId, r.nimi, r.tila, kuvattu, mittakaava].join('|'); let y = selat.get(avain);
  if (y === undefined) {
    const c = klooni(r.o, kuvattu); if (!c) return true;
    const kaannetty = (kuvattu - oma + 8) % 4 === 2, sx = kaannetty ? r.sy : r.sx, sy = kaannetty ? r.sx : r.sy; y = -Infinity;
    for (let a = 0; a < sx; a++) for (let b = 0; b < sy; b++) {
      const sprites = c.sprites.filter(s => s && s.visible && s.texture && s.alpha > 0 && s.relativeDepth < -0.01 - (a + b) * Math.SQRT1_2 && !/_sd_/.test(s.name || '')); if (!sprites.length) continue;
      const k = kooste({ sprites }); if (!k) return true;   // kuva purkautuu vielä
      const x0 = (a - b) * 32 - 12 - k.l, i0 = Math.max(0, x0), i1 = Math.min(k.c.width, x0 + 25); if (i1 <= i0) continue;   // istujan vartalon leveys
      const p = k.c.getContext('2d').getImageData(i0, 0, i1 - i0, k.c.height).data, n = p.findIndex((v, i) => i % 4 === 3 && v >= 128);
      if (n >= 0) y = Math.max(y, (a + b) * 16 - k.t - Math.floor(n / 4 / (i1 - i0)));
    }
    selat.set(avain, y);
  }
  return y >= (l.z - r.z) * 32 - vara;
};
// Makaava hahmo. Sängyn kuvan päällä: hotellin oma sommitelma eli samat pikselisiirrot sängyn kuvaan nähden (kuva pysyy myös tynyn kohdalla, kun
//   sängyn kuva katsotaan toisesta suunnasta). Muuten vartalo sängyn suuntaan. Hotelli: suunta 0 -> kuva 4 (jalat +y), muut -> kuva 2 (jalat +x),
//   kuvan alareuna 16 + (1 + istuinkorkeus) * 16 px ankkurin alapuolella (AvatarImage.ts, AvatarVisualization.ts).
const makuu = (o, u, l, suunta, avain, kohde, vari) => {
  const hae = d => { const k = pyydaHahmo(u.figure, u.sex || 'M', 'lay', d, 0).kuva; return k && vari ? savytetty(k, vari) : k; }, vo = Number(mallista(o, 'figure_vertical_offset')) || 0;
  const [korkeus, mx = 0, my = 0] = String(mallista(o, 'figure_posture_parameter') || '').split(';').map(q => Number(q) || 0), eteen = korkeus < 0 ? -0.1 : 0.1;
  const vx = Math.cos(cam.kulma), vy = Math.sin(cam.kulma), ox = -Math.sin(cam.kulma), oy = Math.cos(cam.kulma);   // kohti katsojaa ja kuvassa oikealle
  const alla = [...kalusteet.values()].filter(r => l.x >= r.x - 0.5 && l.x < r.x + r.sx - 0.5 && l.y >= r.y - 0.5 && l.y < r.y + r.sy - 0.5 && Math.max(r.sx, r.sy) > 1);
  const r = alla.find(r => r.laji === 'levy' && !r.kappale && r.nakyma);
  if (r) {
    const n = r.nakyma, pysty = Math.round(r.d / 45) % 4 === 0, oikealle = (n.kuvattu % 4 === 2) !== n.peili, kuva = hae(oikealle ? 2 : 0); if (!kuva) return null;
    const pitkin = (pysty ? l.y - r.y : l.x - r.x) + (pysty ? my : mx) / 32, leveys = pysty ? r.sx : r.sy, poikki = pysty ? l.x - r.x : l.y - r.y;
    // rinnakkaiset paikat samaan järjestykseen kuin kamerasta katsoen: kuvassa jalat oikealle -> kasvava poikki vie vasemmalle
    const a = Math.PI / 4 - r.kierto * Math.PI / 2, qx = -Math.sin(a), qy = Math.cos(a);   // ruudulla oikealle siitä suunnasta, josta sängyn kuva on
    const c = ((pysty ? qx : qy) > 0 ? 1 : -1) === (oikealle ? -1 : 1) ? poikki : leveys - 1 - poikki, cc = c + (pysty ? mx : my) / 32;
    const X = (oikealle ? pitkin - cc : cc - pitkin) * 32, Y = (pitkin + cc) * 16 - (l.z - r.z) * 32 + 16 + (1 + vo) * 16;   // kuvan alareuna sängyn ankkurista
    const nosto = n.nosto + n.k.t + n.k.c.height - (Y - kuva.ala);   // sama kohta sängyn kuvassa kuin hotellissa
    sprite(avain, r.x + (r.sx - 1) / 2, r.y + (r.sy - 1) / 2, r.z, Object.assign({}, kuva, { ox: n.ox + X + kuva.ox - (n.k.l + n.k.c.width / 2), nosto, maa: n.maa, eteen: n.taso - n.maa + eteen, tasan: true }), false, 1, kohde);
    return Math.max(SY, r.z - l.z + (nosto + kuva.c.height) * SY);
  }
  // kappale on siinä suunnassa, jonka kuvan hotelli kalusteesta näyttää (sängyillä vain 0 ja 90), joten vartalo seuraa sitä eikä palvelimen suuntaa
  const b = alla.find(r => r.kappale), data = b && b.o.visualization && b.o.visualization._data, bd = data && typeof data.getValidDirection === 'function' ? data.getValidDirection(mittakaava, b.d) % 4 : suunta;
  const f = bd === 0 ? [0, 1] : [1, 0], oikealle = ox * f[0] + oy * f[1] >= 0, kuva = hae(oikealle ? 2 : 0); if (!kuva) return null;
  const s = alla.find(r => L.malli(r.nimi) && mallina(r));
  const z = s ? s.z + mallina(s).m.korkeus + 0.15 : alla.length ? l.z - (1 + vo) / 2 + (64 - MAKUU.y) / 32 : l.z + 0.15;   // vartalon keskiviivan korkeus
  makaava(avain, l.x + mx / 32, l.y + my / 32, z, kuva, f, oikealle, 1.2, kohde);   // 1,2 ruutua: pää ulottuu noin ruudun tyynyn yli ja jää silti sängynpäädyn eteen kuten hotellissa
  return Math.max(SY, z - l.z + 0.5);
};
const puolet = new WeakMap();   // kuva -> { alla, k: [yläosa, alaosa] }; alaosassa on alla riviä
const puolikkaat = (c, alla) => {
  let q = puolet.get(c);
  if (!q || q.alla !== alla) {
    if (q) q.k.forEach(vapautaKuva);
    puolet.set(c, q = { alla, k: [[0, c.height - alla], [c.height - alla, alla]].map(([y, h]) => { const u = uusiKanvas(c.width, h); u.getContext('2d').drawImage(c, 0, -y); return u; }) });
  }
  return q.k;
};
const paivitaHahmot = (cx, cy, t) => {
  const s = istunto(), ud = s && s.userDataManager, id = omaId(), uudet = new Map(); oma = null;
  for (const o of e.getRoomObjects(HUONE, 100) || []) {
    if (!o || o.id < 0) continue;
    const u = ud && ud.getUserDataByIndex && ud.getUserDataByIndex(o.id); if (!u) continue;
    const l = o.getLocation(); if (!l) continue;
    const tyyppi = Number(u.type == null ? 1 : u.type), suunta = (Math.round(((o.getDirection() || {}).x || 0) / 45) % 8 + 8) % 8;
    const h = { i: o.id, x: l.x, y: l.y, z: l.z, suunta, tyyppi, korkeus: 2.9 }, omako = tyyppi === 1 && Number(u.webID) === id;
    uudet.set(o.id, h); if (omako) { oma = h; h.makaa = mallista(o, 'figure_posture') === 'lay'; }
    const nayta = L.kuvanSuunta(suunta, cx, cy, l.x, l.y);
    let kuva = null;
    if (tyyppi === 2) {   // lemmikki: hotellin nykyinen kuva (vain yksi suunta)
      const k = kooste(o.visualization, false); if (k) lemmikit.set(o, k);
      const v = lemmikit.get(o); if (v) kuva = Object.assign({ c: omaKanvas('p' + o.id, v), ox: v.l + v.c.width / 2 }, jalansija(v.t + v.c.height));
    } else {
      const p = String(mallista(o, 'figure_posture') || 'std'), asento = p === 'mv' || p === 'sit' || p === 'lay' ? p : 'std';
      const kehys = asento === 'mv' ? Math.floor(t / KAVELYKUVA_MS) % 4 : 0;
      const pyyda = (a, d, n) => pyydaHahmo(u.figure, u.sex || 'M', a, d, n).kuva;
      // Istuva ja makaava eivät näy hetkeäkään seisovina: varalla on saman asennon kuva lähimmästä valmiista suunnasta, ja kaikki suunnat pyydetään heti
      if (asento === 'lay') { pyyda('lay', 2, 0); pyyda('lay', 0, 0); }   // kuva: makuu()
      else if (asento === 'sit') { const q = [0, 1, -1, 2, -2, 3, -3, 4].map(n => pyyda('sit', (nayta + n + 8) % 8, 0)); kuva = q.find(Boolean) || null; }
      else {
        kuva = pyyda(asento, nayta, kehys);
        if (asento === 'mv') for (let n = 0; n < 4; n++) pyyda('mv', nayta, n);
        kuva = kuva || pyyda('std', nayta, 0);
        if (!kuva) for (let d = 0; d < 8 && !kuva; d++) { const v = hahmoKuvat.get([u.figure, u.sex || 'M', 'std', d, 0].join('|')); if (v) kuva = v.kuva; }
      }
    }
    if (kuva) h.korkeus = kuva.c.height * SY;
    const asento = tyyppi === 2 ? '' : String(mallista(o, 'figure_posture'));
    const vx = Math.cos(cam.kulma), vy = Math.sin(cam.kulma);   // kohti katsojaa: kaikki pystykuvat ovat kohtisuorassa tätä vastaan
    const samassa = r => r.laji === 'levy' && r.kuva && l.x >= r.x - 0.5 && l.x < r.x + r.sx - 0.5 && l.y >= r.y - 0.5 && l.y < r.y + r.sy - 0.5;
    const taso = tasoRuudusta(l.z) + 0.01;   // 0,01 = AvatarVisualization.ts AVATAR_SPRITE_DEFAULT_DEPTH: hahmo saman ruudun kalusteiden päällä
    if (kuva && HOTELLI && asento !== 'sit') {
      if (tyyppi !== 2) kuva = Object.assign({}, kuva, jalansija(hahmoAlas(kuva, false, o)));
      // ruudun kappale, jolla on hahmon eteen piirtyvä osa (portti, kaide), peittää omalla muodollaan: hahmo jää sen keskelle
      let sisalla = false; for (const r of kalusteet.values()) if (r.kappale && samassa(r) && r.z <= l.z + 0.01 && selkaEdessa(r, l, kuva.maa * MAA)) sisalla = true;
      if (!sisalla) kuva = Object.assign({}, kuva, { eteen: Math.max(0, taso - kuva.maa) });
    }
    if (kuva && asento === 'sit') {
      let s = istujanSiirto(suunta, vx, vy), eteen = 0, jalat = 0;
      const r = [...kalusteet.values()].filter(r => samassa(r) && r.z < l.z).sort((a, b) => b.z - a.z)[0];
      if (r) {
        // istuin kuvana: istuja kuvan edessä tai selkänojan takana. Istuin kappaleena: selkänojan takaa näkyy vain kappaleen yli ulottuva osa, muuten vartalo on istuimen
        //   sisällä omassa kohdassaan (lähempi käsinoja peittää sen) ja istuinpinnan alapuolelle ulottuva osa, jalat, koko istuimen edessä
        if (!r.kappale) {
          const t = vx * (r.x + (r.sx - 1) / 2 - l.x) + vy * (r.y + (r.sy - 1) / 2 - l.y) + ((r.nakyma && r.nakyma.taso) || 0);   // istuimen kuvan taso istujan ruudusta
          if (selkaEdessa(r, l)) eteen = Math.max(-0.9, t); else { s = Math.max(0.1, s); eteen = Math.max(HOTELLI ? taso - s : 0, t + 0.1 - s); }
        }
        else if (!selkaEdessa(r, l)) { s = Math.max(0.1, s); jalat = taso - s; }
      }
      // paikka ruudulla on avauskulmasta sama kuin hotellissa: siirto s vie kuvaa ruudulla alas, nosto korjaa loput
      const alas = hahmoAlas(kuva, true, o, HOTELLI ? 16 : (pyydaHahmo(u.figure, u.sex || 'M', 'std', nayta, 0).kuva || kuva).ala); kuva = Object.assign({}, kuva, { eteen, jalat, tasan: true, maa: s, nosto: s * MAA - alas });
      h.korkeus = Math.max(SY, h.korkeus - alas * SY);   // silmät ja nimi samalle korkeudelle
    }
    const pid = Number(u.webID);
    if (kuva && punainen('p' + pid)) kuva = savytetty(kuva, PUNA);
    // oma hahmo ei ole kohde; botit ja lemmikit eivät ole pelin kohteita
    if (omako && (cam.silmat || lahella)) continue;
    const kohde = !omako && tyyppi === 1 && pid ? { pelaaja: pid, ruutu: ruutu(l.x, l.y, l.z) } : null;
    if (asento === 'lay') { const k = makuu(o, u, l, suunta, 'm:' + o.id, kohde, punainen('p' + pid) ? PUNA : 0); if (k) h.korkeus = k; continue; }
    const alla = kuva && kuva.jalat ? Math.min(kuva.c.height - 1, Math.max(0, Math.round(-kuva.nosto))) : 0;   // rivejä istuinpinnan alapuolella
    if (alla) {
      const [yla, ala] = puolikkaat(kuva.c, alla); sprite('h:' + o.id, l.x, l.y, l.z, Object.assign({}, kuva, { c: yla, nosto: kuva.nosto + alla }), false, 1, kohde);
      sprite('h:' + o.id + '|jalat', l.x, l.y, l.z, Object.assign({}, kuva, { c: ala, eteen: kuva.jalat }), false, 1, kohde);
    } else sprite('h:' + o.id, l.x, l.y, l.z, kuva, false, 1, kohde);
  }
  hahmot = uudet;
};

// -- eläimet: neljä suuntaa clientin omasta kalustekuvasta (RoomEngine.getFurnitureFloorImage, sama kuin katalogin esikatselu) ----
const elainKuvat = new Map();   // typeId|tila -> { 0, 2, 4, 6: {c} }
const pyydaElain = r => {
  const avain = r.typeId + '|' + r.tila;
  let q = elainKuvat.get(avain);
  if (q) return q;
  elainKuvat.set(avain, q = {});
  if (typeof e.getFurnitureFloorImage !== 'function' || !r.typeId) return q;
  const V = r.o.getLocation().constructor;
  for (const d of [0, 2, 4, 6]) {
    const valmis = async res => {
      try {
        const im = res && (res.image || (res.getImage && await res.getImage())); if (!im || kiinni) return;
        if (im.decode) await im.decode();
        const c = uusiKanvas(im.width, im.height); c.getContext('2d', { willReadFrequently: true }).drawImage(im, 0, 0);
        const k = rajaa(c); if (k) q[d] = k.c;
      } catch (x) { virhe('eläinkuva', x); }
    };
    try { const res = e.getFurnitureFloorImage(r.typeId, new V(d * 45, 0, 0), 64, { imageReady: valmis, imageFailed: () => {} }, 0, null, r.tila); if (res && (res.data || res.image)) valmis(res); }
    catch (x) { virhe('eläinkuva', x); }
  }
  return q;
};
const paivitaElaimet = (cx, cy) => {
  const el = elaimet(); if (!el.length) return;
  for (const r of kalusteet.values()) {
    if (!el.includes(r.nimi)) continue;
    const q = pyydaElain(r), d = L.kuvanSuunta((Math.round(r.d / 45) % 8 + 8) % 8, cx, cy, r.x, r.y);
    const c = q[(Math.round(d / 2) % 4) * 2], k = r.kuva, nosto = k ? Math.max(0, -(k.t + k.c.height)) : 0;
    let kuva = c ? { c, nosto } : k ? { c: omaKanvas(r.id, k), nosto } : null;
    if (kuva && punainen('e' + r.id)) kuva = savytetty(kuva, PUNA);
    sprite('e:' + r.id, r.x + (r.sx - 1) / 2, r.y + (r.sy - 1) / 2, r.z, kuva, false, 1, { kaluste: r.id, ruutu: ruutu(r.x, r.y, r.z) });
  }
};

// -- animoituvat kalusteet (soihdut, savu, sumu): oma kanvas per kaluste, joka piirretään päälle; ei kartu atlakseen ----
const omaKanvas = (id, k, lahde = k.c) => {
  let q = elavat.get(id);
  if (q && q.k === lahde) return q.c;
  if (!q || q.c.width !== lahde.width || q.c.height !== lahde.height) {
    if (q) vapautaKuva(q.c);
    elavat.set(id, q = { c: uusiKanvas(lahde.width, lahde.height) });
  }
  const g = q.c.getContext('2d'); g.clearRect(0, 0, q.c.width, q.c.height); g.drawImage(lahde, 0, 0); q.k = lahde;
  const m = kuvaMats.get(q.c); if (m) m.tex.needsUpdate = true;
  return q.c;
};
const vapautaKuva = c => { const q = kuvaMats.get(c); if (q) { q.tex.dispose(); for (const m of q.m) if (m) m.dispose(); kuvaMats.delete(c); } };
const paivitaElavat = () => {
  const el = elaimet();
  for (const [id, r] of kalusteet) {
    if (!r.elava || r.kappale || !r.nakyma || el.includes(r.nimi) || mallina(r) || (H3D && r.laji === 'lattia')) continue;
    const { k, ox, maa, nosto, taso } = r.nakyma;
    sprite('f:' + id, r.x + (r.sx - 1) / 2, r.y + (r.sy - 1) / 2, r.z, { c: omaKanvas(id, k), lisa: k.lisa ? omaKanvas(id + ':lisa', k, k.lisa) : null, ox, maa, nosto, eteen: taso - maa }, /torch|lava/i.test(r.nimi), 1, { kaluste: id, ruutu: ruutu(r.x, r.y, r.z) });
  }
};

// -- hirviöt: samat arkit ja sarakkeet kuin 1167-piirto.js mobiKuva (rivi = suunta, 128x128, ankkuri (64, 96)) --------------------
const arkit = {}, ruudut = new Map(); let arkitHaettu = false;
const haeArkit = () => { arkitHaettu = true; for (const n of ['zombi', 'luuranko', 'creeper', 'hamahakki']) { const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { arkit[n] = im; }; im.src = KUVAT + '1167-' + n + '.png'; } };   // vasta ensimmäisestä hirviöstä: muissa huoneissa ja puhelinsivulla niitä ei ole
const ruutuKuva = (laji, rivi, sarake) => {
  const avain = laji + ':' + rivi + ':' + sarake; let q = ruudut.get(avain);
  if (q !== undefined) return q;
  const c = uusiKanvas(128, 128); c.getContext('2d', { willReadFrequently: true }).drawImage(arkit[laji], sarake * 128, rivi * 128, 128, 128, 0, 0, 128, 128);
  const r = rajaa(c); q = r ? { c: r.c, ox: r.x + r.c.width / 2 - 64, nosto: Math.max(0, 96 - (r.y + r.c.height)) } : null;
  ruudut.set(avain, q); return q;
};
const paivitaMobit = (cx, cy) => {
  const lista = peli().mobit || [], t = window.mc5 && window.mc5.nyt ? window.mc5.nyt() : Date.now();
  if (lista.length && !arkitHaettu) haeArkit();
  for (const [id, laji, x, y, z, tx, ty, tz, alku, kesto, tila, suunta] of lista) {
    const vauva = laji === 'vauvazombi', arkki = arkit[vauva ? 'zombi' : laji] ? (vauva ? 'zombi' : laji) : arkit.zombi ? 'zombi' : null;
    if (!arkki) continue;
    const paikallaan = tila === 'nousee' || tila === 'sihisee' || tila === 'kuolee', p = paikallaan || !(kesto > 0) ? 0 : Math.max(0, Math.min(1, (t - alku) / kesto));
    const mx = x + (tx - x) * p, my = y + (ty - y) * p, mz = z + (tz - z) * p;
    const liikkuu = kesto > 0 && t < alku + kesto && (tx !== x || ty !== y || tz !== z);
    let sarake = 0;   // 1167-piirto.js SARAKE
    if (tila === 'kuolee') sarake = t - alku < (kesto || 1400) / 2 ? 6 : 7;
    else if (tila === 'lyo' || tila === 'jannittaa' || tila === 'sihisee') sarake = 5;
    else if (liikkuu && !paikallaan) sarake = 1 + Math.min(3, Math.max(0, Math.floor((t - alku) / kesto * 4)));
    const d = L.kuvanSuunta(((suunta | 0) % 8 + 8) % 8, cx, cy, mx, my);
    let kuva = ruutuKuva(arkki, d, sarake);
    const P = window.mc5piirto, vari = P && P.mobiVari ? P.mobiVari(id) : null;
    if (kuva && vari !== null) kuva = savytetty(kuva, vari);
    sprite('m:' + id, mx, my, mz, kuva, false, vauva ? 0.98 / 1.95 : 1, tila === 'kuolee' ? null : { mob: id, ruutu: ruutu(mx, my, mz) });
  }
};

// -- pelin soihdut ja asetetut palikat ----
const soihtuKanvas = [0, 1].map(v => { const c = uusiKanvas(12, 30), g = c.getContext('2d');   // 1167-piirto.js soihtuKuva
  g.fillStyle = '#6b4a24'; g.fillRect(4, 12, 4, 18); g.fillStyle = '#8a6434'; g.fillRect(4, 12, 2, 18);
  g.fillStyle = '#ff9a1f'; g.fillRect(2, v ? 4 : 6, 8, v ? 8 : 6); g.fillStyle = '#ffe566'; g.fillRect(4, v ? 6 : 8, 4, 4); return c; });
const asetetutOliot = new Map(), kuutioGeo = new T.BoxGeometry(1, 1, 1);
const paivitaPeliesineet = () => {
  const t = peli(), v = Math.floor(nyt() / 250) % 2;   // liekin välke (1167-piirto.js)
  for (const q of t.soihdut || []) sprite('s:' + q.x + ',' + q.y + ',' + q.z, q.x, q.y, q.z, { c: soihtuKanvas[v] }, true, 1, { ruutu: { x: q.x, y: q.y, z: q.z } });
  for (const p of t.pelaajat || []) {
    if (p.kasi !== 'torch') continue;
    const s = istunto(), ud = s && s.userDataManager;
    for (const h of hahmot.values()) { const u = ud && ud.getUserDataByIndex(h.i); if (u && Number(u.webID) === p.id && !(h === oma && (cam.silmat || lahella))) sprite('c:' + p.id, h.x, h.y, h.z, { c: soihtuKanvas[v], ox: 16, nosto: 30 }, true); }
  }
  const nyky = new Set();
  for (const q of t.asetetut || []) {
    const avain = q.x + ',' + q.y + ',' + q.z + ':' + q.tavara; nyky.add(avain);
    if (asetetutOliot.has(avain)) continue;
    const ik = window.mc5piirto && window.mc5piirto.kuvake && window.mc5piirto.kuvake(q.tavara), uuni = q.tavara === 'furnace';
    const c = uusiKanvas(16, 16), g = c.getContext('2d'); g.fillStyle = uuni ? '#6e6e6e' : '#8a6434'; g.fillRect(0, 0, 16, 16); if (ik) g.drawImage(ik, 0, 0, 16, 16);
    const tex = new T.CanvasTexture(c); tex.magFilter = T.NearestFilter;
    const m = new T.Mesh(kuutioGeo, new T.MeshBasicMaterial({ map: tex })); m.position.set(q.x + 0.5, q.z + 0.5, q.y + 0.5); world.add(m); asetetutOliot.set(avain, m);
  }
  for (const [avain, m] of asetetutOliot) if (!nyky.has(avain)) { world.remove(m); m.material.map.dispose(); m.material.dispose(); asetetutOliot.delete(avain); }
};
siivoukset.push(() => { kuutioGeo.dispose(); for (const m of asetetutOliot.values()) { m.material.map.dispose(); m.material.dispose(); } });

// ---- näkyvä palaute: samat tapahtumat ja tila kuin 2D-piirrolla (1167-piirto.js) ----------------------------------------------
const PUNA = 0xff5050, VALAHDYS_MS = 250;   // 1167-hud.js PUNA ja VALAHDYS_MS (= 1167-piirto.js osumaVari, osumaMs)
const savyt = new WeakMap();   // kanvas -> Map(väri -> sävytetty kanvas)
const savytetty = (kuva, vari) => {
  let m = savyt.get(kuva.c); if (!m) savyt.set(kuva.c, m = new Map());
  let c = m.get(vari);
  if (!c) {
    m.set(vari, c = uusiKanvas(kuva.c.width, kuva.c.height));
    const g = c.getContext('2d'); g.drawImage(kuva.c, 0, 0);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = '#' + vari.toString(16).padStart(6, '0'); g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in'; g.drawImage(kuva.c, 0, 0);
  }
  return Object.assign({}, kuva, { c });
};
const punaiset = new Map();   // 'p' + käyttäjä-id tai 'e' + kaluste-id -> välähdyksen loppu
const punainen = avain => { const t = punaiset.get(avain); if (t === undefined) return false; if (nyt() < t) return true; punaiset.delete(avain); return false; };
let kytketty = null, kytkennat = [];
const irrotaPeli = () => { for (const f of kytkennat) f(); kytkennat = []; kytketty = null; };
siivoukset.push(irrotaPeli);
function kytkePeli() {
  const m = H3D ? null : window.mc5; if (m === kytketty) return;
  irrotaPeli(); if (!m || typeof m.on !== 'function') return;
  kytketty = m;
  kytkennat.push(
    m.on('tapahtuma', q => { if (!q || q.e !== 'osuma') return; const el = !q.pelaaja && /^e(\d+)$/.exec(q.id); if (q.pelaaja) punaiset.set('p' + q.id, nyt() + VALAHDYS_MS); else if (el) punaiset.set('e' + el[1], nyt() + VALAHDYS_MS); }),
    m.on('ikkuna', auki => { ikkunaAuki = !!auki; if (auki) { vapauta(); askeltaja.nollaa(); } }),   // reppu tai uuni auki: hiiri vapaaksi
    m.on('oma', () => { if ((m.oma() || {}).kuollut) { peruTeko(); vapauta(); } }),   // Respawn-nappia pitää voida painaa
  );
}
const efektiKuvat = new Map();   // 1167-piirto.js kuvan avain -> { c, ox, nosto }
const efektiKuva = k => {
  if (!k) return null;
  let q = efektiKuvat.get(k.avain);
  if (!q) { const c = uusiKanvas(k.w, k.h), g = c.getContext('2d'); g.imageSmoothingEnabled = false; k.piirra(g); efektiKuvat.set(k.avain, q = { c, ox: k.ox + k.w / 2, nosto: -(k.oy + k.h) }); }
  return q;
};
// halkeamat palikan tahkoille: 1167-pienet.png:n halkeama on kuution kuva, joten se puretaan tahkoiksi kuten palikan kuva
const halkeamaMeshit = new Map();   // kaluste-id -> { avain, m }
atlasMats.halkeama = materiaali('palikka', atlasTex, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
const halkeamaTahkot = new Map();   // vaihe -> [ylä, vasen, oikea]
const paivitaHalkeamat = P => {
  const nahty = new Set();
  for (const [id, vaihe] of (P && P.halkeamat ? P.halkeamat() : [])) {
    const r = kalusteet.get(id), a = r ? null : (peli().asetetut || []).find(q => q.id === id);
    const s = r && r.laji === 'kuutio' ? [Math.round(r.x), r.z, Math.round(r.y)] : a ? [a.x, a.z, a.y] : null; if (!s) continue;
    let th = halkeamaTahkot.get(vaihe);
    if (!th) { const k = efektiKuva(P.pieniKuva('halkeama_' + vaihe, 64)); if (!k) continue; halkeamaTahkot.set(vaihe, th = teeTahkot(k)); }
    nahty.add(id);
    const avain = vaihe + ':' + s + ':' + atlasKoko; let q = halkeamaMeshit.get(id);
    if (q && q.avain === avain) continue;
    const uv = th.map((c, i) => atlas('x:' + vaihe + ':' + i, () => c)), b = tyhja();
    for (const f of TAHKOT) nelio(b, f.c.map(c => [s[0] + c[0], s[1] + c[1], s[2] + c[2]]), uv[f.t], f.n, -1);
    if (q) { world.remove(q.m); q.m.geometry.dispose(); halkeamaMeshit.delete(id); }
    const m = verkko(world, b, atlasMats.halkeama); m.renderOrder = 2; halkeamaMeshit.set(id, { avain, m });
    atlasTex.needsUpdate = true;
  }
  for (const [id, q] of halkeamaMeshit) if (!nahty.has(id)) { world.remove(q.m); q.m.geometry.dispose(); halkeamaMeshit.delete(id); }
};
const paivitaEfektit = (cx, cy) => {
  const P = window.mc5piirto;
  for (const q of (P && P.efektit ? P.efektit() : [])) {
    const p = q.p, nuoli = p.suunta !== undefined && q.avain[0] === 'n';
    sprite(q.avain, p.x, p.y, p.z, efektiKuva(q.kuva(64, nuoli ? L.kuvanSuunta(p.suunta, cx, cy, p.x, p.y) : undefined)), !/^[nk]:/.test(q.avain));   // räjähdys ja savu omaa valoaan
  }
  paivitaHalkeamat(P);
};

// -- tähtäin keskellä ja kohdepalikan ääriviiva ----
const tahtain = document.createElement('div'); tahtain.setAttribute('data-mc3d', 'tahtain');
tahtain.style.cssText = 'position:absolute;left:50%;top:50%;width:18px;height:18px;transform:translate(-50%,-50%);pointer-events:none;display:none;background:linear-gradient(#fff,#fff) center/100% 2px no-repeat,linear-gradient(#fff,#fff) center/2px 100% no-repeat;mix-blend-mode:difference';   // ulkonäköarvot
kuplaKerros.appendChild(tahtain);
const reunaGeo = new T.EdgesGeometry(kuutioGeo), reunaMat = new T.LineBasicMaterial({ color: 0x000000 }), reuna = new T.LineSegments(reunaGeo, reunaMat);
reuna.scale.setScalar(1.004); reuna.visible = false; world.add(reuna);   // 1.004: viiva palikan pinnan ulkopuolella (ulkonäköarvo)
siivoukset.push(() => { reunaGeo.dispose(); reunaMat.dispose(); for (const q of halkeamaMeshit.values()) q.m.geometry.dispose(); });
const paivitaTahtain = () => {
  const lukko = lukossa(), nayta = cam.silmat ? 'block' : 'none';
  if (tahtain.style.display !== nayta) tahtain.style.display = nayta;
  const q = [...teot.values()].find(t => t.pidossa);
  let o = null;
  if (cam.silmat && (lukko || !q)) o = kohdista(...keskikohta());
  else if (q) o = kohdista(q.x, q.y);
  if (q && o && kytketty) {   // louhinta loppuu, kun kohde vaihtuu (sama kuin osoittimen siirto pois 2D:ssä)
    const avain = kohdeAvain(o.kohde);
    if (q.avain !== avain) kytketty.emit('kohde3d', o.kohde);
    q.avain = avain;
  }
  reuna.visible = !!(o && o.laatikko);
  if (reuna.visible) reuna.position.set(o.laatikko[0] + 0.5, o.laatikko[1] + 0.5, o.laatikko[2] + 0.5);
};

// ---- taivas ja vuorokaudenaika (1167-taivas.js; ilman sitä mc1167.phase) -------------------------------------------------------
const taivasU = { yla: { value: new T.Color() }, ala: { value: new T.Color() } };
const kupu = new T.Mesh(new T.SphereGeometry(400, 24, 12), new T.ShaderMaterial({
  side: T.BackSide, depthWrite: false, depthTest: false, uniforms: taivasU,
  vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'uniform vec3 yla; uniform vec3 ala; varying vec3 p; void main(){ gl_FragColor=vec4(mix(ala,yla,clamp(normalize(p).y*1.6,0.0,1.0)),1.0); }',
}));
kupu.renderOrder = -3; kupu.frustumCulled = false; scene.add(kupu);
const pallo = () => { const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ depthWrite: false, depthTest: false })); m.renderOrder = -1; m.frustumCulled = false; scene.add(m); return m; };
const aurinko = pallo(), kuu = pallo(); aurinko.material.color.setHex(0xfff2a8); kuu.material.color.setHex(0xdfe6ff);
let siemen = 7; const arpa = () => (siemen = (siemen * 16807) % 2147483647) / 2147483647;
const tp = [];
for (let i = 0; i < 700; i++) { const a = arpa() * 6.283, h = 0.05 + arpa() * 0.95, r = Math.sqrt(1 - h * h); tp.push(380 * r * Math.cos(a), 380 * h, 380 * r * Math.sin(a)); }
const tg = new T.BufferGeometry(); tg.setAttribute('position', new T.Float32BufferAttribute(tp, 3));
const tahdet = new T.Points(tg, new T.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, depthWrite: false, depthTest: false, transparent: true }));
tahdet.renderOrder = -2; scene.add(tahdet);
const pilviMat = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false });
const pilvet = new T.Group(), pilviGeo = new T.BoxGeometry(1, 1, 1); world.add(pilvet);
for (let i = 0; i < 26; i++) for (let k = 0; k < 3; k++) {   // demo.js pilvet
  const m = new T.Mesh(pilviGeo, pilviMat), x = arpa() * 200 - 70, y = arpa() * 200 - 70;
  m.scale.set(5 + arpa() * 7, 1, 3 + arpa() * 5); m.position.set(x + arpa() * 6 - 3, 40, y + arpa() * 4 - 2); pilvet.add(m);   // korkeus 40 = 1167-taivas.js PILVET
}
const pohjataso = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ color: 0x15100c }));
pohjataso.rotation.x = -Math.PI / 2; world.add(pohjataso);
siivoukset.push(() => { for (const m of [kupu, aurinko, kuu, tahdet, pohjataso]) { m.geometry.dispose(); m.material.dispose(); } pilviGeo.dispose(); pilviMat.dispose(); });
// Muissa huoneissa ei ole taivasta vaan hotellin oma tausta: yksivärinen sprite huoneen takana, masterin ensimmäinen lapsi (main-live
//   DarkUI useRoom.ts). Sen sävy on TAUSTA, tai taustamaalarin (roombg_color) väri. room_background_color sävyttää vain lattian ja seinät.
const TAUSTA = 0x0a0a0a;   // useRoom.ts DEFAULT_ROOM_BACKGROUND_TINT
const hotellinTausta = () => {
  const rc = e.getRoomInstanceRenderingCanvas(HUONE, 1), s = ((rc && rc.master && rc.master.children) || []).find(c => c && c.texture && c.texture.width === 1);
  return s && Number.isFinite(s.tint) ? s.tint : TAUSTA;
};
if (H3D) { scene.background = new T.Color(); for (const m of [kupu, aurinko, kuu, tahdet, pilvet]) m.visible = false; }
const taivas = () => {
  if (H3D) {
    const h = H3D.himmennys(), b = scene.background.setHex(hotellinTausta(), T.LinearSRGBColorSpace); U.himmennys.value.set(...h); b.r *= h[0]; b.g *= h[1]; b.b *= h[2];
    return;
  }
  const tv = window.taivas1167;
  if (tv && tv.aikaTiedossa && !tv.aikaTiedossa()) return;   // ei väärää aikaa ennen kuin oikea tiedetään (1167-taivas.js)
  let k = 1, yla = 0x78a7ff, ala = 0xc0d8ff, kulma = 0;
  if (tv && tv.tikki && tv.taivaanVarit) { const t = tv.tikki(tv.vaihe()), c = tv.taivaanVarit(t); k = c.k; yla = c.yla; ala = c.ala; kulma = tv.kulma(t); }
  else if (window.mc1167 && window.mc1167.phase) { const n = window.mc1167.phase().nimi; if (n === 'night') { k = 0; yla = 0x01020a; ala = 0x141b38; kulma = 180; } else if (n !== 'day') { k = 0.5; yla = 0x3a4a8c; ala = 0xf08a45; kulma = 90; } }
  U.paiva.value = k; taivasU.yla.value.setHex(yla, T.LinearSRGBColorSpace); taivasU.ala.value.setHex(ala, T.LinearSRGBColorSpace);
  const p = kamera.position; kupu.position.copy(p); tahdet.position.copy(p);
  tahdet.material.opacity = Math.max(0, 1 - k * 1.6); tahdet.visible = tahdet.material.opacity > 0;
  const aseta = (m, aste, koko) => { const r = aste * Math.PI / 180; m.position.set(p.x + Math.sin(r) * 300, p.y + Math.cos(r) * 300, p.z - 120); m.scale.setScalar(koko); m.lookAt(p); m.visible = Math.cos(r) > -0.14; };
  aseta(aurinko, kulma, 26); aseta(kuu, kulma + 180, 18);
  pilviMat.color.setRGB(0.18 + 0.82 * k, 0.2 + 0.8 * k, 0.28 + 0.72 * k, T.LinearSRGBColorSpace);
  pilvet.position.x = ((window.mc5 && window.mc5.nyt ? window.mc5.nyt() : Date.now()) / 1000 * 0.6) % 60;   // 0,6 palikkaa/s (1167-taivas.js PILVET.nopeus)
};
renderer.outputColorSpace = T.LinearSRGBColorSpace;   // tekstuurit näytetään pelin omilla väreillä, ei muunnoksia
T.ColorManagement.enabled = false;

// ---- kamera -------------------------------------------------------------------------------------------------------------------
let lahella = false;
// Avautuu hotellin 2D-näkymän kulmasta (kp 23.12.2026 21:16): kamera on nurkan x+, y+ suunnassa ja 30 astetta ylhäällä, jolloin lattiaruutu on
//   ruudulla kaksi kertaa niin leveä kuin korkea kuten hotellissa (64 x 32). Etäisyys on ulkonäköarvo.
const cam = { kulma: Math.PI / 4, korkeus: Math.PI / 6, etaisyys: 7, silmat: false };
const kiintea = (x, y, z) => { const s = solut.get(idx(x, z, y)) || taytto.get(idx(x, z, y)); return s ? s.kind !== 'vesi' : !!talo && !!window.katot1167 && window.katot1167.kiintea3d(talo, x, z, y); };   // maailman solu (x, y ylös, z)
// Linssi: silmistä ja palikkahuoneessa 70 astetta (pystyruudulla 85). Muun huoneen kiertonäkymä katsotaan kaukaa 20 asteen linssillä, jolloin
//   kuva on lähes sama kuin hotellin yhdensuuntainen 2D-kuva. Kamera siirtyy samassa suhteessa kauemmas, joten etaisyys on yhä kuvan mittakaava.
//   Lähin piirtoraja seuraa etäisyyttä, jotta syvyys pysyy tarkkana.
const KAPEA = 20, tanPuolet = aste => Math.tan(aste * Math.PI / 360);   // ulkonäköarvo: katsottu hotellin 2D-kuvaa vasten 23.12.2026
const linssi = r => {
  const laaja = leveys < korkeus ? 85 : 70, kapea = !!H3D && !cam.silmat, kauas = kapea ? r * tanPuolet(laaja) / tanPuolet(KAPEA) : r;
  const fov = kapea ? KAPEA : laaja, near = kapea ? Math.max(0.1, kauas / 50) : 0.1;
  if (kamera.fov !== fov || kamera.near !== near) { kamera.fov = fov; kamera.near = near; kamera.far = 900 + kauas - r; kamera.updateProjectionMatrix(); }
  return kauas;
};
const sijoitaKamera = () => {
  const h = oma;
  const kohde = h ? [h.x + 0.5, h.z + 2, h.y + 0.5] : [W / 2, 8, H / 2], etaisyys = h ? cam.etaisyys : Math.max(cam.etaisyys, 30);
  const c = Math.cos(cam.korkeus), d = [Math.cos(cam.kulma) * c, Math.sin(cam.korkeus) / ZS, Math.sin(cam.kulma) * c];
  if (cam.silmat && h) {
    linssi(0);
    kamera.position.set(h.x + 0.5, h.z + Math.max(1, h.korkeus - 0.6), h.y + 0.5);
    katsoKohti(kamera.position.x - d[0], kamera.position.y - d[1], kamera.position.z - d[2]);
  } else {
    // Palikka kameran ja hahmon välissä: kamera nousee ylemmäs samalla etäisyydellä, kunnes näkyvyys on vapaa (0,1 rad:n tarkkuus, enintään
    //   sama 1,5 rad kuin raahauksessa). Jos hahmon päällä on katto eikä mikään kulma ole vapaa, kamera tulee lähemmäs; liian lähellä
    //   (alle hahmon korkeuden) oma hahmo piilotetaan, ettei se täytä ruutua (nähty hotellissa 22.12. 16:43).
    let r = etaisyys, osuma = null;
    for (let nousu = cam.korkeus; ; nousu = Math.min(1.5, nousu + 0.1)) {
      const cn = Math.cos(nousu), u = [Math.cos(cam.kulma) * cn, Math.sin(nousu) / ZS, Math.sin(cam.kulma) * cn], o = L.sade(kohde, u, [W, ZK, H], kiintea, etaisyys);
      if (!o || o.solu[1] < 0) { d[0] = u[0]; d[1] = u[1]; d[2] = u[2]; osuma = null; break; }
      if (nousu === cam.korkeus) osuma = o;
      if (!(nousu < 1.5 && nousu + 0.1 > nousu)) break;   // myös NaN ja -ääretön päättävät silmukan
    }
    if (osuma) r = Math.max(0.3, osuma.t - 0.3);
    lahella = !!h && r < h.korkeus;
    r = linssi(r);
    kamera.position.set(kohde[0] + d[0] * r, kohde[1] + d[1] * r, kohde[2] + d[2] * r);
    katsoKohti(...kohde);
  }
  if (cam.vertailu) cam.vertailu(kamera);
  U.oikea.value.set(Math.sin(cam.kulma), 0, -Math.cos(cam.kulma));
};
const silmatila = v => { cam.silmat = v; if (!v) { peruTeko(); vapauta(); } if (window.mc5 && window.mc5.emit) window.mc5.emit('3d'); };
// Eyes-nappi on HUDin nappirivissä (1167-hud.js); klikkauksen pitää kutsua tätä suoraan, koska hiiren lukitus vaatii käyttäjän eleen.
const vaihdaSilmat = ev => { silmatila(!cam.silmat); lukkoEi = false; if (cam.silmat && !(ev && ev.pointerType === 'touch')) lukitse(); };

// ---- liikkuminen: hotellin oma kävely ----------------------------------------------------------------------------------------
const kavely = { loki: [], tila: () => askeltaja.luvut(),
  // Muu kuin kävelynäppäin: Windows lakkaa toistamasta pohjassa olevaa näppäintä. Näppäimistä, jotka reppu nielee, kertoo 1167-reppu.js.
  //   macOS ei lähetä muiden näppäinten keyupia, kun Cmd (Meta) on pohjassa.
  muuNappain(ev) { if (ev.key === 'Meta') askeltaja.nollaa(); else if (!OHJAUS.includes(ev.code) || ev.ctrlKey || ev.metaKey || ev.altKey) askeltaja.muuNappain(); } };
const kavele = (x, y) => {
  const h = e.objectEventHandler; if (!h) return false;
  if (typeof h.walkToTile === 'function') h.walkToTile(HUONE, x, y);
  else if (typeof h.sendWalkUpdate === 'function') h.sendWalkUpdate(x, y);
  else return false;
  kavely.loki.push({ x, y, t: Math.round(nyt()) }); if (kavely.loki.length > 200) kavely.loki.shift();   // 200 = 1167-ydin.js loki
  return true;
};
// Kävelysääntö on ytimen (mc5.kavelykartta); tässä vain lisäksi muiden hahmojen ruudut kiinni (kuten ytimen kavelyRuutu).
const kavelykartta = () => {
  if (H3D) { const v = new Set(); for (const q of hahmot.values()) if (q !== oma) v.add(Math.round(q.x) + ',' + Math.round(q.y)); return H3D.kavelykartta(kalusteet.values(), v); }
  const m = window.mc5, avoin = m && m.kavelykartta && m.kavelykartta(); if (!avoin) return null;
  const varatut = new Set(); for (const q of hahmot.values()) if (q !== oma) varatut.add(Math.round(q.x) + ',' + Math.round(q.y));
  return (x, y) => (varatut.has(x + ',' + y) ? null : avoin(x, y));
};
let ohjain = null;   // kosketustikun suunta [dx, dy] (3d-kosketus.js)
// Näppäimistä ja tikusta pyynnöiksi: L.kavelija (1167-3d-laskenta.js), sama kuin tavallisessa näkymässä (1167-kavely.js).
const askeltaja = L.kavelija({
  nyt, kavele, avoin: kavelykartta, ruutu: () => oma, muisti: window.kavelyEnnakko || (window.kavelyEnnakko = {}),
  suunta: k => {
    const n = (...q) => (q.some(c => k.has(c)) ? 1 : 0);
    return L.askelSuunta(cam.kulma, n('KeyW', 'ArrowUp') - n('KeyS', 'ArrowDown'), n('KeyD', 'ArrowRight') - n('KeyA', 'ArrowLeft')) || ohjain;
  },
  estetty: () => kiinni || Number(e.activeRoomId) !== HUONE || !!e.moveBlocked,   // moveBlocked: kuolema (1167-hud.js). Tekstikenttä estää vain näppäimet (alla), ei tikkua
});
siivoukset.push(L.kuunteleTilaa(e, HUONE, () => { const s = istunto(); return s ? s.ownRoomIndex : -1; }, askeltaja.tila), () => askeltaja.pura());

// ---- ohjaus: näppäimet, hiiri, sormi -------------------------------------------------------------------------------------------
const kirjoittaa = () => { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable); };
const OHJAUS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
// Kaappausvaihe ikkunassa: clientin oma näppäinkuuntelija (ChatInputView, document) siirtäisi muuten kirjaimet chat-kenttään.
kuuntele(window, 'keydown', ev => {
  kavely.muuNappain(ev);
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (kirjoittaa()) { if (ev.code === 'Escape') { document.activeElement.blur(); ev.stopImmediatePropagation(); } return; }
  if (ev.code === 'Escape') { ev.preventDefault(); ev.stopImmediatePropagation(); if (lukossa()) vapauta(); else sulje(); return; }
  if (!OHJAUS.includes(ev.code)) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  if (!(ev.repeat && ikkunaAuki)) askeltaja.alas(ev.code, ev.repeat, ev.timeStamp);   // reppu auki: pohjaan jäänyt näppäin ei jatka kävelyä
}, true);
kuuntele(window, 'keyup', ev => { if (askeltaja.ylos(ev.code)) ev.stopImmediatePropagation(); }, true);
kuuntele(window, 'blur', () => { peruTeko(); askeltaja.nollaa(); });
// Keyup ei tule perille, kun selaimen oma valikko aukeaa tai välilehti piiloutuu; chat-kentässä näppäimet ovat tekstiä.
kuuntele(window, 'contextmenu', ev => { if (!ev.defaultPrevented) askeltaja.nollaa(); });
kuuntele(document, 'visibilitychange', () => { if (document.hidden) askeltaja.nollaa(); });
kuuntele(window, 'focusin', () => { if (kirjoittaa()) askeltaja.nollaa(); });

const sadeRuudulta = (cx, cy) => {
  const r = renderer.domElement.getBoundingClientRect(), v = new T.Vector3((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height) * 2 + 1, 0.5).unproject(kamera).sub(kamera.position).normalize();
  return { o: [kamera.position.x, kamera.position.y, kamera.position.z], d: [v.x, v.y, v.z] };
};
let lattiaMuisti = null;
const poimi = (cx, cy, q = sadeRuudulta(cx, cy)) => {
  if (!lattiaMuisti) { lattiaMuisti = new Set(); for (const r of kalusteet.values()) if (r.laji === 'lattia') for (let i = 0; i < r.sx; i++) for (let j = 0; j < r.sy; j++) lattiaMuisti.add(idx(Math.round(r.x + i), Math.round(r.y + j), Math.round(r.z) - 1)); }
  return L.sade(q.o, q.d, [W, ZK, H], (x, y, z) => { const s = solut.get(idx(x, z, y)); return (!!s && !s.lapi) || taytto.has(idx(x, z, y)) || lattiaMuisti.has(idx(x, z, y)); });
};
// Säteen lähin osuma suorana kohteena: { kohde (mc5.klikki.kohde), laatikko: palikan paikka [x, z, y] | null, kavely: {x,y} | null, t }.
const kohdista = (cx, cy) => {
  const q = sadeRuudulta(cx, cy), o = q.o, d = q.d;
  let paras = { kohde: {}, laatikko: null, kavely: null, t: Infinity };
  let s = poimi(cx, cy, q); if (H3D && s && s.solu[1] < 0) s = null;   // huoneen oma lattia (H3D.sade), ei ruudukon pohjaa
  if (s && taytto.has(idx(s.solu[0], s.solu[2], s.solu[1]))) paras.t = s.t;   // paikkaus peittää takana olevan, mutta ei ole kohde
  else if (s) {
    const x = s.solu[0], zc = s.solu[1], y = s.solu[2], [nx, nz, ny] = s.normaali, solu = zc >= 0 ? solut.get(idx(x, y, zc)) : null, Z = solu ? solu.Z : zc;
    const kohde = { ruutu: nz > 0 ? { x, y, z: Z + 1 } : { x: x + nx, y: y + ny, z: nz < 0 ? Z - 1 : Z }, tahko: [nx, ny, nz] };
    if (solu) kohde.kaluste = solu.id;
    paras = { kohde, laatikko: solu ? [x, solu.Z, y] : null, kavely: L.klikRuutu(s), t: s.t };
  }
  // säde laatikkoon a..b lähempänä kuin nykyinen osuma: { t, akseli } tai null
  const osuu = (a, b) => {
    let t0 = 0, t1 = paras.t, akseli = 1;
    for (let i = 0; i < 3; i++) {
      if (!d[i]) { if (o[i] < a[i] || o[i] > b[i]) return null; continue; }
      let p = (a[i] - o[i]) / d[i], r = (b[i] - o[i]) / d[i]; if (p > r) [p, r] = [r, p];
      if (p > t0) { t0 = p; akseli = i; } if (r < t1) t1 = r;
    }
    return t0 > t1 ? null : { t: t0, akseli };
  };
  const lattia = H3D && H3D.sade(o, d);
  if (lattia && lattia.t < paras.t) paras = { kohde: {}, laatikko: null, kavely: lattia.ruutu, t: lattia.t };
  // maahan asetetut palikat (työpöytä, uuni)
  for (const a of peli().asetetut || []) {
    const ala = [a.x, a.z, a.y], h = osuu(ala, ala.map(v => v + 1)); if (!h) continue;
    const { t: t0, akseli } = h;
    const n = [0, 0, 0]; n[akseli] = d[akseli] > 0 ? -1 : 1;
    paras = { kohde: { kaluste: a.id, ruutu: { x: a.x, y: a.y, z: a.z }, tahko: [n[0], n[2], n[1]] }, laatikko: ala, kavely: { x: a.x, y: a.y }, t: t0 };
  }
  for (const m of malliOsumat) { const h = osuu(m.a, m.b); if (h) paras = { kohde: m.kohde, laatikko: null, kavely: { x: m.kohde.ruutu.x, y: m.kohde.ruutu.y }, t: h.t }; }
  // kameraan käännetyt levyt: vain kuvan näkyvät pikselit (0.08 = varjostimen PALA discard-raja)
  const ox = U.oikea.value.x, oz = U.oikea.value.z, nx = -oz, nz = ox, nimittaja = d[0] * nx + d[2] * nz;
  const levyOsuma = (px, ala, pz, w, h, c, kohde) => {
    if (!nimittaja) return;
    const t = ((px - o[0]) * nx + (pz - o[2]) * nz) / nimittaja; if (!(t > 0 && t < paras.t)) return;
    const u = ((o[0] + d[0] * t - px) * ox + (o[2] + d[2] * t - pz) * oz) / w + 0.5, v = (o[1] + d[1] * t - ala) / h;
    if (u < 0 || u >= 1 || v <= 0 || v > 1) return;
    if (c.getContext('2d').getImageData(Math.floor(u * c.width), Math.floor((1 - v) * c.height), 1, 1).data[3] < 0.08 * 255) return;
    paras = { kohde, laatikko: null, kavely: { x: kohde.ruutu.x, y: kohde.ruutu.y }, t };
  };
  for (const l of levyOsumat) levyOsuma(l.p[0] + ox * l.sivu - oz * l.maa, l.p[1] + l.nosto, l.p[2] + oz * l.sivu + ox * l.maa, l.w, l.h, l.c, l.kohde);
  for (const m of spritet.values()) if (m.visible && m.userData.kohde) levyOsuma(m.position.x, m.position.y, m.position.z, m.scale.x, m.scale.y, m.userData.c, m.userData.kohde);
  return paras;
};
const dom = renderer.domElement, sormet = new Map();
let raahattu = false, nipistys = 0;
// -- hiiren lukitus silmätilassa: tähtäin keskellä. Esc vapauttaa ensin hiiren (selain tekee sen itse), seuraava Esc sulkee 3D:n.
let lukkoEi = false, oliLukittu = false, ikkunaAuki = false;
const lukossa = () => document.pointerLockElement === dom;
const lukitse = () => {
  if (lukossa() || lukkoEi || ikkunaAuki || !dom.requestPointerLock) return false;
  try { const p = dom.requestPointerLock(); if (p && p.catch) p.catch(() => { if (!oliLukittu) lukkoEi = true; }); } catch (x) { lukkoEi = true; return false; }
  return true;
};
const vapauta = () => { if (lukossa() && document.exitPointerLock) document.exitPointerLock(); };
kuuntele(document, 'pointerlockchange', () => { if (lukossa()) oliLukittu = true; else peruTeko(); });
kuuntele(document, 'pointerlockerror', () => { if (!oliLukittu) lukkoEi = true; });
siivoukset.push(vapauta, () => peruTeko());   // 3D kiinni kesken painalluksen: louhinta ja jousen veto peruuntuvat
const keskikohta = () => { const r = dom.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

// -- teko: sama vaiheistus kuin hiirellä 2D:ssä (alas, ylos, peru, teko). nappi 0 = lyö ja louhi, 2 = aseta ja käytä,
//    puuttuu = sormi (kuten 2D-napautus: kaikki teot, pohjassa pitäminen louhii).
// teot: hiiren nappi (0, 2) tai sormi -> käynnissä oleva teko. Toinen nappi voi alkaa ja päättyä, kun toinen on pohjassa.
const teot = new Map();
const kohdeAvain = k => String(k.kaluste) + '|' + (k.ruutu ? k.ruutu.x + ',' + k.ruutu.y : '');
const aloitaTeko = (x, y, nappi, avain = nappi) => {
  const m = H3D ? null : window.mc5; if (!m || !m.klikki || !m.klikki.kohde) return;
  const o = kohdista(x, y), r = m.klikki.kohde(o.kohde, nappi);
  const q = { r, nappi, o, x, y, pidossa: !!(r && r.alas && !(nappi === 2 && r.teko)), avain: kohdeAvain(o.kohde) };
  teot.set(avain, q);
  if (q.pidossa) r.alas();
};
// Vasen ja sormi kuten 2D:n klikkaus (alas, ylos, teko); oikealla pelkkä teko (avaus), tai alas/ylos kun tekoa ei ole (jousi).
const lopetaTeko = avain => {
  const q = teot.get(avain); if (!q) return; teot.delete(avain);
  const sormi = avain === 'sormi';   // hiiri ei koskaan kävelytä 3D:ssä (WASD), sormella ei ole näppäimistöä
  if (!q.r) { if (sormi && q.o.kavely) kavele(q.o.kavely.x, q.o.kavely.y); return; }
  if (q.pidossa && q.r.ylos) q.r.ylos();
  const teko = (!sormi && q.r.ilmanKavelya) || q.r.teko;
  if (teko) teko();
};
function peruTeko() { for (const q of teot.values()) if (q.pidossa && q.r.peru) q.r.peru(); teot.clear(); }

kuuntele(dom, 'contextmenu', ev => ev.preventDefault());
kuuntele(dom, 'pointerdown', ev => {
  ev.preventDefault(); if (kirjoittaa()) document.activeElement.blur();
  const hiiri = ev.pointerType === 'mouse';
  if (cam.silmat && hiiri && !lukossa() && lukitse()) return;   // ensimmäinen painallus vain lukitsee hiiren
  try { dom.setPointerCapture(ev.pointerId); } catch (x) {}
  if (!sormet.size) raahattu = false;
  sormet.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY, b: ev.button }); nipistys = 0;
  if (sormet.size > 1) { raahattu = true; peruTeko(); return; }
  if (!hiiri) aloitaTeko(ev.clientX, ev.clientY, undefined, 'sormi');
  else hiiriTeko(ev);
});
// vasen = lyö ja louhi, oikea = käytä ja aseta (kiertotila ja silmätila)
const hiiriTeko = ev => { if (ev.button !== 0 && ev.button !== 2) return; const [x, y] = lukossa() ? keskikohta() : [ev.clientX, ev.clientY]; aloitaTeko(x, y, ev.button); };
const kaanna = (dx, dy) => { cam.kulma += dx * 0.006; cam.korkeus = Math.max(-1.5, Math.min(1.5, cam.korkeus + dy * 0.005)); };   // demo.js herkkyys; 1,5 rad = ei navan yli
kuuntele(dom, 'pointermove', ev => {
  // toinen nappi toisen ollessa pohjassa: selain ei lähetä pointerdown/up-tapahtumaa, vaan pointermoven, jossa button on muuttunut nappi
  if (ev.pointerType === 'mouse' && (ev.button === 0 || ev.button === 2) && sormet.has(ev.pointerId)) {
    if (ev.buttons & (ev.button === 0 ? 1 : 2)) hiiriTeko(ev); else lopetaTeko(ev.button);
  }
  if (lukossa()) { kaanna(ev.movementX || 0, ev.movementY || 0); return; }
  const p = sormet.get(ev.pointerId); if (!p) return;
  const dx = ev.clientX - p.x, dy = ev.clientY - p.y; p.x = ev.clientX; p.y = ev.clientY;
  if (sormet.size > 1) {
    const [a, b] = [...sormet.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (nipistys && d) zoomaa(nipistys / d); nipistys = d; return;
  }
  if (!raahattu && Math.hypot(p.x - p.x0, p.y - p.y0) < RAAHAUS_PX) { for (const q of teot.values()) { q.x = ev.clientX; q.y = ev.clientY; } return; }
  raahattu = true; peruTeko();
  kaanna(dx, dy);
});
const irti = ev => {
  const p = sormet.get(ev.pointerId); sormet.delete(ev.pointerId); nipistys = 0;
  if (!p) return;
  if (ev.type !== 'pointerup' || raahattu || sormet.size) { peruTeko(); return; }
  if (teot.size) { for (const avain of [...teot.keys()]) lopetaTeko(avain); return; }
  if (H3D) { if (p.b === 0) napauta(ev.clientX, ev.clientY); return; }   // ilman peliä: hiiri ja sormi kävelyttävät, tuoliin napautus istuu
  if (p.b > 0 || cam.silmat) return;
  if (ev.pointerType === 'mouse') return;
  const k = L.klikRuutu(poimi(ev.clientX, ev.clientY));   // ilman pelin kohderajapintaa (mc5 puuttuu): vain kävely
  if (k) kavele(k.x, k.y);
};
kuuntele(dom, 'pointerup', irti); kuuntele(dom, 'pointercancel', irti);
// Napautus kävelyksi (ilman peliä): lähin osuma (kaluste, hahmo tai lattia) -> sen ruutu; lukitulla hiirellä tähtäimen kohta.
const napautettu = (x, y) => {
  const [cx, cy] = lukossa() ? keskikohta() : [x, y], o = kohdista(cx, cy), r = kalusteet.get(o.kohde.kaluste), q = sadeRuudulta(cx, cy);
  return H3D && r ? H3D.kalusteenRuutu(r, q.o, q.d) : o.kavely;   // sohva: se paikka, jota napautettiin
};
const napauta = (x, y) => { const k = napautettu(x, y); return !!k && kavele(k.x, k.y); };
const zoomaa = k => {
  if (cam.silmat) { if (k > 1) { silmatila(false); cam.etaisyys = 2; } return; }
  cam.etaisyys *= k; if (cam.etaisyys < 1.5) { cam.etaisyys = 1.5; silmatila(true); }
};
// Silmätilassa peliin liittyneellä rulla vaihtaa pikapalkin paikkaa (Minecraft; 1167-reppu.js rulla), muuten se zoomaa.
kuuntele(dom, 'wheel', ev => {
  ev.preventDefault(); ev.stopPropagation();
  if (cam.silmat && kytketty && kytketty.liittynyt && kytketty.liittynyt()) kytketty.emit('rulla3d', ev);
  else zoomaa(Math.exp(ev.deltaY * 0.001));
}, { passive: false });

// ---- puhekuplat ovat hotellin omat: 3D:n ajan ne saavat vain vaakapaikan 3D-kamerasta -------------------------------------------
// Uusi viesti: client kysyy puhujan paikan roomEngine.getRoomObjectScreenLocation-funktiolta (useChatWidget.ts CHAT_EVENT) ja
//   pinoaa kuplan sen mukaan. Näkyvät kuplat: kuplan paikka huoneessa (chat.roomX) asetetaan kameran mukaan ja clientille ilmoitetaan
//   ROOM_ZOOMED, jolloin sen oma koodi siirtää ja pinoaa (ChatWidgetView.tsx, FollowSpeakers + LiftOlderChats). Kuten 2D:ssä, kupla
//   pysyy siinä huoneen kohdassa, jossa puhuja oli, kun kupla nähtiin ensi kerran; se ei seuraa kävelevää puhujaa.
const apuV = new T.Vector3();
const paikkaNyt = ri => {
  const h = hahmot.get(ri); if (h) return { x: h.x, y: h.y, z: h.z, korkeus: h.korkeus, oma: h === oma };
  const o = e.getRoomObject && e.getRoomObject(HUONE, ri, 100), l = o && o.getLocation && o.getLocation();
  return l ? { x: l.x, y: l.y, z: l.z, korkeus: 0, oma: false } : null;
};
const ruutuX = a => {
  const w = dom.clientWidth;
  if (a.oma && cam.silmat) return w / 2;
  apuV.set(a.x + 0.5, a.z + a.korkeus + 0.15, a.y + 0.5).applyMatrix4(kamera.matrixWorldInverse);
  if (apuV.z >= 0) return apuV.x >= 0 ? w : 0;   // kameran takana: sen puolen reunaan (hotelli pysäyttää kuplan reunaan)
  return (apuV.applyMatrix4(kamera.projectionMatrix).x + 1) / 2 * w;
};
const kuplaOliot = () => {
  const tulos = [];
  for (const el of document.querySelectorAll('.nitro-chat-widget:not(.chat-dragout-layer) .bubble-container')) {
    const k = Object.keys(el).find(n => n.startsWith('__reactFiber$'));
    for (let f = k && el[k]; f; f = f.return) {
      const c = f.memoizedProps && f.memoizedProps.chat;
      if (c) { if (c.roomId === HUONE && c.senderCategory === 100 && c.elementRef === el && Number.isFinite(c.roomX)) tulos.push(c); break; }
    }
  }
  return tulos;
};
const ankkurit = new WeakMap(), ennen3d = new WeakMap(kuplaOliot().map(c => [c, c.roomX]));
const siirraHotellinKuplat = () => { if (e.events && e.events.dispatchEvent) e.events.dispatchEvent({ type: 'REE_ROOM_ZOOMED', roomId: HUONE }); };
const paivitaKuplat = () => {
  const oliot = kuplaOliot(); if (!oliot.length) return;
  const rc = e.getRoomInstanceRenderingCanvas(HUONE, 1); if (!rc || !(rc.scale > 0)) return;
  let G = e.getRoomInstanceRenderingCanvasScale ? e.getRoomInstanceRenderingCanvasScale(HUONE, 1) / rc.scale : 1;
  if (!(G > 0 && G <= 1.000001)) G = 1;   // clientin GetShrinkFactor (ChatCameraFollow.ts)
  const S = rc.scale * G, C = (rc.width / 2 + rc.screenOffsetX) * G;
  kamera.updateMatrixWorld();
  let siirtyi = false;
  for (const c of oliot) {
    let a = ankkurit.get(c); if (!a) { a = paikkaNyt(c.senderId); if (!a) continue; ankkurit.set(c, a); }
    const x = Math.round(ruutuX(a));
    if (Math.round(x - c.width / 2) === c.left) continue;
    c.roomX = (x - C) / S; siirtyi = true;
  }
  if (siirtyi) siirraHotellinKuplat();
};
siivoukset.push(() => {   // takaisin 2D-paikoille
  const g = e.getRoomInstanceGeometry && e.getRoomInstanceGeometry(HUONE, 1);
  let siirtyi = false;
  for (const c of kuplaOliot()) {
    const a = ankkurit.get(c), p = a && !ennen3d.has(c) && g && g.getScreenPoint && g.getScreenPoint(a);
    if (ennen3d.has(c)) c.roomX = ennen3d.get(c); else if (p) c.roomX = p.x; else continue;
    siirtyi = true;
  }
  if (siirtyi) siirraHotellinKuplat();
});
if (typeof e.getRoomObjectScreenLocation === 'function') {
  const alku = e.getRoomObjectScreenLocation, omaOminaisuus = Object.prototype.hasOwnProperty.call(e, 'getRoomObjectScreenLocation');
  const kaare = function (huone, id, kategoria) {
    const p = alku.apply(this, arguments);
    if (p && !kiinni && huone === HUONE && kategoria === 100) try { const a = paikkaNyt(id); if (a) p.x = ruutuX(a); } catch (x) { virhe('kupla', x); }
    return p;
  };
  e.getRoomObjectScreenLocation = kaare;
  siivoukset.push(() => { if (e.getRoomObjectScreenLocation === kaare) { if (omaOminaisuus) e.getRoomObjectScreenLocation = alku; else delete e.getRoomObjectScreenLocation; } });
}

// ---- hotellin piirto kevyeksi; sulkiessa täsmälleen ennalleen -----------------------------------------------------------------
const piilotetut = new Map();   // olio -> aiempi arvo
let maskattu = null;   // huonekangas, jonka kuva on piilotettu
// Huonekankaan spritekierros (RoomSpriteCanvas.render -> renderFrame/renderObject, tuhansia spritejä) ajetaan 3D:n aikana vain
//   LUKU_MS välein: kuva on peitossa, ja ainoa sen tulosten käyttäjä 3D:n aikana on lue(), joka ajaa samaan tahtiin (tahti siis
//   johdettu lukijasta). update = true (RoomRenderer.update pakottaa) menee läpi aina. Hahmojen liike tulee logiikasta eikä tästä.
//   Täysi tahti palautuu: sulku, Esc, huoneen vaihto, skriptin päivitys, piilotettu sivu, kehyksen virhe ja WebGL-kontekstin menetys.
//   Ei törmää 1167-nopeus.js:ään: se käärii saman kankaan renderFrame- ja renderObject-funktiot, tämä vain render-funktion.
let harvennettu = null;
const harvenna = rc => {
  if (!rc || typeof rc.render !== 'function' || (harvennettu && harvennettu.rc === rc && rc.render === harvennettu.oma)) return;
  palautaPiirto();
  const alku = rc.render, omaOminaisuus = Object.prototype.hasOwnProperty.call(rc, 'render'); let viime = 0;
  const oma = function (aika, pakota) { const t = nyt(); if (!pakota && t - viime < LUKU_MS) return; viime = t; return alku.apply(this, arguments); };
  rc.render = oma; harvennettu = { rc, alku, oma, omaOminaisuus };
};
const palautaPiirto = () => {
  const h = harvennettu; harvennettu = null;
  if (h && h.rc.render === h.oma) { if (h.omaOminaisuus) h.rc.render = h.alku; else delete h.rc.render; }
};
siivoukset.push(palautaPiirto);
kuuntele(document, 'visibilitychange', () => { if (document.hidden) palautaPiirto(); });   // näkyviin tullessa paivita() harventaa uudestaan
kuuntele(renderer.domElement, 'webglcontextlost', () => sulje());
const kevenna = () => {
  const rc = e.getRoomInstanceRenderingCanvas(HUONE, 1), m = rc && rc.master;
  if (!document.hidden) harvenna(rc);
  if (m && m.visible !== false) { if (!piilotetut.has(m)) piilotetut.set(m, m.visible); m.visible = false; maskattu = rc; }
};
siivoukset.push(() => {
  for (const [o, v] of piilotetut) o.visible = v; piilotetut.clear();
  // Jos huoneen spritet muuttuivat piilossa, Pixi on tehnyt piirto-ohjeet ilman maskin muotoa, ja maski peittää koko huoneen (musta kuva).
  //   Sama maski uudelleen paikalleen: ohjeet tehdään uusiksi, nyt näkyvästä kuvasta.
  const rc = maskattu; maskattu = null;
  const d = rc && rc._display, m = d && !d.destroyed && d.mask; if (m) { d.mask = null; d.mask = m; }
});

// ---- silmukka -----------------------------------------------------------------------------------------------------------------
const rakenna = muuttui => {
  let geom = false;
  if (muuttui || kuutiotVanhat || muutVanhat || atlasKasvoi || likaiset.size || siivottavat.size) {
    const t0 = nyt();
    if (kuutiotVanhat) { rakennaKuutiot(); geom = true; }
    if (muutVanhat) rakennaMuut(); else if (likaiset.size || siivottavat.size) rakennaIrtaimet();
    mittaus.geometriaMs = nyt() - t0;
    if (atlasVanha) { atlasVanha = false; atlasTex.needsUpdate = true; }
    pohjataso.scale.set(W, H, 1); pohjataso.position.set(W / 2, -0.02, H / 2); pohjataso.visible = !(H3D && H3D.lattia());
  }
  return geom;
};
const paivita = () => {
  if (H3D && H3D.paivita()) pohjataso.visible = !H3D.lattia();
  const l0 = nyt(), muuttui = lue(); mittaus.lukuMs = nyt() - l0;
  const geom = rakenna(muuttui);
  paivitaValo(geom);
  kevenna(); kytkePeli(); varmista(); haeKatkotut();
};
let raf = 0, luettu = 0, mitta = nyt(), kehyksia = 0, leveys = 0, korkeus = 0;
const kehys = () => {
  if (kiinni) return;
  raf = requestAnimationFrame(kehys);
  try {
    if (Number(e.activeRoomId) !== HUONE) return sulje();
    const t = nyt();
    if (paivitaTalo() || t - luettu >= LUKU_MS) { luettu = t; paivita(); }
    const w = kerros.clientWidth, h = kerros.clientHeight;
    if (w !== leveys || h !== korkeus) { leveys = w; korkeus = h; renderer.setSize(w, h, false); kamera.aspect = w / (h || 1); kamera.updateProjectionMatrix(); }   // linssi: sijoitaKamera
    askeltaja.tarkista();
    paivitaSuunnat();
    const cx = kamera.position.x - 0.5, cy = kamera.position.z - 0.5;
    nahdyt = new Set();
    paivitaHahmot(cx, cy, t); paivitaElaimet(cx, cy); paivitaMobit(cx, cy); paivitaPeliesineet(); paivitaElavat(); paivitaEfektit(cx, cy);
    for (const [avain, m] of spritet) if (!nahdyt.has(avain)) { world.remove(m); spritet.delete(avain); }
    tyoHahmot(); laskeValoa(TYO_MS);
    sijoitaKamera(); kameraValmis = true; taivas(); paivitaKuplat(); paivitaTahtain();
    if (H3D) H3D.kehys(kamera.position, cam.silmat);
    const p0 = nyt(); renderer.render(scene, kamera); mittaus.piirtoMs = nyt() - p0;
    esiJatka();
    kehyksia++; if (t - mitta >= 1000) { mittaus.fps = kehyksia * 1000 / (t - mitta); kehyksia = 0; mitta = t; }
  } catch (x) { virhe('kehys', x); palautaPiirto(); }   // seuraava paivita() harventaa uudestaan, jos näkymä toimii
};

function sulje() {
  if (kiinni) return;
  kiinni = true; cancelAnimationFrame(raf);
  for (const f of siivoukset.splice(0).reverse()) { try { f(); } catch (x) { virhe('sulku', x); } }
  ilmoitaSuljettu();
}

{
  const t0 = nyt();
  try { paivita(); } catch (x) { sulje(); throw x; }
  mittaus.avausMs = nyt() - t0;
  kehys();
}

return {
  sulje,
  kappaleet: () => KAPPALEET && KAPPALEET.tila(),
  tila: () => Object.assign({ harvennettu: !!harvennettu, irtaimia: irtaimet.size, esikuvia: esiLista.length, kalusteita: kalusteet.size, palikoita: solut.size, tyyppeja: tyypit.size, ilmanKuvaa: [...kalusteet.values()].filter(r => r.tyyppi ? !(tyypit.get(r.tyyppi) || {}).tahkot : !r.kuva).length, atlas: atlasKoko, spriteja: spritet.size, hahmokuvia: hahmoKuvat.size, jonossa: jono.size, paikattu: taytto.size, kierto: L.kameranKierto(cam.kulma), kopioita: [...kloonit.values()].reduce((s, m) => s + m.size, 0),
    piirtokutsut: renderer.info.render.calls, kolmiot: renderer.info.render.triangles, tekstuurit: renderer.info.memory.textures, geometriat: renderer.info.memory.geometries, leivottu, virheet: virheet.slice() }, mittaus),
  // testit ja vaiheen 2 rajapinta
  // nitro/3d-vertaa.js: kuva hotellin 2D-kuvaa vasten. cam.vertailu(kamera) asettaa silloin kameran.
  vertailu: () => ({ T, e, HUONE, ZS, scene, world, renderer, spritet, kalusteet, hahmoKuvat, kooste, malliVerkko, tasoVerkko, levyVerkko: levyVerkot[0], jonossa: jono.size, kesken: !!(KAPPALEET && (KAPPALEET.tila() || {}).jonossa) || muutVanhat }),
  cam, kamera: () => kamera, oma: () => oma, kavely, poimi, kohdista, vaihdaSilmat, huone3d: () => H3D && H3D.tila(),
  // kosketusohjaus omasta tiedostosta (3d-kosketus.js): askel([dx, dy] | null) kuten WASD, kavele(x, y) = napautettu ruutu, zoomaa(k) = nipistys kuten rulla
  ohjaus: { askel: s => { ohjain = s; askeltaja.tarkista(); }, kavele, napautettu, zoomaa, elementti: renderer.domElement, kerros },
  piste: (x, y, z) => { const v = new T.Vector3(x, y, z).project(kamera), r = dom.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; },
};
