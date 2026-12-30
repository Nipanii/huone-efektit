# Ajopelin kartta: yksi tiedosto per alue

Luvut ovat huoneen ruutuja (x, y), ellei toisin sanota. Alueet liitetään järjestyksessä `nro` suljetuksi lenkiksi. Kartta ladataan ennen tiedostoa 1259-sim.js.

- `laatikot`: [x0, y0, x1, y1], x0 <= x < x1. Alueen oma maa. Alueiden laatikot eivät saa mennä päällekkäin.
- `tie`: keskiviivan pisteet ajojärjestyksessä: { x, y, l = leveys, r = kaarresäde, a: 1 = asfaltti (muuten sora) }. Ensimmäinen piste on sama kuin edellisen alueen `loppu`. Liitoskohtia ei muuteta yksin.
  Asfaltti kulkee vain 6 x 6 -ruudukkoa pitkin suorin kulmin: solu (cx, cy) = R(cx, cy) kokonaisluvuin. Soralla on vapaat kaarteet.
- `asfaltti`: lisäsuorat soluina [cx0, cy0, cx1, cy1].
- `maasto`: { maa: avain LISTA.maa-taulusta, kulmat: [[x, y], ...] }. 'vesi' estää ajon ja jää aina yli 4 ruudun päähän tiestä.
- `esineet`: yksittäiset { lib, tila, suunta, x, y, koko: [w, h], este }. x, y = vasen yläruutu, koko oletus [1, 1], este oletus true.
- `hajonta`: satunnaiset { lib, tila, suunta, koko: [w, h], osuus, kuva: [x0, y0, x1, y1] } 3-12 ruudun päässä tiestä. kuva = spriten rajat pikseleinä ankkuriruudun keskeltä tässä suunnassa; esine ei synny, jos se peittäisi tietä. Isompi kuin 1 x 1 syntyy 4 x 4 -solun kulmaan, joten koko on enintään 4 x 4.
- `reuna`: { lib, tila, osuus } tai lista niitä: ajoalueen takana (yli 12 ruutua tiestä), piirretään maan kuvaan, ei hidasta peliä. Osuudet yhteensä enintään 1.
- `pohja`: alueen oma maa, avain LISTA.maa-taulusta (oletus 'nurmi').
- LISTA.maa: nurmi, metsa, sammal, niitty, vilja, multa, hiekka, ranta, kivi, kallio, jalkakaytava, tori, vesi. Maata voi vaihtaa myös `maasto`-monikulmioilla.
- `vaihtelu`: 0-1, kuinka paljon hajonnan tiheys vaihtelee: 0 = tasainen, 1 = tiheikköjä ja täysin avoimia aukkoja.
- hajonnan `vali`: pienin etäisyys tiestä ruutuina (oletus 3). Korkeat puut 5 tai enemmän, matalat kivet ja kukat 3.
- `merkit`: { tyyppi: 'hyppy' | 'vauhti', x, y, suunta } suoralla tiellä, suunta 0 / 2 / 4 / 6 = ajosuunta.

Tarkistin: node D:/re-lab/tmp/ajopeli/kartta-tarkista.js <työpuu> [--kuva=x.png]
