// Mittari, joka hylkää kappaleet piirretyn geometrian perusteella, vaikka vastaavuus hotellin kuvaan olisi yli kynnyksen: hotellin kulmasta
//   rakoa, läpi työntyvää yläosaa tai puuttuvaa takaseinää ei näy. Syöte on oikean näkymän verkko (nakyma-nodessa.js).
//   palikat(n, valitse) -> { esineita, kuvina, raot, lapi, valit, reiat, siirretty }, jokainen vika tekstinä. Tyhjät listat = kunnossa.
//     kuvina    = kappaletta ei ole piirretty lainkaan (esine jäi kameraan kääntyväksi kuvaksi)
//     raot      = vierekkäisten välissä tyhjää, tai esineet leikkaavat toisensa sivusuunnassa
//     lapi      = alemman yläpinta ylemmän pohjan yläpuolella samalla ruudulla
//     valit     = alemman yläpinta jää ylemmän pohjan alle, vaikka alemman oma kuva yltäisi siihen (tai jäisi enintään sovitusaskeleen vajaaksi)
//     reiat     = ylhäältä tai sivulta näkyy läpi: jokin kohta jalanjäljestä, sivusta tai portaan etureunasta on ilman pintaa, tai pinnan kuvassa on läpinäkyvä kohta
//     siirretty = pinotulla palikalla on nousua kameraa kohti, vaikka mikään ei työnny sen läpi
//   valitse(r) = mitkä kalusteet ovat palikoita (umpinainen laatikko tai porras, joka täyttää jalanjälkensä). korkeus(r) = lajin oman kuvan korkeus ruutuina.
'use strict';
const ASKEL = 1 / 16;   // sama kuin 3d-kalusteet.js ASKEL
const E = 1e-6;         // liukulukujen pyöristys

