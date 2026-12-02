/* Show Tickets — all data stays in this browser (localStorage). */
(function () {
  'use strict';

  var KEY = 'showTickets.v1';
  var VERSION = '20261202a';
  var DAY = 86400000;
  var WAIT_STATUS = { waiting: 'Waiting', offered: 'Offered', accepted: 'Accepted', declined: 'Declined' };
  var app = document.getElementById('app');

  /* ---------- storage ---------- */

  var storageOk = true;
  try {
    localStorage.setItem(KEY + '.probe', '1');
    localStorage.removeItem(KEY + '.probe');
  } catch (e) { storageOk = false; }

  function blank() {
    return { version: 1, shows: [], tickets: [], people: [], waitlist: [], lastBackup: null, lastChange: null, snoozeUntil: null };
  }

  function normalize(d) {
    var s = blank();
    if (!d || typeof d !== 'object') return s;
    s.shows = Array.isArray(d.shows) ? d.shows.filter(Boolean).map(function (x) {
      return { id: str(x.id) || uid(), name: str(x.name), date: str(x.date), time: str(x.time), location: str(x.location), created: num(x.created) || Date.now() };
    }) : [];
    s.tickets = Array.isArray(d.tickets) ? d.tickets.filter(Boolean).map(function (t) {
      return {
        id: str(t.id) || uid(), showId: str(t.showId), personId: str(t.personId),
        first: str(t.first), last: str(t.last), email: str(t.email),
        qty: Math.max(1, Math.round(num(t.qty) || 1)), price: Math.max(0, num(t.price)),
        paid: !!t.paid, printed: !!t.printed, handed: !!t.handed, sell: !!t.sell,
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
        notes: str(w.notes), created: num(w.created) || Date.now()
      };
    }) : [];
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
    var t = { sold: 0, collected: 0, owed: 0, printed: 0, handed: 0, sell: 0, entries: list.length };
    list.forEach(function (x) {
      var amt = x.qty * x.price;
      t.sold += x.qty;
      if (x.paid) t.collected += amt; else t.owed += amt;
      if (x.printed) t.printed += x.qty;
      if (x.handed) t.handed += x.qty;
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
      (s.location ? '<div class="show-where">' + h(s.location) + '</div>' : '') +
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
  var lastShowId = null;

  function screenShow(id) {
    var s = findShow(id);
    if (!s) return go('#/', true);
    if (lastShowId !== id) { view.filter = 'all'; view.search = ''; lastShowId = id; }
    chrome({ title: s.name || 'Show', back: '#/', backLabel: 'Shows', tab: 'shows' });
    var all = ticketsFor(id);
    var t = totals(all);
    var unpaidEmails = uniqueEmails(all.filter(function (x) { return !x.paid; }));

    var html = '<section class="show-head">' +
      '<div class="show-when big">' + h(when(s) || 'No date yet') + '</div>' +
      (s.location ? '<div class="show-where">' + h(s.location) + '</div>' : '') +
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
      stat('Handed out', t.handed + ' of ' + t.sold) +
      stat('For sale', t.sell, t.sell ? 'sale' : '') +
      '</section>';

    var waits = waitFor(id);
    var active = waits.filter(function (w) { return w.status === 'waiting' || w.status === 'offered'; });
    if (t.sell && active.length) {
      html += '<button type="button" class="match" data-act="show-match">' +
        '<span><strong>' + t.sell + (t.sell === 1 ? ' ticket' : ' tickets') + ' for sale</strong> · ' +
        active.length + (active.length === 1 ? ' person' : ' people') + ' on waitlist</span><span class="match-go">See</span></button>';
    }

    html += '<div class="actions-top split">' +
      '<a class="btn primary" href="#/show/' + h(id) + '/ticket/new">Add ticket</a>' +
      '<button class="btn" data-act="copy-unpaid"' + (unpaidEmails.length ? '' : ' disabled') + '>Copy unpaid emails</button>' +
      '</div>';

    html += '<h2 class="section">Tickets</h2>';
    if (all.length) {
      html += '<div class="find">' +
        '<input type="search" id="search" placeholder="Search names, emails, notes" value="' + h(view.search) + '" autocomplete="off" aria-label="Search tickets">' +
        '<div class="chips" role="group" aria-label="Filter">' +
        chip('all', 'All') + chip('unpaid', 'Not paid') + chip('unprinted', 'Not printed') + chip('unhanded', 'Not handed out') + chip('sell', 'Wants to sell') +
        '</div></div><div id="ticketList"></div>';
    } else {
      html += '<div class="empty small"><p>No tickets yet.</p></div>';
    }

    html += waitlistSection(s, waits);
    app.innerHTML = html;
    if (all.length) renderTickets(id);
  }

  function stat(label, value, cls) {
    return '<div class="stat ' + (cls || '') + '"><div class="stat-v">' + h(value) + '</div><div class="stat-l">' + h(label) + '</div></div>';
  }
  function chip(key, label) {
    return '<button type="button" class="chip' + (view.filter === key ? ' on' : '') + '" data-filter="' + key + '" aria-pressed="' + (view.filter === key) + '">' + label + '</button>';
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
      if (view.filter === 'unpaid' && t.paid) return false;
      if (view.filter === 'unprinted' && t.printed) return false;
      if (view.filter === 'unhanded' && t.handed) return false;
      if (view.filter === 'sell' && !t.sell) return false;
      if (!q.length) return true;
      var hay = (t.first + ' ' + t.last + ' ' + t.email + ' ' + t.notes).toLowerCase();
      return q.every(function (w) { return hay.indexOf(w) !== -1; });
    }).sort(byName);
  }

  function renderTickets(showId) {
    var box = document.getElementById('ticketList');
    if (!box) return;
    var list = filteredTickets(showId);
    if (!list.length) { box.innerHTML = '<p class="none">No matching tickets.</p>'; return; }
    box.innerHTML = '<ul class="tickets">' + list.map(ticketRow).join('') + '</ul>';
  }

  function ticketRow(t) {
    var amount = t.qty > 1 ? t.qty + ' × ' + money(t.price) + ' = <strong>' + money(t.qty * t.price) + '</strong>'
      : '1 ticket · <strong>' + money(t.price) + '</strong>';
    var band = '';
    if (t.sell) {
      band = '<div class="sell-band"><span class="sell-tag">Wants to sell</span><span class="sell-acts">' +
        '<button type="button" class="sell-btn quiet" data-toggle="sell">Not selling</button></span></div>';
    }
    return '<li class="ticket' + (t.sell ? ' selling' : '') + '" data-id="' + h(t.id) + '">' + band +
      '<a class="ticket-main" href="#/show/' + h(t.showId) + '/ticket/' + h(t.id) + '">' +
      '<div class="ticket-name">' + h(fullName(t)) + '</div>' +
      '<div class="ticket-amt">' + amount + '</div>' +
      (t.email ? '<div class="ticket-email">' + h(t.email) + '</div>' : '') +
      (t.notes ? '<div class="ticket-notes">' + h(t.notes) + '</div>' : '') +
      '</a><div class="toggles">' +
      toggle(t, 'paid', 'Paid', 'Not paid') + toggle(t, 'printed', 'Printed', 'Not printed') + toggle(t, 'handed', 'Handed out', 'Not handed out') +
      '</div></li>';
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
    var data = s ? { name: s.name, date: dup ? '' : s.date, time: s.time, location: s.location } : { name: '', date: '', time: '', location: '' };
    var title = dup ? 'Duplicate show' : s ? 'Edit show' : 'New show';
    chrome({ title: title, back: s ? '#/show/' + id : '#/', backLabel: s ? 'Show' : 'Shows', tab: 'shows' });
    app.innerHTML = '<form class="form" id="showForm" novalidate>' +
      (dup ? '<p class="hint">Same show on another date. Tickets are not copied.</p>' : '') +
      field('Name of show', '<input name="name" required autocomplete="off" value="' + h(data.name) + '">') +
      '<div class="two">' +
      field('Date', '<input type="date" name="date" value="' + h(data.date) + '">') +
      field('Time', '<input type="time" name="time" value="' + h(data.time) + '">') +
      '</div>' +
      field('Location', '<input name="location" autocomplete="off" value="' + h(data.location) + '">') +
      '<div class="form-actions"><button class="btn primary" type="submit">' + (dup ? 'Create show' : 'Save') + '</button>' +
      '<button class="btn ghost" type="button" data-act="cancel">Cancel</button></div>' +
      (s && !dup ? '<div class="danger-zone"><button class="btn danger" type="button" data-act="delete-show">Delete this show</button></div>' : '') +
      '</form>';
    var f = document.getElementById('showForm');
    if (!s || dup) setTimeout(function () { (dup ? f.date : f.name).focus(); }, 50);
    f.onsubmit = function (e) {
      e.preventDefault();
      var name = str(f.name.value);
      if (!name) { f.name.focus(); f.name.classList.add('bad'); toast('Please enter the name of the show'); return; }
      var rec = (s && !dup) ? s : { id: uid(), created: Date.now() };
      rec.name = name; rec.date = str(f.date.value); rec.time = str(f.time.value); rec.location = str(f.location.value);
      if (!(s && !dup)) db.shows.push(rec);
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

  function field(label, control, extra) {
    return '<label class="field' + (extra ? ' ' + extra : '') + '"><span class="label">' + label + '</span>' + control + '</label>';
  }

  function screenTicketForm(showId, ticketId) {
    var s = findShow(showId);
    if (!s) return go('#/', true);
    var t = ticketId ? findTicket(ticketId) : null;
    if (ticketId && !t) return go('#/show/' + showId, true);
    var d = t || { first: '', last: '', email: '', qty: 1, price: lastPrice(showId), paid: false, printed: false, handed: false, sell: false, notes: '', personId: '' };
    chrome({ title: t ? 'Edit ticket' : 'New ticket', back: '#/show/' + showId, backLabel: 'Show', tab: 'shows' });
    app.innerHTML = '<form class="form" id="ticketForm" novalidate autocomplete="off">' +
      '<p class="form-for">' + h(s.name) + (s.date ? ' · ' + h(fmtDate(s.date)) : '') + '</p>' +
      '<div class="name-wrap">' +
      '<div class="two">' +
      field('First name', '<input name="first" autocomplete="off" autocapitalize="words" value="' + h(d.first) + '">') +
      field('Last name', '<input name="last" autocomplete="off" autocapitalize="words" value="' + h(d.last) + '">') +
      '</div><div class="suggest" id="suggest" role="listbox" hidden></div></div>' +
      field('Email', '<input type="email" name="email" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" value="' + h(d.email) + '">') +
      '<div class="two">' +
      field('Number of tickets', '<div class="stepper"><button type="button" data-step="-1" aria-label="One fewer">−</button>' +
        '<input name="qty" type="number" inputmode="numeric" min="1" step="1" value="' + h(d.qty) + '"><button type="button" data-step="1" aria-label="One more">+</button></div>') +
      field('Price per ticket', '<div class="money-in"><span>$</span><input name="price" inputmode="decimal" placeholder="0" value="' + h(priceInput(d.price)) + '"></div>') +
      '</div>' +
      '<div class="total-line">Total <strong id="totalOut"></strong></div>' +
      '<div class="field"><span class="label">Status</span><div class="seg" role="radiogroup">' +
      '<label><input type="radio" name="paid" value="0"' + (d.paid ? '' : ' checked') + '><span>Not yet paid</span></label>' +
      '<label><input type="radio" name="paid" value="1"' + (d.paid ? ' checked' : '') + '><span>Paid</span></label></div></div>' +
      '<label class="check"><input type="checkbox" name="printed"' + (d.printed ? ' checked' : '') + '><span>Ticket printed</span></label>' +
      '<label class="check"><input type="checkbox" name="handed"' + (d.handed ? ' checked' : '') + '><span>Ticket handed out</span></label>' +
      '<label class="check sell"><input type="checkbox" name="sell"' + (d.sell ? ' checked' : '') + '><span>Can\u2019t make it, wants to sell</span></label>' +
      field('Notes', '<textarea name="notes" rows="2" placeholder="Optional">' + h(d.notes) + '</textarea>') +
      '<div class="form-actions"><button class="btn primary" type="submit">Save</button>' +
      (t ? '' : '<button class="btn" type="button" data-act="save-another">Save and add another</button>') +
      '<button class="btn ghost" type="button" data-act="cancel">Cancel</button></div>' +
      (t ? '<div class="danger-zone"><button class="btn danger" type="button" data-act="delete-ticket">Delete this ticket</button></div>' : '') +
      '</form>';

    var f = document.getElementById('ticketForm');
    var who = nameLookup(f, d.personId, function () { if (!t) f.qty.focus(); });

    function updateTotal() {
      var q = Math.max(1, Math.round(num(f.qty.value) || 1));
      document.getElementById('totalOut').textContent = money(q * parsePrice(f.price.value));
    }
    f.price.addEventListener('input', updateTotal);
    wireStepper(f, updateTotal);
    updateTotal();
    if (!t) setTimeout(function () { f.first.focus(); }, 50);

    function save(another) {
      var first = str(f.first.value), last = str(f.last.value);
      if (!first && !last) { f.first.focus(); f.first.classList.add('bad'); toast('Please enter a name'); return; }
      var rec = t || { id: uid(), showId: showId, created: Date.now() };
      rec.first = first; rec.last = last; rec.email = str(f.email.value);
      rec.qty = Math.max(1, Math.round(num(f.qty.value) || 1));
      rec.price = parsePrice(f.price.value);
      rec.paid = f.querySelector('input[name=paid]:checked').value === '1';
      rec.printed = f.printed.checked; rec.handed = f.handed.checked;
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
    var d = w || { first: '', last: '', email: '', qty: 1, added: todayStr(), notes: '', personId: '' };
    chrome({ title: w ? 'Waitlist entry' : 'Add to waitlist', back: '#/show/' + showId, backLabel: 'Show', tab: 'shows' });
    app.innerHTML = '<form class="form" id="waitForm" novalidate autocomplete="off">' +
      '<p class="form-for">' + h(s.name) + (s.date ? ' · ' + h(fmtDate(s.date)) : '') + '</p>' +
      nameFields(d) +
      '<div class="two">' + qtyField('Number wanted', d.qty) +
      field('Date added', '<input type="date" name="added" value="' + h(d.added) + '">') + '</div>' +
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
    if (!w) setTimeout(function () { f.first.focus(); }, 50);
    f.onsubmit = function (e) {
      e.preventDefault();
      var first = str(f.first.value), last = str(f.last.value);
      if (!first && !last) { f.first.focus(); f.first.classList.add('bad'); toast('Please enter a name'); return; }
      var rec = w || { id: uid(), showId: showId, created: Date.now() };
      rec.first = first; rec.last = last; rec.email = str(f.email.value);
      rec.qty = Math.max(1, Math.round(num(f.qty.value) || 1));
      rec.added = str(f.added.value) || todayStr();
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
    var firstWaiting = active.filter(function (w) { return w.status === 'waiting'; })[0];
    var html = '<section class="waitlist" id="waitlist"><div class="wl-head"><h2 class="section">Waitlist' +
      (active.length ? ' <span class="count" id="waitCount">' + active.length + '</span>' : '') + '</h2>' +
      '<a class="btn small" href="#/show/' + h(id) + '/wait/new">Add to waitlist</a></div>';
    if (active.length) {
      html += '<ol class="wl">' + active.map(function (w, i) {
        var acts = '';
        if (w.status === 'offered') {
          acts = '<div class="wl-acts"><button type="button" class="btn small primary" data-act="accept">Accepted</button>' +
            '<button type="button" class="btn small" data-act="decline">Declined</button></div>';
        } else if (w === firstWaiting) {
          acts = '<div class="wl-acts">' +
            (w.email ? '<a class="btn small primary" data-act="email-offer" href="' + h(offerMailto(s, w)) + '">Email offer</a>' : '') +
            '<button type="button" class="btn small" data-act="mark-offered">Mark offered</button></div>';
        }
        return '<li class="wl-item ' + w.status + '" data-wait="' + h(w.id) + '"><span class="wl-n">' + (i + 1) + '</span>' +
          '<div class="wl-body"><a class="wl-main" href="#/show/' + h(id) + '/wait/' + h(w.id) + '">' +
          '<span class="wl-name">' + h(fullName(w)) +
          (w.status === 'offered' ? '<span class="wl-status offered">Offered ' + h(fmtDate(w.offered, false)) + '</span>' : '') + '</span>' +
          '<span class="wl-meta">Wants ' + w.qty + ' · added ' + h(fmtDate(w.added, false)) + '</span>' +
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

  function offerPrice(showId) {
    var sale = forSale(showId)[0];
    return sale ? sale.price : lastPrice(showId);
  }

  function offerMailto(s, w) {
    var price = offerPrice(s.id);
    var subject = 'Ticket available: ' + s.name + (s.date ? ' (' + fmtDate(s.date) + ')' : '');
    var lines = [
      'Hello ' + (w.first || fullName(w)) + ',',
      '',
      'A ticket has become available for ' + s.name + '.',
      ''
    ];
    if (when(s)) lines.push('When: ' + when(s));
    if (s.location) lines.push('Where: ' + s.location);
    if (price) lines.push('Price: ' + money(price) + ' per ticket');
    lines.push('You asked for: ' + w.qty + (w.qty === 1 ? ' ticket' : ' tickets'));
    lines.push('', 'Would you like it? Please reply to let me know.', '', 'Thank you');
    return 'mailto:' + encodeURIComponent(w.email).replace(/%40/g, '@') +
      '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(lines.join('\r\n'));
  }

  function markOffered(w) {
    w.status = 'offered';
    w.offered = todayStr();
    changed();
  }

  // Offered person said yes: transfer the oldest for-sale ticket to them, or add a new ticket.
  function acceptWait(w) {
    var sale = forSale(w.showId)[0];
    var msg = sale
      ? 'Give ' + fullName(sale) + '’s ' + (sale.qty === 1 ? 'ticket' : sale.qty + ' tickets') + ' (for sale) to ' + fullName(w) + '?\n\nIt becomes ' + fullName(w) + '’s ticket, not yet paid.'
      : 'Add ' + (w.qty === 1 ? 'a ticket' : w.qty + ' tickets') + ' for ' + fullName(w) + '?\n\nStatus: not yet paid.';
    if (!confirm(msg)) return false;
    if (sale) {
      var from = fullName(sale);
      sale.first = w.first; sale.last = w.last; sale.email = w.email; sale.personId = w.personId;
      sale.paid = false; sale.printed = false; sale.handed = false; sale.sell = false;
      sale.notes = 'From ' + from + (w.notes ? '. ' + w.notes : '');
      sale.created = Date.now();
      sale.personId = upsertPerson(sale);
    } else {
      var rec = {
        id: uid(), showId: w.showId, personId: w.personId, first: w.first, last: w.last, email: w.email,
        qty: w.qty, price: lastPrice(w.showId), paid: false, printed: false, handed: false, sell: false,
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
    var list = ticketsFor(showId).sort(function (a, b) { return b.created - a.created; });
    return list.length ? list[0].price : 0;
  }

  function screenPrint(id) {
    var s = findShow(id);
    if (!s) return go('#/', true);
    chrome({ title: 'Print list', back: '#/show/' + id, backLabel: 'Show', tab: 'shows', print: true, docTitle: s.name + ' – tickets' });
    var list = ticketsFor(id).sort(byName);
    var t = totals(list);
    var waits = waitFor(id);
    var mark = function (b) { return b ? '<span class="pmark yes">✓</span>' : '<span class="pmark"></span>'; };
    app.innerHTML = '<div class="print-tools"><button class="btn primary" data-act="print">Print</button>' +
      '<a class="btn ghost" href="#/show/' + h(id) + '">Done</a></div>' +
      '<article class="print-sheet" id="printSheet">' +
      '<h2>' + h(s.name) + '</h2>' +
      '<p class="p-when">' + h(when(s)) + (s.location ? ' · ' + h(s.location) : '') + '</p>' +
      '<p class="p-tot">' + t.sold + ' tickets · Collected ' + money(t.collected) + ' · Owed ' + money(t.owed) +
      ' · Printed ' + t.printed + ' · Handed out ' + t.handed + (t.sell ? ' · For sale ' + t.sell : '') + '</p>' +
      (list.length ? '<table><thead><tr><th>Name</th><th>Email</th><th class="n">Qty</th><th class="n">Total</th><th class="c">Paid</th><th class="c">Printed</th><th class="c">Handed out</th><th>Notes</th></tr></thead><tbody>' +
        list.map(function (x) {
          return '<tr><td>' + h(x.last ? x.last + ', ' + x.first : x.first) + (x.sell ? '<div class="p-sell">Wants to sell</div>' : '') + '</td><td class="em">' + h(x.email) + '</td><td class="n">' + x.qty +
            '</td><td class="n">' + money(x.qty * x.price) + '</td><td class="c">' + mark(x.paid) + '</td><td class="c">' + mark(x.printed) +
            '</td><td class="c">' + mark(x.handed) + '</td><td>' + h(x.notes) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<p>No tickets.</p>') +
      (waits.length ? '<h3>Waitlist</h3><table class="p-wait"><thead><tr><th class="n">#</th><th>Name</th><th>Email</th><th class="n">Wants</th><th>Added</th><th>Status</th></tr></thead><tbody>' +
        waits.map(function (w, i) {
          return '<tr><td class="n">' + (i + 1) + '</td><td>' + h(fullName(w)) + '</td><td class="em">' + h(w.email) + '</td><td class="n">' + w.qty +
            '</td><td>' + h(fmtDate(w.added, false)) + '</td><td>' + WAIT_STATUS[w.status] + (w.status === 'offered' && w.offered ? ' ' + h(fmtDate(w.offered, false)) : '') + '</td></tr>';
        }).join('') + '</tbody></table>' : '') +
      '</article>';
    app.querySelector('[data-act=print]').onclick = function () { window.print(); };
  }

  function screenPeople() {
    chrome({ title: 'People', tab: 'people' });
    var html = '<div class="actions-top"><a class="btn wide" href="#/person/new">Add a person</a></div>';
    if (!db.people.length) {
      html += '<div class="empty small"><p>No people yet. They appear here as you add tickets.</p></div>';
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
    html += '<section class="panel"><h2>On this device</h2><ul class="facts">' +
      '<li><span>Shows</span><strong>' + db.shows.length + '</strong></li>' +
      '<li><span>Ticket entries</span><strong>' + db.tickets.length + '</strong></li>' +
      '<li><span>People</span><strong>' + db.people.length + '</strong></li>' +
      '<li><span>Waitlist entries</span><strong>' + db.waitlist.length + '</strong></li></ul></section>';
    html += '<section class="panel quiet"><button class="btn danger wide" data-act="erase">Erase everything</button></section>';
    html += '<p class="version">Show Tickets · version ' + VERSION + '</p>';
    app.innerHTML = html;
  }

  /* ---------- backup / restore ---------- */

  function backup() {
    var stamp = todayStr();
    db.lastBackup = Date.now();
    var payload = JSON.stringify({ app: 'Show Tickets', exported: new Date().toISOString(), version: 1, shows: db.shows, tickets: db.tickets, people: db.people, waitlist: db.waitlist }, null, 2);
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
    var el = e.target.closest('[data-act],[data-toggle],[data-filter]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'backup') return backup();
    if (act === 'snooze') { db.snoozeUntil = Date.now() + 3 * DAY; persist(); var n = document.getElementById('backupNotice'); if (n) n.remove(); return; }
    if (act === 'restore') return fileInput.click();
    if (act === 'erase') {
      if (!confirm('Erase all shows, tickets and people from this device?')) return;
      if (!confirm('Are you sure? This cannot be undone unless you have a backup file.')) return;
      db = blank(); persist(); toast('Everything erased'); go('#/', true); route(); return;
    }
    var showId = currentShowId();
    if (act === 'copy-unpaid' && showId) {
      var emails = uniqueEmails(ticketsFor(showId).filter(function (x) { return !x.paid; }));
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
    var fl = el.getAttribute('data-filter');
    if (fl && showId) {
      view.filter = fl;
      Array.prototype.forEach.call(app.querySelectorAll('[data-filter]'), function (c) {
        var on = c.getAttribute('data-filter') === fl;
        c.classList.toggle('on', on);
        c.setAttribute('aria-pressed', on);
      });
      renderTickets(showId);
    }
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
    window.scrollTo(0, 0);
    if (a === 'new-show') return screenShowForm(null);
    if (a === 'show' && parts[1]) {
      if (parts[2] === 'edit') return screenShowForm(parts[1], 'edit');
      if (parts[2] === 'duplicate') return screenShowForm(parts[1], 'duplicate');
      if (parts[2] === 'print') return screenPrint(parts[1]);
      if (parts[2] === 'wait') return screenWaitForm(parts[1], parts[3] === 'new' ? null : parts[3]);
      if (parts[2] === 'ticket') return screenTicketForm(parts[1], parts[3] === 'new' ? null : parts[3]);
      return screenShow(parts[1]);
    }
    if (a === 'people') return screenPeople();
    if (a === 'person' && parts[1]) return screenPerson(parts[1]);
    if (a === 'more') return screenMore();
    return screenShows();
  }

  window.addEventListener('hashchange', route);
  // pick up changes made in another tab
  window.addEventListener('storage', function (e) { if (e.key === KEY) { db = load(); route(); } });
  route();
})();
