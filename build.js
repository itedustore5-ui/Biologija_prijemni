// Render pokreće ovo pri svakom objavljivanju (Build Command: npm install && node build.js):
//   1. proveri sva pitanja i ključ (ako nešto nije u redu, staje i kaže gde),
//   2. napravi tabele i funkcije iz baza.sql (postojeći nalozi i napredak ostaju),
//   3. napravi administratora ako još ne postoji,
//   4. sastavi dist/index.html od index.html, izvor/ i pitanja/.
// Lozinke se čitaju samo iz promenljivih na Renderu i ne upisuju se u sajt.
//
// Proba na svom računaru, bez baze i prijave:  node build.js --lokalno
'use strict';
const fs = require('fs');
const path = require('path');
const { ucitajSve } = require('./pitanja.js');

// Javni sertifikat kojim Supabase potpisuje svoje baze (prod-ca-2021).
const SUPABASE_CA = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

function stop(msg) { console.error('\nGREŠKA: ' + msg + '\n'); process.exit(1); }
function env(name) {
  const v = (process.env[name] || '').trim().replace(/^["']|["']$/g, '');
  if (!v) stop('Na Renderu nedostaje promenljiva ' + name + ' (Environment → Add Environment Variable).');
  return v;
}

function uloga(k) { try { return JSON.parse(Buffer.from(k.split('.')[1], 'base64').toString()).role; } catch (e) { return ''; } }

function podesavanja() {
  const DATABASE_URL = env('DATABASE_URL');
  const SUPABASE_KEY = env('SUPABASE_KEY');
  const ADMIN_USERNAME = env('ADMIN_USERNAME').toLowerCase();

  let db;
  try { db = new URL(DATABASE_URL); } catch (e) {
    stop('DATABASE_URL nije ispravan. Ako lozinka baze ima znakove kao @ # / ? %, napravi novu samo od slova i brojeva.');
  }
  if (!/^postgres(ql)?:$/.test(db.protocol)) stop('DATABASE_URL mora da počinje sa postgresql://');
  if (/\[|YOUR-PASSWORD/i.test(decodeURIComponent(db.password))) stop('U DATABASE_URL zameni [YOUR-PASSWORD] lozinkom baze, bez uglastih zagrada.');
  if (/^db\..+\.supabase\.co$/.test(db.hostname)) stop('DATABASE_URL je „Direct connection“, a ona ne radi sa Rendera. U Supabase → Connect izaberi „Session pooler“.');

  const lokalno = db.hostname === 'localhost' || db.hostname === '127.0.0.1';
  const ref = (decodeURIComponent(db.username).match(/^postgres\.([a-z0-9]+)$/) || [])[1];
  const SUPABASE_URL = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '') || (ref ? 'https://' + ref + '.supabase.co' : '');
  if (!/^https?:\/\/[^/]+$/.test(SUPABASE_URL)) stop('Ne mogu da odredim adresu projekta. Dodaj promenljivu SUPABASE_URL (https://xxxx.supabase.co).');

  // Ključ ide u javni sajt, zato tajni ključ ne sme da prođe.
  if (!/^sb_publishable_/.test(SUPABASE_KEY) && uloga(SUPABASE_KEY) !== 'anon') {
    stop('SUPABASE_KEY mora biti „Publishable key“ (počinje sa sb_publishable_). Tajni ključ (sb_secret_ / service_role) ne sme u sajt.');
  }
  return { db, lokalno, ADMIN_USERNAME, SUPABASE_URL, SUPABASE_KEY };
}

async function baza({ db, lokalno, ADMIN_USERNAME }) {
  const { Client } = require('pg');
  const c = new Client({
    host: db.hostname, port: +(db.port || 5432), database: db.pathname.slice(1) || 'postgres',
    user: decodeURIComponent(db.username), password: decodeURIComponent(db.password),
    ssl: lokalno ? false : { ca: SUPABASE_CA }, connectionTimeoutMillis: 20000
  });
  await c.connect();
  try {
    await c.query(fs.readFileSync(path.join(__dirname, 'baza.sql'), 'utf8'));
    console.log('Baza: tabele i funkcije su spremne.');
    const ima = await c.query('select role from public.bio_users where username = $1', [ADMIN_USERNAME]);
    if (ima.rows.length) {
      if (ima.rows[0].role !== 'admin') stop('Korisničko ime „' + ADMIN_USERNAME + '“ već pripada učeniku. Upiši drugo u ADMIN_USERNAME.');
      console.log('Administrator „' + ADMIN_USERNAME + '“ već postoji, lozinka nije menjana.');
    } else {
      const p = env('ADMIN_INITIAL_PASSWORD');
      if (!/^[a-z0-9._-]{3,40}$/.test(ADMIN_USERNAME)) stop('ADMIN_USERNAME sme da ima samo mala slova bez kvačica, brojeve, tačku i crticu (3–40 znakova).');
      if (p.length < 8) stop('ADMIN_INITIAL_PASSWORD mora imati bar 8 znakova.');
      await c.query("insert into public.bio_users (username, full_name, pass_hash, role) values ($1, 'Администратор', extensions.crypt($2, extensions.gen_salt('bf', 8)), 'admin')", [ADMIN_USERNAME, p]);
      console.log('Administrator „' + ADMIN_USERNAME + '“ je napravljen.');
    }
  } finally { await c.end(); }
}

function pitanja() {
  const { oblasti, greske } = ucitajSve(path.join(__dirname, 'pitanja'));
  if (greske.length) stop('Pitanja nisu ispravna:\n- ' + greske.join('\n- '));
  console.log('Pitanja: ' + oblasti.length + ' oblasti, ukupno ' + oblasti.reduce((n, o) => n + o.pitanja.length, 0) + '.');
  return oblasti;
}

function sajt(oblasti, url, kljuc) {
  const procitaj = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
  const js = x => JSON.stringify(x).replace(/</g, '\\u003c');
  let html = procitaj('index.html');
  const delovi = {
    '/*STIL*/': procitaj('izvor/stil.css').trim(),
    '/*PODACI*/': 'window.BAZA = ' + js({ url, kljuc }) + ';\nwindow.OBLASTI = ' + js(oblasti) + ';',
    '/*KOD*/': procitaj('izvor/kod.js').trim()
  };
  for (const [mesto, tekst] of Object.entries(delovi)) {
    if (/<\/(style|script)/i.test(tekst)) stop('Deo ' + mesto + ' ne sme da sadrži </style> ni </script>.');
    if (html.split(mesto).length !== 2) stop('U index.html mora tačno jednom da stoji ' + mesto + '.');
    html = html.replace(mesto, () => tekst);
  }
  fs.mkdirSync(path.join(__dirname, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'dist', 'index.html'), html);
  console.log('Sajt je spreman: dist/index.html (' + Math.round(Buffer.byteLength(html) / 1024) + ' KB)');
}

async function napravi() {
  const oblasti = pitanja();
  if (process.argv.includes('--lokalno')) {
    sajt(oblasti, '', '');
    console.log('Lokalna proba: bez prijave, napredak se čuva samo u pregledaču. Za objavljivanje pokreni bez --lokalno.');
    return;
  }
  const p = podesavanja();
  await baza(p);
  sajt(oblasti, p.SUPABASE_URL, p.SUPABASE_KEY);
}

napravi().catch(e => {
  const m = String(e && e.message || e);
  if (e && e.code === '28P01' || /password authentication/i.test(m)) stop('Baza ne prihvata lozinku iz DATABASE_URL. U Supabase → Connect izaberi Reset database password.');
  if (/tenant|user not found/i.test(m)) stop('Supabase ne prepoznaje projekat iz DATABASE_URL. Kopiraj ponovo ceo „Session pooler“ red. (' + m + ')');
  if (/timeout|ENOTFOUND|ECONNREFUSED|ENETUNREACH/i.test(m)) stop('Baza se ne javlja. Proveri DATABASE_URL i da projekat u Supabase-u nije pauziran. (' + m + ')');
  stop(m);
});
