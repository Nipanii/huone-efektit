'use strict';
// pr-testi-paketti.js — paketoi DarkUI-buildin (dist) PR-testipalvelimen kansiorakenteeseen.
//
// MILLOIN: kun haluat julkaista uuden tai päivitetyn PR-testiversion testipalvelimelle
//          huoneet/pr-testihuone.js -skriptiä varten.
//
// Käyttö:
//   node tyokalut/pr-testi-paketti.js --dist=<dist> --id=<id> --nimi="…" --kuvaus="…" --muutos="…" --testaa="…" --ulos=<kansio>
//   node tyokalut/pr-testi-paketti.js --poista=<id> --ulos=<kansio>
//
// Tekee:
//   - <ulos>/<id>/index.html  (buildin omat ./assets/ ja ./src/ viitteet -> {{POHJA}}assets/ ja {{POHJA}}src/)
//   - <ulos>/<id>/assets/     (kopioitu buildista)
//   - <ulos>/<id>/src/        (kopioitu buildista)
//   - <ulos>/versiot.json     (lisää tai päivittää rivin { id, nimi, kuvaus, muutokset, testattava }; muut versiot säilyvät)
//   - --poista=<id> poistaa kansion <ulos>/<id>/ (vain --ulos-kansion sisältä) ja rivin versiot.json:sta.
//
// Huomio: ilman verkkoa ei voi päätellä, mitkä tiedostot kupla.cc jo tarjoaa samalla nimellä
// ja samalla sisällöllä, joten buildin assets- ja src-kansiot kopioidaan sellaisenaan.
// Ei sisällä keksittyjä rajoja eikä muuta tekstitiedostojen rivinvaihtoja.

const fs = require('fs');
const path = require('path');

function lueArgumentit(argv) {
    const tulos = { dist: '', id: '', nimi: '', kuvaus: '', muutokset: [], testattava: [], ulos: '', poista: '' };
    for (const arg of argv) {
        if (arg.startsWith('--dist=')) tulos.dist = arg.slice('--dist='.length);
        else if (arg.startsWith('--id=')) tulos.id = arg.slice('--id='.length);
        else if (arg.startsWith('--nimi=')) tulos.nimi = arg.slice('--nimi='.length);
        else if (arg.startsWith('--kuvaus=')) tulos.kuvaus = arg.slice('--kuvaus='.length);
        else if (arg.startsWith('--muutos=')) tulos.muutokset.push(arg.slice('--muutos='.length));
        else if (arg.startsWith('--testaa=')) tulos.testattava.push(arg.slice('--testaa='.length));
        else if (arg.startsWith('--ulos=')) tulos.ulos = arg.slice('--ulos='.length);
        else if (arg.startsWith('--poista=')) tulos.poista = arg.slice('--poista='.length);
        else if (arg === '--help' || arg === '-h') return null;
        else throw new Error('Tuntematon argumentti: ' + arg);
    }
    return tulos;
}

function validoiId(id) {
    if (!id || !/^[a-zA-Z0-9._-]+$/.test(id) || id === '.' || id === '..') {
        throw new Error('Virheellinen --id (sallitut merkit: a-z, A-Z, 0-9, ., _, -, ei . eikä ..): ' + id);
    }
}

function ratkaiseVersioKansio(ulos, id) {
    const ulosPolku = path.resolve(ulos);
    const kohde = path.resolve(ulosPolku, id);
    const rel = path.relative(ulosPolku, kohde);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
        throw new Error('Kohdepolku ei ole --ulos-kansion sisällä: ' + kohde);
    }
    return kohde;
}

