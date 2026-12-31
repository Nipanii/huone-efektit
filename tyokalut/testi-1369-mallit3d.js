// Yksikkötesti huoneet/1369-mallit3d.js -malleille.
// Aja: node tyokalut/testi-1369-mallit3d.js
'use strict';

const assert = require('assert');
const T = require('../huoneet/1167-3d-three.js');
const api = require('../huoneet/1369-mallit3d.js');

const TOL = 1e-4;
const KAIKKI_SUUNNAT = [0, 90, 180, 270];

function laskeKolmiot(obj) {
  let tris = 0;
  obj.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry;
    if (g.index) tris += g.index.count / 3;
    else if (g.attributes && g.attributes.position) tris += g.attributes.position.count / 3;
  });
  return tris;
}

// 1) Tuntematon tyyppi palauttaa null
assert.strictEqual(api.malli(T, 'olematon_kaluste_xyz', 0, 0), null, 'tuntemattoman tyypin pitää palauttaa null');
assert.strictEqual(api.malli(T, '', 0, 0), null, 'tyhjän tyypin pitää palauttaa null');

// 2) Jokainen malli syntyy jokaiseen suuntaan ja tilaan, rajalaatikko ruutujen sisällä, pohja tasolla 0
const tyypit = Object.keys(api.REKISTERI);
assert.ok(tyypit.length === 5, `odotettiin 5 mallia, saatiin ${tyypit.length}`);

const yhteenveto = [];
for (const tyyppi of tyypit) {
  const meta = api.REKISTERI[tyyppi];
  for (const suunta of KAIKKI_SUUNNAT) {
    const n = api.nakyma(suunta, meta.mitat);
    const minX = -0.5;
    const maxX = n.sx - 0.5;
    const minZ = -0.5;
    const maxZ = n.sy - 0.5;

    for (const tila of meta.tilat) {
      const grp = api.malli(T, tyyppi, suunta, tila);
      assert.ok(grp && grp.isGroup, `${tyyppi} s=${suunta} t=${tila}: ei ole T.Group`);
      grp.updateMatrixWorld(true);

      const box = new T.Box3().setFromObject(grp);
      assert.ok(Number.isFinite(box.min.y) && Number.isFinite(box.max.y), `${tyyppi} s=${suunta} t=${tila}: virheellinen rajalaatikko`);

      // Pohjan tarkistus: y = 0 (pieni toleranssi liukuluku-/pyöristysvirheille).
      assert.ok(
        Math.abs(box.min.y) <= 0.02,
        `${tyyppi} s=${suunta} t=${tila}: pohja min.y=${box.min.y.toFixed(4)} (odotettiin ~0)`
      );

      // Jalanjäljen tarkistus: X in [-0.5, sx-0.5], Z in [-0.5, sy-0.5]
      assert.ok(
        box.min.x >= minX - TOL && box.max.x <= maxX + TOL,
        `${tyyppi} s=${suunta} t=${tila}: X=${box.min.x.toFixed(3)}..${box.max.x.toFixed(3)} ylittää [${minX}, ${maxX}]`
      );
      assert.ok(
        box.min.z >= minZ - TOL && box.max.z <= maxZ + TOL,
        `${tyyppi} s=${suunta} t=${tila}: Z=${box.min.z.toFixed(3)}..${box.max.z.toFixed(3)} ylittää [${minZ}, ${maxZ}]`
      );

      if (suunta === meta.suunnat[0] && (tila === 0 || tila === 1)) {
        const size = new T.Vector3();
        box.getSize(size);
        yhteenveto.push({
          tyyppi,
          suunta,
          tila,
          tris: laskeKolmiot(grp),
          koko: `${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)}`,
          minY: box.min.y.toFixed(4),
          x: `${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)}`,
          z: `${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)}`,
        });
      }
    }
  }
}

// 3) vapauta() kutsuu dispose() kaikelle luodulle geometrialle ja materiaalille
const luodutGeo = new Set();
const luodutMat = new Set();
const disposedGeo = new Set();
const disposedMat = new Set();

function makeSpy(origFn, seen, disposed) {
  return function (...args) {
    const inst = new origFn(...args);
    seen.add(inst);
    const origDispose = inst.dispose.bind(inst);
    inst.dispose = () => {
      disposed.add(inst);
      return origDispose();
    };
    return inst;
  };
}

api.vapauta();

const Tspy = Object.assign({}, T, {
  BoxGeometry: makeSpy(T.BoxGeometry, luodutGeo, disposedGeo),
  CylinderGeometry: makeSpy(T.CylinderGeometry, luodutGeo, disposedGeo),
  TorusGeometry: makeSpy(T.TorusGeometry, luodutGeo, disposedGeo),
  SphereGeometry: makeSpy(T.SphereGeometry, luodutGeo, disposedGeo),
  MeshBasicMaterial: makeSpy(T.MeshBasicMaterial, luodutMat, disposedMat),
});

for (const tyyppi of tyypit) {
  for (const tila of api.REKISTERI[tyyppi].tilat) {
    api.malli(Tspy, tyyppi, 0, tila);
    // Toinen luonti samalla tyypillä pitää käyttää jaettua varastoa (ei uusia geometrioita/materiaaleja).
  }
}
const geoEnnen = luodutGeo.size;
const matEnnen = luodutMat.size;
assert.ok(geoEnnen > 0 && matEnnen > 0, 'spy ei havainnut luotuja resursseja');

for (const tyyppi of tyypit) {
  api.malli(Tspy, tyyppi, 90, 0);
}
assert.strictEqual(luodutGeo.size, geoEnnen, 'geometrioita ei jaettu saman tyypin kesken');
assert.strictEqual(luodutMat.size, matEnnen, 'materiaaleja ei jaettu saman tyypin kesken');

api.vapauta();
assert.strictEqual(disposedGeo.size, luodutGeo.size, `vapauta() jätti geometrioita vapauttamatta: ${disposedGeo.size}/${luodutGeo.size}`);
assert.strictEqual(disposedMat.size, luodutMat.size, `vapauta() jätti materiaaleja vapauttamatta: ${disposedMat.size}/${luodutMat.size}`);

console.log('OK: testi-1369-mallit3d.js läpi');
console.log(`Resurssit: ${geoEnnen} geometriaa, ${matEnnen} materiaalia jaettu ja vapautettu`);
for (const r of yhteenveto) {
  console.log(`  ${r.tyyppi} s=${r.suunta} t=${r.tila}: ${r.tris} kolmiota, koko=${r.koko}, minY=${r.minY}, x=${r.x}, z=${r.z}`);
}
