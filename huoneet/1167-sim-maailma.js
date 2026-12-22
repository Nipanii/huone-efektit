// Huone 1167, peli v5: maailma (kartta, seisontapaikat, askel, reitit, valo). TYNKÄ: rungon versio, jonka työ 2 korvaa
//   (re-lab tmp/minecraft/v5-tyo-2-maailma.md). Rajapinta: v5-suunnitelma.md kohta 3.2. Isomorfinen (node require / huoneskripti).
// Aine: 0 ilma, 1 kiinteä, 2 vesi, 3 varjokatto (liikkeelle ilmaa, pysäyttää taivaan valon; orkku 22.12.).
// Tynkä osaa: kartan koodauksen ja purun, aine(), seisoo(), yksinkertaisen askeleen (ylös 1, alas 3) ja reitin (leveyshaku),
//   valo() palauttaa vain taivaan valon ilman lohkovaloa (työ 2 tekee 1167-taivas.js:n algoritmin).
'use strict';
(function (juuri) {
  const MC5SIM = juuri.MC5SIM = juuri.MC5SIM || {};
  MC5SIM.moduulit = MC5SIM.moduulit || {};

  // Ajonpituuskoodaus: [arvo, määrä, arvo, määrä, ...]. Ilmakerrokset maan yläpuolella tiivistyvät pitkiksi ajoiksi.
  const koodaa = k => {
    const a = k.aine, r = [];
    for (let i = 0; i < a.length;) { let j = i + 1; while (j < a.length && a[j] === a[i]) j++; r.push(a[i], j - i); i = j; }
    return { W: k.W, H: k.H, Z: k.Z, aine: r, lahteet: k.lahteet || [], paikat: k.paikat || {}, tiiviste: k.tiiviste || tiiviste(k) };
  };
  const pura = v => {
    const N = v.W * v.H * v.Z, a = new Uint8Array(N); let i = 0;
    for (let q = 0; q + 1 < v.aine.length; q += 2) { const n = v.aine[q + 1]; a.fill(v.aine[q], i, Math.min(N, i + n)); i += n; }
    if (i !== N) throw new Error('kartta: ' + i + ' ruutua, odotettiin ' + N);
    const k = { W: v.W, H: v.H, Z: v.Z, aine: a, lahteet: v.lahteet || [], paikat: v.paikat || {} };
    k.tiiviste = tiiviste(k); return k;
  };
  // FNV-1a 32 bit kartan sisällöstä (aine + lähteet + paikat): sama kartta -> sama tiiviste clientissä ja palvelimella.
  const tiiviste = k => {
    let h = 0x811c9dc5 >>> 0; const lisaa = b => { h ^= b & 255; h = Math.imul(h, 0x01000193) >>> 0; };
    for (const n of [k.W, k.H, k.Z]) { lisaa(n); lisaa(n >> 8); }
    for (let i = 0; i < k.aine.length; i++) lisaa(k.aine[i]);
    const s = JSON.stringify([k.lahteet || [], k.paikat || {}]); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); lisaa(c); lisaa(c >> 8); }
    return ('0000000' + h.toString(16)).slice(-8);
  };

  const maailma = kartta => {
    const k = ArrayBuffer.isView(kartta.aine) ? kartta : pura(kartta);   // isView toimii myös toisesta vm-kontekstista tulevalle taulukolle
    const { W, H, Z } = k, A = k.aine, idx = (x, y, z) => x + W * (y + H * z);
    const aine = (x, y, z) => { if (z < 0) return 1; if (x < 0 || y < 0 || x >= W || y >= H || z >= Z) return 0; return A[idx(x, y, z)]; };
    const seisoo = (x, y, z, korkeus = 2) => {
      if (x < 0 || y < 0 || x >= W || y >= H || z < 0 || z >= Z) return false;
      if (aine(x, y, z - 1) !== 1) return false;
      for (let i = 0; i < korkeus; i++) { const q = aine(x, y, z + i); if (q !== 0 && q !== 3) return false; }   // 3 = varjokatto: liikkeelle ilmaa
      return true;
    };
    const SUUNNAT = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    const naapurit = (p, o = {}) => {
      const kor = o.korkeus || 2, out = [];
      for (const [dx, dy] of SUUNNAT) {
        const x = p.x + dx, y = p.y + dy;
        for (let dz = 1; dz >= -3; dz--) {   // TYNKÄ: ylös 1, alas 3 (työ 2: lähteet ja hämähäkin kiipeäminen)
          const z = p.z + dz; if (!seisoo(x, y, z, kor)) continue;
          if (dx && dy && !(seisoo(p.x + dx, p.y, z, kor) && seisoo(p.x, p.y + dy, z, kor))) break;
          out.push({ x, y, z }); break;
        }
      }
      return out;
    };
    const reitti = (a, b, o = {}) => {   // TYNKÄ: leveyshaku (työ 2: A* ja kantama)
      const avain = p => p.x + ',' + p.y + ',' + p.z, edel = new Map([[avain(a), null]]), jono = [a];
      for (let i = 0; i < jono.length; i++) {
        const p = jono[i];
        if (p.x === b.x && p.y === b.y && p.z === b.z) { const r = []; for (let q = p; q; q = edel.get(avain(q))) r.unshift(q); return r; }
        for (const n of naapurit(p, o)) { const kk = avain(n); if (!edel.has(kk)) { edel.set(kk, p); jono.push(n); } }
      }
      return null;
    };
    const lahteet = new Map();
    const valo = (x, y, z) => {   // TYNKÄ: taivas 15 jos pylväs on auki ylös asti, muuten 0; lohkovalo 0
      let taivas = 15; for (let q = Math.max(0, Math.floor(z)); q < Z; q++) { const a = aine(Math.round(x), Math.round(y), q); if (a === 1 || a === 3) { taivas = 0; break; } }
      return { lohko: 0, taivas, sisainen: taivas };
    };
    const pinta = (x, y) => { for (let z = Z - 1; z >= 0; z--) if (seisoo(x, y, z, 1)) return z; return null; };
    const piilotetut = new Set();
    return {
      W, H, Z, tiiviste: k.tiiviste, kartta: k,
      aine, seisoo, naapurit, reitti, valo, pinta,
      lahde: (tunnus, l) => { if (l == null) lahteet.delete(String(tunnus)); else lahteet.set(String(tunnus), l); },
      paikat: laji => (k.paikat && k.paikat[laji]) || [],
      piilota: (id, v) => { if (v) piilotetut.add(id); else piilotetut.delete(id); },
      piilossa: id => piilotetut.has(id),
    };
  };
  maailma.koodaa = koodaa; maailma.pura = pura; maailma.tiiviste = tiiviste;
  MC5SIM.maailma = maailma;
  if (typeof module !== 'undefined' && module.exports) module.exports = MC5SIM;
})(typeof globalThis !== 'undefined' ? globalThis : this);