function palikat(n, valitse, korkeus) {
  const v = n.nakyma.vertailu(), ulos = { esineita: 0, kuvina: [], raot: [], lapi: [], valit: [], reiat: [], siirretty: [] }, kaikki = [];
  const g = v.malliVerkko && v.malliVerkko.geometry.attributes, P = g && g.position.array, U = g && g.uv.array, N = g && g.normaali && g.normaali.array, K = v.malliVerkko && v.malliVerkko.material.uniforms.map.value.image;
  for (const r of v.kalusteet.values()) {
    if (!valitse(r)) continue; ulos.esineita++;
    const nimi = r.nimi + '#' + r.id + ' (' + r.x + ',' + r.y + ',' + r.z + ')';
    if (!P || !r.kappale || !r.osa || r.osa[1] <= r.osa[0]) { ulos.kuvina.push(nimi); continue; }
    const q = { r, nimi, a: [Infinity, Infinity, Infinity], b: [-Infinity, -Infinity, -Infinity], tahot: [], nousu: 0 };
    for (let i = r.osa[0]; i < r.osa[1]; i += 4) {
      const kulmat = [0, 1, 2, 3].map(k => [P[(i + k) * 3], P[(i + k) * 3 + 1], P[(i + k) * 3 + 2]]), uv = [0, 1, 2, 3].map(k => [U[(i + k) * 2] * K.width, U[(i + k) * 2 + 1] * K.height]);
      for (const p of kulmat) for (let m = 0; m < 3; m++) { q.a[m] = Math.min(q.a[m], p[m]); q.b[m] = Math.max(q.b[m], p[m]); }
      const akseli = [0, 1, 2].find(m => kulmat.every(p => Math.abs(p[m] - kulmat[0][m]) < 1e-5));   // liukuluku 32-bittisessä verkossa
      let lapi = 0; const x0 = Math.round(Math.min(...uv.map(p => p[0]))), x1 = Math.round(Math.max(...uv.map(p => p[0]))), y0 = Math.round(Math.min(...uv.map(p => p[1]))), y1 = Math.round(Math.max(...uv.map(p => p[1])));
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (K.data[(y * K.width + x) * 4 + 3] < 0.08 * 255) lapi++;   // 0.08 = varjostimen raja kaistalla 0
      q.tahot.push({ akseli, taso: kulmat[0][akseli], a: [0, 1, 2].map(m => Math.min(...kulmat.map(p => p[m]))), b: [0, 1, 2].map(m => Math.max(...kulmat.map(p => p[m]))), lapi });
      if (g.nousu) q.nousu = Math.max(q.nousu, g.nousu.array[i]);
    }
    kaikki.push(q);
  }
  const p32 = 1e-5, ala = q => [q.r.x, q.r.y, q.r.x + q.r.sx, q.r.y + q.r.sy], pari = (s, t) => { const A = ala(s), B = ala(t); return [Math.min(A[2], B[2]) - Math.max(A[0], B[0]), Math.min(A[3], B[3]) - Math.max(A[1], B[1])]; };   // p32 = 32-bittinen verkko
  for (const s of kaikki) {
    let paalla = false; const peitossa = { x0: false, x1: false, y0: false, y1: false };
    for (const t of kaikki) {
      if (s === t) continue; const [dx, dy] = pari(s, t), paallekkain = dx > E && dy > E;
      if (paallekkain && t.r.z > s.r.z + E) {
        const vali = t.r.z - s.b[1], oma = s.r.z + korkeus(s.r) - t.r.z;
        if (t.b[1] >= s.b[1] - ASKEL - p32 && vali < -p32) ulos.lapi.push(s.nimi + ' työntyy ' + (-vali).toFixed(4) + ' ruutua läpi: ' + t.nimi);
        if (vali > p32 && oma >= -ASKEL - E && !kaikki.some(o => o !== t && o !== s && pari(s, o).every(d => d > E) && o.r.z > s.r.z + E && o.r.z < t.r.z - E)) ulos.valit.push(s.nimi + ' jää ' + vali.toFixed(4) + ' ruutua vajaaksi: ' + t.nimi);
        if (Math.abs(vali) <= p32) paalla = true;
      }
      const korkeudet = Math.min(s.b[1], t.b[1]) - Math.max(s.a[1], t.a[1]);
      for (const [ak, d, muu] of [[0, dx, dy], [2, dy, dx]]) if (Math.abs(d) < E && muu > E && korkeudet > p32) {   // sivut vastakkain: s on t:n pienemmällä puolella
        const [so, to] = ak ? [s.r.y, t.r.y] : [s.r.x, t.r.x]; if (so > to) continue;
        const rako = t.a[ak] - s.b[ak]; if (Math.abs(rako) > p32) ulos.raot.push((rako > 0 ? 'rako ' : 'leikkaus ') + Math.abs(rako).toFixed(4) + ' ruutua: ' + s.nimi + ' ja ' + t.nimi);
      }
      if (t.a[1] <= s.a[1] + p32 && t.b[1] >= s.b[1] - p32) { if (Math.abs(dx) < E && dy >= s.r.sy - E) peitossa[t.r.x < s.r.x ? 'x0' : 'x1'] = true; if (Math.abs(dy) < E && dx >= s.r.sx - E) peitossa[t.r.y < s.r.y ? 'y0' : 'y1'] = true; }
    }
    // Jalanjälki kuvapisteen välein: ylin yläpinta joka kohdassa, ja jokaisella korkeuserolla (myös ulkoreunalla) pystytaho koko matkalta.
    const RUUTU = 32, [x0, y0] = ala(s), nx = s.r.sx * RUUTU, ny = s.r.sy * RUUTU, puute = new Set(), H = [];   // 32 = kuvapistettä ruudun reunaa pitkin, sama kuin pintojen kuvissa
    const X = i => x0 + (i + 0.5) / RUUTU, Y = j => y0 + (j + 0.5) / RUUTU, sisalla = (f, p) => p.every((v, m) => m === f.akseli || v >= f.a[m] - p32 && v <= f.b[m] + p32);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { let h = -Infinity; for (const f of s.tahot) if (f.akseli === 1 && f.taso > h && sisalla(f, [X(i), 0, Y(j)])) h = f.taso; H.push(h > -Infinity ? h : null); if (h === -Infinity) puute.add('yläpinta puuttuu');   // null = tyhjä kohta: sen reunoja ei tutkita enää erikseen
      else for (const f of s.tahot) if (f.akseli === 1 && f.taso === h && f.lapi && !paalla) puute.add('yläpinnassa ' + f.lapi + ' läpinäkyvää kuvapistettä'); }
    const seina = (akseli, taso, muu, a, b, nimi2) => { for (let h = Math.min(a, b) + 0.5 / RUUTU; h < Math.max(a, b) - p32; h += 1 / RUUTU) { const f = s.tahot.find(q => q.akseli === akseli && Math.abs(q.taso - taso) <= p32 && sisalla(q, akseli ? [muu, h, 0] : [0, h, muu])); if (!f) puute.add(nimi2 + ' ilman tahoa'); else if (f.lapi) puute.add(nimi2 + ': ' + f.lapi + ' läpinäkyvää kuvapistettä'); } };
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const h = H[i * ny + j], hx = i + 1 < nx ? H[(i + 1) * ny + j] : null, hy = j + 1 < ny ? H[i * ny + j + 1] : null; if (h === null) continue;
      if (i === 0 && !peitossa.x0) seina(0, x0, Y(j), s.r.z, h, 'x0-sivu'); if (i === nx - 1 && !peitossa.x1) seina(0, x0 + s.r.sx, Y(j), s.r.z, h, 'x1-sivu'); if (j === 0 && !peitossa.y0) seina(2, y0, X(i), s.r.z, h, 'y0-sivu'); if (j === ny - 1 && !peitossa.y1) seina(2, y0 + s.r.sy, X(i), s.r.z, h, 'y1-sivu');
      if (hx !== null && Math.abs(hx - h) > p32) seina(0, x0 + (i + 1) / RUUTU, Y(j), h, hx, 'porras'); if (hy !== null && Math.abs(hy - h) > p32) seina(2, y0 + (j + 1) / RUUTU, X(i), h, hy, 'porras');
    }
    for (const q of puute) ulos.reiat.push(s.nimi + ': ' + q);
    if (s.nousu > 0 && !ulos.lapi.some(t => t.endsWith(s.nimi))) ulos.siirretty.push(s.nimi + ' nousu ' + s.nousu.toFixed(3));
  }
  return ulos;
}

