// Čita sve oblasti iz foldera pitanja/ i proverava ih.
// Nova oblast = nov fajl „broj-naziv.txt“ (npr. 4-genetika.txt), u istom obliku kao postojeći.
// Provera iz komandne linije: node pitanja.js
'use strict';
const fs = require('fs');
const path = require('path');

const SLOVA = 'абвгд';
const DELOVI = { 'ЛЕКЦИЈЕ': 'lekcije', 'ПИТАЊА': 'pitanja', 'РЕШЕЊА': 'resenja', 'НАПОМЕНЕ': 'napomene' };

function ucitajOblast(folder, fajl, greske) {
  const id = +fajl.match(/^(\d+)-/)[1];
  const o = { id, naziv: '', lekcije: [], pitanja: [] };
  const kljuc = new Map(), napomene = new Map();
  let deo = '', p = null, red = 0;
  const greska = m => greske.push(fajl + (red ? ', red ' + red : '') + ': ' + m);

  for (const sirovo of fs.readFileSync(path.join(folder, fajl), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    red++;
    const t = sirovo.trim();
    if (!t) continue;
    let m;
    if ((m = t.match(/^ОБЛАСТ:\s*(.+)$/))) { o.naziv = m[1]; continue; }
    if ((m = t.match(/^([А-ШЂЈЉЊЋЏ]+):$/)) && DELOVI[m[1]]) { deo = DELOVI[m[1]]; continue; }

    if (deo === 'lekcije') {
      if (!(m = t.match(/^(\d+)-(\d+)\s+(.+)$/))) { greska('lekcija nije u obliku „1-16 Naziv“'); continue; }
      o.lekcije.push({ od: +m[1], do: +m[2], naziv: m[3] });
    } else if (deo === 'pitanja') {
      if ((m = t.match(/^(\d+)\.\s+(.+)$/)) && (!p || p.o.length === 5)) {
        p = { n: +m[1], q: m[2], o: [] };
        o.pitanja.push(p);
      } else if (p && (m = t.match(/^([абвгд])\)\s+(.+)$/))) {
        if (SLOVA.indexOf(m[1]) !== p.o.length) greska('pitanje ' + p.n + ': odgovor ' + m[1] + ') nije na svom mestu');
        p.o.push(m[2]);
      } else if (p && (m = t.match(/^СХЕМА:\s*(.+)$/))) {
        p.shema = m[1].split('|').map(x => x.split('=').map(y => y.trim()));
      } else if (p && (m = t.match(/^СЛИКА:\s*([\w.-]+)$/))) {
        p.slika = slika(path.join(folder, 'slike', m[1]), greska);
      } else greska('ne razumem red „' + t.slice(0, 60) + '“');
    } else if (deo === 'resenja') {
      for (const r of t.split(/\s+/)) {
        if (!(m = r.match(/^(\d+)([абвгд])$/))) { greska('rešenje „' + r + '“ nije u obliku „12б“ (ćirilično slovo)'); continue; }
        if (kljuc.has(+m[1])) greska('rešenje za pitanje ' + m[1] + ' upisano je dva puta');
        kljuc.set(+m[1], SLOVA.indexOf(m[2]));
      }
    } else if (deo === 'napomene') {
      if (!(m = t.match(/^(\d+)\s+(.+)$/))) { greska('napomena nije u obliku „12 Tekst“'); continue; }
      napomene.set(+m[1], m[2]);
    } else greska('ne razumem red „' + t.slice(0, 60) + '“');
  }

  red = 0;
  if (!o.naziv) greska('nedostaje red „ОБЛАСТ: naziv“');
  if (!o.pitanja.length) greska('nema nijednog pitanja');
  if (o.pitanja.length > 999) greska('najviše 999 pitanja po oblasti');
  o.pitanja.forEach((x, i) => {
    if (x.n !== i + 1) greska('očekujem pitanje ' + (i + 1) + ', a piše ' + x.n);
    if (x.o.length !== 5) greska('pitanje ' + x.n + ' ima ' + x.o.length + ' odgovora umesto 5');
    if (!kljuc.has(x.n)) greska('nema rešenja za pitanje ' + x.n);
    x.a = kljuc.get(x.n);
    // Dva ista odgovora su dozvoljena samo ako ih tako ima knjiga: oba netačna i uz napomenu.
    const isti = x.o.filter((t, k) => x.o.indexOf(t) !== k);
    if (isti.length && (!napomene.has(x.n) || isti.includes(x.o[x.a]))) greska('pitanje ' + x.n + ' ima dva ista odgovora');
    if (napomene.has(x.n)) x.nap = napomene.get(x.n);
  });
  for (const n of kljuc.keys()) if (n > o.pitanja.length) greska('rešenje za pitanje ' + n + ', a tog pitanja nema');
  for (const n of napomene.keys()) if (n > o.pitanja.length) greska('napomena za pitanje ' + n + ', a tog pitanja nema');
  let sledece = 1;
  for (const l of o.lekcije) {
    if (l.od !== sledece || l.do < l.od) greska('lekcija „' + l.naziv + '“ treba da počne od pitanja ' + sledece);
    sledece = l.do + 1;
  }
  if (sledece !== o.pitanja.length + 1) greska('lekcije pokrivaju pitanja do ' + (sledece - 1) + ', a ima ih ' + o.pitanja.length);
  return o;
}

// Slika ide u samu stranicu: SVG kao crtež (prati svetlu i tamnu temu), PNG/JPG kao podatak.
function slika(putanja, greska) {
  if (!fs.existsSync(putanja)) { greska('nema slike ' + path.basename(putanja) + ' u folderu pitanja/slike'); return undefined; }
  const vrsta = path.extname(putanja).slice(1).toLowerCase();
  if (vrsta === 'svg') return fs.readFileSync(putanja, 'utf8').trim();
  const mime = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp' }[vrsta];
  if (!mime) { greska('slika ' + path.basename(putanja) + ' mora biti svg, png, jpg ili webp'); return undefined; }
  return '<img alt="Слика уз питање" src="data:' + mime + ';base64,' + fs.readFileSync(putanja).toString('base64') + '">';
}

function ucitajSve(folder) {
  const greske = [];
  const oblasti = fs.readdirSync(folder).filter(f => /^\d+-.+\.txt$/i.test(f))
    .map(f => ucitajOblast(folder, f, greske)).sort((a, b) => a.id - b.id);
  if (!oblasti.length) greske.push('U folderu pitanja nema nijednog fajla.');
  oblasti.forEach((o, i) => { if (i && o.id === oblasti[i - 1].id) greske.push('Dva fajla imaju isti broj oblasti: ' + o.id); });
  return { oblasti, greske };
}

module.exports = { ucitajSve };

if (require.main === module) {
  const { oblasti, greske } = ucitajSve(path.join(__dirname, 'pitanja'));
  oblasti.forEach(o => console.log(o.id + '. ' + o.naziv + ': ' + o.pitanja.length + ' pitanja, ' + o.lekcije.length + ' lekcija'));
  console.log('Ukupno: ' + oblasti.reduce((s, o) => s + o.pitanja.length, 0) + ' pitanja');
  if (greske.length) { console.error('\nGREŠKE:\n- ' + greske.join('\n- ')); process.exit(1); }
  console.log('Sve je ispravno.');
}
