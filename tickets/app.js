/* Show Tickets — all data stays in this browser (localStorage). */
(function () {
  'use strict';

  var KEY = 'showTickets.v1';
  var VERSION = '20261205b';
  var DAY = 86400000;
  // a show saved without a time is a matinee: 3:00 PM on a Sunday, 2:00 PM any other day
  function defaultTime(date) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
    return m && new Date(+m[1], m[2] - 1, +m[3]).getDay() === 0 ? '15:00' : '14:00';
  }
  var WAIT_STATUS = { waiting: 'Waiting', offered: 'Offered', accepted: 'Accepted', declined: 'Declined' };
  var app = document.getElementById('app');

  /* ---------- storage ---------- */

  var storageOk = true;
  try {
    localStorage.setItem(KEY + '.probe', '1');
    localStorage.removeItem(KEY + '.probe');
  } catch (e) { storageOk = false; }

  function blank() {
    return { version: 1, shows: [], tickets: [], people: [], waitlist: [], venues: [], lastBackup: null, lastChange: null, snoozeUntil: null };
  }

  function normalize(d) {
    var s = blank();
    if (!d || typeof d !== 'object') return s;
    s.shows = Array.isArray(d.shows) ? d.shows.filter(Boolean).map(function (x) {
      return {
        id: str(x.id) || uid(), name: str(x.name), date: str(x.date), time: str(x.time) || defaultTime(str(x.date)), respondBy: str(x.respondBy), theatre: str(x.theatre), location: str(x.location),
        payDates: payDatesVal(x.payDates),
        prices: Array.isArray(x.prices) ? x.prices.filter(Boolean).map(function (p) {
          // price labels are gone (Carol 12/4): older shows' labels are dropped, amount + tickets available stay
          return { id: str(p.id) || uid(), amount: Math.max(0, num(p.amount)), label: '', count: countVal(p.count) };
        }) : null,
        created: num(x.created) || Date.now()
      };
    }) : [];
    s.tickets = Array.isArray(d.tickets) ? d.tickets.filter(Boolean).map(function (t) {
      return {
        id: str(t.id) || uid(), showId: str(t.showId), personId: str(t.personId),
        first: str(t.first), last: str(t.last), email: str(t.email),
        qty: Math.max(1, Math.round(num(t.qty) || 1)), price: Math.max(0, num(t.price)),
        priceId: str(t.priceId), outside: !!t.outside, elsewhere: !!t.elsewhere,
        responded: !!t.responded, confirmed: !!t.confirmed,
        paid: !!t.paid, printed: !!t.printed, given: !!(t.given || t.handed || t.handedOut), sell: !!t.sell,
        notes: str(t.notes), created: num(t.created) || Date.now()
      };
    }) : [];
    s.people = Array.isArray(d.people) ? d.people.filter(Boolean).map(function (p) {
      return { id: str(p.id) || uid(), first: str(p.first), last: str(p.last), email: str(p.email) };
    }) : [];
    s.waitlist = Array.isArray(d.waitlist) ? d.waitlist.filter(Boolean).map(function (w) {
      return {
        id: str(w.id) || uid(), showId: str(w.showId), personId: str(w.personId),
        first: str(w.first), last: str(w.last), email: str(w.email),
        qty: Math.max(1, Math.round(num(w.qty) || 1)), added: str(w.added) || todayStr(),
        status: WAIT_STATUS[w.status] ? w.status : 'waiting', offered: str(w.offered),
        offerTicket: str(w.offerTicket), priceId: str(w.priceId), wantPrice: w.wantPrice == null || w.wantPrice === '' ? null : Math.max(0, num(w.wantPrice)),
        notes: str(w.notes), created: num(w.created) || Date.now()
      };
    }) : [];
    // price levels: older data has none, so each show gets one level per distinct ticket price
    s.shows.forEach(function (x) {
      var mine = s.tickets.filter(function (t) { return t.showId === x.id; });
      if (!x.prices) {
        x.prices = [];
        mine.forEach(function (t) {
          if (t.price > 0 && !x.prices.some(function (p) { return p.amount === t.price; })) x.prices.push({ id: uid(), amount: t.price, label: '', count: null });
        });
        x.prices.sort(function (a, b) { return a.amount - b.amount; });
      }
      mine.forEach(function (t) {
        var lvl = x.prices.filter(function (p) { return p.id === t.priceId; })[0] ||
          x.prices.filter(function (p) { return p.amount === t.price; })[0];
        t.priceId = lvl ? lvl.id : '';
      });
      s.waitlist.forEach(function (w) {
        if (w.showId !== x.id) return;
        var lvl = x.prices.filter(function (p) { return p.id === w.priceId; })[0];
        if (!lvl && w.wantPrice != null) lvl = x.prices.filter(function (p) { return p.amount === w.wantPrice; })[0];
        w.priceId = lvl ? lvl.id : '';
        if (lvl) w.wantPrice = lvl.amount;
      });
    });
    // remembered theatre -> address pairs (older data has none: rebuilt from shows)
    var seen = {};
    s.venues = (Array.isArray(d.venues) ? d.venues : []).filter(function (v) { return v && str(v.name); }).map(function (v) {
      return { name: str(v.name), location: str(v.location), lat: num(v.lat) || null, lon: num(v.lon) || null, used: num(v.used) || 0 };
    }).filter(function (v) { var k = v.name.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; });
    s.shows.forEach(function (x) {
      var k = x.theatre.toLowerCase();
      if (k && !seen[k]) { seen[k] = 1; s.venues.push({ name: x.theatre, location: x.location, lat: null, lon: null, used: x.created }); }
    });
    s.lastBackup = num(d.lastBackup) || null;
    s.lastChange = num(d.lastChange) || null;
    s.snoozeUntil = num(d.snoozeUntil) || null;
    return s;
  }

  function load() {
    if (!storageOk) return blank();
    try { return normalize(JSON.parse(localStorage.getItem(KEY))); } catch (e) { return blank(); }
  }

  var db = load();
  // older data could hold shows with no time: they now read 2:00 PM, so store that once
  (function () {
    try {
      var raw = storageOk && JSON.parse(localStorage.getItem(KEY));
      if (raw && Array.isArray(raw.shows) && raw.shows.some(function (x) { return x && !str(x.time); })) persist();
    } catch (e) { /* nothing stored yet */ }
  })();

  function persist() {
    if (!storageOk) return;
    try { localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) { toast('Could not save on this device'); }
  }
  function changed() { db.lastChange = Date.now(); persist(); }

  /* ---------- helpers ---------- */

  function str(v) { return v == null ? '' : String(v).trim(); }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function h(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function money(n) {
    n = Math.round(num(n) * 100) / 100;
    var whole = n % 1 === 0;
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
  }
  // tickets available at a price level: blank = no limit (null), else a whole number 0+
  function countVal(v) {
    if (v == null || str(v) === '') return null;
    var n = Math.round(num(String(v).replace(/[^0-9.]/g, '')));
    return n >= 0 ? n : null;
  }
  function parsePrice(v) { return Math.max(0, num(String(v).replace(/[^0-9.]/g, ''))); }
  function priceInput(n) { return n ? String(Math.round(n * 100) / 100) : ''; }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function fmtDate(d, withYear) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return d || '';
    var p = d.split('-').map(Number), dt = new Date(p[0], p[1] - 1, p[2]);
    var out = DAYS[dt.getDay()] + ', ' + MONTHS[p[1] - 1] + ' ' + p[2];
    if (withYear !== false) out += ', ' + p[0];
    return out;
  }
  function fmtTime(t) {
    if (!/^\d{1,2}:\d{2}/.test(t)) return t || '';
    var p = t.split(':'), hr = +p[0], m = p[1];
    var ap = hr >= 12 ? 'PM' : 'AM';
    hr = hr % 12 || 12;
    return hr + ':' + m + ' ' + ap;
  }
  function when(s) {
    return [fmtDate(s.date), fmtTime(s.time)].filter(Boolean).join(' · ');
  }
  function where(s) { return [s.theatre, s.location].filter(Boolean).join(', '); }
  function whereHtml(s) {
    return (s.theatre ? '<div class="show-where">' + h(s.theatre) + '</div>' : '') +
      (s.location ? '<div class="show-addr' + (s.theatre ? '' : ' solo') + '">' + h(s.location) + '</div>' : '');
  }
  function respondByHtml(s) {
    if (!s.respondBy) return '';
    var past = s.respondBy < todayStr();
    return '<div class="show-respond' + (past ? ' past' : '') + '">Respond by ' + h(fmtDate(s.respondBy, s.respondBy.slice(0, 4) !== todayStr().slice(0, 4))) + '</div>';
  }
  // dates the payment collector is available: [{ date, start, end ("HH:MM" or ''), location }], sorted by date then time
  function payDatesVal(v) {
    function hm(t) { t = str(t); return /^\d{1,2}:\d{2}$/.test(t) ? (t.length === 4 ? '0' : '') + t : ''; }
    return (Array.isArray(v) ? v : []).filter(function (c) { return c && /^\d{4}-\d{2}-\d{2}$/.test(str(c.date)); }).map(function (c) {
      var start = hm(c.start), end = hm(c.end);
      if (!start && end) { start = end; end = ''; }
      return { date: str(c.date), start: start, end: end, location: str(c.location) };
    }).sort(function (a, b) {
      var ka = a.date + a.start, kb = b.date + b.start;
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  }
  // "6 PM", "6:30 PM"; a range shares its AM/PM when it can: "6–8 PM", "11 AM–1 PM"
  function payTimes(c) {
    function part(t) { var p = t.split(':'), hr = +p[0]; return { n: (hr % 12 || 12) + (p[1] === '00' ? '' : ':' + p[1]), ap: hr >= 12 ? 'PM' : 'AM' }; }
    if (!c.start) return '';
    var a = part(c.start);
    if (!c.end) return a.n + ' ' + a.ap;
    var b = part(c.end);
    return (a.ap === b.ap ? a.n : a.n + ' ' + a.ap) + '–' + b.n + ' ' + b.ap;
  }
  function upcomingPay(s) {
    var today = todayStr();
    return s.payDates.filter(function (c) { return c.date >= today; });
  }
  function payText(c) {
    return [fmtDate(c.date, c.date.slice(0, 4) !== todayStr().slice(0, 4)), payTimes(c), c.location].filter(Boolean).join(' · ');
  }
  // the same, as HTML: a time range never breaks across lines
  function payHtml(c) {
    var t = payTimes(c);
    return [h(fmtDate(c.date, c.date.slice(0, 4) !== todayStr().slice(0, 4))), t ? '<span class="nowrap">' + h(t) + '</span>' : '', h(c.location)].filter(Boolean).join(' · ');
  }
  function payLine(s) {
    var list = upcomingPay(s);
    return list.length ? 'Payment can be made on: ' + list.map(payText).join('; ') : '';
  }
  // the show card: just the next date to come
  function payNextHtml(s) {
    var c = upcomingPay(s)[0];
    return c ? '<div class="show-pay one-line" title="' + h('Payment collection: ' + payText(c)) + '">Pay: ' + payHtml(c) + '</div>' : '';
  }
  // the show page: every date, past ones dimmed
  function payDatesHtml(s) {
    if (!s.payDates.length) return '';
    var today = todayStr();
    return '<div class="pay-dates" id="payDates"><span class="pay-h">Payment collection</span><ul>' + s.payDates.map(function (c) {
      return '<li class="one-line' + (c.date < today ? ' past' : '') + '" title="' + h(payText(c)) + '">' + payHtml(c) + '</li>';
    }).join('') + '</ul></div>';
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fullName(x) { return [x.first, x.last].filter(Boolean).join(' ') || '(no name)'; }
  function sortKey(x) { return (x.last + ' ' + x.first).toLowerCase(); }
  function byName(a, b) { return sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0; }
  function findShow(id) { return db.shows.filter(function (s) { return s.id === id; })[0]; }
  function findTicket(id) { return db.tickets.filter(function (t) { return t.id === id; })[0]; }
  function findPerson(id) { return db.people.filter(function (p) { return p.id === id; })[0]; }
  function ticketsFor(showId) { return db.tickets.filter(function (t) { return t.showId === showId; }); }
  function findWait(id) { return db.waitlist.filter(function (w) { return w.id === id; })[0]; }
  function activeWait(showId) {
    return waitFor(showId).filter(function (w) { return w.status === 'waiting' || w.status === 'offered'; });
  }
  function forSale(showId) {
    return ticketsFor(showId).filter(function (t) { return t.sell; }).sort(function (a, b) { return a.created - b.created; });
  }
  function priceLevel(s, id) { return s && id ? s.prices.filter(function (p) { return p.id === id; })[0] : null; }
  function levelText(p) { return money(p.amount) + (p.label ? ' ' + p.label : ''); }
  /* ---- tickets available per price level ----
     Sold at a level = tickets bought through this list at that level (a "bought elsewhere" ticket never counts,
     even after it is passed on to someone on the waitlist). A ticket up for sale still counts until it changes hands. */
  function fromStock(t) { return !t.outside && !t.elsewhere; }
  function soldAt(s, lvlId, exceptId) {
    var n = 0;
    ticketsFor(s.id).forEach(function (t) { if (t.priceId === lvlId && fromStock(t) && t.id !== exceptId) n += t.qty; });
    return n;
  }
  function leftAt(s, p, exceptId) { return p.count == null ? Infinity : Math.max(0, p.count - soldAt(s, p.id, exceptId)); }
  function isSoldOut(s, p) { return p.count != null && leftAt(s, p) <= 0; }
  function leftText(s, p) {
    if (p.count == null) return '';
    return isSoldOut(s, p) ? 'Sold out' : leftAt(s, p) + ' of ' + p.count + ' left';
  }
  // the for-sale tickets a waitlist entry can take: any price, or the same price only
  function matchingSale(w) {
    return forSale(w.showId).filter(function (t) { return w.wantPrice == null || t.price === w.wantPrice; });
  }
  // For each for-sale ticket (oldest first): the waitlist entry offered it, or the next matching Waiting entry.
  function saleMatches(showId) {
    var out = {}, used = {};
    var sales = forSale(showId), waits = waitFor(showId);
    sales.forEach(function (t) {
      var off = waits.filter(function (w) { return w.status === 'offered' && w.offerTicket === t.id; })[0];
      if (off) { out[t.id] = off; used[off.id] = 1; }
    });
    sales.forEach(function (t) {
      if (out[t.id]) return;
      var w = waits.filter(function (x) {
        return x.status === 'waiting' && !used[x.id] && (x.wantPrice == null || x.wantPrice === t.price);
      })[0];
      if (w) { out[t.id] = w; used[w.id] = 1; }
    });
    return out;
  }
  function wantText(w) {
    if (w.wantPrice == null) return 'Any price';
    var lvl = priceLevel(findShow(w.showId), w.priceId);
    return lvl ? levelText(lvl) : money(w.wantPrice);
  }
  function waitFor(showId) {
    return db.waitlist.filter(function (w) { return w.showId === showId; }).sort(function (a, b) {
      return a.added < b.added ? -1 : a.added > b.added ? 1 : a.created - b.created;
    });
  }
  function ago(ts) {
    var d = Math.floor((Date.now() - ts) / DAY);
    if (d <= 0) return 'today';
    if (d === 1) return 'yesterday';
    return d + ' days ago';
  }

  function totals(list) {
    var t = { sold: 0, collected: 0, owed: 0, printed: 0, given: 0, sell: 0, entries: list.length };
    list.forEach(function (x) {
      if (x.outside) { t.sell += x.sell ? x.qty : 0; return; } // bought elsewhere, only here to be sold on
      var amt = x.qty * x.price;
      t.sold += x.qty;
      if (x.paid) t.collected += amt; else t.owed += amt;
      if (x.printed) t.printed += x.qty;
      if (x.given) t.given += x.qty;
      if (x.sell) t.sell += x.qty;
    });
    return t;
  }

  var toastTimer;
  function toast(msg) {
    var el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }

  function go(hash, replace) {
    if (replace) location.replace(hash); else location.hash = hash;
  }

  /* ---------- people matching ---------- */

  function matchPeople(q) {
    var words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return db.people.filter(function (p) {
      var hay = (p.first + ' ' + p.last + ' ' + p.email).toLowerCase().split(/[\s@.]+/);
      return words.every(function (w) {
        return hay.some(function (part) { return part.indexOf(w) === 0; });
      });
    }).sort(byName).slice(0, 6);
  }

  function samePerson(p, first, last) {
    return p.first.toLowerCase() === first.toLowerCase() && p.last.toLowerCase() === last.toLowerCase();
  }

  // Keep the People list in step with a saved ticket. Returns the person id.
  function upsertPerson(t) {
    if (!t.first && !t.last && !t.email) return '';
    var p = t.personId ? findPerson(t.personId) : null;
    if (p && !samePerson(p, t.first, t.last) && !(t.email && p.email.toLowerCase() === t.email.toLowerCase())) p = null;
    if (!p && t.email) p = db.people.filter(function (x) { return x.email.toLowerCase() === t.email.toLowerCase(); })[0];
    if (!p) p = db.people.filter(function (x) { return samePerson(x, t.first, t.last) && (!t.email || !x.email); })[0];
    if (!p) {
      p = { id: uid(), first: t.first, last: t.last, email: t.email };
      db.people.push(p);
    } else {
      p.first = t.first || p.first;
      p.last = t.last || p.last;
      if (t.email) p.email = t.email;
    }
    return p.id;
  }

  /* ---------- chrome (header + tabs) ---------- */

  function chrome(opts) {
    document.getElementById('title').textContent = opts.title || 'Show Tickets';
    var back = document.getElementById('back');
    back.hidden = !opts.back;
    if (opts.back) {
      document.getElementById('backLabel').textContent = opts.backLabel || 'Back';
      back.onclick = function () { go(opts.back, true); };
    }
    var tabs = document.querySelectorAll('#tabs a');
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].classList.toggle('on', tabs[i].getAttribute('data-tab') === opts.tab);
    }
    document.body.classList.toggle('printing-view', !!opts.print);
    document.title = opts.docTitle || 'Show Tickets';
  }

  /* ---------- screens ---------- */

  function backupBanner() {
    var hasData = db.tickets.length || db.shows.length;
    if (!hasData || !storageOk) return '';
    var unsaved = !db.lastBackup || (db.lastChange && db.lastChange > db.lastBackup);
    var stale = !db.lastBackup || Date.now() - db.lastBackup > 7 * DAY;
    if (!unsaved || !stale) return '';
    if (db.snoozeUntil && Date.now() < db.snoozeUntil) return '';
    return '<div class="notice" id="backupNotice">' +
      '<p><strong>Back up your tickets.</strong> They are saved only on this device.' +
      (db.lastBackup ? ' Last backup ' + ago(db.lastBackup) + '.' : '') + '</p>' +
      '<div class="notice-actions"><button class="btn small primary" data-act="backup">Back up</button>' +
      '<button class="btn small ghost" data-act="snooze">Later</button></div></div>';
  }

  function showCard(s) {
    var t = totals(ticketsFor(s.id));
    var bits = [t.sold + (t.sold === 1 ? ' ticket' : ' tickets')];
    if (t.owed > 0) bits.push('<span class="owed">' + money(t.owed) + ' owed</span>');
    else if (t.sold) bits.push(money(t.collected) + ' collected');
    return '<a class="show-card" href="#/show/' + h(s.id) + '">' +
      '<div class="stub"><span class="stub-m">' + h(s.date ? MONTHS[+s.date.slice(5, 7) - 1] : '') + '</span>' +
      '<span class="stub-d">' + h(s.date ? +s.date.slice(8, 10) : '') + '</span></div>' +
      '<div class="show-body"><div class="show-name">' + h(s.name || 'Untitled show') + '</div>' +
      '<div class="show-when">' + h(when(s) || 'No date yet') + '</div>' +
      whereHtml(s) + respondByHtml(s) + payNextHtml(s) +
      '<div class="show-meta">' + bits.join(' · ') + '</div></div></a>';
  }

  function screenShows() {
    chrome({ title: 'Show Tickets', tab: 'shows' });
    var today = todayStr();
    var sorted = db.shows.slice().sort(function (a, b) {
      var ka = (a.date || '9999') + (a.time || ''), kb = (b.date || '9999') + (b.time || '');
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    var upcoming = sorted.filter(function (s) { return !s.date || s.date >= today; });
    var past = sorted.filter(function (s) { return s.date && s.date < today; }).reverse();
    var html = backupBanner();
    html += '<div class="actions-top"><a class="btn primary wide" href="#/new-show">Add a show</a></div>';
    if (!db.shows.length) {
      html += '<div class="empty"><div class="empty-art" aria-hidden="true"></div><p>No shows yet.</p></div>';
    } else {
      if (upcoming.length) html += '<h2 class="section">Coming up</h2><div class="list">' + upcoming.map(showCard).join('') + '</div>';
      if (past.length) html += '<h2 class="section">Past</h2><div class="list past">' + past.map(showCard).join('') + '</div>';
    }
    app.innerHTML = html;
  }

  var view = { filter: 'all', search: '' };
  // the "List" choices on a show page: [key, label, status field, wanted value]
  var LISTS = [
    ['all', 'All buyers'],
    ['unresponded', 'Not yet responded', 'responded', false], ['responded', 'Responded', 'responded', true],
    ['unconfirmed', 'Not yet confirmed', 'confirmed', false], ['confirmed', 'Confirmed', 'confirmed', true],
    ['unpaid', 'Not yet paid', 'paid', false], ['paid', 'Paid', 'paid', true],
    ['unprinted', 'Not yet printed', 'printed', false], ['printed', 'Printed', 'printed', true],
    ['ungiven', 'Not yet given out', 'given', false], ['given', 'Given out', 'given', true],
    ['sell', 'Wants to sell'], ['waitlist', 'Waitlist']
  ];
  function listOf(key) { return LISTS.filter(function (l) { return l[0] === key; })[0] || LISTS[0]; }
  // does a ticket belong on a list? (bought-elsewhere entries have no statuses, so only show under All / Wants to sell)
  function inList(t, key) {
    var l = listOf(key);
    if (l[0] === 'all') return true;
    if (l[0] === 'sell') return t.sell;
    if (l[0] === 'waitlist') return false;
    return !t.outside && !!t[l[2]] === l[3];
  }
  function listCount(key, n) {
    if (key === 'waitlist') return n + (n === 1 ? ' person' : ' people') + ' on the waitlist';
    var out = n + (n === 1 ? ' buyer' : ' buyers');
    if (key === 'sell') return out + (n === 1 ? ' wants to sell' : ' want to sell');
    return key === 'all' ? out : out + ' ' + listOf(key)[1].toLowerCase();
  }
  // the people on the chosen list: tickets, or the active waitlist
  function listPeople(showId) {
    return view.filter === 'waitlist' ? activeWait(showId) : filteredTickets(showId);
  }
  var pendingWait = null; // a buyer moved to the waitlist because their price ran out
  var lastShowId = null;

  function screenShow(id) {
    var s = findShow(id);
    if (!s) return go('#/', true);
    if (lastShowId !== id) { view.filter = 'all'; view.search = ''; lastShowId = id; }
    chrome({ title: s.name || 'Show', back: '#/', backLabel: 'Shows', tab: 'shows' });
    var all = ticketsFor(id);
    var t = totals(all);
    var unpaidEmails = uniqueEmails(all.filter(function (x) { return !x.paid && !x.outside; }));

    var html = '<section class="show-head">' +
      '<div class="show-when big">' + h(when(s) || 'No date yet') + '</div>' +
      whereHtml(s) + respondByHtml(s) + payDatesHtml(s) +
      '<div class="tool-row">' +
      '<a class="btn small" href="#/show/' + h(id) + '/edit">Edit</a>' +
      '<a class="btn small" href="#/show/' + h(id) + '/duplicate">Duplicate</a>' +
      '<a class="btn small" href="#/show/' + h(id) + '/print">Print list</a>' +
      '</div></section>';

    html += '<section class="totals" aria-label="Totals">' +
      stat('Tickets sold', t.sold) +
      stat('Collected', money(t.collected), 'good') +
      stat('Owed', money(t.owed), t.owed > 0 ? 'warn' : '') +
      stat('Printed', t.printed + ' of ' + t.sold) +
      stat('Given out', t.given + ' of ' + t.sold) +
      stat('For sale', t.sell, t.sell ? 'sale' : '') +
      '</section>';
    html += priceBreakdown(s, all.filter(function (x) { return !x.outside; }));

    var waits = waitFor(id);
    var active = waits.filter(function (w) { return w.status === 'waiting' || w.status === 'offered'; });
    var matchable = active.filter(function (w) { return matchingSale(w).length; });
    if (t.sell && matchable.length) {
      html += '<button type="button" class="match" data-act="show-match">' +
        '<span><strong>' + t.sell + (t.sell === 1 ? ' ticket' : ' tickets') + ' for sale</strong> · ' +
        matchable.length + (matchable.length === 1 ? ' person' : ' people') + ' on waitlist</span><span class="match-go">See</span></button>';
    }

    html += '<div class="actions-top split"><div class="add-wrap">' +
      '<button type="button" class="btn primary" data-act="add-menu" aria-expanded="false" aria-controls="addMenu">+ Add</button>' +
      '<div class="add-menu" id="addMenu" role="menu" hidden>' +
      '<a role="menuitem" class="add-opt" data-add="buyer" href="#/show/' + h(id) + '/ticket/new"><strong>Buyer</strong><span>Buying a ticket</span></a>' +
      '<a role="menuitem" class="add-opt" data-add="wait" href="#/show/' + h(id) + '/wait/new"><strong>Waitlist</strong><span>Wants a ticket</span></a>' +
      '<a role="menuitem" class="add-opt" data-add="sell" href="#/show/' + h(id) + '/sell"><strong>Wants to sell</strong><span>Has a ticket to sell</span></a>' +
      '</div></div>' +
      '<button class="btn" data-act="copy-unpaid"' + (unpaidEmails.length ? '' : ' disabled') + '>Copy unpaid emails</button>' +
      '</div>';

    html += '<h2 class="section">Tickets</h2>';
    if (all.length) {
      html += '<div class="find">' +
        '<input type="search" id="search" placeholder="Search names, emails, notes" value="' + h(view.search) + '" autocomplete="off" aria-label="Search tickets">' +
        '<div class="list-pick"><label class="label" for="listFilter">List</label><select id="listFilter">' +
        LISTS.map(function (l) { return '<option value="' + l[0] + '"' + (view.filter === l[0] ? ' selected' : '') + '>' + h(l[1]) + '</option>'; }).join('') +
        '</select></div></div><div class="list-bar" id="listBar"></div><div id="ticketList"></div>';
    } else {
      html += '<div class="empty small"><p>No tickets yet.</p></div>';
    }

    html += waitlistSection(s, waits);
    app.innerHTML = html;
    if (all.length) renderTickets(id);
  }

  // four prices per line; each one reads just: price, "5 of 15 sold" (or "5 sold" with no limit) — no label, no money (Carol 12/4)
  function priceBreakdown(s, all) {
    var rows = s.prices.map(function (p) {
      var list = all.filter(function (t) { return t.priceId === p.id; });
      return { price: money(p.amount), label: p.label, list: list, lvl: p };
    });
    var other = all.filter(function (t) { return !priceLevel(s, t.priceId); });
    if (other.length) rows.push({ price: 'Other', label: '', list: other });
    if (!rows.length || (rows.length === 1 && !s.prices.length)) return '';
    return '<section class="by-price" id="byPrice" aria-label="By price"><h3>By price</h3><ul>' + rows.map(function (r) {
      var tt = totals(r.list), p = r.lvl, out = p && isSoldOut(s, p);
      var sold = p && p.count != null ? soldAt(s, p.id) + ' of ' + p.count + ' sold' : tt.sold + ' sold'; // same count as "sold out" uses
      return '<li class="pb-row' + (out ? ' sold-out' : '') + '"' + (p ? ' data-lvl="' + h(p.id) + '"' : '') + '>' +
        '<div class="pb-main"><b class="pb-p">' + h(r.price) + '</b> <span class="pb-n">' + h(sold) + '</span></div>' +
        (out ? '<button type="button" class="soldout-mail" data-act="soldout-mail" data-lvl="' + h(p.id) + '" aria-label="' + h('Email: ' + levelText(p) + ' sold out') + '">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M4 7l8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>' +
          '<span>Sold out</span></button>' : '') + '</li>';
    }).join('') + '</ul></section>';
  }

  function stat(label, value, cls) {
    return '<div class="stat ' + (cls || '') + '"><div class="stat-v">' + h(value) + '</div><div class="stat-l">' + h(label) + '</div></div>';
  }

  function uniqueEmails(list) {
    var seen = {}, out = [];
    list.forEach(function (t) {
      var e = t.email.trim();
      if (e && !seen[e.toLowerCase()]) { seen[e.toLowerCase()] = 1; out.push(e); }
    });
    return out;
  }

  function filteredTickets(showId) {
    var q = view.search.toLowerCase().split(/\s+/).filter(Boolean);
    return ticketsFor(showId).filter(function (t) {
      if (!inList(t, view.filter)) return false;
      if (!q.length) return true;
      var hay = (t.first + ' ' + t.last + ' ' + t.email + ' ' + t.notes).toLowerCase();
      return q.every(function (w) { return hay.indexOf(w) !== -1; });
    }).sort(byName);
  }

  function renderTickets(showId) {
    var box = document.getElementById('ticketList');
    if (!box) return;
    var list = filteredTickets(showId), people = listPeople(showId);
    var bar = document.getElementById('listBar');
    if (bar) {
      bar.innerHTML = '<span class="list-count" id="listCount">' + h(listCount(view.filter, people.length)) + '</span>' +
        (view.filter !== 'all' ? '<button type="button" class="btn small" data-act="list-mail"' + (uniqueEmails(people).length ? '' : ' disabled') + '>Email these</button>' : '');
    }
    if (view.filter === 'waitlist') { box.innerHTML = ''; return; }
    if (!list.length) { box.innerHTML = '<p class="none">No matching tickets.</p>'; return; }
    var sm = saleMatches(showId);
    box.innerHTML = '<ul class="tickets">' + list.map(function (t) { return ticketRow(t, sm); }).join('') + '</ul>';
  }

  function ticketRow(t, sm) {
    var lvl = priceLevel(findShow(t.showId), t.priceId);
    var amount = (lvl && lvl.label ? h(lvl.label) + ' · ' : '') + (t.qty > 1 ? t.qty + ' × ' + money(t.price) + ' = <strong>' + money(t.qty * t.price) + '</strong>'
      : '1 ticket · <strong>' + money(t.price) + '</strong>');
    var band = '';
    if (t.sell) {
      var w = sm && sm[t.id], next;
      if (w && w.status === 'offered') {
        next = '<div class="sell-next" data-wait="' + h(w.id) + '"><span>Offered to <strong>' + h(fullName(w)) + '</strong> ' + h(fmtDate(w.offered, false)) + '</span>' +
          '<span class="sell-next-acts"><button type="button" class="btn small primary" data-act="accept">Accepted</button>' +
          '<button type="button" class="btn small" data-act="decline">Declined</button></span></div>';
      } else if (w) {
        var who = h(fullName(w)) + ' (' + h(wantText(w)) + ')';
        next = '<div class="sell-next" data-wait="' + h(w.id) + '"><span>Next on waitlist: ' +
          (w.email ? '<a class="next-name" data-act="email-offer" href="' + h(offerMailto(findShow(t.showId), w, t)) + '">' + who + '</a>'
            : '<button type="button" class="next-name" data-act="mark-offered">' + who + '</button>') + '</span></div>';
      } else {
        next = '<div class="sell-next none-next">Nobody on the waitlist at this price</div>';
      }
      band = '<div class="sell-band"><span class="sell-tag">Wants to sell</span><span class="sell-acts">' +
        '<button type="button" class="sell-btn quiet" data-toggle="sell">Not selling</button></span>' + next + '</div>';
    }
    return '<li class="ticket' + (t.sell ? ' selling' : '') + '" data-id="' + h(t.id) + '">' + band +
      '<a class="ticket-main" href="#/show/' + h(t.showId) + '/ticket/' + h(t.id) + '">' +
      '<div class="ticket-name">' + h(fullName(t)) + '</div>' +
      '<div class="ticket-amt">' + amount + '</div>' +
      (t.email ? '<div class="ticket-email">' + h(t.email) + '</div>' : '') +
      (t.notes ? '<div class="ticket-notes">' + h(t.notes) + '</div>' : '') +
      '</a>' + (t.outside ? '<div class="outside-note">Bought elsewhere</div>' : '<div class="toggles">' +
      toggle(t, 'responded', 'Responded', 'Not yet responded') + toggle(t, 'confirmed', 'Confirmed', 'Not yet confirmed') +
      toggle(t, 'paid', 'Paid', 'Not yet paid') + toggle(t, 'printed', 'Printed', 'Not printed') + toggle(t, 'given', 'Given out', 'Not yet given out') + '</div>') +
      '</li>';
  }

  function toggle(t, field, onLabel, offLabel) {
    var on = t[field];
    return '<button type="button" class="tog' + (on ? ' on' : '') + (field === 'paid' && !on ? ' due' : '') + '" data-toggle="' + field + '" aria-pressed="' + on + '">' +
      '<span class="tick" aria-hidden="true"></span>' + (on ? onLabel : offLabel) + '</button>';
  }

  function screenShowForm(id, mode) {
    var s = id ? findShow(id) : null;
    if (id && !s) return go('#/', true);
    var dup = mode === 'duplicate';
    var data = s ? { name: s.name, date: dup ? '' : s.date, time: s.time, respondBy: dup ? '' : s.respondBy, payDates: dup ? [] : s.payDates, theatre: s.theatre, location: s.location, prices: s.prices }
      : { name: '', date: '', time: defaultTime(''), respondBy: '', payDates: [], theatre: '', location: '', prices: [] };
    var levels = data.prices.length ? data.prices : [{ id: '', amount: 0, label: '', count: null }];
    var title = dup ? 'Duplicate show' : s ? 'Edit show' : 'New show';
    chrome({ title: title, back: s ? '#/show/' + id : '#/', backLabel: s ? 'Show' : 'Shows', tab: 'shows' });
    app.innerHTML = '<form class="form" id="showForm" novalidate autocomplete="off">' +
      (dup ? '<p class="hint">Same show on another date. Tickets are not copied.</p>' : '') +
      acField('Name of show', 'f-name', '<input id="f-name" name="name" required autocomplete="off" autocapitalize="words" value="' + h(data.name) + '">', 'nameSug') +
      '<div class="two">' +
      field('Date', '<input type="date" name="date" value="' + h(data.date) + '">') +
      field('Time', '<input type="time" name="time" value="' + h(data.time) + '">') +
      '</div>' +
      field('Respond by', '<input type="date" name="respondBy" value="' + h(data.respondBy) + '">') +
      acField('Theatre', 'f-theatre', '<input id="f-theatre" name="theatre" autocomplete="off" autocapitalize="words" value="' + h(data.theatre) + '">', 'theatreSug') +
      field('Address', '<input name="location" autocomplete="off" value="' + h(data.location) + '">') +
      '<div class="field"><span class="label">Payment collection dates</span><div class="pay-edit" id="payEdit">' + PAY_HEAD +
      (data.payDates.length ? data.payDates : [{ date: '', start: '', end: '', location: '' }]).map(payRow).join('') + '</div>' +
      '<button type="button" class="btn small add-level" data-act="add-pay">Add a date</button></div>' +
      '<div class="field"><span class="label">Prices</span><div class="levels-edit" id="levelsEdit">' +
      levels.map(function (p) { return levelRow(dup ? '' : p.id, p.amount, p.label, p.count); }).join('') + '</div>' +
      '<button type="button" class="btn small add-level" data-act="add-level">Add a price</button></div>' +
      '<div class="form-actions"><button class="btn primary" type="submit">' + (dup ? 'Create show' : 'Save') + '</button>' +
      '<button class="btn ghost" type="button" data-act="cancel">Cancel</button></div>' +
      (s && !dup ? '<div class="danger-zone"><button class="btn danger" type="button" data-act="delete-show">Delete this show</button></div>' : '') +
      '</form>';
    var f = document.getElementById('showForm');
    var place = showLookup(f);
    var box = document.getElementById('levelsEdit');
    var payBox = document.getElementById('payEdit');
    // the time follows the day (3 PM Sunday, 2 PM otherwise) until it is set by hand
    var autoTime = f.time.value === defaultTime(s ? s.date : '');
    f.time.addEventListener('input', function () { autoTime = false; });
    f.date.addEventListener('change', function () { if (autoTime) f.time.value = defaultTime(f.date.value); });
    f.date.addEventListener('input', function () { if (autoTime) f.time.value = defaultTime(f.date.value); });
    f.addEventListener('click', function (e) {
      var pb = e.target.closest('[data-act=add-pay],[data-act=del-pay]');
      if (pb) {
        if (pb.getAttribute('data-act') === 'add-pay') {
          payBox.insertAdjacentHTML('beforeend', payRow({ date: '', start: '', end: '', location: '' }));
          payBox.lastElementChild.querySelector('input').focus();
        } else {
          var prow = pb.closest('.pay-row');
          if (payBox.querySelectorAll('.pay-row').length > 1) prow.remove();
          else Array.prototype.forEach.call(prow.querySelectorAll('input'), function (i) { i.value = ''; });
        }
        return;
      }
      var b = e.target.closest('[data-act=add-level],[data-act=del-level]');
      if (!b) return;
      if (b.getAttribute('data-act') === 'add-level') {
        box.insertAdjacentHTML('beforeend', levelRow('', 0, '', null));
        box.lastElementChild.querySelector('input').focus();
      } else {
        var row = b.closest('.lvl-row');
        if (box.children.length > 1) row.remove();
        else Array.prototype.forEach.call(row.querySelectorAll('input'), function (i) { i.value = ''; });
      }
    });
    if (!s || dup) setTimeout(function () {
      var ae = document.activeElement;
      if (!ae || ae === document.body || !f.contains(ae)) (dup ? f.date : f.name).focus();
    }, 50);
    f.onsubmit = function (e) {
      e.preventDefault();
      var name = str(f.name.value);
      if (!name) { f.name.focus(); f.name.classList.add('bad'); toast('Please enter the name of the show'); return; }
      var rec = (s && !dup) ? s : { id: uid(), created: Date.now() };
      rec.name = name; rec.date = str(f.date.value); rec.time = str(f.time.value) || defaultTime(rec.date);
      rec.respondBy = str(f.respondBy.value);
      rec.payDates = readPayDates(payBox);
      rec.theatre = str(f.theatre.value); rec.location = str(f.location.value);
      rec.prices = readLevels(box);
      if (!(s && !dup)) db.shows.push(rec);
      else syncLevels(rec);
      if (rec.theatre) rememberVenue(rec.theatre, rec.location, place.coords());
      changed();
      toast(dup ? 'Show duplicated' : 'Saved');
      go('#/show/' + rec.id, true);
    };
    f.querySelector('[data-act=cancel]').onclick = function () { go(s ? '#/show/' + id : '#/', true); };
    var del = f.querySelector('[data-act=delete-show]');
    if (del) del.onclick = function () {
      var n = ticketsFor(id).length;
      if (!confirm('Delete "' + s.name + '"' + (n ? ' and its ' + n + ' ticket ' + (n === 1 ? 'entry' : 'entries') : '') + '? This cannot be undone.')) return;
      db.shows = db.shows.filter(function (x) { return x.id !== id; });
      db.tickets = db.tickets.filter(function (x) { return x.showId !== id; });
      db.waitlist = db.waitlist.filter(function (x) { return x.showId !== id; });
      changed();
      toast('Show deleted');
      go('#/', true);
    };
  }

  function levelRow(id, amount, label, count) {
    return '<div class="lvl-row" data-lid="' + h(id) + '">' +
      '<div class="money-in"><span>$</span><input name="lvlAmount" inputmode="decimal" placeholder="0" aria-label="Price" value="' + h(priceInput(amount)) + '"></div>' +
      '<button type="button" class="lvl-x" data-act="del-level" aria-label="Remove this price">×</button>' +
      '<label class="lvl-count"><span>Tickets available</span><input name="lvlCount" type="number" inputmode="numeric" min="0" step="1" placeholder="No limit" value="' + h(count == null ? '' : count) + '"></label></div>';
  }
  // one row per date, all on one line: date, From, To, Location, ×  (column names once, above the rows)
  var PAY_HEAD = '<div class="pay-head" aria-hidden="true"><span>Date</span><span class="pay-from">From</span><span class="pay-to">To</span><span>Location</span><span></span></div>';
  function payRow(c) {
    return '<div class="pay-row">' +
      '<input type="date" name="payDate" aria-label="Date" value="' + h(c.date) + '">' +
      '<input type="time" name="payStart" aria-label="From" value="' + h(c.start) + '">' +
      '<input type="time" name="payEnd" aria-label="To" value="' + h(c.end) + '">' +
      '<input class="pay-loc" name="payLocation" placeholder="Location" aria-label="Location" autocapitalize="words" value="' + h(c.location) + '">' +
      '<button type="button" class="lvl-x" data-act="del-pay" aria-label="Remove this date">×</button></div>';
  }
  function readPayDates(box) {
    return payDatesVal(Array.prototype.map.call(box.querySelectorAll('.pay-row'), function (r) {
      return { date: r.querySelector('[name=payDate]').value, start: r.querySelector('[name=payStart]').value,
        end: r.querySelector('[name=payEnd]').value, location: r.querySelector('[name=payLocation]').value };
    }));
  }
  function readLevels(box) {
    var out = [];
    Array.prototype.forEach.call(box.querySelectorAll('.lvl-row'), function (r) {
      var amount = parsePrice(r.querySelector('[name=lvlAmount]').value);
      if (!amount) return;
      out.push({ id: r.getAttribute('data-lid') || uid(), amount: amount, label: '', count: countVal(r.querySelector('[name=lvlCount]').value) });
    });
    return out;
  }
  // after editing a show's prices: tickets and waitlist entries follow their level's new amount
  function syncLevels(s) {
    ticketsFor(s.id).forEach(function (t) {
      var lvl = priceLevel(s, t.priceId);
      if (lvl) t.price = lvl.amount; else t.priceId = '';
    });
    db.waitlist.forEach(function (w) {
      if (w.showId !== s.id || !w.priceId) return;
      var lvl = priceLevel(s, w.priceId);
      if (lvl) w.wantPrice = lvl.amount; else w.priceId = '';
    });
  }

  // A field whose input has a suggestion list under it (the list is outside the <label>).
  function acField(label, inputId, control, sugId) {
    return '<div class="field"><label class="label" for="' + inputId + '">' + label + '</label>' +
      '<div class="ac">' + control + '<div class="suggest" id="' + sugId + '" role="listbox" hidden></div></div></div>';
  }

  function field(label, control, extra) {
    return '<label class="field' + (extra ? ' ' + extra : '') + '"><span class="label">' + label + '</span>' + control + '</label>';
  }

  // mode 'outside': someone who bought elsewhere and wants to sell (a for-sale ticket, no payment tracking)
  function screenTicketForm(showId, ticketId, mode) {
    var s = findShow(showId);
    if (!s) return go('#/', true);
    var t = ticketId ? findTicket(ticketId) : null;
    if (ticketId && !t) return go('#/show/' + showId, true);
    var outside = t ? t.outside : mode === 'outside';
    var recent = ticketsFor(showId).filter(function (x) { return !x.outside && priceLevel(s, x.priceId); }).sort(function (a, b) { return b.created - a.created; })[0];
    var d = t || { first: '', last: '', email: '', qty: 1, price: lastPrice(showId), priceId: recent ? recent.priceId : (s.prices[0] ? s.prices[0].id : ''),
      responded: false, confirmed: false, paid: false, printed: false, given: false, sell: outside, notes: '', personId: '' };
    var sel = priceLevel(s, d.priceId) ? d.priceId : 'other';
    // a new buyer starts on a price that still has tickets
    if (!t && !outside && priceLevel(s, sel) && isSoldOut(s, priceLevel(s, sel))) {
      var open = s.prices.filter(function (p) { return !isSoldOut(s, p); })[0];
      if (open) sel = open.id;
    }
    chrome({ title: outside ? 'Ticket to sell' : t ? 'Edit ticket' : 'New buyer', back: '#/show/' + showId, backLabel: 'Show', tab: 'shows' });
    app.innerHTML = '<form class="form" id="ticketForm" novalidate autocomplete="off">' +
      '<p class="form-for">' + h(s.name) + (s.date ? ' · ' + h(fmtDate(s.date)) : '') + '</p>' +
      (outside ? '<p class="hint">Bought elsewhere, wants to sell.</p>' : '') +
      nameFields(d) +
      qtyField('Number of tickets', d.qty) +
      priceChooser(s, sel, d.price, !outside) +
      '<div class="avail-msg" id="availMsg" role="alert" hidden></div>' +
      '<div class="total-line">Total <strong id="totalOut"></strong></div>' +
      (outside ? '' :
        segField('Responded', 'responded', d.responded, 'Not yet responded', 'Responded') +
        segField('Confirmed', 'confirmed', d.confirmed, 'Not yet confirmed', 'Confirmed') +
        segField('Paid', 'paid', d.paid, 'Not yet paid', 'Paid') +
        segField('Given out', 'given', d.given, 'Not yet given out', 'Given out') +
        '<label class="check"><input type="checkbox" name="printed"' + (d.printed ? ' checked' : '') + '><span>Ticket printed</span></label>') +
      '<label class="check sell"><input type="checkbox" name="sell"' + (d.sell ? ' checked' : '') + '><span>Can’t make it, wants to sell</span></label>' +
      field('Notes', '<textarea name="notes" rows="2" placeholder="Optional">' + h(d.notes) + '</textarea>') +
      '<div class="form-actions"><button class="btn primary" type="submit">Save</button>' +
      (t || outside ? '' : '<button class="btn" type="button" data-act="save-another">Save and add another</button>') +
      '<button class="btn ghost" type="button" data-act="cancel">Cancel</button></div>' +
      (t ? '<div class="danger-zone"><button class="btn danger" type="button" data-act="delete-ticket">Delete this ticket</button></div>' : '') +
      '</form>';

    var f = document.getElementById('ticketForm');
    var who = nameLookup(f, d.personId, function () { if (!t) f.qty.focus(); });
    var price = wirePriceChooser(f, s, function () { updateTotal(); });
    var msg = document.getElementById('availMsg');

    // Not enough tickets left at the chosen price for this many? (null = fine)
    function shortage() {
      if (outside || (t && t.elsewhere)) return null;
      var lvl = priceLevel(s, price.id());
      if (!lvl || lvl.count == null) return null;
      var q = Math.max(1, Math.round(num(f.qty.value) || 1));
      var left = leftAt(s, lvl, t ? t.id : null);
      if (q <= left) return null;
      // keeping (or lowering) what this ticket already had on a price that is now full is fine
      if (t && fromStock(t) && t.priceId === lvl.id && q <= t.qty) return null;
      return { lvl: lvl, left: left, qty: q };
    }
    function updateAvail() {
      var x = shortage();
      f.classList.toggle('short', !!x);
      if (!x) { msg.hidden = true; msg.innerHTML = ''; return; }
      msg.innerHTML = '<p>' + (x.left ? 'Only ' + x.left + ' left at ' + h(levelText(x.lvl)) + '.' : h(levelText(x.lvl)) + ' is sold out.') + '</p>' +
        '<button type="button" class="btn small" data-act="wait-instead">Add to waitlist instead</button>';
      msg.hidden = false;
    }
    msg.addEventListener('click', function (e) {
      if (!e.target.closest('[data-act=wait-instead]')) return;
      var x = shortage();
      pendingWait = { showId: showId, first: str(f.first.value), last: str(f.last.value), email: str(f.email.value),
        qty: Math.max(1, Math.round(num(f.qty.value) || 1)), priceId: x ? x.lvl.id : price.id(), personId: who.get(), notes: str(f.notes.value) };
      go('#/show/' + showId + '/wait/new', true);
    });

    function updateTotal() {
      var q = Math.max(1, Math.round(num(f.qty.value) || 1));
      document.getElementById('totalOut').textContent = money(q * price.amount());
      updateAvail();
    }
    wireStepper(f, updateTotal);
    updateTotal();
    if (!t) setTimeout(function () { f.first.focus(); }, 50);

    function save(another) {
      var first = str(f.first.value), last = str(f.last.value);
      if (!first && !last) { f.first.focus(); f.first.classList.add('bad'); toast('Please enter a name'); return; }
      var short = shortage();
      if (short) {
        updateAvail();
        msg.scrollIntoView({ block: 'center' });
        toast(short.left ? 'Only ' + short.left + ' left at ' + levelText(short.lvl) : levelText(short.lvl) + ' is sold out');
        return;
      }
      var rec = t || { id: uid(), showId: showId, created: Date.now(), outside: outside };
      rec.first = first; rec.last = last; rec.email = str(f.email.value);
      rec.qty = Math.max(1, Math.round(num(f.qty.value) || 1));
      rec.price = price.amount();
      rec.priceId = price.id();
      if (!outside) {
        rec.responded = f.querySelector('input[name=responded]:checked').value === '1';
        rec.confirmed = f.querySelector('input[name=confirmed]:checked').value === '1';
        rec.paid = f.querySelector('input[name=paid]:checked').value === '1';
        rec.given = f.querySelector('input[name=given]:checked').value === '1';
        rec.printed = f.printed.checked;
      } else {
        rec.responded = false; rec.confirmed = false; rec.paid = false; rec.given = false; rec.printed = false;
      }
      rec.notes = str(f.notes.value);
      rec.sell = f.sell.checked;
      rec.personId = who.get();
      rec.personId = upsertPerson(rec);
      if (!t) db.tickets.push(rec);
      changed();
      if (another) {
        toast('Saved ' + fullName(rec));
        screenTicketForm(showId, null);
        window.scrollTo(0, 0);
      } else {
        toast('Saved');
        go('#/show/' + showId, true);
      }
    }
    f.onsubmit = function (e) { e.preventDefault(); save(false); };
    var again = f.querySelector('[data-act=save-another]');
    if (again) again.onclick = function () { save(true); };
    f.querySelector('[data-act=cancel]').onclick = function () { go('#/show/' + showId, true); };
    var del = f.querySelector('[data-act=delete-ticket]');
    if (del) del.onclick = function () {
      if (!confirm('Delete the ticket for ' + fullName(t) + '?')) return;
      db.tickets = db.tickets.filter(function (x) { return x.id !== t.id; });
      changed();
      toast('Ticket deleted');
      go('#/show/' + showId, true);
    };
  }

  function segField(label, name, on, offText, onText) {
    return '<div class="field"><span class="label">' + label + '</span><div class="seg" data-for="' + name + '" role="radiogroup" aria-label="' + label + '">' +
      '<label><input type="radio" name="' + name + '" value="0"' + (on ? '' : ' checked') + '><span>' + offText + '</span></label>' +
      '<label><input type="radio" name="' + name + '" value="1"' + (on ? ' checked' : '') + '><span>' + onText + '</span></label></div></div>';
  }

  // One of the show's price levels, or "Other" with a typed amount.
  function priceChooser(s, sel, amount, withLeft) {
    var other = '<div class="money-in" id="otherPrice"' + (sel === 'other' ? '' : ' hidden') + '><span>$</span>' +
      '<input name="price" inputmode="decimal" placeholder="0" aria-label="Price per ticket" value="' + h(priceInput(sel === 'other' ? amount : 0)) + '"></div>';
    if (!s.prices.length) return field('Price per ticket', '<input type="hidden" name="level" value="other">' + other);
    return '<div class="field"><span class="label">Price per ticket</span><div class="levels" role="radiogroup" aria-label="Price per ticket">' +
      s.prices.map(function (p) {
        var left = withLeft ? leftText(s, p) : '', out = withLeft && isSoldOut(s, p);
        return '<label class="lvl' + (out ? ' sold-out' : '') + '"><input type="radio" name="level" value="' + h(p.id) + '"' + (sel === p.id ? ' checked' : '') + '>' +
          '<span><b>' + h(money(p.amount)) + '</b>' + (p.label ? '<i>' + h(p.label) + '</i>' : '') +
          (left ? '<em class="lvl-left">' + h(left) + '</em>' : '') + '</span></label>';
      }).join('') +
      '<label class="lvl"><input type="radio" name="level" value="other"' + (sel === 'other' ? ' checked' : '') + '><span><b>Other</b></span></label>' +
      '</div>' + other + '</div>';
  }
  function wirePriceChooser(f, s, onChange) {
    var wrap = document.getElementById('otherPrice');
    function sel() {
      var r = f.querySelector('input[name=level]:checked') || f.querySelector('input[name=level]');
      return r ? r.value : 'other';
    }
    Array.prototype.forEach.call(f.querySelectorAll('input[name=level]'), function (r) {
      r.addEventListener('change', function () {
        wrap.hidden = sel() !== 'other';
        if (!wrap.hidden) f.price.focus();
        onChange();
      });
    });
    f.price.addEventListener('input', onChange);
    return {
      id: function () { return sel() === 'other' ? '' : sel(); },
      amount: function () { var p = priceLevel(s, sel()); return p ? p.amount : parsePrice(f.price.value); }
    };
  }

  // "Wants to sell": pick a ticket on this show to put up for sale, or add someone who bought elsewhere.
  function screenSell(showId) {
    var s = findShow(showId);
    if (!s) return go('#/', true);
    chrome({ title: 'Wants to sell', back: '#/show/' + showId, backLabel: 'Show', tab: 'shows' });
    var list = ticketsFor(showId).filter(function (t) { return !t.sell; }).sort(byName);
    app.innerHTML = '<p class="form-for">' + h(s.name) + (s.date ? ' · ' + h(fmtDate(s.date)) : '') + '</p>' +
      '<h2 class="section">Whose ticket?</h2>' +
      (list.length ? '<ul class="people sell-pick" id="sellPick">' + list.map(function (t) {
        var lvl = priceLevel(s, t.priceId);
        return '<li><button type="button" data-sell="' + h(t.id) + '"><span class="p-name">' + h(fullName(t)) + '</span>' +
          '<span class="p-email">' + t.qty + (t.qty === 1 ? ' ticket' : ' tickets') + ' · ' + h(lvl ? levelText(lvl) : money(t.price)) + '</span></button></li>';
      }).join('') + '</ul>' : '<p class="none left">No tickets on this show yet.</p>') +
      '<div class="actions-top"><a class="btn wide" href="#/show/' + h(showId) + '/sell/new">Bought elsewhere</a></div>';
    var pickList = document.getElementById('sellPick');
    if (pickList) pickList.addEventListener('click', function (e) {
      var b = e.target.closest('[data-sell]');
      var t = b && findTicket(b.getAttribute('data-sell'));
      if (!t) return;
      t.sell = true;
      changed();
      toast(fullName(t) + ' wants to sell');
      go('#/show/' + showId, true);
    });
  }

  /* ---------- show + theatre lookup ----------
     Keyless, CORS-enabled services called straight from the browser:
       Wikipedia API (origin=*)  - show titles; theatres whose infobox lists a show as the current production (found by
                                   the show's title or by a star's name); else the most recent theatre named in the show's article
       Photon (photon.komoot.io)  - OpenStreetMap theatre search as you type, with street addresses
       Nominatim (OpenStreetMap)  - one-off address lookup when a typed theatre has none (never per keystroke)
     Every lookup is optional: offline or failing, the form works exactly the same by hand. */

  function noop() {}

  function rememberVenue(name, location, coords) {
    var k = name.toLowerCase();
    var v = db.venues.filter(function (x) { return x.name.toLowerCase() === k; })[0];
    if (!v) { v = { name: name, location: '', lat: null, lon: null, used: 0 }; db.venues.push(v); }
    if (location) v.location = location;
    if (coords && coords.name.toLowerCase() === k && coords.lat != null) { v.lat = coords.lat; v.lon = coords.lon; }
    v.used = Date.now();
  }
  function findVenue(name) {
    var k = str(name).toLowerCase();
    return k ? db.venues.filter(function (v) { return v.name.toLowerCase() === k; })[0] : null;
  }
  function plainWords(t) { return t.toLowerCase().replace(/['’]/g, '').split(/[^0-9a-zÀ-ɏ]+/).filter(Boolean); }
  function wordsMatch(text, q) { // every typed word starts some word of the text
    var hay = plainWords(text), words = plainWords(q);
    return words.length > 0 && words.every(function (w) { return hay.some(function (p) { return p.indexOf(w) === 0; }); });
  }
  function matchVenues(q) {
    return db.venues.filter(function (v) { return wordsMatch(v.name, q); })
      .sort(function (a, b) { return b.used - a.used; }).slice(0, 5);
  }
  function matchShowNames(q) {
    var seen = {};
    return db.shows.slice().sort(function (a, b) { return b.created - a.created; }).filter(function (s) {
      var k = s.name.toLowerCase();
      if (!k || seen[k] || !wordsMatch(s.name, q)) return false;
      seen[k] = 1;
      return true;
    }).slice(0, 4);
  }
  function homeCoords() { // the most recently used theatre that has a map position
    var v = db.venues.filter(function (x) { return x.lat != null; }).sort(function (a, b) { return b.used - a.used; })[0];
    return v ? { lat: v.lat, lon: v.lon } : null;
  }
  function km(a, b) {
    var r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    var x = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
  }
  // Nearest first: to her last theatre, or (no history yet) to her time zone's longitude.
  function rankByNear(list) {
    var home = homeCoords(), tzLon = -new Date().getTimezoneOffset() / 4;
    function d(v) {
      if (v.lat == null) return 1e9;
      if (home) return km(home, v);
      var dl = Math.abs(v.lon - tzLon);
      return Math.min(dl, 360 - dl) * 100;
    }
    return list.map(function (v, i) { return { v: v, i: i, d: d(v) }; })
      .sort(function (a, b) { return a.d - b.d || a.i - b.i; }).map(function (x) { return x.v; });
  }

  // fetch JSON with a timeout, an in-memory cache and at most one request per second to OpenStreetMap hosts
  var net = (function () {
    var cache = {}, last = {};
    var GAP = { 'nominatim.openstreetmap.org': 1100, 'photon.komoot.io': 1000 };
    function json(url, stillWanted) {
      if (!window.fetch || navigator.onLine === false) return Promise.reject(new Error('offline'));
      if (cache[url]) return Promise.resolve(cache[url]);
      var host = url.split('/')[2], gap = GAP[host] || 0;
      return new Promise(function (resolve, reject) {
        (function attempt() {
          if (stillWanted && !stillWanted()) return reject(new Error('stale'));
          var wait = (last[host] || 0) + gap - Date.now();
          if (wait > 0) return setTimeout(attempt, wait);
          last[host] = Date.now();
          var ctl = window.AbortController ? new AbortController() : null;
          var timer = setTimeout(function () { if (ctl) ctl.abort(); reject(new Error('timeout')); }, 8000);
          fetch(url, { credentials: 'omit', signal: ctl ? ctl.signal : undefined }).then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          }).then(function (d) { clearTimeout(timer); cache[url] = d; resolve(d); },
            function (e) { clearTimeout(timer); reject(e); });
        })();
      });
    }
    return { json: json };
  })();

  function qs(o) {
    return Object.keys(o).map(function (k) { return k + '=' + encodeURIComponent(o[k]); }).join('&');
  }
  function shorten(t, n) { t = str(t); n = n || 60; return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; }
  function showKey(t) { return plainWords(str(t)).join(' ').replace(/^the /, ''); }
  function cleanTitle(t) { return str(t).replace(/\s*\([^)]*\)$/, ''); }

  var WIKI = 'https://en.wikipedia.org/w/api.php?origin=*&format=json&formatversion=2&';
  var SHOW_INFOBOXES = 'hastemplate:"Infobox musical|Infobox play|Infobox opera|Infobox ballet"';

  // Show titles as she types: musicals, plays, operas and ballets with a Wikipedia article.
  function wikiShows(q, stillWanted) {
    var words = q.replace(/[^0-9A-Za-zÀ-ɏ'’\- ]+/g, ' ').split(/\s+/).filter(Boolean).slice(0, 8);
    if (!words.length) return Promise.resolve([]);
    var terms = words.map(function (w, i) { return 'intitle:' + w + (i === words.length - 1 ? '*' : ''); });
    var url = WIKI + qs({
      action: 'query', generator: 'search', gsrnamespace: 0, gsrlimit: 6, gsrsort: 'incoming_links_desc',
      gsrsearch: terms.join(' ') + ' ' + SHOW_INFOBOXES, prop: 'description'
    });
    return net.json(url, stillWanted).then(function (d) {
      var pages = (d && d.query && d.query.pages) || [];
      return pages.sort(function (a, b) { return a.index - b.index; }).map(function (p) {
        return { kind: 'wiki', title: p.title, label: cleanTitle(p.title), sub: shorten(p.description) };
      });
    });
  }

  // wikitext -> plain text: [[a|b]] -> b, drops ''italics'', refs, templates and tags
  function wikiText(t) {
    return str(String(t || '').replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, '').replace(/\{\{[^{}]*\}\}/g, '')
      .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/'{2,}/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '));
  }
  function pageText(p) {
    var r = p && p.revisions && p.revisions[0];
    return (r && ((r.slots && r.slots.main && r.slots.main.content) || r.content)) || '';
  }
  function rxEscape(t) { return t.replace(/[\\\/\[\](){}.*+?^$|"<>#@&~]/g, '\\$&'); }
  // a theatre's Wikipedia page -> { name, sub, lat, lon }
  function wikiVenue(p) {
    var c = p.coordinates && p.coordinates[0];
    var desc = str(p.description), name = cleanTitle(p.title);
    var m = name.match(/^(.*),\s*([^,]+)$/); // "Lyceum Theatre, London" -> "Lyceum Theatre" when the place is in the description
    if (m && desc.indexOf(m[2]) !== -1) name = m[1];
    return { kind: 'wikivenue', name: name, title: p.title, sub: shorten(desc), lat: c ? c.lat : null, lon: c ? c.lon : null };
  }
  function byIndex(d) {
    return ((d && d.query && d.query.pages) || []).slice().sort(function (a, b) { return a.index - b.index; });
  }

  var VENUE_BOXES = 'hastemplate:"Infobox venue|Infobox theatre"';

  // Theatres whose Wikipedia infobox says "production = <this show>" (i.e. playing there now), linked or not.
  function wikiVenues(title) {
    var base = cleanTitle(title).replace(/"/g, '');
    var search = VENUE_BOXES + ' "' + base + '" ' +
      'insource:/production *= *[^\\n]{0,8}(\\[\\[|\'\')' + rxEscape(base) + '( \\([^)\\n]*\\))? *[|\\]\']/';
    var url = WIKI + qs({ action: 'query', generator: 'search', gsrnamespace: 0, gsrlimit: 6, gsrsearch: search, prop: 'description|coordinates' });
    return net.json(url).then(function (d) { return byIndex(d).map(wikiVenue); });
  }

  // What theatres are playing now, found by words in their article: a show's title, or a star's name
  // (a new show often has no article of its own yet, but the theatre's infobox already names it).
  function nowPlaying(q, stillWanted) {
    var words = q.replace(/[^0-9A-Za-zÀ-ɏ'’\- ]+/g, ' ').split(/\s+/).filter(Boolean).slice(0, 8);
    if (!words.length) return Promise.resolve([]);
    var url = WIKI + qs({
      action: 'query', generator: 'search', gsrnamespace: 0, gsrlimit: 8,
      gsrsearch: VENUE_BOXES + ' ' + words.join(' ') + ' insource:/production *= *[^ \\n|}]/',
      prop: 'revisions|description|coordinates', rvprop: 'content', rvslots: 'main', rvsection: 0
    });
    return net.json(url, stillWanted).then(function (d) {
      return byIndex(d).map(function (p) {
        var m = pageText(p).match(/\|\s*production\s*=([^\n]*)/);
        var raw = m ? m[1].split(/<br\s*\/?>|\{\{(?:plainlist|ubl|unbulleted list)/i)[0] : '';
        return { show: wikiText(raw).replace(/[\s,;:]+$/, ''), venue: wikiVenue(p) };
      }).filter(function (x) { return x.show && x.show.length <= 80 && x.venue.lat != null; });
    });
  }

  // A star's name: their article is the top hit; keep the current productions it mentions next to that theatre,
  // latest mention first (biographies run in date order).
  function starShows(q, cands, stillWanted) {
    var url = WIKI + qs({ action: 'query', generator: 'search', gsrnamespace: 0, gsrlimit: 1, gsrsearch: q,
      prop: 'revisions', rvprop: 'content', rvslots: 'main' });
    return net.json(url, stillWanted).then(function (d) {
      var p = byIndex(d)[0];
      if (!p || !wordsMatch(cleanTitle(p.title), q)) return [];
      var text = pageText(p);
      function spots(rx) { var out = [], m; while ((m = rx.exec(text))) { out.push(m.index); rx.lastIndex = m.index + 1; } return out; }
      return cands.map(function (c) {
        var show = spots(new RegExp("(''|\\[\\[|\\|)" + rxEscape(c.show) + "(''|\\]\\]|\\s\\()", 'g'));
        var hall = spots(new RegExp('\\[\\[' + rxEscape(c.venue.title) + '[\\]|]|' + rxEscape(c.venue.name), 'g'));
        var last = -1;
        show.forEach(function (a) {
          if (hall.some(function (b) { return Math.abs(a - b) < 1500; })) last = Math.max(last, a);
        });
        return { c: c, last: last };
      }).filter(function (x) { return x.last >= 0; })
        .sort(function (a, b) { return b.last - a.last; }).map(function (x) { return x.c; });
    });
  }

  // Fallback for a show whose current theatre isn't on any theatre page: theatres linked in the show's own
  // article (infobox, lead, Productions), the one next to the latest year first (a current run beats the premiere).
  function leadVenues(title) {
    var url = WIKI + qs({ action: 'query', prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: title, redirects: 1 });
    return net.json(url).then(function (d) {
      var text = pageText(byIndex(d)[0] || ((d && d.query && d.query.pages) || [])[0])
        .replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, '').replace(/<!--[\s\S]*?-->/g, '');
      var rx = /\[\[([^\]|#]*?\b(?:Theatre|Theater|Playhouse|Opera House|Music Hall|Coliseum|Palladium|Lyceum)\b[^\]|#]*)(?:\|[^\]]*)?\]\]/g;
      var found = {}, m;
      while ((m = rx.exec(text))) {
        var t = str(m[1]);
        if (/^(West End|Broadway|Off-Broadway|Musical|Regional|Community) theat/i.test(t)) continue;
        var around = text.slice(Math.max(0, m.index - 250), m.index + m[0].length + 120);
        var years = (around.match(/\b(19|20)\d{2}\b/g) || []).map(Number);
        var score = (years.length ? Math.max.apply(null, years) : 0) * 1e6 + m.index;
        if (!found[t] || found[t] < score) found[t] = score;
      }
      var names = Object.keys(found).sort(function (a, b) { return found[b] - found[a]; }).slice(0, 5);
      if (!names.length) return [];
      return net.json(WIKI + qs({ action: 'query', prop: 'description|coordinates', titles: names.join('|'), redirects: 1 })).then(function (r) {
        var to = {};
        ((r && r.query && r.query.redirects) || []).forEach(function (x) { to[x.to] = x.from; });
        ((r && r.query && r.query.normalized) || []).forEach(function (x) { to[x.to] = to[x.to] || x.from; });
        var rank = function (p) { var k = to[p.title] || p.title; var i = names.indexOf(k); return i < 0 ? 99 : i; };
        return ((r && r.query && r.query.pages) || []).filter(function (p) { return !p.missing && p.coordinates; })
          .sort(function (a, b) { return rank(a) - rank(b); }).map(wikiVenue);
      });
    });
  }

  // Name suggestions from Wikipedia: show articles, plus current productions found on theatre pages
  // (by title, or failing that by a star's name). Current productions come first.
  function showSuggestions(q, stillWanted) {
    function none() { return []; }
    return Promise.all([wikiShows(q, stillWanted).then(null, none), nowPlaying(q, stillWanted).then(null, none)]).then(function (r) {
      var shows = r[0], now = r[1];
      var titled = now.filter(function (x) { return wordsMatch(x.show, q); });
      if (titled.length || shows.length || !now.length) return [shows, titled];
      return starShows(q, now, stillWanted).then(function (list) { return [shows, list]; }, function () { return [shows, []]; });
    }).then(function (r) {
      var shows = r[0], groups = [], byName = {};
      r[1].forEach(function (x) {
        var k = x.show.toLowerCase();
        if (!byName[k]) { byName[k] = { kind: 'now', label: x.show, venues: [] }; groups.push(byName[k]); }
        byName[k].venues.push(x.venue);
      });
      shows.forEach(function (it) {
        var g = byName[it.label.toLowerCase()];
        if (g) { it.now = g.venues; g.merged = true; }
      });
      return groups.filter(function (g) { return !g.merged; }).map(function (g) {
        g.sub = shorten('Now at ' + g.venues.map(function (v) { return v.name; }).join(' · '), 70);
        return g;
      }).concat(shows);
    });
  }

  var US_STATES = { alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA', colorado: 'CO', connecticut: 'CT', delaware: 'DE',
    'district of columbia': 'DC', florida: 'FL', georgia: 'GA', hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA', kansas: 'KS',
    kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD', massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
    montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ', 'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC',
    'north dakota': 'ND', ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC', 'south dakota': 'SD',
    tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY' };
  function addressLine(street, town, state, postcode, us) {
    if (us && state) state = US_STATES[state.toLowerCase()] || state;
    var tail = us ? [state, postcode].filter(Boolean).join(' ') : str(postcode);
    return [street, town, tail].map(str).filter(Boolean).join(', ');
  }
  function photonPlace(ft) {
    var p = ft.properties || {}, c = (ft.geometry && ft.geometry.coordinates) || [];
    var us = p.countrycode === 'US';
    var town = p.city || p.town || p.village || p.locality || p.district || p.county || '';
    var line = addressLine([p.housenumber, p.street].filter(Boolean).join(' '), town, p.state, p.postcode, us);
    return { kind: 'osm', name: str(p.name), location: line, lat: c[1], lon: c[0] };
  }
  function photonTheatres(q, near, stillWanted) {
    var url = 'https://photon.komoot.io/api/?' + qs({ q: q, limit: 6, lang: 'en' }) +
      '&osm_tag=amenity:theatre&osm_tag=amenity:arts_centre&osm_tag=amenity:concert_hall' +
      (near ? '&lat=' + near.lat.toFixed(3) + '&lon=' + near.lon.toFixed(3) : '');
    return net.json(url, stillWanted).then(function (d) {
      return ((d && d.features) || []).map(photonPlace).filter(function (v) { return v.name; });
    });
  }
  function nominatimFind(name, near) {
    var o = { q: name, format: 'jsonv2', addressdetails: 1, limit: 5, layer: 'poi', 'accept-language': 'en' };
    if (near) o.viewbox = [near.lon - 0.6, near.lat + 0.6, near.lon + 0.6, near.lat - 0.6].map(function (n) { return n.toFixed(3); }).join(',');
    return net.json('https://nominatim.openstreetmap.org/search?' + qs(o)).then(function (list) {
      return (Array.isArray(list) ? list : []).map(function (x) {
        var a = x.address || {}, us = a.country_code === 'us';
        var state = us ? str(a['ISO3166-2-lvl4']).replace(/^US-/, '') : '';
        return {
          kind: 'osm', name: str(x.name), lat: +x.lat, lon: +x.lon,
          theatre: x.type === 'theatre' || x.type === 'arts_centre' || x.type === 'concert_hall',
          location: addressLine([a.house_number, a.road].filter(Boolean).join(' '), a.city || a.town || a.village || a.hamlet || a.suburb, state, a.postcode, us)
        };
      }).sort(function (a, b) { return (b.theatre ? 1 : 0) - (a.theatre ? 1 : 0); });
    });
  }
  // Street address for a theatre found on Wikipedia (which gives its map position).
  function addressFor(v) {
    function near(list) {
      return list.filter(function (x) { return x.location && x.lat != null && km(v, x) < 3; })
        .sort(function (a, b) { return km(v, a) - km(v, b); })[0];
    }
    return photonTheatres(v.name, v).then(near, function () { return null; }).then(function (hit) {
      return hit || nominatimFind(v.name, v).then(near);
    });
  }

  // Suggestion list under an input. Items: { label, sub }.
  function suggestBox(input, box, onPick) {
    var items = [];
    box.addEventListener('mousedown', function (e) { e.preventDefault(); });
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pick]');
      if (!b) return;
      var it = items[+b.getAttribute('data-pick')];
      hide();
      if (it) onPick(it);
    });
    input.addEventListener('blur', function () { setTimeout(function () { if (document.activeElement !== input) hide(); }, 150); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
    function outside(e) {
      if (!box.isConnected) return document.removeEventListener('pointerdown', outside, true);
      if (!box.contains(e.target) && e.target !== input) hide();
    }
    document.addEventListener('pointerdown', outside, true);
    function show(list) {
      items = list || [];
      if (!items.length) return hide();
      box.innerHTML = items.map(function (it, i) {
        return '<button type="button" role="option" data-pick="' + i + '"' + (it.kind ? ' data-kind="' + it.kind + '"' : '') + '>' +
          '<span class="s-name">' + h(it.label) + '</span>' + (it.sub ? '<span class="s-email">' + h(it.sub) + '</span>' : '') + '</button>';
      }).join('');
      box.hidden = false;
    }
    function hide() { box.hidden = true; }
    return { show: show, hide: hide };
  }

  // Wires the show form: name and theatre suggestions, filling theatre + address.
  // A field the app filled is marked data-auto until she edits it; late results only fill blank fields.
  function showLookup(f) {
    var nameBox = suggestBox(f.name, document.getElementById('nameSug'), pickShow);
    var thBox = suggestBox(f.theatre, document.getElementById('theatreSug'), pickTheatre);
    var gen = 0;        // bumped on every pick/edit so late results from an earlier one are dropped
    var coords = null;  // { name, lat, lon } of the theatre picked from a list
    var nameTimer, thTimer;
    var typed = false;  // the name was typed here (not just the saved name of the show being edited)
    var picked = '';    // the name last picked from the list (its theatre is already being filled)

    [f.name, f.theatre, f.location].forEach(function (el) {
      el.addEventListener('input', function () { delete el.dataset.auto; });
    });
    function fill(el, v, explicit) {
      if (!v) return false;
      if (str(el.value) && !(explicit && el.dataset.auto)) return false;
      el.value = v;
      el.dataset.auto = '1';
      el.classList.remove('bad');
      return true;
    }

    f.name.addEventListener('input', function () {
      var q = str(f.name.value);
      clearTimeout(nameTimer);
      var mine = q ? matchShowNames(q).map(function (s) {
        return { kind: 'mine', label: s.name, sub: where(s), show: s };
      }) : [];
      nameBox.show(mine);
      if (q.length < 3) return;
      nameTimer = setTimeout(function () {
        showSuggestions(q, function () { return str(f.name.value) === q; }).then(function (list) {
          if (str(f.name.value) !== q || document.activeElement !== f.name) return;
          // her own past show hides the online one of the same name only if it has a theatre to bring along;
          // one saved without a theatre gives way to the online one (which fills theatre + address)
          var online = {}, have = {};
          list.forEach(function (x) { online[showKey(x.label)] = 1; });
          var keep = mine.filter(function (x) { return x.show.theatre || !online[showKey(x.label)]; });
          keep.forEach(function (x) { have[showKey(x.label)] = 1; });
          nameBox.show(keep.concat(list.filter(function (x) { return !have[showKey(x.label)]; })).slice(0, 7));
        }, noop);
      }, 550);
    });
    f.name.addEventListener('input', function () { typed = true; });
    f.name.addEventListener('blur', function () {
      // a show name typed in full without picking from the list: her own past show's theatre, else the online one's
      setTimeout(function () {
        var name = str(f.name.value);
        if (!typed || !name || picked === name || str(f.theatre.value) || document.activeElement === f.name) return;
        var past = pastShow(name);
        if (past) { fill(f.theatre, past.theatre); fill(f.location, past.location); return; }
        if (name.length < 3) return;
        var my = gen;
        onlineShow(name).then(function (it) {
          if (it && my === gen && str(f.name.value) === name && !str(f.theatre.value)) venuesFor(it, my);
        }, noop);
      }, 200);
    });

    // the most recent of her past shows with this exact name that has a theatre
    function pastShow(name) {
      var k = showKey(name);
      return db.shows.slice().sort(function (a, b) { return b.created - a.created; })
        .filter(function (s) { return s.theatre && showKey(s.name) === k; })[0] || null;
    }
    // the online suggestion whose title is this name (ignoring case, punctuation and a leading "The")
    function onlineShow(name) {
      return showSuggestions(name, function () { return true; }).then(function (list) {
        return list.filter(function (x) { return showKey(x.label) === showKey(name); })[0] || null;
      });
    }

    function pickShow(it) {
      f.name.value = it.label;
      picked = it.label;
      delete f.name.dataset.auto;
      f.name.classList.remove('bad');
      f.name.blur();
      var my = ++gen;
      if (it.kind === 'mine') {
        var past = it.show.theatre ? it.show : pastShow(it.label);
        if (past) {
          if (fill(f.theatre, past.theatre, true)) coords = null;
          fill(f.location, past.location, true);
          return;
        }
        // her past show was saved without a theatre: look the show up online instead
        return onlineShow(it.label).then(function (o) { if (o && my === gen) venuesFor(o, my); }, noop);
      }
      venuesFor(it, my);
    }

    function venuesFor(it, my) {
      if (it.kind === 'now') return offerVenues(rankByNear(it.venues), my);
      wikiVenues(it.title).then(function (list) {
        (it.now || []).forEach(function (v) {
          if (!list.some(function (x) { return x.name === v.name; })) list.push(v);
        });
        if (list.length) return rankByNear(list);
        return leadVenues(it.title); // already latest first
      }).then(function (list) { offerVenues(list, my); }, noop);
    }

    function offerVenues(list, my) {
      if (my !== gen || !list || !list.length) return;
      if (!str(f.theatre.value) || f.theatre.dataset.auto) setVenue(list[0], my, false);
      if (list.length > 1) thBox.show(list.map(function (v) { return { kind: v.kind, label: v.name, sub: v.sub, v: v }; }));
    }

    function pickTheatre(it) {
      setVenue(it.v, ++gen, true);
    }

    function setVenue(v, my, explicit) {
      if (explicit) { f.theatre.value = v.name; delete f.theatre.dataset.auto; f.theatre.blur(); }
      else if (!fill(f.theatre, v.name, true)) return;
      coords = v.lat != null ? { name: v.name, lat: v.lat, lon: v.lon } : null;
      if (f.location.dataset.auto) f.location.value = ''; // the app's address for another theatre
      var mem = findVenue(v.name);
      if (mem && mem.location) { fill(f.location, mem.location, true); return; }
      if (v.location) { fill(f.location, v.location, true); return; }
      if (v.lat == null) return;
      addressFor(v).then(function (r) {
        if (!r || my !== gen || str(f.theatre.value) !== v.name) return;
        fill(f.location, r.location, false);
      }, noop);
    }

    f.theatre.addEventListener('input', function () {
      gen++;
      coords = null;
      var q = str(f.theatre.value);
      clearTimeout(thTimer);
      var mine = q ? matchVenues(q).map(function (v) { return { kind: 'mine', label: v.name, sub: v.location, v: v }; }) : [];
      thBox.show(mine);
      if (q.length < 3) return;
      thTimer = setTimeout(function () {
        photonTheatres(q, homeCoords(), function () { return str(f.theatre.value) === q; }).then(function (list) {
          if (str(f.theatre.value) !== q || document.activeElement !== f.theatre) return;
          var have = {};
          mine.forEach(function (x) { have[x.label.toLowerCase()] = 1; });
          var seen = {};
          var online = list.filter(function (v) {
            var k = v.name.toLowerCase() + '|' + v.location;
            if (have[v.name.toLowerCase()] || seen[k]) return false;
            seen[k] = 1;
            return true;
          }).map(function (v) { return { kind: 'osm', label: v.name, sub: v.location, v: v }; });
          thBox.show(mine.concat(online).slice(0, 7));
        }, noop);
      }, 500);
    });
    f.theatre.addEventListener('blur', function () {
      setTimeout(function () {
        var t = str(f.theatre.value);
        if (!t || str(f.location.value) || document.activeElement === f.theatre) return;
        var mem = findVenue(t);
        if (mem && mem.location) { fill(f.location, mem.location); return; }
        if ((coords && coords.name === t) || t.length < 4) return;
        var my = gen;
        // one Nominatim request for a theatre typed by hand (not per keystroke, per its usage policy)
        nominatimFind(t, homeCoords()).then(function (list) {
          var hit = list.filter(function (x) { return x.location && wordsMatch(x.name, t); })[0];
          if (!hit || my !== gen || str(f.theatre.value) !== t) return;
          if (fill(f.location, hit.location)) coords = { name: t, lat: hit.lat, lon: hit.lon };
        }, noop);
      }, 250);
    });

    return { coords: function () { return coords && coords.name === str(f.theatre.value) ? coords : null; } };
  }

  /* ---------- shared form pieces ---------- */

  function nameFields(d) {
    return '<div class="name-wrap"><div class="two">' +
      field('First name', '<input name="first" autocomplete="off" autocapitalize="words" value="' + h(d.first) + '">') +
      field('Last name', '<input name="last" autocomplete="off" autocapitalize="words" value="' + h(d.last) + '">') +
      '</div><div class="suggest" id="suggest" role="listbox" hidden></div></div>' +
      field('Email', '<input type="email" name="email" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" value="' + h(d.email) + '">');
  }

  function qtyField(label, v) {
    return field(label, '<div class="stepper"><button type="button" data-step="-1" aria-label="One fewer">−</button>' +
      '<input name="qty" type="number" inputmode="numeric" min="1" step="1" value="' + h(v) + '"><button type="button" data-step="1" aria-label="One more">+</button></div>');
  }

  function wireStepper(f, onChange) {
    f.qty.addEventListener('input', onChange);
    Array.prototype.forEach.call(f.querySelectorAll('[data-step]'), function (b) {
      b.onclick = function () {
        f.qty.value = Math.max(1, Math.round(num(f.qty.value) || 1) + (+b.getAttribute('data-step')));
        onChange();
      };
    });
    onChange();
  }

  // Name suggestions from the People list; picking one fills the email.
  function nameLookup(f, initialId, afterPick) {
    var personId = initialId || '';
    var sug = document.getElementById('suggest');
    var picks = [];
    function showSuggest() {
      var q = (f.first.value + ' ' + f.last.value).trim();
      picks = matchPeople(q).filter(function (p) {
        return !(samePerson(p, str(f.first.value), str(f.last.value)) && p.email.toLowerCase() === str(f.email.value).toLowerCase());
      });
      if (!picks.length) { sug.hidden = true; sug.innerHTML = ''; return; }
      sug.innerHTML = picks.map(function (p, i) {
        return '<button type="button" role="option" data-pick="' + i + '"><span class="s-name">' + h(fullName(p)) + '</span>' +
          '<span class="s-email">' + h(p.email || 'no email') + '</span></button>';
      }).join('');
      sug.hidden = false;
    }
    function pick(p) {
      f.first.value = p.first; f.last.value = p.last; f.email.value = p.email;
      personId = p.id;
      sug.hidden = true;
      if (afterPick) afterPick();
    }
    sug.addEventListener('mousedown', function (e) { e.preventDefault(); });
    sug.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pick]');
      if (b) pick(picks[+b.getAttribute('data-pick')]);
    });
    ['first', 'last'].forEach(function (n) {
      f[n].addEventListener('input', function () { personId = ''; showSuggest(); });
      f[n].addEventListener('focus', function () { if (f.first.value || f.last.value) showSuggest(); });
      f[n].addEventListener('blur', function () {
        setTimeout(function () {
          if (document.activeElement === f.first || document.activeElement === f.last) return;
          sug.hidden = true;
          // an exact, unique name match fills an empty email
          if (!str(f.email.value) && (str(f.first.value) || str(f.last.value))) {
            var m = db.people.filter(function (p) { return p.email && samePerson(p, str(f.first.value), str(f.last.value)); });
            if (m.length === 1) { f.email.value = m[0].email; personId = m[0].id; }
          }
        }, 120);
      });
    });
    return { get: function () { return personId; } };
  }

  /* ---------- waitlist ---------- */

  function screenWaitForm(showId, waitId) {
    var s = findShow(showId);
    if (!s) return go('#/', true);
    var w = waitId ? findWait(waitId) : null;
    if (waitId && !w) return go('#/show/' + showId, true);
    var d = w || { first: '', last: '', email: '', qty: 1, added: todayStr(), notes: '', personId: '', priceId: '', wantPrice: null };
    var carried = !w && pendingWait && pendingWait.showId === showId ? pendingWait : null;
    pendingWait = null;
    if (carried) {
      d.first = carried.first; d.last = carried.last; d.email = carried.email; d.qty = carried.qty;
      d.personId = carried.personId; d.notes = carried.notes;
      var cl = priceLevel(s, carried.priceId);
      if (cl) { d.priceId = cl.id; d.wantPrice = cl.amount; }
    }
    var wantSel = priceLevel(s, d.priceId) ? d.priceId : (d.wantPrice != null ? 'amt' : '');
    chrome({ title: w ? 'Waitlist entry' : 'Add to waitlist', back: '#/show/' + showId, backLabel: 'Show', tab: 'shows' });
    var carriedLvl = carried && priceLevel(s, carried.priceId);
    app.innerHTML = '<form class="form" id="waitForm" novalidate autocomplete="off">' +
      '<p class="form-for">' + h(s.name) + (s.date ? ' · ' + h(fmtDate(s.date)) : '') + '</p>' +
      (carriedLvl ? '<p class="hint">' + h(levelText(carriedLvl)) + (isSoldOut(s, carriedLvl) ? ' is sold out.' : ': not enough left.') + ' Save to put them on the waitlist.</p>' : '') +
      nameFields(d) +
      '<div class="two">' + qtyField('Number wanted', d.qty) +
      field('Date added', '<input type="date" name="added" value="' + h(d.added) + '">') + '</div>' +
      field('Price wanted', '<select name="want"><option value="">Any price</option>' + s.prices.map(function (p) {
        return '<option value="' + h(p.id) + '"' + (wantSel === p.id ? ' selected' : '') + '>' + h(levelText(p) + (isSoldOut(s, p) ? ' (sold out)' : '')) + '</option>';
      }).join('') + (wantSel === 'amt' ? '<option value="amt" selected>' + h(money(d.wantPrice)) + '</option>' : '') + '</select>') +
      (w ? field('Status', '<select name="status">' + Object.keys(WAIT_STATUS).map(function (k) {
        return '<option value="' + k + '"' + (w.status === k ? ' selected' : '') + '>' + WAIT_STATUS[k] + '</option>';
      }).join('') + '</select>') : '') +
      field('Notes', '<textarea name="notes" rows="2" placeholder="Optional">' + h(d.notes) + '</textarea>') +
      '<div class="form-actions"><button class="btn primary" type="submit">Save</button>' +
      '<button class="btn ghost" type="button" data-act="cancel">Cancel</button></div>' +
      (w ? '<div class="danger-zone"><button class="btn danger" type="button" data-act="delete-wait">Remove from waitlist</button></div>' : '') +
      '</form>';
    var f = document.getElementById('waitForm');
    var who = nameLookup(f, d.personId, function () { f.qty.focus(); });
    wireStepper(f, function () {});
    if (!w && !(carried && (d.first || d.last))) setTimeout(function () { f.first.focus(); }, 50);
    f.onsubmit = function (e) {
      e.preventDefault();
      var first = str(f.first.value), last = str(f.last.value);
      if (!first && !last) { f.first.focus(); f.first.classList.add('bad'); toast('Please enter a name'); return; }
      var rec = w || { id: uid(), showId: showId, created: Date.now() };
      rec.first = first; rec.last = last; rec.email = str(f.email.value);
      rec.qty = Math.max(1, Math.round(num(f.qty.value) || 1));
      rec.added = str(f.added.value) || todayStr();
      var want = f.want.value, lvl = priceLevel(s, want);
      if (lvl) { rec.priceId = lvl.id; rec.wantPrice = lvl.amount; }
      else if (want !== 'amt') { rec.priceId = ''; rec.wantPrice = null; }
      if (!w) rec.status = 'waiting';
      else if (f.status.value !== w.status) {
        rec.status = f.status.value;
        if (rec.status === 'offered' && !rec.offered) rec.offered = todayStr();
      }
      rec.notes = str(f.notes.value);
      rec.personId = who.get();
      rec.personId = upsertPerson(rec);
      if (!w) db.waitlist.push(rec);
      changed();
      toast(w ? 'Saved' : 'Added to waitlist');
      go('#/show/' + showId, true);
    };
    f.querySelector('[data-act=cancel]').onclick = function () { go('#/show/' + showId, true); };
    var del = f.querySelector('[data-act=delete-wait]');
    if (del) del.onclick = function () {
      if (!confirm('Remove ' + fullName(w) + ' from the waitlist?')) return;
      db.waitlist = db.waitlist.filter(function (x) { return x.id !== w.id; });
      changed();
      toast('Removed from waitlist');
      go('#/show/' + showId, true);
    };
  }

  function waitlistSection(s, waits) {
    var id = s.id;
    var active = waits.filter(function (w) { return w.status === 'waiting' || w.status === 'offered'; });
    var done = waits.filter(function (w) { return w.status === 'accepted' || w.status === 'declined'; });
    // offer buttons: on the people suggested for a for-sale ticket; with no suggestion, on the first person waiting
    var sm = saleMatches(id), saleOf = {};
    Object.keys(sm).forEach(function (tid) { saleOf[sm[tid].id] = findTicket(tid); });
    var suggested = active.filter(function (w) { return w.status === 'waiting' && saleOf[w.id]; });
    var firstWaiting = suggested.length ? null : active.filter(function (w) { return w.status === 'waiting'; })[0];
    var html = '<section class="waitlist" id="waitlist"><div class="wl-head"><h2 class="section">Waitlist' +
      (active.length ? ' <span class="count" id="waitCount">' + active.length + '</span>' : '') + '</h2></div>';
    if (active.length) {
      html += '<ol class="wl">' + active.map(function (w, i) {
        var acts = '';
        if (w.status === 'offered') {
          acts = '<div class="wl-acts"><button type="button" class="btn small primary" data-act="accept">Accepted</button>' +
            '<button type="button" class="btn small" data-act="decline">Declined</button></div>';
        } else if (w === firstWaiting || saleOf[w.id]) {
          acts = '<div class="wl-acts">' +
            (w.email ? '<a class="btn small primary" data-act="email-offer" href="' + h(offerMailto(s, w, saleOf[w.id])) + '">Email offer</a>' : '') +
            '<button type="button" class="btn small" data-act="mark-offered">Mark offered</button></div>';
        }
        var sale = saleOf[w.id];
        return '<li class="wl-item ' + w.status + '" data-wait="' + h(w.id) + '"><span class="wl-n">' + (i + 1) + '</span>' +
          '<div class="wl-body"><a class="wl-main" href="#/show/' + h(id) + '/wait/' + h(w.id) + '">' +
          '<span class="wl-name">' + h(fullName(w)) +
          (w.status === 'offered' ? '<span class="wl-status offered">Offered ' + h(fmtDate(w.offered, false)) + '</span>' : '') + '</span>' +
          '<span class="wl-meta">Wants ' + w.qty + ' · <span class="wl-price">' + h(wantText(w)) + '</span> · added ' + h(fmtDate(w.added, false)) + '</span>' +
          (sale && w.status === 'waiting' ? '<span class="wl-match">Can have ' + h(fullName(sale)) + '’s ticket</span>' : '') +
          (w.email ? '<span class="wl-email">' + h(w.email) + '</span>' : '') +
          (w.notes ? '<span class="wl-notes">' + h(w.notes) + '</span>' : '') +
          '</a>' + acts + '</div></li>';
      }).join('') + '</ol>';
    } else {
      html += '<p class="none left">Nobody waiting.</p>';
    }
    if (done.length) {
      html += '<ul class="wl-done">' + done.map(function (w) {
        return '<li><a href="#/show/' + h(id) + '/wait/' + h(w.id) + '"><span>' + h(fullName(w)) + '</span>' +
          '<span class="wl-status ' + w.status + '">' + WAIT_STATUS[w.status] + '</span></a></li>';
      }).join('') + '</ul>';
    }
    return html + '</section>';
  }

  // the ticket a waitlist entry is (or would be) offered: the one offered, else its suggested match
  function offeredSale(w) {
    var t = w.offerTicket && findTicket(w.offerTicket);
    if (t && t.sell && t.showId === w.showId) return t;
    var sm = saleMatches(w.showId);
    var tid = Object.keys(sm).filter(function (k) { return sm[k] === w; })[0];
    return tid ? findTicket(tid) : null;
  }

  function offerMailto(s, w, sale) {
    var price = sale ? sale.price : w.wantPrice != null ? w.wantPrice : lastPrice(s.id);
    var lvl = priceLevel(s, sale ? sale.priceId : w.priceId);
    var subject = 'Ticket available: ' + s.name + (s.date ? ' (' + fmtDate(s.date) + ')' : '');
    var lines = [
      'Hello ' + (w.first || fullName(w)) + ',',
      '',
      'A ticket has become available for ' + s.name + '.',
      ''
    ];
    if (when(s)) lines.push('When: ' + when(s));
    if (where(s)) lines.push('Where: ' + where(s));
    if (price) lines.push('Price: ' + money(price) + ' per ticket' + (lvl && lvl.label ? ' (' + lvl.label + ')' : ''));
    lines.push('You asked for: ' + w.qty + (w.qty === 1 ? ' ticket' : ' tickets') + (w.wantPrice != null ? ' at ' + wantText(w) : ''));
    if (payLine(s)) lines.push(payLine(s));
    lines.push('', 'Would you like it? Please reply to let me know' + (s.respondBy ? ' by ' + fmtDate(s.respondBy) : '') + '.', '', 'Thank you');
    return 'mailto:' + encodeURIComponent(w.email).replace(/%40/g, '@') +
      '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\r\n'));
  }

  /* ---------- "sold out" email ---------- */

  var MAILTO_MAX = 1900; // longer mailto: links get cut off by some email apps

  function soldOutGroups(s, lvl) {
    function pick(list) {
      return list.map(function (x) { return { name: fullName(x), email: str(x.email) }; });
    }
    return [
      { key: 'wait', label: 'Waitlist for this price', on: true,
        list: pick(activeWait(s.id).filter(function (w) { return w.wantPrice == null || w.priceId === lvl.id; })) },
      { key: 'tickets', label: 'Everyone with a ticket for this show', on: false, list: pick(ticketsFor(s.id)) },
      { key: 'people', label: 'Everyone in People', on: false, list: pick(db.people.slice().sort(byName)) }
    ];
  }

  function soldOutSubject(s, lvl) { return (s.name || 'Show') + ' — ' + levelText(lvl) + ' tickets sold out'; }

  function showLines(s) {
    var lines = ['Show: ' + (s.name || '')];
    if (s.date) lines.push('Date: ' + fmtDate(s.date));
    if (s.time) lines.push('Time: ' + fmtTime(s.time));
    if (s.theatre) lines.push('Theatre: ' + s.theatre);
    if (s.location) lines.push('Address: ' + s.location);
    return lines;
  }

  function soldOutBody(s, lvl) {
    var lines = ['Hello,', '', 'An update about ' + (s.name || 'the show') + ':', ''].concat(showLines(s));
    lines.push('', levelText(lvl) + ' tickets are sold out and no longer available.', '');
    var open = s.prices.filter(function (p) { return p.id !== lvl.id && !isSoldOut(s, p); });
    if (open.length) {
      lines.push('Tickets are still available at:');
      open.forEach(function (p) {
        lines.push('  • ' + levelText(p) + (p.count == null ? '' : ' (' + leftAt(s, p) + ' left)'));
      });
      lines.push('', 'Reply to this email if you would like one.');
    } else {
      lines.push('All prices are now sold out.', '', 'Reply to this email if you would like to be put on the waitlist.');
    }
    lines.push('', 'Thank you');
    return lines.join('\r\n');
  }

  function bccMailto(emails, subject, body) {
    return 'mailto:?bcc=' + emails.map(function (e) { return encodeURIComponent(e).replace(/%40/g, '@'); }).join(',') +
      '&subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  }

  function openSoldOut(s, lvl) {
    openMail({ title: 'Email: ' + levelText(lvl) + ' sold out', groups: soldOutGroups(s, lvl), subject: soldOutSubject(s, lvl), body: soldOutBody(s, lvl) });
  }

  // "Email these" on a show's chosen list: the people on it, Bcc
  function listMailBody(s) {
    var pay = view.filter === 'unpaid' ? payLine(s) : '';
    return ['Hello,', '', 'About ' + (s.name || 'the show') + ':', ''].concat(showLines(s), pay ? ['', pay] : [], ['', '', 'Thank you']).join('\r\n');
  }
  function openListMail(s) {
    var people = listPeople(s.id).slice().sort(byName).map(function (x) { return { name: fullName(x), email: str(x.email) }; });
    openMail({ title: 'Email: ' + listOf(view.filter)[1], groups: [{ key: 'list', label: '', on: true, list: people }],
      subject: (s.name || 'Show') + (s.date ? ' — ' + fmtDate(s.date) : ''), body: listMailBody(s) });
  }

  // Small chooser: who gets an email. Groups add people (no group ticks when there is just one); anyone can be unticked.
  function openMail(o) {
    closeSheet();
    var groups = o.groups;
    var off = {}; // emails she unticked
    var subject = o.subject, body = o.body;
    var wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.id = 'soldOutSheet';
    wrap.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="soTitle">' +
      '<h2 id="soTitle">' + h(o.title) + '</h2>' +
      '<p class="sheet-sub">Sent as Bcc, so nobody sees the other addresses.</p>' +
      (groups.length > 1 ? '<div class="so-groups">' + groups.map(function (g) {
        var n = uniqueEmails(g.list).length;
        return '<label class="check so-group"><input type="checkbox" data-group="' + g.key + '"' + (g.on ? ' checked' : '') + '>' +
          '<span>' + h(g.label) + ' <em>' + n + '</em></span></label>';
      }).join('') + '</div>' : '') +
      '<h3 class="so-h">Who will get it <span id="soCount"></span></h3><ul class="so-list" id="soList"></ul>' +
      '<div class="so-long" id="soLong" hidden><p>That is too many addresses for one email link. Copy the emails into the <b>Bcc</b> line of a new email, then copy the message.</p>' +
      '<div class="so-copy"><button type="button" class="btn small" data-so="copy-emails">Copy emails</button>' +
      '<button type="button" class="btn small" data-so="copy-message">Copy message</button></div></div>' +
      '<div class="sheet-acts"><a class="btn primary" id="soOpen" data-so="open" href="#">Open email</a>' +
      '<button type="button" class="btn ghost" data-so="cancel">Cancel</button></div></div>';
    document.body.appendChild(wrap);
    document.body.classList.add('sheet-open');

    function chosen() {
      var seen = {}, out = [], noEmail = 0;
      groups.forEach(function (g) {
        var box = wrap.querySelector('[data-group="' + g.key + '"]');
        if (box ? !box.checked : !g.on) return;
        g.list.forEach(function (x) {
          if (!x.email) { noEmail++; return; }
          var k = x.email.toLowerCase();
          if (seen[k]) return;
          seen[k] = 1;
          out.push(x);
        });
      });
      return { list: out, noEmail: noEmail };
    }
    function emails() {
      return chosen().list.filter(function (x) { return !off[x.email.toLowerCase()]; }).map(function (x) { return x.email; });
    }
    function draw() {
      var c = chosen(), listEl = wrap.querySelector('#soList');
      listEl.innerHTML = c.list.length ? c.list.map(function (x) {
        var k = x.email.toLowerCase();
        return '<li><label class="so-person"><input type="checkbox" data-email="' + h(k) + '"' + (off[k] ? '' : ' checked') + '>' +
          '<span><span class="so-name">' + h(x.name) + '</span><span class="so-email">' + h(x.email) + '</span></span></label></li>';
      }).join('') : '<li class="none">' + (groups.length > 1 ? 'Nobody yet. Tick a group above.' : 'Nobody with an email.') + '</li>';
      if (c.noEmail) listEl.insertAdjacentHTML('beforeend', '<li class="so-note">' + c.noEmail + (c.noEmail === 1 ? ' person has' : ' people have') + ' no email</li>');
      var to = emails();
      wrap.querySelector('#soCount').textContent = to.length ? '(' + to.length + ')' : '';
      var href = bccMailto(to, subject, body), long = href.length > MAILTO_MAX;
      var openBtn = wrap.querySelector('#soOpen');
      openBtn.setAttribute('href', to.length && !long ? href : '#');
      openBtn.classList.toggle('off', !to.length || long);
      openBtn.setAttribute('aria-disabled', String(!to.length || long));
      openBtn.hidden = long;
      wrap.querySelector('#soLong').hidden = !long;
    }
    wrap.addEventListener('change', function (e) {
      var k = e.target.getAttribute('data-email');
      if (k) { if (e.target.checked) delete off[k]; else off[k] = 1; }
      draw();
    });
    wrap.addEventListener('click', function (e) {
      if (e.target === wrap) return closeSheet();
      var b = e.target.closest('[data-so]');
      if (!b) return;
      var what = b.getAttribute('data-so');
      if (what === 'cancel') return closeSheet();
      if (what === 'open') {
        if (b.getAttribute('aria-disabled') === 'true') { e.preventDefault(); toast('Tick at least one person'); return; }
        setTimeout(closeSheet, 300);
        return;
      }
      var txt = what === 'copy-emails' ? emails().join(', ') : 'Subject: ' + subject + '\n\n' + body.replace(/\r\n/g, '\n');
      copyText(txt).then(function (ok) {
        if (ok) toast(what === 'copy-emails' ? 'Copied ' + emails().length + ' emails' : 'Message copied');
        else window.prompt('Copy this:', txt);
      });
    });
    wrap.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheet(); });
    draw();
    var first = wrap.querySelector('[data-group]') || wrap.querySelector('[data-email]') || wrap.querySelector('[data-so]');
    if (first) first.focus();
  }
  function closeSheet() {
    var w = document.getElementById('soldOutSheet');
    if (w) w.remove();
    document.body.classList.remove('sheet-open');
  }

  function markOffered(w) {
    var sale = offeredSale(w);
    w.status = 'offered';
    w.offered = todayStr();
    w.offerTicket = sale ? sale.id : '';
    changed();
  }

  // Offered person said yes: they get the for-sale ticket they were offered (or a matching one), else a new ticket.
  function acceptWait(w) {
    var sale = offeredSale(w) || matchingSale(w)[0];
    var full = !sale && priceLevel(findShow(w.showId), w.priceId);
    if (full && leftAt(findShow(w.showId), full) < w.qty) {
      var nLeft = leftAt(findShow(w.showId), full);
      alert(nLeft ? 'Only ' + nLeft + ' left at ' + levelText(full) + '.' : levelText(full) + ' is sold out, and nobody is selling one.');
      return false;
    }
    var msg = sale
      ? 'Give ' + fullName(sale) + '’s ' + (sale.qty === 1 ? 'ticket' : sale.qty + ' tickets') + ' (for sale) to ' + fullName(w) + '?\n\nIt becomes ' + fullName(w) + '’s ticket: not yet paid, not yet given out.'
      : 'Add ' + (w.qty === 1 ? 'a ticket' : w.qty + ' tickets') + ' for ' + fullName(w) + '?\n\nStatus: not yet paid, not yet given out.';
    if (!confirm(msg)) return false;
    if (sale) {
      var from = fullName(sale);
      sale.first = w.first; sale.last = w.last; sale.email = w.email; sale.personId = w.personId;
      if (sale.outside) sale.elsewhere = true; // still not one of the show's own tickets: never counts toward a price's total
      sale.responded = false; sale.confirmed = false; sale.paid = false; sale.printed = false; sale.given = false; sale.sell = false; sale.outside = false;
      sale.notes = 'From ' + from + (w.notes ? '. ' + w.notes : '');
      sale.created = Date.now();
      sale.personId = upsertPerson(sale);
      w.offerTicket = sale.id;
    } else {
      var rec = {
        id: uid(), showId: w.showId, personId: w.personId, first: w.first, last: w.last, email: w.email,
        qty: w.qty, price: w.wantPrice != null ? w.wantPrice : lastPrice(w.showId), priceId: w.priceId,
        responded: false, confirmed: false, paid: false, printed: false, given: false, sell: false, outside: false,
        notes: w.notes, created: Date.now()
      };
      rec.personId = upsertPerson(rec);
      db.tickets.push(rec);
    }
    w.status = 'accepted';
    changed();
    toast(sale ? 'Ticket transferred to ' + fullName(w) : 'Ticket added for ' + fullName(w));
    return true;
  }

  function lastPrice(showId) {
    var list = ticketsFor(showId).filter(function (t) { return !t.outside; }).sort(function (a, b) { return b.created - a.created; });
    return list.length ? list[0].price : 0;
  }

  function screenPrint(id) {
    var s = findShow(id);
    if (!s) return go('#/', true);
    chrome({ title: 'Print list', back: '#/show/' + id, backLabel: 'Show', tab: 'shows', print: true, docTitle: s.name + ' – tickets' });
    // prints the list chosen on the show page (All buyers when opened on its own)
    var key = lastShowId === id ? view.filter : 'all';
    var list = key === 'all' ? ticketsFor(id).sort(byName) : key === 'waitlist' ? [] : filteredTickets(id);
    var t = totals(list);
    var waits = key === 'all' ? waitFor(id) : key === 'waitlist' ? activeWait(id) : [];
    var mark = function (b) { return b ? '<span class="pmark yes">✓</span>' : '<span class="pmark"></span>'; };
    app.innerHTML = '<div class="print-tools"><button class="btn primary" data-act="print">Print</button>' +
      '<a class="btn ghost" href="#/show/' + h(id) + '">Done</a></div>' +
      '<article class="print-sheet" id="printSheet">' +
      '<h2>' + h(s.name) + '</h2>' +
      '<p class="p-when">' + h([when(s), where(s)].filter(Boolean).join(' · ')) + '</p>' +
      (upcomingPay(s).length ? '<p class="p-pay" id="printPay">Payment collection: ' + upcomingPay(s).map(function (c) { return '<span class="nowrap">' + h(payText(c)) + '</span>'; }).join('; ') + '</p>' : '') +
      (key !== 'all' ? '<p class="p-list" id="printList">' + h(listCount(key, key === 'waitlist' ? waits.length : list.length)) + '</p>' : '') +
      (key === 'waitlist' ? '' : '<p class="p-tot">' + t.sold + ' tickets · Collected ' + money(t.collected) + ' · Owed ' + money(t.owed) +
      ' · Printed ' + t.printed + ' · Given out ' + t.given + (t.sell ? ' · For sale ' + t.sell : '') + '</p>') +
      (s.prices.length && key === 'all' ? '<p class="p-levels">' + s.prices.map(function (p) {
        var sold = soldAt(s, p.id);
        return '<span>' + h(levelText(p)) + ': ' + (p.count == null ? sold + ' sold' : sold + ' of ' + p.count + ' sold, ' +
          (isSoldOut(s, p) ? '<strong>sold out</strong>' : leftAt(s, p) + ' left')) + '</span>';
      }).join(' · ') + '</p>' : '') +
      (key === 'waitlist' ? '' : list.length ? '<table><thead><tr><th>Name</th><th>Email</th><th class="n">Qty</th><th>Price</th><th class="n">Total</th><th class="c">Responded</th><th class="c">Confirmed</th><th class="c">Paid</th><th class="c">Printed</th><th class="c">Given out</th><th>Notes</th></tr></thead><tbody>' +
        list.map(function (x) {
          var lvl = priceLevel(s, x.priceId);
          return '<tr><td>' + h(x.last ? x.last + ', ' + x.first : x.first) + (x.sell ? '<div class="p-sell">Wants to sell' + (x.outside ? ', bought elsewhere' : '') + '</div>' : '') +
            '</td><td class="em">' + h(x.email) + '</td><td class="n">' + x.qty + '</td><td>' + h(lvl ? levelText(lvl) : money(x.price)) +
            '</td><td class="n">' + money(x.qty * x.price) + '</td><td class="c">' + (x.outside ? '' : mark(x.responded)) + '</td><td class="c">' + (x.outside ? '' : mark(x.confirmed)) +
            '</td><td class="c">' + (x.outside ? '' : mark(x.paid)) + '</td><td class="c">' + (x.outside ? '' : mark(x.printed)) +
            '</td><td class="c">' + (x.outside ? '' : mark(x.given)) + '</td><td>' + h(x.notes) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p>' + (key === 'all' ? 'No tickets.' : 'Nobody on this list.') + '</p>') +
      (waits.length ? '<h3>Waitlist</h3><table class="p-wait"><thead><tr><th class="n">#</th><th>Name</th><th>Email</th><th class="n">Wants</th><th>Price</th><th>Added</th><th>Status</th></tr></thead><tbody>' +
        waits.map(function (w, i) {
          return '<tr><td class="n">' + (i + 1) + '</td><td>' + h(fullName(w)) + '</td><td class="em">' + h(w.email) + '</td><td class="n">' + w.qty +
            '</td><td>' + h(wantText(w)) + '</td><td>' + h(fmtDate(w.added, false)) + '</td><td>' + WAIT_STATUS[w.status] + (w.status === 'offered' && w.offered ? ' ' + h(fmtDate(w.offered, false)) : '') + '</td></tr>';
        }).join('') + '</tbody></table>' : key === 'waitlist' ? '<p>Nobody on this list.</p>' : '') +
      '</article>';
    app.querySelector('[data-act=print]').onclick = function () { window.print(); };
  }

  function screenPeople() {
    chrome({ title: 'People', tab: 'people' });
    var html = '<div class="actions-top split"><a class="btn" href="#/person/new">Add a person</a>' +
      '<button class="btn" type="button" data-act="import">Import people</button></div>';
    if (!db.people.length) {
      html += '<div class="empty small"><p>No people yet. They appear here as you add tickets, or import a list.</p></div>';
      app.innerHTML = html;
      return;
    }
    html += '<div class="find"><input type="search" id="peopleSearch" placeholder="Search people" autocomplete="off" aria-label="Search people"></div><ul class="people" id="peopleList"></ul>';
    app.innerHTML = html;
    var input = document.getElementById('peopleSearch');
    function draw() {
      var q = input.value.trim();
      var list = db.people.filter(function (p) { return !q || matchAll(p, q); }).sort(byName);
      document.getElementById('peopleList').innerHTML = list.length ? list.map(function (p) {
        var n = db.tickets.filter(function (t) { return t.personId === p.id; }).length;
        return '<li><a href="#/person/' + h(p.id) + '"><span class="p-name">' + h(fullName(p)) + '</span>' +
          '<span class="p-email">' + h(p.email || 'No email') + '</span>' +
          (n ? '<span class="p-count">' + n + (n === 1 ? ' ticket' : ' tickets') + '</span>' : '') + '</a></li>';
      }).join('') : '<li class="none">No matches.</li>';
    }
    input.addEventListener('input', draw);
    draw();
  }

  function matchAll(p, q) {
    var hay = (p.first + ' ' + p.last + ' ' + p.email).toLowerCase();
    return q.toLowerCase().split(/\s+/).filter(Boolean).every(function (w) { return hay.indexOf(w) !== -1; });
  }

  function screenPerson(id) {
    var p = id === 'new' ? null : findPerson(id);
    if (id !== 'new' && !p) return go('#/people', true);
    var linked = p ? db.tickets.filter(function (t) { return t.personId === p.id; }) : [];
    var linkedWait = p ? db.waitlist.filter(function (w) { return w.personId === p.id; }) : [];
    chrome({ title: p ? 'Edit person' : 'New person', back: '#/people', backLabel: 'People', tab: 'people' });
    var d = p || { first: '', last: '', email: '' };
    var showsList = '';
    if (linked.length) {
      var ids = {};
      linked.forEach(function (t) { ids[t.showId] = (ids[t.showId] || 0) + t.qty; });
      showsList = '<div class="linked"><span class="label">Tickets</span><ul>' + Object.keys(ids).map(function (sid) {
        var s = findShow(sid);
        if (!s) return '';
        return '<li><a href="#/show/' + h(sid) + '">' + h(s.name) + (s.date ? ' · ' + h(fmtDate(s.date)) : '') + '</a><span>' + ids[sid] + '</span></li>';
      }).join('') + '</ul></div>';
    }
    app.innerHTML = '<form class="form" id="personForm" novalidate autocomplete="off">' +
      '<div class="two">' +
      field('First name', '<input name="first" autocapitalize="words" value="' + h(d.first) + '">') +
      field('Last name', '<input name="last" autocapitalize="words" value="' + h(d.last) + '">') +
      '</div>' +
      field('Email', '<input type="email" name="email" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" value="' + h(d.email) + '">') +
      (linked.length || linkedWait.length ? '<p class="hint">Changes also update this person on their tickets and waitlist entries.</p>' : '') +
      '<div class="form-actions"><button class="btn primary" type="submit">Save</button>' +
      '<button class="btn ghost" type="button" data-act="cancel">Cancel</button></div>' +
      showsList +
      (p ? '<div class="danger-zone"><button class="btn danger" type="button" data-act="delete-person">Delete this person</button></div>' : '') +
      '</form>';
    var f = document.getElementById('personForm');
    if (!p) setTimeout(function () { f.first.focus(); }, 50);
    f.onsubmit = function (e) {
      e.preventDefault();
      var first = str(f.first.value), last = str(f.last.value), email = str(f.email.value);
      if (!first && !last) { f.first.focus(); f.first.classList.add('bad'); toast('Please enter a name'); return; }
      var rec = p || { id: uid() };
      rec.first = first; rec.last = last; rec.email = email;
      if (!p) db.people.push(rec);
      linked.concat(linkedWait).forEach(function (t) { t.first = first; t.last = last; t.email = email; });
      changed();
      toast('Saved');
      go('#/people', true);
    };
    f.querySelector('[data-act=cancel]').onclick = function () { go('#/people', true); };
    var del = f.querySelector('[data-act=delete-person]');
    if (del) del.onclick = function () {
      if (!confirm('Delete ' + fullName(p) + ' from People?' + (linked.length ? ' Their tickets stay.' : ''))) return;
      db.people = db.people.filter(function (x) { return x.id !== p.id; });
      linked.concat(linkedWait).forEach(function (t) { t.personId = ''; });
      changed();
      toast('Person deleted');
      go('#/people', true);
    };
  }

  function screenMore() {
    chrome({ title: 'More', tab: 'more' });
    var html = '';
    if (!storageOk) html += '<div class="notice warn"><p><strong>This browser is not saving.</strong> Turn off private browsing, or open the app in a regular window.</p></div>';
    html += '<section class="panel"><h2>Back up</h2>' +
      '<p class="muted">Your shows, tickets and people are saved only in this browser on this device. Save a backup file now and then.</p>' +
      '<p class="muted" id="lastBackup">' + (db.lastBackup ? 'Last backup: ' + ago(db.lastBackup) + '.' : 'No backup yet.') + '</p>' +
      '<button class="btn primary wide" data-act="backup">Back up (download file)</button></section>';
    html += '<section class="panel"><h2>Restore</h2>' +
      '<p class="muted">Load a backup file. This replaces what is in the app now.</p>' +
      '<button class="btn wide" data-act="restore">Restore from file</button></section>';
    html += '<section class="panel"><h2>Import people</h2>' +
      '<p class="muted">Names and emails from a spreadsheet (Excel or CSV) or contacts exported as vCard.</p>' +
      '<button class="btn wide" data-act="import">Import people</button></section>';
    html += '<section class="panel"><h2>On this device</h2><ul class="facts">' +
      '<li><span>Shows</span><strong>' + db.shows.length + '</strong></li>' +
      '<li><span>Ticket entries</span><strong>' + db.tickets.length + '</strong></li>' +
      '<li><span>People</span><strong>' + db.people.length + '</strong></li>' +
      '<li><span>Waitlist entries</span><strong>' + db.waitlist.length + '</strong></li></ul></section>';
    html += '<section class="panel"><h2>Updates</h2>' +
      '<p class="muted">After putting a new version online, tap this to load it on this device. Your data stays.</p>' +
      '<button class="btn wide" data-act="refresh">Check for updates</button></section>';
    html += '<section class="panel quiet"><button class="btn danger wide" data-act="erase">Erase everything</button></section>';
    html += '<p class="version">Show Tickets · version ' + VERSION + '</p>';
    app.innerHTML = html;
  }

  /* ---------- backup / restore ---------- */

  function backup() {
    var stamp = todayStr();
    db.lastBackup = Date.now();
    var payload = JSON.stringify({ app: 'Show Tickets', exported: new Date().toISOString(), version: 1, shows: db.shows, tickets: db.tickets, people: db.people, waitlist: db.waitlist, venues: db.venues }, null, 2);
    var blob = new Blob([payload], { type: 'application/json' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'show-tickets-backup-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
    persist();
    toast('Backup file saved');
    route();
  }

  function restoreFromText(text) {
    var d;
    try { d = JSON.parse(text); } catch (e) { toast('That file is not a Show Tickets backup'); return false; }
    if (!d || !Array.isArray(d.shows) || !Array.isArray(d.tickets)) { toast('That file is not a Show Tickets backup'); return false; }
    var n = normalize(d);
    if (!confirm('Replace everything in the app with this backup?\n\n' + n.shows.length + ' shows, ' + n.tickets.length + ' ticket entries, ' + n.people.length + ' people, ' + n.waitlist.length + ' on waitlists.')) return false;
    n.lastBackup = Date.now();
    n.lastChange = n.lastBackup;
    db = n;
    lastShowId = null; // a show page opens on All buyers again
    persist();
    toast('Backup restored');
    go('#/', true);
    route();
    return true;
  }

  var fileInput = document.getElementById('restoreFile');
  fileInput.addEventListener('change', function () {
    var file = fileInput.files && fileInput.files[0];
    if (!file) return;
    var r = new FileReader();
    r.onload = function () { restoreFromText(String(r.result)); fileInput.value = ''; };
    r.onerror = function () { toast('Could not read that file'); fileInput.value = ''; };
    r.readAsText(file);
  });

  /* ---------- import people (CSV / TSV / vCard / Excel) ---------- */

  var EMAIL_RE = /^[^\s@<>(),;:"\[\]]+@[^\s@<>(),;:"\[\]]+\.[A-Za-z]{2,}$/;
  var pendingImport = null;

  function tidyName(t) {
    t = str(t).replace(/\s+/g, ' ').replace(/^"([^"]*)"$/, '$1').replace(/^'([^']*)'$/, '$1');
    if (t && (t === t.toLowerCase() || t === t.toUpperCase()) && /[a-z]/i.test(t)) {
      t = t.toLowerCase().replace(/(^|[\s\-'])([a-zà-þ])/g, function (m, a, b) { return a + b.toUpperCase(); });
    }
    return t;
  }
  function splitName(full) {
    full = str(full).replace(/\s+/g, ' ');
    if (!full) return { first: '', last: '' };
    var comma = full.match(/^([^,]+),\s*(.+)$/);
    if (comma && !/^(jr|sr|ii|iii|iv)\.?$/i.test(comma[2])) return { first: tidyName(comma[2]), last: tidyName(comma[1]) };
    var w = full.split(' ').filter(function (x, i, all) { return !(i === 0 && all.length > 1 && /^(mr|mrs|ms|miss|mx|dr|prof)\.?$/i.test(x)); });
    if (w.length === 1) return { first: tidyName(w[0]), last: '' };
    var lastN = /^(jr|sr|ii|iii|iv)\.?$/i.test(w[w.length - 1]) && w.length > 2 ? 2 : 1;
    return { first: tidyName(w.slice(0, w.length - lastN).join(' ')), last: tidyName(w.slice(w.length - lastN).join(' ')) };
  }
  // "Jane Doe <jane@x.com>", "mailto:jane@x.com", "a@x.com; b@y.com" -> { email, name }
  function pullEmail(cell) {
    var t = str(cell).replace(/mailto:/ig, '');
    var m = t.match(/[^\s<>(),;:"'\[\]]+@[^\s<>(),;:"'\[\]]+/);
    if (!m) return { email: '', raw: t, name: '' };
    var email = m[0].replace(/[.]+$/, '').toLowerCase();
    var name = t.indexOf('<') > 0 ? str(t.slice(0, t.indexOf('<'))).replace(/^["']|["']$/g, '') : '';
    return { email: email, raw: t, name: name };
  }

  function parseDelimited(text) {
    var first = text.split('\n')[0] || '';
    var counts = { '\t': 0, ',': 0, ';': 0 }, q = false;
    for (var i = 0; i < first.length; i++) {
      var c = first[i];
      if (c === '"') q = !q;
      else if (!q && counts[c] !== undefined) counts[c]++;
    }
    var sep = counts['\t'] ? '\t' : counts[';'] > counts[','] ? ';' : ',';
    var rows = [], row = [], cell = '', inQ = false;
    for (var j = 0; j < text.length; j++) {
      var ch = text[j];
      if (inQ) {
        if (ch === '"') { if (text[j + 1] === '"') { cell += '"'; j++; } else inQ = false; }
        else cell += ch;
      } else if (ch === '"' && !str(cell)) { inQ = true; cell = ''; }
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
      else if (ch !== '\r') cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }

  function headerKind(cell) {
    var k = str(cell).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!k) return '';
    if (/mail/.test(k)) return /type|label|status|opt|consent|sent|valid/.test(k) ? '' : 'email';
    if (/^(first|fname|given|forename|first ?name|given ?name|firstname|givenname|preferred ?name|nick ?name)$/.test(k) || /\b(first|given) ?name\b/.test(k)) return 'first';
    if (/^(last|lname|surname|family|last ?name|family ?name|lastname)$/.test(k) || /\b(last|family) ?name\b|\bsurname\b/.test(k)) return 'last';
    if (/\bname\b|^(contact|member|guest|attendee|person|who|patron)s?$/.test(k) && !/middle|user|file|company|org|phonetic|maiden|business|show|event|nick/.test(k)) return 'full';
    return '';
  }
  // rows (arrays of cells) -> [{ first, last, email, raw }]
  function rowsToPeople(rows) {
    rows = rows.map(function (r) { return r.map(function (c) { return c == null ? '' : String(c); }); })
      .filter(function (r) { return r.some(function (c) { return str(c); }); });
    var map = null, start = 0;
    for (var i = 0; i < Math.min(3, rows.length) && !map; i++) {
      var m = { first: -1, last: -1, full: -1, email: -1 }, hits = 0;
      if (rows[i].some(function (c) { return EMAIL_RE.test(pullEmail(c).email); })) continue;
      rows[i].forEach(function (c, ci) {
        var kind = headerKind(c);
        if (kind && m[kind] < 0) { m[kind] = ci; hits++; }
      });
      if (hits && (m.email >= 0 || m.full >= 0 || m.first >= 0)) { map = m; start = i + 1; }
    }
    if (!map) { // no header row: the column with the most @ is the email, the first other text column the name
      map = { first: -1, last: -1, full: -1, email: -1 };
      var width = Math.max.apply(null, rows.map(function (r) { return r.length; }).concat([0]));
      var best = -1, bestN = 0;
      for (var c = 0; c < width; c++) {
        var n = rows.filter(function (r) { return /@/.test(r[c] || ''); }).length;
        if (n > bestN) { bestN = n; best = c; }
      }
      map.email = best;
      for (var c2 = 0; c2 < width; c2++) {
        if (c2 !== best && rows.some(function (r) { return /[a-z]/i.test(r[c2] || ''); })) { map.full = c2; break; }
      }
    }
    return rows.slice(start).map(function (r) {
      var e = map.email >= 0 ? pullEmail(r[map.email]) : { email: '', raw: '', name: '' };
      if (!e.email) { // email in some other column?
        for (var k = 0; k < r.length && !e.email; k++) if (/@/.test(r[k])) e = pullEmail(r[k]);
      }
      var first = map.first >= 0 ? tidyName(r[map.first]) : '';
      var last = map.last >= 0 ? tidyName(r[map.last]) : '';
      if (!first && !last) {
        var nm = splitName(map.full >= 0 ? r[map.full] : e.name);
        first = nm.first; last = nm.last;
      }
      return { first: first, last: last, email: e.email, raw: r.map(str).filter(Boolean).join(', ') };
    });
  }

  function parseVCards(text) {
    var lines = text.replace(/\r\n?/g, '\n').replace(/=\n/g, '=\u0000').replace(/\n[ \t]/g, '').split('\n');
    var out = [], cur = null;
    function unesc(v) { return v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1'); }
    function qp(v) {
      v = v.replace(/=\u0000/g, '');
      try { return decodeURIComponent(v.replace(/%/g, '%25').replace(/=([0-9A-F]{2})/gi, '%$1')); }
      catch (e) { return v.replace(/=([0-9A-F]{2})/gi, function (m, x) { return String.fromCharCode(parseInt(x, 16)); }); }
    }
    lines.forEach(function (line) {
      line = line.replace(/=\u0000/g, '=\u0000');
      if (/^BEGIN:VCARD/i.test(line)) { cur = { n: null, fn: '', org: '', emails: [] }; return; }
      if (/^END:VCARD/i.test(line)) { if (cur) out.push(cur); cur = null; return; }
      if (!cur) return;
      var idx = line.indexOf(':');
      if (idx < 0) return;
      var key = line.slice(0, idx).split(';'), val = line.slice(idx + 1);
      var prop = key[0].replace(/^item\d+\./i, '').toUpperCase(), params = key.slice(1).join(';').toUpperCase();
      if (/QUOTED-PRINTABLE/.test(params)) val = qp(val);
      else val = val.replace(/=\u0000/g, '=');
      if (prop === 'N') cur.n = val.split(/(?<!\\);/).map(unesc);
      else if (prop === 'FN') cur.fn = unesc(val);
      else if (prop === 'ORG') cur.org = unesc(val.split(/(?<!\\);/)[0]);
      else if (prop === 'EMAIL') cur.emails.push({ v: str(unesc(val)), pref: /PREF/.test(params) });
    });
    return out.map(function (c) {
      var first = c.n ? tidyName(c.n[1]) : '', last = c.n ? tidyName(c.n[0]) : '';
      if (!first && !last) { var s = splitName(c.fn || c.org); first = s.first; last = s.last; }
      var em = c.emails.filter(function (e) { return e.pref; })[0] || c.emails[0];
      return { first: first, last: last, email: em ? pullEmail(em.v).email : '', raw: c.fn || [first, last].join(' ') || c.org };
    });
  }

  function loadXLSX() {
    if (window.XLSX && window.XLSX.read) return Promise.resolve(window.XLSX);
    return new Promise(function (resolve, reject) {
      var sc = document.createElement('script');
      sc.src = 'xlsx.mini.min.js?v=0.20.3';
      sc.onload = function () { if (window.XLSX && window.XLSX.read) resolve(window.XLSX); else reject(new Error('no parser')); };
      sc.onerror = function () { reject(new Error('missing xlsx.mini.min.js')); };
      document.head.appendChild(sc);
    });
  }
  function sheetRows(buf) {
    return loadXLSX().then(function (X) {
      var wb = X.read(new Uint8Array(buf), { type: 'array' });
      var all = wb.SheetNames.map(function (n) {
        return X.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: false, blankrows: false });
      });
      return all.filter(function (rows) { return rows.some(function (r) { return r.some(function (c) { return /@/.test(String(c)); }); }); })[0] || all[0] || [];
    });
  }
  function decodeText(buf) {
    var u8 = new Uint8Array(buf);
    if (u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8.subarray(2));
    if (u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8.subarray(2));
    var t = new TextDecoder('utf-8').decode(u8);
    if (t.indexOf('�') !== -1) { try { t = new TextDecoder('windows-1252').decode(u8); } catch (e) { /* keep utf-8 */ } }
    return t.replace(/^﻿/, '');
  }
  // File -> Promise of [{ first, last, email, raw }]
  function readPeopleFile(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(new Error('read')); };
      r.readAsArrayBuffer(file);
    }).then(function (buf) {
      var u8 = new Uint8Array(buf);
      var isZip = u8[0] === 0x50 && u8[1] === 0x4B, isOle = u8[0] === 0xD0 && u8[1] === 0xCF;
      if (isZip || isOle || /\.(xlsx|xlsm|xls|ods)$/i.test(file.name)) return sheetRows(buf).then(rowsToPeople);
      var text = decodeText(buf);
      if (/BEGIN:VCARD/i.test(text)) return parseVCards(text);
      return rowsToPeople(parseDelimited(text));
    });
  }

  // Sort rows into new / already known / skipped, without changing anything.
  function planImport(rows, fileName) {
    var plan = { file: fileName, add: [], known: [], skip: [] };
    var byEmail = {}, inFile = {};
    db.people.forEach(function (p) { if (p.email) byEmail[p.email.toLowerCase()] = p; });
    rows.forEach(function (r) {
      if (!r.email) { if (r.first || r.last || r.raw) plan.skip.push({ row: r, why: 'No email' }); return; }
      if (!EMAIL_RE.test(r.email)) { plan.skip.push({ row: r, why: 'Email not valid' }); return; }
      var k = r.email.toLowerCase();
      if (inFile[k]) { // same email twice in the file: keep one, fill its blank names
        var x = inFile[k];
        if (!x.row.first) x.row.first = r.first;
        if (!x.row.last) x.row.last = r.last;
        return;
      }
      var p = byEmail[k];
      if (!p) { // a known person with this exact name and no email yet
        p = db.people.filter(function (q) { return !q.email && (r.first || r.last) && samePerson(q, r.first, r.last); })[0];
      }
      var entry = { row: r, person: p || null };
      inFile[k] = entry;
      (p ? plan.known : plan.add).push(entry);
    });
    return plan;
  }
  function knownChanges(e) {
    var p = e.person, r = e.row, out = [];
    if (!p.first && r.first) out.push('first name');
    if (!p.last && r.last) out.push('last name');
    if (!p.email) out.push('email');
    return out;
  }
  function applyImport(plan) {
    var added = 0, updated = 0;
    plan.add.forEach(function (e) {
      db.people.push({ id: uid(), first: e.row.first, last: e.row.last, email: e.row.email });
      added++;
    });
    plan.known.forEach(function (e) {
      var p = e.person, ch = false;
      if (!p.first && e.row.first) { p.first = e.row.first; ch = true; }
      if (!p.last && e.row.last) { p.last = e.row.last; ch = true; }
      if (!p.email) { p.email = e.row.email; ch = true; }
      if (ch) updated++;
    });
    if (added || updated) changed();
    return { added: added, updated: updated };
  }

  var importInput = document.getElementById('importFile');
  importInput.addEventListener('change', function () {
    var file = importInput.files && importInput.files[0];
    importInput.value = '';
    if (!file) return;
    toast('Reading ' + file.name + '…');
    readPeopleFile(file).then(function (rows) {
      if (!rows.length) { toast('No people found in that file'); return; }
      document.getElementById('toast').classList.remove('on');
      pendingImport = planImport(rows, file.name);
      if (location.hash === '#/import') route(); else go('#/import');
    }, function (e) {
      toast(/xlsx/.test(String(e && e.message)) ? 'Excel files need xlsx.mini.min.js next to the app' : 'Could not read that file');
    });
  });

  function screenImport() {
    var plan = pendingImport;
    if (!plan) return go('#/people', true);
    chrome({ title: 'Import people', back: '#/people', backLabel: 'People', tab: 'people' });
    var updates = plan.known.filter(function (e) { return knownChanges(e).length; }).length;
    function item(e, note) {
      var r = e.row;
      return '<li><span class="p-name">' + h(fullName(r)) + '</span><span class="p-email">' + h(r.email) + '</span>' +
        (note ? '<span class="p-count">' + h(note) + '</span>' : '') + '</li>';
    }
    var cap = 200;
    var html = '<p class="form-for" id="importFileName">' + h(plan.file) + '</p>' +
      '<section class="totals imp-totals" aria-label="Import summary">' +
      stat('New', plan.add.length, plan.add.length ? 'good' : '') +
      stat('Already known', plan.known.length) +
      stat('Skipped', plan.skip.length, plan.skip.length ? 'warn' : '') + '</section>' +
      '<div class="actions-top split"><button class="btn primary" data-act="do-import"' + (plan.add.length || updates ? '' : ' disabled') + '>Import</button>' +
      '<button class="btn ghost" data-act="cancel-import">Cancel</button></div>';
    if (plan.add.length) {
      html += '<h2 class="section">New</h2><ul class="people imp" id="impNew">' + plan.add.slice(0, cap).map(function (e) { return item(e); }).join('') +
        (plan.add.length > cap ? '<li class="none">and ' + (plan.add.length - cap) + ' more</li>' : '') + '</ul>';
    }
    if (plan.known.length) {
      html += '<h2 class="section">Already known</h2><ul class="people imp" id="impKnown">' + plan.known.slice(0, cap).map(function (e) {
        var ch = knownChanges(e);
        return item({ row: { first: e.person.first || e.row.first, last: e.person.last || e.row.last, email: e.person.email || e.row.email } }, ch.length ? 'adds ' + ch.join(', ') : 'no change');
      }).join('') + '</ul>';
    }
    if (plan.skip.length) {
      html += '<h2 class="section">Skipped</h2><ul class="people imp skip" id="impSkip">' + plan.skip.slice(0, cap).map(function (s) {
        return '<li><span class="p-name">' + h(shorten(s.row.raw || fullName(s.row), 70)) + '</span><span class="p-count">' + h(s.why) + '</span></li>';
      }).join('') + '</ul>';
    }
    app.innerHTML = html;
  }

  /* ---------- clipboard ---------- */

  function copyText(text) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '0'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove();
      return ok;
    }
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  }

  /* ---------- events ---------- */

  app.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act],[data-toggle]');
    var menu = document.getElementById('addMenu');
    if (menu && !menu.hidden && !e.target.closest('.add-wrap')) {
      menu.hidden = true;
      app.querySelector('[data-act=add-menu]').setAttribute('aria-expanded', 'false');
    }
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'add-menu' && menu) {
      menu.hidden = !menu.hidden;
      el.setAttribute('aria-expanded', String(!menu.hidden));
      return;
    }
    if (act === 'refresh') return checkUpdate(true);
    if (act === 'backup') return backup();
    if (act === 'snooze') { db.snoozeUntil = Date.now() + 3 * DAY; persist(); var n = document.getElementById('backupNotice'); if (n) n.remove(); return; }
    if (act === 'restore') return fileInput.click();
    if (act === 'import') return importInput.click();
    if (act === 'cancel-import') { pendingImport = null; return go('#/people', true); }
    if (act === 'do-import' && pendingImport) {
      var res = applyImport(pendingImport);
      pendingImport = null;
      toast('Imported ' + res.added + (res.added === 1 ? ' person' : ' people') + (res.updated ? ', updated ' + res.updated : ''));
      return go('#/people', true);
    }
    if (act === 'erase') {
      if (!confirm('Erase all shows, tickets and people from this device?')) return;
      if (!confirm('Are you sure? This cannot be undone unless you have a backup file.')) return;
      db = blank(); persist(); toast('Everything erased'); go('#/', true); route(); return;
    }
    var showId = currentShowId();
    if (act === 'copy-unpaid' && showId) {
      var emails = uniqueEmails(ticketsFor(showId).filter(function (x) { return !x.paid && !x.outside; }));
      if (!emails.length) return toast('No unpaid emails');
      var text = emails.join(', ');
      copyText(text).then(function (ok) {
        if (ok) toast('Copied ' + emails.length + (emails.length === 1 ? ' email' : ' emails'));
        else window.prompt('Copy these emails:', text);
      });
      return;
    }
    var wi = el.closest('[data-wait]');
    var wEntry = wi && findWait(wi.getAttribute('data-wait'));
    if (wEntry && (act === 'email-offer' || act === 'mark-offered')) {
      if (act === 'mark-offered') e.preventDefault();
      markOffered(wEntry);
      setTimeout(function () { rerenderShow(wEntry.showId); }, act === 'email-offer' ? 300 : 0);
      if (act === 'mark-offered') toast('Marked offered');
      return;
    }
    if (wEntry && act === 'accept') {
      if (acceptWait(wEntry)) rerenderShow(wEntry.showId);
      return;
    }
    if (wEntry && act === 'decline') {
      wEntry.status = 'declined';
      changed();
      toast(fullName(wEntry) + ' declined');
      rerenderShow(wEntry.showId);
      return;
    }
    if (act === 'list-mail' && showId) {
      var ls = findShow(showId);
      if (ls) openListMail(ls);
      return;
    }
    if (act === 'soldout-mail' && showId) {
      var so = findShow(showId), sl = priceLevel(so, el.getAttribute('data-lvl'));
      if (so && sl) openSoldOut(so, sl);
      return;
    }
    if (act === 'show-match') {
      var wl = document.getElementById('waitlist');
      if (wl) wl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    var tf = el.getAttribute('data-toggle');
    if (tf) {
      var li = el.closest('.ticket');
      var t = li && findTicket(li.getAttribute('data-id'));
      if (!t) return;
      t[tf] = !t[tf];
      changed();
      rerenderShow(t.showId);
      return;
    }
  });

  app.addEventListener('change', function (e) {
    if (e.target.id !== 'listFilter') return;
    var id = currentShowId();
    view.filter = listOf(e.target.value)[0];
    if (id) renderTickets(id);
  });

  app.addEventListener('input', function (e) {
    if (e.target.id === 'search') {
      view.search = e.target.value;
      var id = currentShowId();
      if (id) renderTickets(id);
    }
    if (e.target.classList.contains('bad')) e.target.classList.remove('bad');
  });

  function rerenderShow(showId) {
    var y = window.scrollY;
    screenShow(showId);
    window.scrollTo(0, y);
  }

  function currentShowId() {
    var m = location.hash.match(/^#\/show\/([^/]+)/);
    return m ? decodeURIComponent(m[1]) : null;
  }

  /* ---------- router ---------- */

  function route() {
    var parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
    var a = parts[0] || '';
    closeSheet();
    window.scrollTo(0, 0);
    if (a === 'new-show') return screenShowForm(null);
    if (a === 'show' && parts[1]) {
      if (parts[2] === 'edit') return screenShowForm(parts[1], 'edit');
      if (parts[2] === 'duplicate') return screenShowForm(parts[1], 'duplicate');
      if (parts[2] === 'print') return screenPrint(parts[1]);
      if (parts[2] === 'wait') return screenWaitForm(parts[1], parts[3] === 'new' ? null : parts[3]);
      if (parts[2] === 'ticket') return screenTicketForm(parts[1], parts[3] === 'new' ? null : parts[3]);
      if (parts[2] === 'sell') return parts[3] === 'new' ? screenTicketForm(parts[1], null, 'outside') : screenSell(parts[1]);
      return screenShow(parts[1]);
    }
    if (a === 'people') return screenPeople();
    if (a === 'import') return screenImport();
    if (a === 'person' && parts[1]) return screenPerson(parts[1]);
    if (a === 'more') return screenMore();
    return screenShows();
  }

  /* ---------- updates ---------- */

  // version.txt is fetched past every cache; a different version reloads the page under a new
  // ?r= address so the browser can't reuse the old index.html (which names app.js?v=<version>)
  function reloadFresh(v) {
    location.replace(location.pathname + '?r=' + encodeURIComponent(v || Date.now()) + location.hash);
  }
  function checkUpdate(manual) {
    return fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.text();
    }).then(function (t) {
      var v = t.trim();
      if (v && v !== VERSION) {
        // auto: one reload per new version per session, so a half-updated site can't loop
        var k = KEY + '.reloaded';
        if (!manual) { try { if (sessionStorage.getItem(k) === v) return; sessionStorage.setItem(k, v); } catch (e) { return; } }
        if (manual) toast('Updating…');
        reloadFresh(v);
      }
      else if (manual) toast('Up to date (version ' + VERSION + ')');
    }).catch(function () {
      if (manual) reloadFresh();
    });
  }
  checkUpdate(false);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) checkUpdate(false); });

  // Save lives at the top right: a form's main submit button moves into the header bar
  // (a type=submit button with form="<id>" submits that form from outside it)
  function syncSave() {
    var bs = document.getElementById('barSave');
    var sub = document.querySelector('#app form[id] .form-actions button[type=submit]');
    if (!sub) {
      var cur = bs.getAttribute('form');
      if (!(cur && document.querySelector('#app form#' + cur))) { bs.hidden = true; bs.removeAttribute('form'); }
      return;
    }
    bs.textContent = sub.textContent;
    bs.setAttribute('form', sub.form.id);
    bs.hidden = false;
    sub.remove();
  }
  new MutationObserver(syncSave).observe(document.getElementById('app'), { childList: true, subtree: true });
  syncSave();

  window.addEventListener('hashchange', route);
  // pick up changes made in another tab
  window.addEventListener('storage', function (e) { if (e.key === KEY) { db = load(); route(); } });
  route();
})();