// Piirrettyjen sivujen keskikirkkaus (0-255) huoneen suunnissa: { "laji suunta": { x0, x1, y0, y1 } }. x1 ja y1 ovat hotellin kuvassa näkyvät sivut, x0 ja y0 takasivut.
function sivut(n, valitse) {
  const v = n.nakyma.vertailu(), g = v.malliVerkko.geometry.attributes, P = g.position.array, U = g.uv.array, K = v.malliVerkko.material.uniforms.map.value.image, summat = {};
  for (const r of v.kalusteet.values()) {
    if (!valitse(r) || !r.kappale || !r.osa) continue; const s = summat[r.nimi + ' ' + Math.round(r.d / 45)] || (summat[r.nimi + ' ' + Math.round(r.d / 45)] = {});
    for (let i = r.osa[0]; i < r.osa[1]; i += 4) {
      const kohta = m => [0, 1, 2, 3].map(k => P[(i + k) * 3 + m]), tasan = q => q.every(a => Math.abs(a - q[0]) < 1e-5), X = kohta(0), Y = kohta(2), x = tasan(X), y = tasan(Y); if (x === y) continue;   // yläpinta
      const nimi = x ? (X[0] < r.x + r.sx / 2 - 1e-5 ? 'x0' : 'x1') : (Y[0] < r.y + r.sy / 2 - 1e-5 ? 'y0' : 'y1'), o = s[nimi] || (s[nimi] = [0, 0]);
      const u = [0, 1, 2, 3].map(k => U[(i + k) * 2] * K.width), w = [0, 1, 2, 3].map(k => U[(i + k) * 2 + 1] * K.height);
      for (let b = Math.round(Math.min(...w)); b < Math.round(Math.max(...w)); b++) for (let a = Math.round(Math.min(...u)); a < Math.round(Math.max(...u)); a++) { const d = (b * K.width + a) * 4; if (K.data[d + 3] < 128) continue; o[0] += 0.299 * K.data[d] + 0.587 * K.data[d + 1] + 0.114 * K.data[d + 2]; o[1]++; }
    }
  }
  for (const s of Object.values(summat)) for (const k in s) s[k] = s[k][0] / s[k][1];
  return summat;
}
module.exports = { palikat, sivut };