// Muuttaa index.html:n omat suhteelliset build-viitteet paikkamerkiksi {{POHJA}}.
// Ei koske /api/-osoitteisiin, muihin juuripolkuihin (/...), ulkoisiin URL:eihin (https://...) eikä favicon/manifest-linkkeihin.
// Ei lisää <base>-elementtiä.
function muunnaIndexHtml(html) {
    let out = String(html);
    let muutetut = 0;
    // src="./assets/...", href="./src/assets/...", myös ilman johtavaa ./ (src="assets/..." / href="src/...")
    out = out.replace(/(\b(?:src|href)\s*=\s*["'])(?:\.\/)?(assets|src)\//gi, (osuma, alku, kansio) => {
        muutetut += 1;
        return alku + '{{POHJA}}' + kansio + '/';
    });
    return { html: out, muutetut };
}

function kopioiKansio(lahde, kohde) {
    let tiedostoja = 0;
    let tavuja = 0;
    if (!fs.existsSync(lahde)) return { tiedostoja, tavuja };
    fs.mkdirSync(kohde, { recursive: true });
    for (const entry of fs.readdirSync(lahde, { withFileTypes: true })) {
        const srcPath = path.join(lahde, entry.name);
        const dstPath = path.join(kohde, entry.name);
        if (entry.isDirectory()) {
            const ala = kopioiKansio(srcPath, dstPath);
            tiedostoja += ala.tiedostoja;
            tavuja += ala.tavuja;
        } else if (entry.isFile()) {
            fs.copyFileSync(srcPath, dstPath);
            tiedostoja += 1;
            tavuja += fs.statSync(dstPath).size;
        }
    }
    return { tiedostoja, tavuja };
}

function paivitaVersiotJson(ulos, rivi) {
    const tiedosto = path.join(ulos, 'versiot.json');
    let lista = [];
    let rivinvaihto = '\n';
    if (fs.existsSync(tiedosto)) {
        const raaka = fs.readFileSync(tiedosto, 'utf8');
        if (raaka.includes('\r\n')) rivinvaihto = '\r\n';
        const parsittu = JSON.parse(raaka);
        if (!Array.isArray(parsittu)) {
            throw new Error(tiedosto + ' ei ole taulukko.');
        }
        lista = parsittu;
    }
    const idx = lista.findIndex((x) => x && x.id === rivi.id);
    if (idx >= 0) lista[idx] = rivi;
    else lista.push(rivi);

    const teksti = JSON.stringify(lista, null, 2).replace(/\n/g, rivinvaihto) + rivinvaihto;
    fs.writeFileSync(tiedosto, teksti, 'utf8');
    return tiedosto;
}

function poistaVersio(opt) {
    if (!opt.poista || !opt.ulos) {
        throw new Error('Pakolliset parametrit poistoon: --poista, --ulos');
    }
    validoiId(opt.poista);
    const ulos = path.resolve(opt.ulos);
    const kohde = ratkaiseVersioKansio(ulos, opt.poista);

    let kansioPoistettu = false;
    if (fs.existsSync(kohde)) {
        fs.rmSync(kohde, { recursive: true, force: true });
        kansioPoistettu = true;
    }

    const versiotTiedosto = path.join(ulos, 'versiot.json');
    let rivitPoistettu = 0;
    if (fs.existsSync(versiotTiedosto)) {
        const raaka = fs.readFileSync(versiotTiedosto, 'utf8');
        const rivinvaihto = raaka.includes('\r\n') ? '\r\n' : '\n';
        const parsittu = JSON.parse(raaka);
        if (!Array.isArray(parsittu)) {
            throw new Error(versiotTiedosto + ' ei ole taulukko.');
        }
        const uusiLista = parsittu.filter((x) => !(x && x.id === opt.poista));
        rivitPoistettu = parsittu.length - uusiLista.length;
        if (rivitPoistettu > 0) {
            const teksti = JSON.stringify(uusiLista, null, 2).replace(/\n/g, rivinvaihto) + rivinvaihto;
            fs.writeFileSync(versiotTiedosto, teksti, 'utf8');
        }
    }

    return { kohde, kansioPoistettu, rivitPoistettu, versiotTiedosto };
}

function paketoitava(opt) {
    if (!opt.dist || !opt.id || !opt.nimi || !opt.ulos) {
        throw new Error('Pakolliset parametrit: --dist, --id, --nimi, --ulos');
    }
    validoiId(opt.id);
    const dist = path.resolve(opt.dist);
    const ulos = path.resolve(opt.ulos);
    const indexLahde = path.join(dist, 'index.html');
    if (!fs.existsSync(indexLahde)) {
        throw new Error('index.html puuttuu: ' + indexLahde);
    }

    const kohde = ratkaiseVersioKansio(ulos, opt.id);
    fs.mkdirSync(kohde, { recursive: true });

    const alkuperainenHtml = fs.readFileSync(indexLahde, 'utf8');
    const { html, muutetut } = muunnaIndexHtml(alkuperainenHtml);
    fs.writeFileSync(path.join(kohde, 'index.html'), html, 'utf8');
    const indexTavut = Buffer.byteLength(html, 'utf8');

    const assetsInfo = kopioiKansio(path.join(dist, 'assets'), path.join(kohde, 'assets'));
    const srcInfo = kopioiKansio(path.join(dist, 'src'), path.join(kohde, 'src'));

    const versioRivi = {
        id: opt.id,
        nimi: opt.nimi,
        kuvaus: opt.kuvaus || '',
        muutokset: opt.muutokset.slice(),
        testattava: opt.testattava.slice()
    };
    const versiotTiedosto = paivitaVersiotJson(ulos, versioRivi);

    const yhteensaTiedostoja = 1 + assetsInfo.tiedostoja + srcInfo.tiedostoja;
    const yhteensaTavuja = indexTavut + assetsInfo.tavuja + srcInfo.tavuja;

    return {
        kohde,
        versiotTiedosto,
        muutetutViitteet: muutetut,
        assets: assetsInfo,
        src: srcInfo,
        yhteensaTiedostoja,
        yhteensaTavuja
    };
}

if (require.main === module) {
    try {
        const opt = lueArgumentit(process.argv.slice(2));
        if (!opt) {
            console.log('Käyttö: node tyokalut/pr-testi-paketti.js --dist=<dist> --id=<id> --nimi="…" --kuvaus="…" --muutos="…" --testaa="…" --ulos=<kansio>');
            console.log('        node tyokalut/pr-testi-paketti.js --poista=<id> --ulos=<kansio>');
            process.exit(0);
        }
        if (opt.poista) {
            if (opt.dist || opt.id || opt.nimi || opt.kuvaus || opt.muutokset.length || opt.testattava.length) {
                throw new Error('--poista ei voi yhdistää paketointiparametreihin.');
            }
            const tulos = poistaVersio(opt);
            console.log('Poistettu versio: ' + opt.poista + ' (' + tulos.kohde + ')');
            console.log('Kansio poistettu: ' + (tulos.kansioPoistettu ? 'kyllä' : 'ei löytynyt'));
            console.log('Rivejä poistettu versiot.json:sta: ' + tulos.rivitPoistettu);
            process.exit(0);
        }
        const tulos = paketoitava(opt);
        const mt = (b) => (b / (1024 * 1024)).toFixed(2) + ' Mt';
        console.log('Paketoitu: ' + tulos.kohde);
        console.log('Muutettuja index.html-viitteitä: ' + tulos.muutetutViitteet);
        console.log('assets: ' + tulos.assets.tiedostoja + ' tiedostoa, ' + mt(tulos.assets.tavuja));
        console.log('src:    ' + tulos.src.tiedostoja + ' tiedostoa, ' + mt(tulos.src.tavuja));
        console.log('Yhteensä: ' + tulos.yhteensaTiedostoja + ' tiedostoa, ' + mt(tulos.yhteensaTavuja) + ' (' + tulos.yhteensaTavuja + ' tavua)');
        console.log('Päivitetty: ' + tulos.versiotTiedosto);
    } catch (err) {
        console.error('Virhe:', err && err.message ? err.message : err);
        process.exit(1);
    }
}

module.exports = { lueArgumentit, validoiId, ratkaiseVersioKansio, muunnaIndexHtml, kopioiKansio, paivitaVersiotJson, poistaVersio, paketoitava };
