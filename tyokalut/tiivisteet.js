// huoneet.json:n "tiivisteet" (polku -> sisällön sha256). Moottori 0.8.0+ hakee skriptin uudestaan vain kun tiiviste vaihtuu,
// joten VANHENTUNUT tiiviste = muutos ei koskaan päivity. Siksi koukut: pre-commit päivittää, pre-push estää väärän.
//   node tyokalut/tiivisteet.js                 päivitä työpuun huoneet.json (esim. ennen robotestiä)
//   node tyokalut/tiivisteet.js --indeksi       pre-commit: laske git-indeksistä, päivitä indeksi ja työpuu
//   node tyokalut/tiivisteet.js --tarkista [commit]   exit 1 jos commitin (oletus HEAD) tiivisteet eivät täsmää sisältöön
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const git = (args, opt) => cp.execFileSync('git', args, Object.assign({ maxBuffer: Infinity, stdio: ['pipe', 'pipe', 'ignore'] }, opt));
const juuri = git(['rev-parse', '--show-toplevel']).toString().trim();
process.chdir(juuri);
const tila = process.argv[2] || '';

// lue(polku) -> Buffer tai null. Indeksi ja commit antavat samat tavut jotka Pages jakaa.
const gitista = (ref) => (p) => { try { return git(['cat-file', 'blob', ref + ':' + p]); } catch (e) { return null; } };
const tyopuusta = (p) => { try { return fs.readFileSync(p); } catch (e) { return null; } };
const lue = tila === '--indeksi' ? gitista('') : tila === '--tarkista' ? gitista(process.argv[3] || 'HEAD') : tyopuusta;

const json = (p) => { const b = lue(p); return b ? JSON.parse(b.toString('utf8')) : null; };
function laske(lista) {
  const polut = new Set(['moottori.js']);
  for (const h of Object.values(lista.huoneet || {})) for (const p of (h.skriptit || [])) polut.add(p);
  for (const p of ((lista.kaikki || {}).skriptit || [])) polut.add(p);
  for (const f of ['kayttajat.json', 'kayttajat-testi.json']) {
    const k = json(f); if (!k) continue;
    polut.add(f);
    for (const r of (k.ryhmat || [])) for (const s of (r.skriptit || [])) if (s && s.polku) polut.add(s.polku);
  }
  const t = {};
  for (const p of [...polut].sort()) { const b = lue(p); if (b) t[p] = crypto.createHash('sha256').update(b).digest('hex'); }
  return t;
}

const lista = json('huoneet.json');
if (!lista) process.exit(0);
const uudet = laske(lista), vanhat = lista.tiivisteet || {};
const erot = [...new Set([...Object.keys(uudet), ...Object.keys(vanhat)])].filter(p => uudet[p] !== vanhat[p]);

if (tila === '--tarkista') {
  if (!erot.length) process.exit(0);
  console.error('huoneet.json: tiivisteet eivät täsmää: ' + erot.join(', ') + '\nKorjaa: node tyokalut/tiivisteet.js && git commit -m "tiivisteet" huoneet.json');
  process.exit(1);
}
if (!erot.length) process.exit(0);
const kirjoita = (olio) => JSON.stringify(Object.assign(olio, { tiivisteet: uudet }), null, 2) + '\n';
if (tila === '--indeksi') {
  const oid = git(['hash-object', '-w', '--stdin'], { input: kirjoita(lista) }).toString().trim();
  git(['update-index', '--cacheinfo', '100644,' + oid + ',huoneet.json']);
  // Työpuuhun vain tiivistekenttä, ettei lisäämättömiä muutoksia hävitetä.
  const w = tyopuusta(path.join(juuri, 'huoneet.json'));
  if (w) fs.writeFileSync('huoneet.json', kirjoita(JSON.parse(w.toString('utf8'))));
} else fs.writeFileSync('huoneet.json', kirjoita(lista));
console.log('tiivisteet päivitetty: ' + erot.join(', '));
