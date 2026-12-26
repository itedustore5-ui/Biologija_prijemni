// Traži slovne greške u pitanjima: reči u kojima su pomešane latinica i ćirilica,
// latinična slova koja liče na ćirilična, dvostruke razmake i ista pitanja u istoj oblasti.
// Pokretanje: node alati/provera-teksta.js
'use strict';
const path = require('path');
const { ucitajSve } = require('../pitanja.js');
const { oblasti, greske } = ucitajSve(path.join(__dirname, '..', 'pitanja'));
const nalazi = greske.slice();
// oznake gena, alela, krvnih grupa i formula pišu se latinicom i to je u redu
const samoLicna = /^[AaBCcEeHKMOoPpTXxyj]+$/;
for (const o of oblasti) {
  const vidjeno = new Map();
  for (const p of o.pitanja) {
    const gde = o.id + '. oblast, pitanje ' + p.n;
    [p.q, ...p.o, p.nap || ''].forEach((t, i) => {
      const deo = i === 0 ? 'tekst' : i < 6 ? 'odgovor ' + 'абвгд'[i - 1] + ')' : 'napomena';
      for (const r of t.match(/[A-Za-zА-Яа-яЂЈЉЊЋЏђјљњћџ]+/g) || []) {
        if (/[A-Za-z]/.test(r) && /[А-Яа-яЂЈЉЊЋЏђјљњћџ]/.test(r)) nalazi.push(gde + ', ' + deo + ': pomešana slova u „' + r + '“');
        else if (process.argv.includes('--sve') && samoLicna.test(r)) nalazi.push(gde + ', ' + deo + ': latinično „' + r + '“ u: ' + t);
      }
      if (/ {2}|\s[,.;:?!]|\(\s|\s\)|,,|\.\.(?!\.)/.test(t)) nalazi.push(gde + ', ' + deo + ': razmak ili znak u „' + t + '“');
      if ((t.match(/\(/g) || []).length !== (t.match(/\)/g) || []).length && !/под [абвгд]\)/.test(t) && !/[абвгд]\)/.test(t)) nalazi.push(gde + ', ' + deo + ': zagrade u „' + t + '“');
      if ((t.match(/\*/g) || []).length % 2) nalazi.push(gde + ', ' + deo + ': neparan broj znakova * u „' + t + '“');
    });
    const k = p.q + '|' + p.o.join('|') + '|' + (p.slika || '') + JSON.stringify(p.shema || '');
    if (vidjeno.has(k)) nalazi.push(gde + ': isto kao pitanje ' + vidjeno.get(k));
    vidjeno.set(k, p.n);
  }
}
console.log(nalazi.length ? nalazi.join('\n') : 'Nema nalaza.');
process.exit(nalazi.length ? 1 : 0);
