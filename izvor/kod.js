(function () {
  'use strict';

  var LET = 'абвгд';
  var KEY = 'prijemni-biologija-mf-v1';
  var APP_ID = 'prijemni-biologija-mf';
  var BLOCK = 50, TEST = 30;

  /* ---------- pitanja ----------
     Broj pitanja u aplikaciji = oblast × 1000 + broj iz knjige (2075 = oblast 2, pitanje 75),
     pa napredak ostaje tačan i kad se dodaju nove oblasti. */
  var AREAS = (window.OBLASTI || []).map(function (o) {
    return { id: o.id, title: o.id + '. ' + o.naziv, naziv: o.naziv, lekcije: o.lekcije, qs: o.pitanja };
  });
  var BY_N = new Map(), ALL = [], TOPICS = [], BLOCKS = [], TESTS = [];
  AREAS.forEach(function (o) {
    o.list = o.qs.map(function (q) {
      var n = o.id * 1000 + q.n;
      BY_N.set(n, Object.assign(q, { br: q.n, area: o }));
      ALL.push(n);
      return n;
    });
    var cut = function (od, dok) { return o.list.slice(od - 1, dok); };
    o.lessons = o.lekcije.map(function (l, i) {
      return { id: 'l:' + o.id + ':' + l.od, title: (i + 1) + '. ' + l.naziv, from: l.od, to: l['do'], list: cut(l.od, l['do']) };
    });
    o.blocks = [];
    for (var s = 1; s <= o.list.length; s += BLOCK) {
      var e = Math.min(s + BLOCK - 1, o.list.length);
      o.blocks.push({ id: 'b:' + o.id + ':' + s, title: 'Питања ' + s + '–' + e, long: o.naziv + ' ' + s + '–' + e, from: s, to: e, list: cut(s, e) });
    }
    // Svaki test uzima svako k-to pitanje, pa pokriva celu oblast i nijedno pitanje nije u dva testa.
    var k = Math.max(1, Math.round(o.list.length / TEST));
    o.tests = [];
    for (var j = 0; j < k; j++) {
      o.tests.push({ no: o.id + '-' + (j + 1), title: 'Тест ' + (j + 1), long: o.naziv + ' · Тест ' + (j + 1), list: o.list.filter(function (n, i) { return i % k === j; }) });
    }
    TOPICS = TOPICS.concat(o.lessons); BLOCKS = BLOCKS.concat(o.blocks); TESTS = TESTS.concat(o.tests);
  });
  var SETS = new Map(TOPICS.concat(BLOCKS).map(function (t) { return [t.id, t]; }));
  AREAS.forEach(function (o) { SETS.set('a:' + o.id, { id: 'a:' + o.id, title: o.naziv, list: o.list }); });
  var TEST_BY = new Map(TESTS.map(function (t) { return [t.no, t]; }));

  function right(q, i) { return i === q.a; }
  function nextTopic(id) { for (var i = 0; i < TOPICS.length - 1; i++) if (TOPICS[i].id === id) return TOPICS[i + 1]; return null; }

  // Pretraga radi i ćirilicom i latinicom (sa kvačicama ili bez njih).
  var CYR = { 'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'ђ': 'dj', 'е': 'e', 'ж': 'z', 'з': 'z', 'и': 'i', 'ј': 'j', 'к': 'k', 'л': 'l', 'љ': 'lj', 'м': 'm', 'н': 'n', 'њ': 'nj', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'ћ': 'c', 'у': 'u', 'ф': 'f', 'х': 'h', 'ц': 'c', 'ч': 'c', 'џ': 'dz', 'ш': 's' };
  function norm(str) {
    return String(str).toLowerCase()
      .replace(/[\^_]\{([^}]*)\}/g, '$1').replace(/\*/g, '').replace(/[’`´]/g, "'").replace(/[–—]/g, '-')
      .replace(/(^|[^а-џ])х(?![а-џ])/g, '$1x')          // samostalno „Х“ je hromozom X
      .replace(/[а-џ]/g, function (c) { return CYR[c] || c; })
      .replace(/đ/g, 'dj').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
  }
  var SEARCH = new Map(ALL.map(function (n) {
    var q = BY_N.get(n);
    return [n, norm([q.q].concat(q.o, (q.shema || []).map(function (d) { return d[0]; })).join(' '))];
  }));

  /* ---------- čuvanje napretka ----------
     Bez baze (BAZA prazna): napredak je samo u ovom pregledaču, pod KEY.
     Sa bazom: prijava je obavezna; napredak je u bazi, a u pregledaču stoji
     kopija pod KEY:korisnik, da aplikacija radi i kad nestane interneta. */
  var storageOk = true;
  var BAZA = window.BAZA || {};
  var ONLINE = !!(BAZA.url && BAZA.kljuc);
  var SES_KEY = 'bio-sesija';
  var ses = null;               // { token, user: { username, full_name, role } }
  var phase = 'ready';          // 'loading' / 'loaderr' dok se napredak prvi put učitava sa servera
  var loadErr = '', loginMsg = '';
  var cacheKey = ONLINE ? null : KEY;  // null = niko nije prijavljen, ništa se ne upisuje
  function freshSync() { return { rev: 0, dirty: false, ver: 0, busy: null, again: false, timer: 0, state: 'ok', pulled: false }; }
  var sync = freshSync();

  function blank() { return { v: 1, q: {}, pos: {}, sess: null, test: null, tests: [], best: {}, days: {}, theme: 'auto', tab: 'lekcije', open: 0 }; }
  function load() {
    if (!cacheKey) return blank();
    try {
      var raw = localStorage.getItem(cacheKey);
      return raw ? Object.assign(blank(), JSON.parse(raw)) : blank();
    } catch (e) { storageOk = false; return blank(); }
  }
  var P = blank();
  function writeLocal() {
    if (!cacheKey) return;
    try {
      localStorage.setItem(cacheKey, JSON.stringify(P));
      if (ses) localStorage.setItem(cacheKey + ':sync', JSON.stringify({ rev: sync.rev, dirty: sync.dirty }));
      storageOk = true;
    } catch (e) { storageOk = false; }
  }
  function save() {
    if (ses) { sync.dirty = true; sync.ver++; schedulePush(1500); }
    writeLocal();
  }
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); } catch (e) {}

  /* Spajanje dva napretka istog učenika (npr. telefon i računar u isto vreme).
     a = ovaj uređaj, b = baza. Za svako pitanje važi novije odgovaranje;
     započeta serija, test i podešavanja ostaju sa ovog uređaja. */
  function merge(a, b) {
    var out = Object.assign(blank(), b, { pos: a.pos, sess: a.sess, test: a.test, theme: a.theme, tab: a.tab, open: a.open });
    var aq = a.q || {}, bq = b.q || {};
    out.q = {};
    Object.keys(aq).concat(Object.keys(bq)).forEach(function (n) {
      if (out.q[n]) return;
      var x = aq[n], y = bq[n];
      if (!x || !y) { out.q[n] = Object.assign({}, x || y); return; }
      var r = Object.assign({}, (y.t || 0) > (x.t || 0) ? y : x);
      if ((y.ft || 0) > (x.ft || 0)) { r.f = y.f; r.ft = y.ft; } else { r.f = x.f; if (x.ft) r.ft = x.ft; else delete r.ft; }
      out.q[n] = r;
    });
    out.days = Object.assign({}, b.days);
    Object.keys(a.days || {}).forEach(function (k) { out.days[k] = Math.max(out.days[k] || 0, a.days[k]); });
    // najbolji rezultat po testu: veći broj tačnih, a broj pokušaja se ne gubi
    out.best = Object.assign({}, b.best);
    Object.keys(a.best || {}).forEach(function (k) {
      var x = a.best[k], y = out.best[k];
      out.best[k] = !y ? x : { ok: Math.max(x.ok, y.ok), c: Math.max(x.c, y.c) };
    });
    var seen = {};
    out.tests = (a.tests || []).concat(b.tests || [])
      .filter(function (h) { if (seen[h.d]) return false; seen[h.d] = 1; return true; })
      .sort(function (h, g) { return g.d - h.d; }).slice(0, 30);
    return out;
  }

  /* ---------- baza (Supabase) ----------
     Stranica poziva samo funkcije bio_* iz baza.sql; tabele javnom ključu nisu dostupne. */
  function rpc(fn, args, keep) {
    var h = { 'Content-Type': 'application/json', apikey: BAZA.kljuc };
    if (/^eyJ/.test(BAZA.kljuc)) h.Authorization = 'Bearer ' + BAZA.kljuc;  // stari „anon“ ključ je JWT
    var body = JSON.stringify(args || {});
    return fetch(String(BAZA.url).replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, {
      method: 'POST', headers: h, body: body, keepalive: !!keep && body.length < 60000
    }).then(function (r) {
      return r.text().then(function (t) {
        var d = null;
        try { d = t ? JSON.parse(t) : null; } catch (e) {}
        if (!r.ok) {
          var err = new Error(d && d.message ? d.message : 'Грешка на серверу (' + r.status + ').');
          err.auth = !!(d && d.hint === 'bio_auth');
          throw err;
        }
        return d;
      });
    }, function () {
      var err = new Error('Нема везе са сервером. Провери интернет па покушај поново.');
      err.offline = true;
      throw err;
    });
  }
  function readSession() {
    try { var s = JSON.parse(localStorage.getItem(SES_KEY)); return s && s.token && s.user ? s : null; } catch (e) { return null; }
  }
  function writeSession() { try { localStorage.setItem(SES_KEY, JSON.stringify(ses)); } catch (e) {} }

  var SYNC_TXT = { ok: '✓ Сачувано', wait: 'Чувам…', off: 'Није сачувано — нема везе, покушавам поново' };
  function showSync(st) {
    sync.state = st;
    var el = document.getElementById('sync');
    if (el) { el.textContent = SYNC_TXT[st]; el.className = 'sync ' + st; }
  }
  function schedulePush(ms) {
    clearTimeout(sync.timer);
    sync.timer = setTimeout(function () { push(); }, ms);
  }
  // Šalje napredak u bazu. Vraća obećanje koje se ispuni kad je slanje gotovo (uspešno ili ne).
  function push(keep) {
    if (!ses || !sync.dirty) return Promise.resolve();
    if (sync.busy) { sync.again = true; return sync.busy; }
    clearTimeout(sync.timer);
    var ver = sync.ver, me = ses;
    showSync('wait');
    sync.busy = rpc('bio_save', { p_token: ses.token, p_data: P, p_rev: sync.rev }, keep).then(function (d) {
      if (ses !== me) return;
      if (d && d.ok) {
        sync.rev = d.rev;
        if (sync.ver === ver) sync.dirty = false; else sync.again = true;
        writeLocal();
        showSync(sync.dirty ? 'wait' : 'ok');
      } else if (d && d.conflict) {
        // drugi uređaj je u međuvremenu sačuvao svoje: spajamo oba i šaljemo ponovo
        P = merge(P, Object.assign(blank(), d.data || {}));
        sync.rev = d.rev; sync.ver++; sync.again = true;
        writeLocal();
        if (view === 'home' && phase === 'ready') render();
      } else {
        showSync('off'); schedulePush(15000);
      }
    }, function (err) {
      if (ses !== me) return;
      if (err.auth) { expired(); return; }
      showSync('off');
      schedulePush(15000);
    }).then(function () {
      sync.busy = null;
      if (sync.again && ses === me) { sync.again = false; return push(); }
    });
    return sync.busy;
  }
  function flush() { if (ses && sync.dirty) push(true); }

  function startUser() {
    cacheKey = KEY + ':' + ses.user.username;
    clearTimeout(sync.timer);
    sync = freshSync();
    sync.state = 'wait';
    var had = false, meta = null;
    try { had = localStorage.getItem(cacheKey) !== null; meta = JSON.parse(localStorage.getItem(cacheKey + ':sync')); } catch (e) {}
    P = load();
    if (meta) { sync.rev = meta.rev || 0; sync.dirty = !!meta.dirty; }
    phase = had ? 'ready' : 'loading';
    render();
    pull();
  }
  function pull() {
    var me = ses;
    showSync('wait');
    return rpc('bio_load', { p_token: ses.token }).then(function (d) {
      if (ses !== me) return;
      ses.user = d.user; writeSession();
      sync.pulled = true;
      var before = JSON.stringify(P);
      var remote = d.data ? Object.assign(blank(), d.data) : null;
      if (!remote) {
        if (Object.keys(P.q).length || P.tests.length) sync.dirty = true;
      } else if (!sync.dirty && d.rev >= sync.rev) {
        // u bazi je najnovije stanje; ako učenik već radi nešto na ovom uređaju, to mu ne menjamo
        if (phase === 'ready' && view !== 'home') { remote.sess = P.sess; remote.test = P.test; remote.pos = P.pos; }
        P = remote;
      } else {
        P = merge(P, remote);
        sync.dirty = true;
      }
      sync.rev = Math.max(sync.rev, d.rev);
      var wasLoading = phase !== 'ready';
      phase = 'ready';
      writeLocal();
      if (sync.dirty) push(); else showSync('ok');
      if (wasLoading || JSON.stringify(P) !== before) render();
    }, function (err) {
      if (ses !== me) return;
      if (err.auth) { expired(); return; }
      showSync('off');
      if (phase !== 'ready') { phase = 'loaderr'; loadErr = err.message; render(); }
    });
  }
  function resetUser() {
    ses = null; cacheKey = null; P = blank(); phase = 'ready';
    clearTimeout(sync.timer); sync = freshSync();
    try { localStorage.removeItem(SES_KEY); } catch (e) {}
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    view = 'home';
  }
  // Lokalna kopija ostaje: ako u njoj ima nesačuvanih odgovora, spojiće se posle nove prijave.
  function expired() {
    resetUser();
    loginMsg = 'Пријава је истекла — пријави се поново.';
    render();
  }
  function doLogin(f) {
    var u = f.elements.u.value.trim().toLowerCase(), p = f.elements.p.value;
    var errEl = f.querySelector('.form-err'), btn = f.querySelector('button');
    if (!u || !p) { errEl.textContent = 'Упиши корисничко име и лозинку.'; return; }
    btn.disabled = true; btn.textContent = 'Пријављујем…'; errEl.textContent = '';
    rpc('bio_login', { p_username: u, p_password: p }).then(function (d) {
      if (!d || !d.ok) throw new Error(d && d.error ? d.error : 'Пријава није успела.');
      ses = { token: d.token, user: d.user }; writeSession(); loginMsg = '';
      if (location.hash) history.replaceState(null, '', location.pathname + location.search);
      view = 'home';
      startUser();
    }).catch(function (err) {
      if (ses) return;
      btn.disabled = false; btn.textContent = 'Пријави се'; errEl.textContent = err.message;
    });
  }
  function doLogout() {
    var me = ses;
    function finish() {
      if (ses !== me) return;
      rpc('bio_logout', { p_token: me.token }).catch(function () {});
      try { localStorage.removeItem(cacheKey); localStorage.removeItem(cacheKey + ':sync'); } catch (e) {}
      resetUser(); loginMsg = '';
      render();
    }
    if (!sync.dirty) { finish(); return; }
    toast('Чувам напредак…');
    push().then(function () {
      if (sync.dirty && !confirm('Последњи одговори још нису сачувани у бази (нема везе са интернетом). Ако се сада одјавиш, биће изгубљени. Да ли ипак желиш да се одјавиш?')) return;
      finish();
    });
  }
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flush(); });
  window.addEventListener('pagehide', flush);
  window.addEventListener('online', function () { if (!ses) return; if (!sync.pulled) pull(); else if (sync.dirty) push(); });

  function status(n) {
    var s = P.q[n];
    if (!s || !(s.c || s.w)) return 'new';
    if (s.l === 0) return 'bad';
    return s.s >= 2 ? 'ok' : 'mid';
  }
  function sum(list) {
    var r = { ok: 0, mid: 0, bad: 0, 'new': 0, total: list.length };
    list.forEach(function (n) { r[status(n)]++; });
    return r;
  }
  function pct(a, b) { return b ? Math.round(a * 100 / b) : 0; }
  function pad(x) { return (x < 10 ? '0' : '') + x; }
  function dayKey(d) { d = d || new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function streak() {
    var n = 0, d = new Date();
    if (!P.days[dayKey(d)]) d.setDate(d.getDate() - 1);
    while (P.days[dayKey(d)]) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  function record(n, ok) {
    var s = P.q[n] || (P.q[n] = { c: 0, w: 0, s: 0 });
    if (ok) { s.c++; s.s++; } else { s.w++; s.s = 0; }
    s.l = ok ? 1 : 0; s.t = Date.now();
    var k = dayKey(); P.days[k] = (P.days[k] || 0) + 1;
  }
  function flagged(n) { return !!(P.q[n] && P.q[n].f); }
  function toggleFlag(n) { var s = P.q[n] || (P.q[n] = { c: 0, w: 0, s: 0 }); s.f = s.f ? 0 : 1; s.ft = Date.now(); save(); }

  /* ---------- pomoćne ---------- */
  var app = document.getElementById('app');
  var view = 'home';
  var HITS = [];
  function esc(str) { return String(str).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  // Oznake u tekstu pitanja: 4^{n} = eksponent, NH_{3} = indeks, *naziv* = kurziv.
  function fmt(str) {
    return esc(str).replace(/\^\{([^}]*)\}/g, '<sup>$1</sup>').replace(/_\{([^}]*)\}/g, '<sub>$1</sub>').replace(/\*([^*]+)\*/g, '<i>$1</i>');
  }
  function pl(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }
  function pitanja(n) { return n + ' ' + pl(n, 'питање', 'питања', 'питања'); }
  function optLabel(i) { return LET[i] + ')'; }
  function segbar(r, cls) {
    var t = r.total || 1;
    return '<div class="segbar ' + (cls || '') + '" role="img" aria-label="Савладано ' + r.ok + ', у раду ' + r.mid + ', грешке ' + r.bad + ', неурађено ' + r['new'] + '">' +
      '<span class="seg-ok" style="width:' + (r.ok * 100 / t) + '%"></span>' +
      '<span class="seg-mid" style="width:' + (r.mid * 100 / t) + '%"></span>' +
      '<span class="seg-bad" style="width:' + (r.bad * 100 / t) + '%"></span></div>';
  }
  function note(q) { return q.nap ? '<p class="q-note">Напомена: ' + fmt(q.nap) + '</p>' : ''; }
  // šema (niz sa oznakama ispod) i slika uz pitanje
  function extra(q) {
    var h = '';
    if (q.shema) h += '<div class="shema">' + q.shema.map(function (d) { return '<span><b>' + fmt(d[0]) + '</b><i>' + fmt(d[1]) + '</i></span>'; }).join('<u>-</u>') + '</div>';
    if (q.slika) h += '<div class="slika">' + q.slika + '</div>';
    return h;
  }
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function applyTheme() {
    if (P.theme === 'light' || P.theme === 'dark') document.documentElement.setAttribute('data-theme', P.theme);
    else document.documentElement.removeAttribute('data-theme');
  }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function fmtTime(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + pad(sec % 60); }
  function testName(no) { var t = TEST_BY.get(no); return t ? t.long : 'Тест'; }

  /* ---------- početna ---------- */
  function badText(r) { return r.bad ? ' · <span class="bad-t">' + r.bad + ' ' + pl(r.bad, 'грешка', 'грешке', 'грешака') + '</span>' : ''; }
  function setRow(t) {
    var r = sum(t.list);
    return '<button class="row" data-act="set" data-id="' + t.id + '"><div class="row-main"><div class="row-title">' + esc(t.title) + '</div>' +
      '<div class="row-sub">' + t.from + '–' + t.to + ' · пређено ' + (r.total - r['new']) + ' од ' + r.total + badText(r) + '</div>' + segbar(r, 'sm') + '</div><div class="row-pct">' + pct(r.ok, r.total) + '%</div></button>';
  }
  function testRow(t) {
    var b = (P.best || {})[t.no], T = P.test, live = T && !T.done && T.no === t.no;
    var sub = pitanja(t.list.length) + ' · ' + (b ? 'најбоље ' + b.ok + ' од ' + t.list.length + ' · рађен ' + b.c + ' ' + pl(b.c, 'пут', 'пута', 'пута') : 'још није рађен');
    if (live) sub = 'У току · одговорено ' + Object.keys(T.ans).length + ' од ' + t.list.length;
    return '<button class="row" data-act="fix" data-no="' + t.no + '"><div class="row-main"><div class="row-title">' + t.title + '</div><div class="row-sub">' + sub + '</div></div>' +
      '<div class="row-pct">' + (b ? pct(b.ok, t.list.length) + '%' : '–') + '</div></button>';
  }
  // Otvorena je najviše jedna oblast: ona koju je korisnik izabrao, a na početku ona u kojoj se radi.
  function openArea(def) { return P.open === 0 ? def : P.open; }
  function areaGroup(o, open, sub, body, r) {
    return '<div class="group"><button class="row area" data-act="open" data-id="' + o.id + '" aria-expanded="' + open + '"><div class="row-main"><div class="row-title">' + esc(o.title) + '</div>' +
      '<div class="row-sub">' + sub + '</div>' + (r ? segbar(r, 'sm') : '') + '</div>' + (r ? '<div class="row-pct">' + pct(r.ok, r.total) + '%</div>' : '') + '<span class="chev"></span></button>' +
      (open ? '<div class="sub">' + body() + '</div>' : '') + '</div>';
  }

  function renderHome() {
    var r = sum(ALL);
    var today = P.days[dayKey()] || 0, str = streak();
    var bad = r.bad, neu = r['new'];
    var fl = ALL.filter(flagged).length;
    var S = P.sess && P.sess.list && P.sess.i < P.sess.list.length ? P.sess : null;
    if (S && S.i === S.list.length - 1 && S.ans[S.list[S.i]] !== undefined) S = null;
    var testOpen = P.test && !P.test.done;
    var nx = TOPICS.filter(function (t) { return sum(t.list)['new']; })[0] || TOPICS.filter(function (t) { return sum(t.list).ok < t.list.length; })[0] || TOPICS[0];

    var cta;
    if (testOpen) cta = '<button class="btn primary" data-act="test-resume">Настави започети тест <span class="pill">' + Object.keys(P.test.ans).length + '/' + P.test.list.length + '</span></button>';
    else if (S) cta = '<button class="btn primary" data-act="resume">Настави: ' + esc(S.title) + ' <span class="pill">' + (S.i + 1) + '/' + S.list.length + '</span></button>';
    else cta = nx ? '<button class="btn primary" data-act="set" data-id="' + nx.id + '">' + (r['new'] === r.total ? 'Почни: ' : 'Следећа лекција: ') + esc(nx.title) + '</button>' : '';

    var cur = openArea(S ? BY_N.get(S.list[S.i]).area.id : (nx ? BY_N.get(nx.list[0]).area.id : 0));
    var listHtml;
    if (P.tab === 'testovi') {
      listHtml = '<p class="tab-note">Сваки тест има око 30 питања из целе области. Ниједно питање није у два теста, па кроз све тестове пролазиш сва питања из књиге. За тест из свих области заједно изабери „Тест“ изнад.</p>' +
        AREAS.map(function (o) {
          var done = o.tests.filter(function (t) { return (P.best || {})[t.no]; }).length;
          return areaGroup(o, o.id === cur, o.tests.length + ' ' + pl(o.tests.length, 'тест', 'теста', 'тестова') + ' · урађено ' + done, function () { return o.tests.map(testRow).join(''); });
        }).join('');
    } else {
      listHtml = AREAS.map(function (o) {
        var ar = sum(o.list);
        return areaGroup(o, o.id === cur, pitanja(o.list.length) + ' · пређено ' + (ar.total - ar['new']) + badText(ar),
          function () { return (P.tab === 'redom' ? o.blocks : o.lessons).map(setRow).join(''); }, ar);
      }).join('');
    }
    var tab = P.tab === 'redom' || P.tab === 'testovi' ? P.tab : 'lekcije';
    function tabBtn(id, text) { return '<button role="tab" aria-selected="' + (tab === id) + '" data-act="tab" data-tab="' + id + '">' + text + '</button>'; }

    app.innerHTML =
      '<div class="wrap">' +
      '<header class="top"><div><div class="eyebrow">Пријемни · Медицински факултет Нови Сад</div><h1>Биологија</h1></div>' +
      '<button class="icon-btn" data-act="theme" title="Промени тему (светла / тамна)" aria-label="Промени тему">◐</button></header>' +
      (ses ? '<div class="userbar"><span><b>' + esc(ses.user.full_name || ses.user.username) + '</b></span>' +
        '<span id="sync" class="sync ' + sync.state + '" role="status">' + SYNC_TXT[sync.state] + '</span>' +
        '<span class="ub-end">' + (ses.user.role === 'admin' ? '<button class="btn sm" data-act="admin">Налози</button>' : '') +
        '<button class="btn sm" data-act="logout">Одјави се</button></span></div>' : '') +
      (storageOk ? '' : '<div class="warn">Овај прегледач не дозвољава чување података, па се напредак неће сачувати. Отвори страницу у Chrome-у, Edge-у или Firefox-у (не у приватном прозору).</div>') +
      '<section class="card hero">' +
        '<div class="hero-top"><div><div class="big">' + pct(r.ok, r.total) + '%</div><div class="muted">савладано · ' + r.ok + ' од ' + r.total + ' · пређено ' + (r.total - r['new']) + '</div></div>' +
        '<div class="hero-side"><div><b>' + today + '</b><span>одговора данас</span></div><div><b>' + str + '</b><span>' + pl(str, 'дан', 'дана', 'дана') + ' заредом</span></div></div></div>' +
        segbar(r) +
        '<ul class="legend"><li><i class="seg-ok"></i>Савладано <b>' + r.ok + '</b></li><li><i class="seg-mid"></i>У раду <b>' + r.mid + '</b></li>' +
        '<li><i class="seg-bad"></i>Грешке <b>' + r.bad + '</b></li><li><i class="seg-new"></i>Неурађено <b>' + r['new'] + '</b></li></ul>' +
        '<p class="hint">Питање је савладано кад на њега тачно одговориш два пута заредом. Свака грешка га враћа на понављање.</p>' +
        '<div class="hero-actions">' + cta + '</div>' +
      '</section>' +
      '<section class="tiles">' +
        '<button class="tile" data-act="greske"' + (bad ? '' : ' disabled') + '><b>' + bad + '</b><span>Понови грешке</span></button>' +
        '<button class="tile" data-act="nova"' + (neu ? '' : ' disabled') + '><b>' + neu + '</b><span>Неурађена питања</span></button>' +
        '<button class="tile" data-act="oznacena"' + (fl ? '' : ' disabled') + '><b>' + fl + '</b><span>Означена ☆</span></button>' +
        '<button class="tile" data-act="test-setup"><b>Тест</b><span>Насумична питања</span></button>' +
      '</section>' +
      '<section class="search"><input id="search" type="search" placeholder="Претражи питања (ћирилица или латиница) или упиши број…" autocomplete="off" aria-label="Претрага питања"><div id="results"></div></section>' +
      '<div class="tabs" role="tablist">' + tabBtn('lekcije', 'Лекције') + tabBtn('testovi', 'Тестови') + tabBtn('redom', 'По реду') + '</div>' +
      '<div class="list">' + listHtml + '</div>' +
      '<section class="card settings"><h2>Напредак</h2>' +
        (ses
          ? '<p>Напредак се чува на твом налогу и видиш га на сваком уређају на коме се пријавиш. За сваки случај можеш да преузмеш и копију.</p>'
          : '<p>Напредак се чува аутоматски у овом прегледачу, на овом уређају. За пренос на други уређај сачувај копију овде и учитај је тамо.</p>') +
        '<div class="btn-row"><button class="btn" data-act="export">Сачувај копију напретка</button><button class="btn" data-act="import">Учитај копију</button><button class="btn danger" data-act="reset">Обриши напредак</button></div>' +
        '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
        '<p class="note">Укупно ' + pitanja(ALL.length) + ' у ' + AREAS.length + ' ' + pl(AREAS.length, 'области', 'области', 'области') + '. Питања, одговори и решења су из књиге.</p>' +
      '</section>' +
      '</div>';
  }

  function renderResults(v) {
    var box = document.getElementById('results');
    if (!box) return;
    var s = norm(v.trim());
    if (s.length < 2 && !/^\d+$/.test(s)) { box.innerHTML = ''; HITS = []; return; }
    if (/^\d+$/.test(s)) HITS = ALL.filter(function (n) { return BY_N.get(n).br === +s; });
    else HITS = ALL.filter(function (n) { return SEARCH.get(n).indexOf(s) !== -1; });
    if (!HITS.length) { box.innerHTML = '<div class="res-empty">Нема питања која одговарају претрази.</div>'; return; }
    box.innerHTML = '<div class="res-head">' + pitanja(HITS.length) + ' · кликни за вежбу</div>' +
      HITS.slice(0, 40).map(function (n, j) {
        var q = BY_N.get(n);
        return '<button class="res" data-act="res" data-j="' + j + '"><span class="res-n">' + q.br + '.</span><span><span class="rev-n">' + esc(q.area.naziv) + '</span><span class="res-q">' + fmt(q.q) + '</span>' +
          '<span class="res-a">✓ ' + optLabel(q.a) + ' ' + fmt(q.o[q.a]) + '</span></span></button>';
      }).join('') +
      (HITS.length > 40 ? '<div class="res-empty">Приказано је првих 40 — сузи претрагу.</div>' : '');
  }

  /* ---------- vežba ---------- */
  function startSet(id) {
    var t = SETS.get(id);
    if (!t) return;
    if (!(P.sess && P.sess.id === id && P.sess.i < P.sess.list.length)) {
      var i = P.pos[id];
      if (i === undefined) i = Math.max(0, t.list.findIndex(function (n) { return status(n) === 'new'; }));
      if (i >= t.list.length) i = 0;
      P.sess = { id: id, title: t.long || t.title, list: t.list.slice(), i: i, ans: {} };
    }
    P.open = BY_N.get(t.list[0]).area.id;
    save(); go('practice');
  }
  function startList(id, title, list, start) {
    if (!list.length) { toast('Нема питања за приказ.'); return; }
    P.sess = { id: id, title: title, list: list, i: start || 0, ans: {} };
    save(); go('practice');
  }
  function curN() { return P.sess.list[P.sess.i]; }
  function answer(i) {
    var S = P.sess, n = curN(), q = BY_N.get(n);
    if (!q || S.ans[n] !== undefined) return;
    S.ans[n] = i;
    record(n, right(q, i));
    save(); render();
  }
  function step(d) {
    var S = P.sess;
    S.i = Math.max(0, Math.min(S.list.length, S.i + d));
    if (SETS.has(S.id)) P.pos[S.id] = S.i >= S.list.length ? 0 : S.i;
    save(); render(); window.scrollTo(0, 0);
  }

  function renderPractice() {
    var S = P.sess;
    if (!S || !S.list) { view = 'home'; return renderHome(); }
    while (S.i < S.list.length && !BY_N.has(S.list[S.i])) S.i++;
    if (S.i >= S.list.length) return renderSummary();
    var n = S.list[S.i], q = BY_N.get(n);
    var chosen = S.ans[n], answered = chosen !== undefined;
    var st = P.q[n], fl = flagged(n);
    var opts = q.o.map(function (t, i) {
      var cls = '';
      if (answered) cls = right(q, i) ? 'ok' : (i === chosen ? 'bad' : 'dim');
      return '<button class="opt ' + cls + '" data-act="ans" data-i="' + i + '"' + (answered ? ' disabled' : '') + '>' +
        '<span class="key">' + LET[i] + '</span><span class="txt">' + fmt(t) + '</span></button>';
    }).join('');
    var fb = '';
    if (answered) {
      var ok = right(q, chosen);
      fb = '<div class="fb ' + (ok ? 'fb-ok' : 'fb-bad') + '" role="status">' +
        (ok ? 'Тачно!' : (chosen === -1 ? 'Тачан одговор је ' : 'Нетачно. Тачан одговор је ') + '<b>' + optLabel(q.a) + '</b>') + '</div>' + note(q);
    }
    var hist = st && (st.c || st.w) ? st.c + '× тачно, ' + st.w + '× нетачно' : 'први пут';
    var last = S.i + 1 === S.list.length;
    app.innerHTML =
      '<div class="wrap">' +
      '<header class="pbar"><button class="btn ghost" data-act="home">← Почетна</button>' +
      '<div class="pbar-title">' + esc(S.title) + '</div>' +
      '<button class="icon-btn' + (fl ? ' on' : '') + '" data-act="flag" aria-pressed="' + fl + '" aria-label="Означи питање" title="Означи питање за касније">' + (fl ? '★' : '☆') + '</button></header>' +
      '<div class="line"><span style="width:' + (S.i * 100 / S.list.length) + '%"></span></div>' +
      '<div class="qmeta"><span>' + (S.i + 1) + ' / ' + S.list.length + ' · ' + hist + '</span><span>' + esc(q.area.naziv) + ', бр. ' + q.br + '</span></div>' +
      '<article class="card qcard"><h2 class="q">' + fmt(q.q) + '</h2>' + extra(q) + '<div class="opts">' + opts + '</div>' + fb + '</article>' +
      '<nav class="pnav"><button class="btn" data-act="prev"' + (S.i === 0 ? ' disabled' : '') + '>← Назад</button>' +
      (answered
        ? '<button class="btn primary" data-act="next">' + (last ? 'Заврши' : 'Следеће →') + '</button>'
        : '<button class="btn" data-act="idk">Не знам</button><button class="btn" data-act="next">Прескочи</button>') +
      '</nav>' +
      '<p class="kbd-hint">Тастатура: 1–5 или а–д за одговор · Enter за даље · ← за назад · Ф за ознаку</p>' +
      '</div>';
  }

  function sessWrong(S) {
    return S.list.filter(function (n) { var a = S.ans[n], q = BY_N.get(n); return q && a !== undefined && !right(q, a); });
  }
  function renderSummary() {
    var S = P.sess, ok = 0, skip = 0;
    S.list.forEach(function (n) { var a = S.ans[n], q = BY_N.get(n); if (!q) return; if (a === undefined) skip++; else if (right(q, a)) ok++; });
    var wrong = sessWrong(S), next = nextTopic(S.id);
    var answered = ok + wrong.length;
    app.innerHTML =
      '<div class="wrap">' +
      '<header class="pbar"><button class="btn ghost" data-act="home">← Почетна</button><div class="pbar-title">' + esc(S.title) + '</div><div class="pbar-end"></div></header>' +
      '<section class="card center"><div class="done-title">Серија је завршена</div>' +
      '<div class="score">' + (answered ? pct(ok, answered) : 0) + '%</div><div class="muted">тачних од одговорених</div>' +
      '<div class="stats3"><div><b>' + ok + '</b><span>тачно</span></div><div><b>' + wrong.length + '</b><span>нетачно</span></div><div><b>' + skip + '</b><span>прескочено</span></div></div>' +
      '<div class="stack">' +
      (wrong.length ? '<button class="btn primary" data-act="again-wrong">Понови нетачна (' + wrong.length + ')</button>' : '') +
      (next ? '<button class="btn' + (wrong.length ? '' : ' primary') + '" data-act="set" data-id="' + next.id + '">Следећа: ' + esc(next.title) + '</button>' : '') +
      '<button class="btn' + (wrong.length || next ? '' : ' primary') + '" data-act="again">Прођи серију поново</button>' +
      '<button class="btn" data-act="home">Назад на почетну</button>' +
      '</div></section></div>';
  }

  /* ---------- test ---------- */
  function renderTestSetup() {
    var opts = '<option value="sve">Све области (' + ALL.length + ')</option>' + AREAS.map(function (o) {
      return '<optgroup label="' + esc(o.title) + '"><option value="a:' + o.id + '">Цела област (' + o.list.length + ')</option>' +
        o.lessons.map(function (t) { return '<option value="' + t.id + '">' + esc(t.title) + ' (' + t.list.length + ')</option>'; }).join('') + '</optgroup>';
    }).join('');
    var hist = (P.tests || []).slice(0, 8).map(function (h) {
      var d = new Date(h.d);
      return '<tr><td>' + d.getDate() + '.' + (d.getMonth() + 1) + '.' + d.getFullYear() + '.</td><td>' + (h.no ? esc(testName(h.no)) + ' · ' : '') + h.ok + ' / ' + h.total + ' тачно · ' + fmtTime(h.dur) + '</td><td>' + pct(h.ok, h.total) + '%</td></tr>';
    }).join('');
    app.innerHTML =
      '<div class="wrap">' +
      '<header class="pbar"><button class="btn ghost" data-act="home">← Почетна</button><div class="pbar-title">Насумичан тест</div><div class="pbar-end"></div></header>' +
      '<section class="card"><h2>Подеси тест</h2>' +
      '<fieldset class="chips"><legend>Број питања</legend>' +
      [30, 50, 100].map(function (c, i) { return '<label><input type="radio" name="cnt" value="' + c + '"' + (i === 0 ? ' checked' : '') + '><span>' + c + '</span></label>'; }).join('') +
      '<label><input type="radio" name="cnt" value="sve"><span>Сва</span></label></fieldset>' +
      '<label class="field"><span>Из које области</span><select id="tsrc">' + opts + '</select></label>' +
      '<label class="check"><input type="checkbox" id="ttime"><span>Ограничи време — 1 минут по питању</span></label>' +
      '<p class="setup-note">Током теста не видиш да ли је одговор тачан; резултат и тачне одговоре добијаш на крају. Питања су измешана, а одговори се рачунају у напредак.</p>' +
      '<button class="btn primary wide" data-act="test-start" style="margin-top:18px">Започни тест</button>' +
      '</section>' +
      (hist ? '<h3 class="sec-h">Претходни тестови</h3><section class="card" style="padding:8px 16px"><table class="hist">' + hist + '</table></section>' : '') +
      '</div>';
  }
  function abandonOk(next) {
    var T = P.test;
    return !T || T.done || !Object.keys(T.ans).length ||
      confirm('Имаш започет тест (' + (T.no ? testName(T.no) : 'насумична питања') + '). Ако почнеш нови, одговори из њега се неће рачунати. Да ли желиш да почнеш ' + next + '?');
  }
  function startTest() {
    var c = document.querySelector('input[name="cnt"]:checked').value;
    var src = document.getElementById('tsrc').value;
    var timed = document.getElementById('ttime').checked;
    if (!abandonOk('нови тест')) return;
    var pool = src !== 'sve' && SETS.get(src) ? SETS.get(src).list.slice() : ALL.slice();
    shuffle(pool);
    if (c !== 'sve') pool = pool.slice(0, +c);
    P.test = { list: pool, ans: {}, i: 0, start: Date.now(), limit: timed ? pool.length * 60 : 0, done: false };
    save(); go('test');
  }
  function startFixed(no) {
    var t = TEST_BY.get(no), T = P.test;
    if (!t) return;
    if (T && !T.done && T.no === no) { go('test'); return; }
    if (!abandonOk(t.long)) return;
    P.open = BY_N.get(t.list[0]).area.id;
    P.test = { no: no, list: t.list.slice(), ans: {}, i: 0, start: Date.now(), limit: 0, done: false };
    save(); go('test');
  }
  function testLeft() { var T = P.test; return T.limit - (Date.now() - T.start) / 1000; }
  function timerText() {
    var T = P.test;
    return T.limit ? fmtTime(testLeft()) : fmtTime((Date.now() - T.start) / 1000);
  }
  function renderTest() {
    var T = P.test;
    if (!T || T.done) { view = 'home'; return renderHome(); }
    if (T.limit && testLeft() <= 0) return finishTest(true);
    var n = T.list[T.i], q = BY_N.get(n);
    var done = Object.keys(T.ans).length;
    var opts = q.o.map(function (t, i) {
      return '<button class="opt' + (T.ans[n] === i ? ' sel' : '') + '" data-act="tans" data-i="' + i + '" aria-pressed="' + (T.ans[n] === i) + '"><span class="key">' + LET[i] + '</span><span class="txt">' + fmt(t) + '</span></button>';
    }).join('');
    var grid = T.list.map(function (m, j) {
      return '<button class="gi' + (T.ans[m] !== undefined ? ' done' : '') + (j === T.i ? ' cur' : '') + '" data-act="tgo" data-i="' + j + '" aria-label="Питање ' + (j + 1) + '">' + (j + 1) + '</button>';
    }).join('');
    var last = T.i + 1 === T.list.length;
    app.innerHTML =
      '<div class="wrap">' +
      '<header class="pbar"><button class="btn ghost" data-act="home">← Почетна</button><div class="pbar-title">' + (T.no ? esc(testName(T.no)) : 'Тест') + '</div>' +
      '<div class="pbar-end"><span id="timer" class="timer" title="' + (T.limit ? 'Преостало време' : 'Протекло време') + '">' + timerText() + '</span></div></header>' +
      '<div class="line"><span style="width:' + (done * 100 / T.list.length) + '%"></span></div>' +
      '<div class="qmeta"><span>Питање ' + (T.i + 1) + ' од ' + T.list.length + ' · одговорено ' + done + '</span><span>' + (T.limit ? 'Време је ограничено' : 'Без временског ограничења') + '</span></div>' +
      '<article class="card qcard"><h2 class="q">' + fmt(q.q) + '</h2>' + extra(q) + '<div class="opts">' + opts + '</div></article>' +
      '<nav class="pnav"><button class="btn" data-act="tprev"' + (T.i === 0 ? ' disabled' : '') + '>← Назад</button>' +
      (last ? '<button class="btn primary" data-act="test-finish">Заврши тест</button>' : '<button class="btn primary" data-act="tnext">Следеће →</button>') + '</nav>' +
      '<div class="grid" aria-label="Преглед питања у тесту">' + grid + '</div>' +
      (last ? '' : '<button class="btn wide" data-act="test-finish" style="margin-top:16px">Заврши тест</button>') +
      '<button class="linkish" data-act="test-abandon">Одустани од теста</button>' +
      '</div>';
  }
  function finishTest(auto) {
    var T = P.test;
    if (!T || T.done) return;
    var left = T.list.length - Object.keys(T.ans).length;
    if (!auto && left && !confirm('Без одговора је остало ' + pitanja(left) + '. Да ли желиш да завршиш тест?')) return;
    var ok = 0;
    T.list.forEach(function (n) {
      var a = T.ans[n], q = BY_N.get(n);
      if (a === undefined || !q) return;
      if (right(q, a)) ok++;
      record(n, right(q, a));
    });
    T.done = true; T.end = Date.now(); T.ok = ok; T.timeout = !!auto;
    if (T.no) {
      var b = (P.best || (P.best = {}))[T.no];
      P.best[T.no] = { ok: Math.max(ok, b ? b.ok : 0), c: (b ? b.c : 0) + 1 };
    }
    P.tests = [{ d: T.end, no: T.no, ok: ok, total: T.list.length, dur: Math.round((T.end - T.start) / 1000) }].concat(P.tests || []).slice(0, 30);
    save(); go('test-result');
  }
  function reviewItem(n, a) {
    var q = BY_N.get(n);
    var mine = a === undefined ? '<div class="rev-a none">Без одговора</div>'
      : (right(q, a) ? '' : '<div class="rev-a bad">Твој одговор: ' + optLabel(a) + ' ' + fmt(q.o[a]) + '</div>');
    return '<div class="rev"><div class="rev-n">' + esc(q.area.naziv) + ', бр. ' + q.br + '</div><div class="rev-q">' + fmt(q.q) + '</div>' + extra(q) + mine +
      '<div class="rev-a ok">Тачан одговор: ' + optLabel(q.a) + ' ' + fmt(q.o[q.a]) + '</div>' + note(q) + '</div>';
  }
  function testWrong() {
    var T = P.test;
    return T.list.filter(function (n) { var q = BY_N.get(n); return q && !right(q, T.ans[n]); });
  }
  function renderTestResult() {
    var T = P.test;
    if (!T || !T.done) { view = 'home'; return renderHome(); }
    var wrong = testWrong();
    var unanswered = T.list.filter(function (n) { return T.ans[n] === undefined; }).length;
    app.innerHTML =
      '<div class="wrap">' +
      '<header class="pbar"><button class="btn ghost" data-act="home">← Почетна</button><div class="pbar-title">' + (T.no ? esc(testName(T.no)) : 'Резултат теста') + '</div><div class="pbar-end"></div></header>' +
      '<section class="card center"><div class="done-title">' + (T.timeout ? 'Време је истекло' : 'Тест је завршен') + '</div>' +
      '<div class="score">' + pct(T.ok, T.list.length) + '%</div><div class="muted">' + T.ok + ' од ' + T.list.length + ' тачно</div>' +
      '<div class="stats3"><div><b>' + T.ok + '</b><span>тачно</span></div><div><b>' + (wrong.length - unanswered) + '</b><span>нетачно</span></div><div><b>' + fmtTime((T.end - T.start) / 1000) + '</b><span>време</span></div></div>' +
      '<div class="stack">' +
      (wrong.length ? '<button class="btn primary" data-act="test-wrong">Вежбај погрешна (' + wrong.length + ')</button>' : '') +
      (T.no
        ? '<button class="btn' + (wrong.length ? '' : ' primary') + '" data-act="all-tests">Сви тестови</button><button class="btn" data-act="fix" data-no="' + T.no + '">Уради овај тест поново</button>'
        : '<button class="btn' + (wrong.length ? '' : ' primary') + '" data-act="test-setup">Нови тест</button>') +
      '</div></section>' +
      (wrong.length ? '<h3 class="sec-h">Погрешни и неодговорени (' + wrong.length + ')</h3>' + wrong.map(function (n) { return reviewItem(n, T.ans[n]); }).join('') : '') +
      '<details class="all"><summary>Прикажи сва питања из теста</summary>' + T.list.map(function (n) { return BY_N.has(n) ? reviewItem(n, T.ans[n]) : ''; }).join('') + '</details>' +
      '</div>';
  }
  setInterval(function () {
    if (view !== 'test' || !P.test || P.test.done) return;
    var el = document.getElementById('timer');
    if (P.test.limit && testLeft() <= 0) { finishTest(true); return; }
    if (el) { el.textContent = timerText(); el.classList.toggle('low', !!P.test.limit && testLeft() < 60); }
  }, 1000);

  /* ---------- kopija napretka ---------- */
  function exportData() {
    var data = JSON.stringify({ app: APP_ID, v: 1, sacuvano: new Date().toISOString(), napredak: P });
    var url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    var a = document.createElement('a');
    a.href = url; a.download = 'napredak-prijemni-biologija-' + dayKey() + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    toast('Копија напретка је преузета.');
  }
  function importData(file) {
    var rd = new FileReader();
    rd.onload = function () {
      var d;
      try { d = JSON.parse(rd.result); } catch (e) { d = null; }
      if (!d || d.app !== APP_ID || !d.napredak) { toast('Ово није исправан фајл са напретком.'); return; }
      if (!confirm('Учитати ову копију? Тренутни напредак ' + (ses ? 'на твом налогу' : 'на овом уређају') + ' биће замењен.')) return;
      P = Object.assign(blank(), d.napredak);
      save(); applyTheme(); go('home'); render();
      toast('Напредак је учитан.');
    };
    rd.readAsText(file);
  }

  /* ---------- prijava ---------- */
  function renderLogin() {
    app.innerHTML =
      '<div class="wrap login">' +
      '<header class="top"><div><div class="eyebrow">Пријемни · Медицински факултет Нови Сад</div><h1>Биологија</h1></div></header>' +
      '<section class="card"><h2>Пријава</h2>' +
      '<p class="muted small" style="margin-top:4px">Напредак се чува на твом налогу, па га видиш на сваком уређају на коме се пријавиш.</p>' +
      '<form id="login" novalidate>' +
        '<label class="field"><span>Корисничко име</span><input name="u" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false"></label>' +
        '<label class="field"><span>Лозинка</span><input name="p" type="password" autocomplete="current-password"></label>' +
        '<div class="form-err" role="alert">' + esc(loginMsg) + '</div>' +
        '<button class="btn primary wide" style="margin-top:18px">Пријави се</button>' +
      '</form>' +
      '<p class="note">Корисничко име и лозинку добијаш од администратора апликације.</p>' +
      '</section></div>';
  }
  function renderLoading() {
    app.innerHTML = '<div class="wrap"><p class="muted loading">Учитавам напредак…</p></div>';
  }
  function renderLoadErr() {
    app.innerHTML =
      '<div class="wrap login"><section class="card" style="margin-top:12vh"><h2>Напредак није учитан</h2>' +
      '<p class="muted" style="margin-top:6px">' + esc(loadErr) + '</p>' +
      '<div class="btn-row"><button class="btn primary" data-act="retry-load">Покушај поново</button>' +
      '<button class="btn" data-act="logout">Одјави се</button></div></section></div>';
  }

  /* ---------- nalozi (samo administrator) ---------- */
  var ADM = { list: null, err: '', made: null, uTouched: false, busy: false };
  // lozinka = reč + četiri cifre, latinicom: lako se diktira i kuca na svakoj tastaturi
  var WORDS = ['sunce', 'oblak', 'zvezda', 'planina', 'reka', 'lipa', 'breza', 'livada', 'ptica', 'cvet', 'dolina', 'jezero',
    'kamen', 'vetar', 'zora', 'trava', 'golub', 'maslina', 'dunja', 'tulipan', 'jabuka', 'kesten', 'leptir', 'jasen', 'more', 'izvor'];
  function rnd(n) { var a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
  function genPass() { var d = ''; for (var i = 0; i < 4; i++) d += rnd(10); return WORDS[rnd(WORDS.length)] + d; }
  function slugName(s) {
    var b = norm(s).replace(/[^a-z0-9]+/g, '.').replace(/^\.+|\.+$/g, '').slice(0, 36);
    if (b.length < 3) return b;
    var taken = new Set((ADM.list || []).map(function (a) { return a.username; }));
    var u = b, i = 2;
    while (taken.has(u)) u = b + (i++);
    return u;
  }
  function credText(u, p) {
    return 'Апликација: ' + location.origin + location.pathname + '\nКорисничко име: ' + u + '\nЛозинка: ' + p;
  }
  function admLoad() {
    ADM.busy = true;
    return rpc('bio_admin_list', { p_token: ses.token }).then(function (d) {
      ADM.list = d || []; ADM.err = '';
    }, function (err) {
      if (err.auth) { expired(); return; }
      ADM.list = ADM.list || []; ADM.err = err.message;
    }).then(function () {
      ADM.busy = false;
      if (ses && view === 'admin') render();
    });
  }
  function findAcc(u) { return (ADM.list || []).filter(function (a) { return a.username === u; })[0]; }
  function renderAdmin() {
    if (!ses || ses.user.role !== 'admin') { view = 'home'; return renderHome(); }
    if (ADM.list === null && !ADM.busy) admLoad();
    var students = (ADM.list || []).filter(function (a) { return a.role !== 'admin'; }).length;
    var rows = ADM.list === null ? '<p class="muted">Учитавам налоге…</p>' : ADM.list.map(function (a) {
      var self = a.username === ses.user.username;
      return '<div class="acc"><div class="row-main"><div class="row-title">' + esc(a.full_name || a.username) +
        (a.role === 'admin' ? '<span class="badge">админ</span>' : '') + '</div>' +
        '<div class="row-sub">' + esc(a.username) + '</div></div>' +
        '<button class="btn" data-act="acc-pass" data-u="' + esc(a.username) + '">Нова лозинка</button>' +
        (self ? '' : '<button class="btn danger" data-act="acc-del" data-u="' + esc(a.username) + '">Обриши</button>') + '</div>';
    }).join('');
    app.innerHTML =
      '<div class="wrap">' +
      '<header class="pbar"><button class="btn ghost" data-act="home">← Почетна</button><div class="pbar-title">Налози</div><div class="pbar-end"></div></header>' +
      '<section class="card"><h2>Нови налог</h2>' +
      '<form id="newacc" autocomplete="off" novalidate>' +
        '<label class="field"><span>Име и презиме ученика</span><input name="ime"></label>' +
        '<div class="two"><label class="field"><span>Корисничко име</span><input name="u" autocapitalize="none" autocorrect="off" spellcheck="false"></label>' +
        '<label class="field"><span>Лозинка</span><input name="p" autocapitalize="none" autocorrect="off" spellcheck="false"></label></div>' +
        '<p class="setup-note">Корисничко име и лозинка се попуњавају сами, а можеш и да их промениш. Лозинка је намерно видљива, да би могла да се прочита или пошаље ученику.</p>' +
        '<div class="form-err" role="alert"></div>' +
        '<button class="btn primary wide" style="margin-top:16px">Направи налог</button>' +
      '</form>' +
      (ADM.made ? '<div class="made" role="status"><b>' + esc(ADM.made.title) + '</b><pre>' + esc(ADM.made.text) + '</pre>' +
        '<div class="btn-row" style="margin-top:0"><button class="btn sm" data-act="acc-copy">Копирај</button><button class="btn sm ghost" data-act="acc-made-x">Затвори</button></div></div>' : '') +
      '</section>' +
      '<h3 class="sec-h">Налози' + (ADM.list ? ' · ' + students + ' ' + pl(students, 'ученик', 'ученика', 'ученика') : '') + '</h3>' +
      (ADM.err ? '<div class="warn">' + esc(ADM.err) + '</div>' : '') +
      '<div class="list">' + rows + '</div>' +
      '</div>';
  }
  function doCreate(f) {
    var ime = f.elements.ime.value.trim(), u = f.elements.u.value.trim().toLowerCase(), p = f.elements.p.value.trim();
    var errEl = f.querySelector('.form-err'), btn = f.querySelector('button');
    if (!ime || !u || !p) { errEl.textContent = 'Попуни име и презиме, корисничко име и лозинку.'; return; }
    errEl.textContent = ''; btn.disabled = true;
    rpc('bio_admin_create', { p_token: ses.token, p_full_name: ime, p_username: u, p_password: p }).then(function (d) {
      ADM.made = { title: 'Налог за ' + ime + ' је направљен. Пошаљи ово ученику:', text: credText(d.username, p) };
      ADM.uTouched = false;
      return admLoad();
    }).catch(function (err) {
      if (err.auth) { expired(); return; }
      btn.disabled = false; errEl.textContent = err.message;
    });
  }
  function copyText(t) {
    function done() { toast('Копирано — сад га налепи у поруку.'); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('Копирање није успело — означи текст и копирај ручно.'); }
      ta.remove();
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(t).then(done, fallback);
    else fallback();
  }

  /* ---------- akcije ---------- */
  var ACT = {
    home: function () { go('home'); },
    theme: function () {
      P.theme = { auto: 'light', light: 'dark', dark: 'auto' }[P.theme] || 'auto';
      applyTheme(); save();
      toast('Тема: ' + { auto: 'као на уређају', light: 'светла', dark: 'тамна' }[P.theme]);
    },
    tab: function (b) { P.tab = b.getAttribute('data-tab'); save(); render(); },
    open: function (b) {
      P.open = b.getAttribute('aria-expanded') === 'true' ? -1 : +b.getAttribute('data-id');
      save(); render();
      var el = app.querySelector('.area[data-id="' + b.getAttribute('data-id') + '"]');
      if (el) { el.focus({ preventScroll: true }); if (el.getBoundingClientRect().top < 0) el.scrollIntoView(); }
    },
    set: function (b) { startSet(b.getAttribute('data-id')); },
    resume: function () { go('practice'); },
    greske: function () { startList('greske', 'Понављање грешака', ALL.filter(function (n) { return status(n) === 'bad'; })); },
    nova: function () { startList('nova', 'Неурађена питања', ALL.filter(function (n) { return status(n) === 'new'; })); },
    oznacena: function () { startList('oznacena', 'Означена питања', ALL.filter(flagged)); },
    res: function (b) { startList('pretraga', 'Резултати претраге', HITS.slice(), +b.getAttribute('data-j')); },
    ans: function (b) { answer(+b.getAttribute('data-i')); },
    idk: function () { answer(-1); },
    next: function () { step(1); },
    prev: function () { step(-1); },
    flag: function () { var n = curN(); toggleFlag(n); render(); toast(flagged(n) ? 'Питање је означено ★' : 'Ознака је уклоњена'); },
    again: function () { P.sess.i = 0; P.sess.ans = {}; save(); render(); },
    'again-wrong': function () { startList('ponovi', 'Понављање нетачних', sessWrong(P.sess)); render(); },
    'test-setup': function () { go('test-setup'); },
    'test-start': startTest,
    fix: function (b) { startFixed(b.getAttribute('data-no')); },
    'all-tests': function () { P.tab = 'testovi'; save(); go('home'); },
    'test-resume': function () { go('test'); },
    tans: function (b) { var T = P.test; T.ans[T.list[T.i]] = +b.getAttribute('data-i'); save(); render(); },
    tnext: function () { P.test.i = Math.min(P.test.list.length - 1, P.test.i + 1); save(); render(); window.scrollTo(0, 0); },
    tprev: function () { P.test.i = Math.max(0, P.test.i - 1); save(); render(); window.scrollTo(0, 0); },
    tgo: function (b) { P.test.i = +b.getAttribute('data-i'); save(); render(); window.scrollTo(0, 0); },
    'test-finish': function () { finishTest(false); },
    'test-abandon': function () { if (confirm('Одустати од теста? Одговори из овог теста се неће рачунати.')) { P.test = null; save(); go('home'); } },
    'test-wrong': function () { startList('test-greske', 'Грешке из теста', testWrong()); },
    'export': exportData,
    'import': function () { document.getElementById('importFile').click(); },
    reset: function () {
      if (!confirm(ses ? 'Обрисати сав напредак на твом налогу? Ово се не може поништити.' : 'Обрисати сав напредак на овом уређају? Ово се не може поништити.')) return;
      var th = P.theme; P = blank(); P.theme = th; save(); render(); toast('Напредак је обрисан.');
    },
    logout: doLogout,
    'retry-load': function () { phase = 'loading'; render(); pull(); },
    admin: function () { ADM.list = null; ADM.made = null; ADM.err = ''; go('admin'); },
    'acc-pass': function (b) {
      var u = b.getAttribute('data-u'), a = findAcc(u), name = (a && a.full_name) || u;
      if (!confirm('Направити нову лозинку за ' + name + ' (' + u + ')? Стара лозинка одмах престаје да важи.')) return;
      var p = genPass();
      b.disabled = true;
      rpc('bio_admin_password', { p_token: ses.token, p_username: u, p_password: p }).then(function () {
        ADM.made = { title: 'Нова лозинка за ' + name + ':', text: credText(u, p) };
        render(); window.scrollTo(0, 0);
      }).catch(function (err) {
        if (err.auth) { expired(); return; }
        b.disabled = false; toast(err.message);
      });
    },
    'acc-del': function (b) {
      var u = b.getAttribute('data-u'), a = findAcc(u), name = (a && a.full_name) || u;
      if (!confirm('Обрисати налог ' + name + ' (' + u + ')? Обрисаће се и сав напредак тог ученика. Ово се не може поништити.')) return;
      b.disabled = true;
      rpc('bio_admin_delete', { p_token: ses.token, p_username: u }).then(function () {
        toast('Налог је обрисан.');
        return admLoad();
      }).catch(function (err) {
        if (err.auth) { expired(); return; }
        b.disabled = false; toast(err.message);
      });
    },
    'acc-copy': function () { if (ADM.made) copyText(ADM.made.text); },
    'acc-made-x': function () { ADM.made = null; render(); }
  };

  app.addEventListener('click', function (e) {
    var b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    var f = ACT[b.getAttribute('data-act')];
    if (f) f(b);
  });
  app.addEventListener('input', function (e) {
    var t = e.target, f = t.form;
    if (t.id === 'search') renderResults(t.value);
    if (f && f.id === 'newacc') {
      if (t.name === 'u') ADM.uTouched = !!t.value;
      if (t.name === 'ime') {
        if (!ADM.uTouched) f.elements.u.value = slugName(t.value);
        if (!f.elements.p.value && t.value.trim()) f.elements.p.value = genPass();
      }
    }
  });
  app.addEventListener('submit', function (e) {
    e.preventDefault();
    if (e.target.id === 'login') doLogin(e.target);
    else if (e.target.id === 'newacc') doCreate(e.target);
  });
  app.addEventListener('change', function (e) {
    if (e.target.id === 'importFile' && e.target.files && e.target.files[0]) { importData(e.target.files[0]); e.target.value = ''; }
  });

  // odgovor sa tastature: 1–5, а–д ili (latinična tastatura) a, b, v, g, d
  function keyIndex(k) {
    if (/^[1-5]$/.test(k)) return +k - 1;
    if (k.length !== 1) return -1;
    var i = LET.indexOf(k);
    return i >= 0 ? i : 'abvgd'.indexOf(k);
  }
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var tg = e.target;
    if (tg.closest && tg.closest('input,select,textarea')) return;
    var k = e.key.toLowerCase();
    if ((k === 'enter' || k === ' ') && (tg.tagName === 'BUTTON' || tg.tagName === 'SUMMARY')) return;
    var idx;
    if (view === 'practice' && P.sess && P.sess.i < P.sess.list.length) {
      idx = keyIndex(k);
      if (idx >= 0) { answer(idx); e.preventDefault(); }
      else if (k === 'enter' || k === 'arrowright') { step(1); e.preventDefault(); }
      else if (k === 'arrowleft') { if (P.sess.i > 0) step(-1); e.preventDefault(); }
      else if (k === 'f' || k === 'ф') ACT.flag();
    } else if (view === 'test' && P.test && !P.test.done) {
      idx = keyIndex(k);
      if (idx >= 0) { P.test.ans[P.test.list[P.test.i]] = idx; save(); render(); e.preventDefault(); }
      else if (k === 'enter' || k === 'arrowright') { if (P.test.i + 1 < P.test.list.length) ACT.tnext(); e.preventDefault(); }
      else if (k === 'arrowleft') { ACT.tprev(); e.preventDefault(); }
    }
  });

  /* ---------- navigacija ---------- */
  function render() {
    applyTheme();
    if (ONLINE && !ses) return renderLogin();
    if (phase === 'loading') return renderLoading();
    if (phase === 'loaderr') return renderLoadErr();
    if (view === 'practice') renderPractice();
    else if (view === 'test-setup') renderTestSetup();
    else if (view === 'test') renderTest();
    else if (view === 'test-result') renderTestResult();
    else if (view === 'admin') renderAdmin();
    else renderHome();
  }
  function go(v) {
    if (location.hash.slice(1) !== v) location.hash = v;
    else { view = v; render(); window.scrollTo(0, 0); }
  }
  window.addEventListener('hashchange', function () { view = location.hash.slice(1) || 'home'; render(); window.scrollTo(0, 0); });
  window.addEventListener('storage', function (e) { if (cacheKey && e.key === cacheKey) { P = load(); render(); } });

  view = location.hash.slice(1) || 'home';
  if (ONLINE) {
    ses = readSession();
    if (ses) startUser(); else render();
  } else {
    P = load();
    render();
  }
})();
