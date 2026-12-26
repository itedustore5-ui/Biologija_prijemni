# Dokle se stiglo (beleška za nastavak rada)

Poslednja izmena: 2026-12-26

## Završeno
- `pitanja/1-biologija-celije.txt` (170 pitanja), `2-molekularna-biologija.txt` (130), `3-mehanizmi-nasledjivanja.txt` (183), sa ključem
- `pitanja/4-biologija-razvica.txt` (150 pitanja) sa ključem
- `pitanja/5-fiziologija-zivotinja.txt` (180 pitanja) sa ključem
- `pitanja/6-evolucija.txt` (65 pitanja) sa ključem
- `pitanja/7-ekologija.txt` (65 pitanja) sa ključem
- `pitanja/slike/` rodoslovi za oblast 3 (crta ih `alati/rodoslovi.js`)
- `pitanja.js` čita i proverava oblasti: `node pitanja.js`
- `baza.sql` tabele i funkcije `bio_*`, isprobano na lokalnom PostgreSQL-u
- `izvor/stil.css`, `izvor/kod.js`, `index.html` (okvir), `build.js` (sastavlja `dist/index.html`; bez baze: `node build.js --lokalno`), `package.json`, `.gitignore`
- `alati/provera-teksta.js` traži slovne greške u pitanjima

## Provereno
- sva pitanja i ključ skriptom, svih 943 pitanja prikazano u pregledaču, testovi, pretraga, nalozi, dva uređaja, telefon, tamna tema
- baza na lokalnom PostgreSQL-u (31 provera); na pravom Supabase-u i Renderu još nije isprobano

## Sledeće
1. Objavljivanje: GitHub, Supabase, Render (koraci su u README.md)
2. Uporediti sa knjigom pitanja sa mutnih strana (spisak u README.md)
3. Predlog: kratko gradivo uz svaku od 69 lekcija, sažeto svojim rečima. Čekaju se strane knjige sa lekcijama, oblast po oblast.

## Ispravljene štamparske greške
- Oblast 1: 46б
- Oblast 2: 19в, 84в, 89д, 106а, 106г, 106д
- Oblast 3: 32в, 44, 55, 109г, 119, 121, 150, 166в
- Oblast 4: 34б, 34г, 52б, 90б, 97б, 139б (pitanja 6–16 su čitana sa mutne strane, pa ih treba uporediti sa knjigom)
- Oblast 5: 2в, 19в, 30б, 35д, 36б, 37г, 38в, 42в, 66а, 66д, 114г, 127г, 155б, 157г, 166г, 167б (pitanja 89–99 i 175–180 su čitana sa mutne strane, pa ih treba uporediti sa knjigom)
- Oblast 7: 21, 49, 63б, 64в (u pitanju 50 knjiga ima dva ista odgovora, а i д, ostavljeno je tako uz napomenu)
- Oblast 6: 59, 64в, 65в (pitanja 5–13 su čitana sa vrlo mutne strane; najnesigurnije su 10а, 10г i 11б, obavezno ih uporediti sa knjigom)
