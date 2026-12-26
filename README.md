# Prijemni iz biologije, Medicinski fakultet Novi Sad

Aplikacija za učenje: 943 pitanja sa ključem u 7 oblasti, prepisana iz zbirke. Ima lekcije, testove po oblastima, nasumičan test sa vremenom, ponavljanje grešaka, pretragu (ćirilicom i latinicom) i naloge za učenike. Napredak se čuva u Supabase bazi, pa svako vidi svoj na svakom uređaju.

| Oblast | Pitanja | Fajl |
|---|---|---|
| 1. Biologija ćelije | 170 | `pitanja/1-biologija-celije.txt` |
| 2. Molekularna biologija | 130 | `pitanja/2-molekularna-biologija.txt` |
| 3. Mehanizmi nasleđivanja | 183 | `pitanja/3-mehanizmi-nasledjivanja.txt` |
| 4. Biologija razvića | 150 | `pitanja/4-biologija-razvica.txt` |
| 5. Fiziologija životinja | 180 | `pitanja/5-fiziologija-zivotinja.txt` |
| 6. Evolucija | 65 | `pitanja/6-evolucija.txt` |
| 7. Ekologija | 65 | `pitanja/7-ekologija.txt` |

## Objavljivanje

### 1. GitHub
U GitHub Desktop-u: **File → Add local repository**, izaberi ovaj folder, pa **Publish repository**. Ostavi uključeno **Keep this code private**, jer su pitanja iz knjige. Render radi i sa privatnim projektom.

### 2. Supabase
Besplatan nalog dozvoljava dva aktivna projekta. Ova aplikacija može da koristi i projekat koji već imaš: njene tabele počinju sa `bio_` i ne diraju ništa drugo. U tom slučaju uzmi iste vrednosti `DATABASE_URL` i `SUPABASE_KEY` koje već stoje na Renderu kod te aplikacije.

Za nov projekat napravi lozinku baze samo od slova i brojeva, pa zapiši:
- **Connect → Session pooler**: ceo red koji počinje sa `postgresql://`, sa upisanom lozinkom umesto `[YOUR-PASSWORD]`
- **Project Settings → API Keys**: „Publishable key“, počinje sa `sb_publishable_`

SQL se ne pokreće ručno, tabele se naprave same.

### 3. Render
**New → Web Service**, izaberi projekat sa GitHub-a, plan **Free**.

Build Command:
```
npm install && node build.js
```
Start Command:
```
node -e "require('http').createServer((q,r)=>{r.setHeader('content-type','text/html; charset=utf-8');require('fs').createReadStream('dist/index.html').pipe(r)}).listen(process.env.PORT,'0.0.0.0')"
```
Environment Variables:

| Ime | Vrednost |
|---|---|
| `DATABASE_URL` | red iz „Session pooler“ |
| `SUPABASE_KEY` | „Publishable key“ |
| `ADMIN_USERNAME` | korisničko ime administratora, mala slova bez kvačica |
| `ADMIN_INITIAL_PASSWORD` | početna lozinka administratora, bar 8 znakova |

Kad se objavi, otvori adresu, prijavi se kao administrator i u delu **Налози** napravi naloge učenicima. Početna lozinka važi samo pri prvom objavljivanju; kasnije se menja u aplikaciji.

Ako objavljivanje stane, u Render dnevniku traži red koji počinje sa `GREŠKA:`. Tu piše šta treba popraviti.

## Izmena i dodavanje pitanja
Svaka oblast je običan tekstualni fajl u folderu `pitanja/`. Na vrhu su lekcije, zatim pitanja sa odgovorima а) do д), a na kraju `РЕШЕЊА:` i po potrebi `НАПОМЕНЕ:`. Izmeni tekst, pa u GitHub Desktop-u **Commit** i **Push**; Render sam objavi novu verziju. Nova oblast je nov fajl `8-ime.txt` istog oblika. Redni brojevi pitanja se ne menjaju, jer se po njima čuva napredak.

Proba na računaru, bez baze i prijave:
```
node build.js --lokalno
```
Zatim otvori `dist/index.html`. Provera: `node pitanja.js` i `node alati/provera-teksta.js`.

## Šta uporediti sa knjigom
Neke strane su snimljene mutno:
- **Evolucija 5–13 (str. 168–169), najvažnije.** U pitanju 10 odgovori а), б) i г), a u pitanju 11 odgovori б) i в) upisani su kao najverovatnije čitanje. Kad ih proveriš, obriši napomene za 10 i 11 na dnu fajla.
- Biologija razvića 6–16
- Fiziologija životinja 89–99 i 175–180

Ključ rešenja je u svim oblastima bio čitljiv.

U knjizi pitanje 50 iz Ekologije ima dva ista odgovora (а i д). Ostavljeno je tako, uz napomenu.

## Ispravljene štamparske greške
Tekst je isti kao u knjizi, osim sitnih slovnih grešaka u ovim pitanjima:
- Biologija ćelije: 46б
- Molekularna biologija: 19в, 84в, 89д, 106а, 106г, 106д
- Mehanizmi nasleđivanja: 32в, 44, 55, 109г, 119, 121, 150, 166в
- Biologija razvića: 34б, 34г, 52б, 90б, 97б, 139б
- Fiziologija životinja: 2в, 19в, 30б, 35д, 36б, 37г, 38в, 42в, 66а, 66д, 114г, 127г, 155б, 157г, 166г, 167б
- Evolucija: 59, 64в, 65в
- Ekologija: 21, 49, 63б, 64в

## Napomena o testovima
Testovi u aplikaciji služe za vežbu. Broj pitanja i trajanje nisu preslikani sa zvaničnog prijemnog, jer te podatke nisam našao u dokumentima fakulteta.
