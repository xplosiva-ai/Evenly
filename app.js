import * as L from './logic.js';
import { icon } from './icons.js';

const KEY = 'evenly.v1';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const today = () => L.toISO(new Date());
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- Device ---------- */
const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let installEvent = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; if (state && tab === 'plan') render(); });

/* ---------- Storage ---------- */
let storageFailed = false;
function load() {
  try { return L.clean(JSON.parse(localStorage.getItem(KEY))); } catch { return null; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); storageFailed = false; } catch { storageFailed = true; }
  if (storageFailed) toast('This phone could not save that. Free some space or leave private browsing.');
}
let state = load();
addEventListener('storage', (e) => { if (e.key === KEY && !sheet.open) { state = load(); render(); } });

/* ---------- Dates in words ---------- */
const fmt = (s, o) => L.toDate(s).toLocaleDateString('en-IN', o);
const short = (s) => fmt(s, { day: 'numeric', month: 'short' });
const long = (s) => fmt(s, { day: 'numeric', month: 'long' });
function dayName(s) {
  const t = today();
  if (s === t) return 'Today';
  if (s === L.addDays(t, -1)) return 'Yesterday';
  if (s === L.addDays(t, 1)) return 'Tomorrow';
  return fmt(s, { weekday: 'short', day: 'numeric', month: 'short', ...(s.slice(0, 4) !== t.slice(0, 4) && { year: 'numeric' }) });
}
function spanName(kind, p) {
  if (kind === 'day') return dayName(p.start);
  if (kind === 'week' && p.end >= today() && p.start <= today()) return 'This week';
  if (kind === 'month' && state.startDay === 1) return fmt(p.start, { month: 'long', year: 'numeric' });
  return `${short(p.start)} to ${short(p.end)}`;
}

/* ---------- State helpers ---------- */
let tab = 'home';
let view = { kind: 'month', date: today() };
let draft = null; // what the open sheet is editing
let first = { step: 0, typed: '', day: 1 };
const catOf = (id) => state.cats.find((c) => c.id === id) || { name: 'Other', icon: 'other' };
const newest = (a, b) => b.date.localeCompare(a.date) || b.ts - a.ts;
function catsFor(t) {
  const uses = {};
  state.entries.slice(-120).forEach((e) => { uses[e.cat] = (uses[e.cat] || 0) + 1; });
  const last = (c) => (c.id === 'other' || c.id === 'otherin' ? 1 : 0);
  return state.cats.filter((c) => c.kind === t && !c.hidden).sort((a, b) => last(a) - last(b) || (uses[b.id] || 0) - (uses[a.id] || 0));
}

/* ---------- Pieces ---------- */
function entryRow(e, withDay) {
  const c = catOf(e.cat);
  const sub = [e.note && e.note !== c.name && c.name, withDay && dayName(e.date)].filter(Boolean).join(', ');
  return `<button class="row" data-act="edit" data-id="${e.id}"><span class="badge">${icon(c.icon)}</span>
    <span class="mid"><b>${esc(e.note || c.name)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
    <span class="n ${e.t === 'in' ? 'in' : ''}">${e.t === 'in' ? '+' : ''}${L.money(e.amt)}</span></button>`;
}
const seg = (act, items, on) => `<div class="seg" role="group">${items.map(([v, l]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === on}">${l}</button>`).join('')}</div>`;
const amountBox = (typed) => `<output class="amount n ${typed ? '' : 'zero'} ${typed.length > 6 ? 'long' : ''}" id="amount">${L.typedLabel(typed)}</output>`;
const keypad = () => `<div class="keys">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']
  .map((k) => `<button type="button" data-key="${k}" ${k === 'back' ? 'aria-label="Delete last digit"' : k === '.' ? 'aria-label="Decimal point"' : ''}>${k === 'back' ? icon('back') : k}</button>`).join('')}</div>`;

/* ---------- Home ---------- */
const TOP = 0.95; // a full tank stops just short of the rim
function homeView() {
  const s = L.summary(state, today());
  const over = s.left < 0;
  const lines = [];
  if (over) lines.push(`You've spent ${L.rupees(s.spent)} of ${L.rupees(s.total)}.`);
  else if (s.todayLeft > 0) lines.push(`You can spend ${L.rupees(s.todayLeft)} ${s.spentToday ? 'more ' : ''}today`);
  else if (s.share > 0 && s.todayLeft === 0) lines.push("You've spent today's share exactly");
  else if (s.share > 0) lines.push(`${L.rupees(-s.todayLeft)} past today's share${s.daysLeft > 1 ? `. Tomorrow's is ${L.rupees(s.tomorrow)}` : ''}`);
  else if (s.reserved > 0) lines.push('What is left is needed for bills');
  else lines.push('Nothing left to spend');

  const pace = Math.abs(s.pace) < 10000 ? 'Right on pace' : `${L.rupees(Math.abs(s.pace))} ${s.pace > 0 ? 'ahead of' : 'behind'} the Today mark`;
  const aside = over ? '' : [pace, s.reserved && `${L.rupees(s.reserved)} kept aside for bills`].filter(Boolean).map((l) => `<p class="aside">${l}</p>`).join('');
  const scale = s.total || 1;
  const y = (left) => `${(1 - Math.min(1, Math.max(0, left / scale)) * TOP) * 100}%`;
  const ticks = Array.from({ length: s.month.days }, (_, i) => i + 1).filter((d) => d !== s.dayNo)
    .map((d) => `<i class="${(s.month.days - d) % 7 === 0 ? 'wk' : ''}" style="top:${y(s.expectedAfter(d))}"></i>`).join('');
  const content = `<div class="ruler">${ticks}<i class="now" style="top:${y(s.expectedAfter(s.dayNo))}"></i><span style="top:max(30px,${y(s.expectedAfter(s.dayNo))})">Today</span></div>
    <div class="read"><span class="lead">${over ? 'Over budget by' : `Left until ${long(s.month.end)}`}</span>
    <strong class="big n ${over ? 'over' : ''}">${L.rupees(Math.abs(s.left))}</strong>
    ${lines.map((l) => `<p class="today">${l}</p>`).join('')}${aside}</div>`;

  const t = today();
  const trio = [['day', 'Today'], ['week', 'This week'], ['month', 'This month']]
    .map(([k, l]) => `<button data-act="open" data-v="${k}"><small>${l}</small><b class="n">${L.rupees(L.spentIn(state.entries, L.periodOf(k, t, state.startDay)))}</b></button>`).join('');
  const recent = [...state.entries].sort(newest).slice(0, 5);
  const past = L.monthHistory(state, t).filter((m) => !m.current);
  tank.target = s.total > 0 ? Math.min(1, Math.max(0, s.left / scale)) * TOP : 0;

  return `<header class="home-top"><h1>${state.startDay === 1 ? fmt(t, { month: 'long' }) : `${short(s.month.start)} to ${short(s.month.end)}`}</h1><span class="soft">${s.daysLeft === 1 ? 'Last day' : `${s.daysLeft} days left`}</span></header>
  <div class="tank" data-act="ripple"><div class="layer">${content}</div><div class="layer wet" aria-hidden="true">${content}</div></div>
  <div class="trio" role="group" aria-label="Spent">${trio}</div>
  ${s.due.length ? `<section style="margin-top:14px"><div class="head"><h2>Bills to pay</h2></div>${s.due.map((b) => `<div class="row"><span class="badge">${icon(catOf(b.cat).icon)}</span>
    <span class="mid"><b>${esc(b.name)}</b><small class="${b.due < t ? 'over' : ''}">${L.money(b.amt)}, ${b.due < t ? `was due ${short(b.due)}` : b.due === t ? 'due today' : `due ${short(b.due)}`}</small></span>
    <button class="pill" data-act="pay" data-id="${b.id}" aria-label="Pay ${esc(b.name)}">Mark paid</button></div>`).join('')}</section>` : ''}
  <section style="margin-top:14px"><div class="head"><h2>Latest entries</h2>${recent.length ? '<button class="link" data-act="open" data-v="month">See all</button>' : ''}</div>
  ${recent.length ? recent.map((e) => entryRow(e, true)).join('') : '<p class="empty">Nothing yet. Tap Add when you next spend something, even a cup of tea.</p>'}</section>
  ${past.length ? `<section style="margin-top:14px"><div class="head"><h2>Past months</h2>${past.length > 2 ? '<button class="link" data-act="tab" data-v="months">See all</button>' : ''}</div>${past.slice(0, 2).map(monthRow).join('')}</section>` : ''}`;
}

/* The tank: the level follows the money, and the wet layer is a second copy of the text clipped to it. */
const tank = { level: 0, target: 0, amp: 0, raf: 0, t0: 0 };
function drawTank(now = 0) {
  const wet = $('.layer.wet');
  if (!wet) return;
  const h = wet.clientHeight;
  const base = (1 - tank.level) * h;
  if (tank.amp < 0.3) { wet.style.clipPath = `inset(${base}px 0 0 0)`; return; }
  const pts = [];
  for (let i = 0; i <= 28; i++) {
    const w = Math.sin(i * 0.42 + now / 210) * tank.amp + Math.sin(i * 0.23 - now / 330) * tank.amp * 0.6;
    pts.push(`${(i / 28) * 100}% ${Math.max(0, base + (tank.level > 0.004 ? w : 0)).toFixed(1)}px`);
  }
  wet.style.clipPath = `polygon(${pts.join(',')},100% 100%,0 100%)`;
}
function settleTank(amp) {
  cancelAnimationFrame(tank.raf);
  if (calm.matches || document.hidden) { tank.level = tank.target; tank.amp = 0; return drawTank(); }
  const from = tank.level;
  const move = Math.abs(tank.target - from);
  if (move < 0.0005 && !amp) return drawTank();
  const peak = Math.min(13, (amp || 0) + move * 60 + (move > 0.0005 ? 4 : 0));
  const dur = 1300;
  let start = 0;
  const tick = (now) => {
    start ||= now;
    const p = Math.min(1, (now - start) / dur);
    tank.level = from + (tank.target - from) * (1 - (1 - p) ** 3);
    tank.amp = p < 1 ? peak * (1 - p) ** 1.4 * Math.min(1, p * 8) : 0;
    drawTank(now);
    if (p < 1) tank.raf = requestAnimationFrame(tick);
  };
  tank.raf = requestAnimationFrame(tick);
}
/* The figure always spans the same line: the typeface widens for small sums and narrows for large ones. */
function fitBig() {
  const all = document.querySelectorAll('.big');
  if (!all.length) return;
  const room = all[0].parentElement.clientWidth + 4;
  const width = (st, size) => { all[0].style.fontStretch = `${st}%`; all[0].style.fontSize = `${size}px`; return all[0].getBoundingClientRect().width; };
  const size = Math.min(104, Math.max(76, innerHeight * 0.125));
  const narrow = width(75, size); const wide = width(125, size);
  let st = 125; let fs = size;
  if (narrow > room) { st = 75; fs = Math.floor(size * (room / narrow)); }
  else if (wide > room) {
    let a = 75; let b = 125;
    for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (width(m, size) > room) b = m; else a = m; }
    st = a;
  }
  all.forEach((el) => { el.style.fontStretch = `${st}%`; el.style.fontSize = `${fs}px`; });
}

/* ---------- Past months ---------- */
function monthRow(m) {
  const name = state.startDay === 1 ? fmt(m.start, { month: 'long', year: 'numeric' }) : `${short(m.start)} to ${short(m.end)} ${m.end.slice(0, 4)}`;
  const end = m.left < 0 ? `<span class="n over">${L.rupees(-m.left)} over</span>` : `<span class="n ${m.current ? '' : 'in'}">${L.rupees(m.left)} ${m.current ? 'left' : 'saved'}</span>`;
  return `<button class="month" data-act="month" data-v="${m.start}"><b>${name}</b>${m.count ? end : '<span class="soft">No entries</span>'}
    ${m.count ? `<small>${m.current ? 'So far, ' : ''}${L.rupees(m.spent)} spent of ${L.rupees(m.total)}</small><span class="bar"><i class="${m.left < 0 ? 'hot' : ''}" style="width:${m.total ? Math.min(100, (m.spent / m.total) * 100) : 100}%"></i></span>` : ''}</button>`;
}
function monthsView() {
  const all = L.monthHistory(state, today());
  return `<header class="title"><button class="back" data-act="tab" data-v="activity">${icon('left')}Activity</button><h1>All months</h1></header>
  ${all.map(monthRow).join('')}
  ${all.length === 1 ? '<p class="empty">When a new month begins, this one stays here with all its entries.</p>' : ''}`;
}

/* ---------- Activity ---------- */
function chart(p, entries) {
  const days = Array.from({ length: p.days }, (_, i) => L.addDays(p.start, i));
  const vals = days.map((d) => entries.reduce((s, e) => s + (e.t === 'out' && e.date === d ? e.amt : 0), 0));
  if (!vals.some(Boolean)) return '';
  const { max, cut } = L.barScale(vals);
  const wk = p.days === 7;
  const top = Math.max(...vals);
  const small = (v) => (v >= 1e7 ? `₹${+(v / 1e7).toFixed(1)}L` : v >= 1e6 ? `₹${Math.round(v / 1e5)}k` : L.rupees(v));
  const t = today();
  return `<div class="chart"><div class="bars ${wk ? 'wk' : ''}">${days.map((d, i) => `<button data-act="day" data-v="${d}" ${d > t ? 'disabled' : ''} aria-label="${dayName(d)}, ${L.money(vals[i])} spent">${
    vals[i] && (wk || i === vals.indexOf(top)) ? `<span>${small(vals[i])}</span>` : ''}<i class="${cut && vals[i] === top ? 'cut' : ''}" style="height:${vals[i] ? Math.max(3, Math.min(1, vals[i] / max) * 104) : 0}px"></i></button>`).join('')}</div>
    <div class="axis" aria-hidden="true">${days.map((d, i) => `<span class="${d === t ? 'now' : ''}">${wk ? fmt(d, { weekday: 'short' }) : i % 7 === 0 ? L.toDate(d).getDate() : ''}</span>`).join('')}</div></div>`;
}
function activityView() {
  const p = L.periodOf(view.kind, view.date, state.startDay);
  const entries = L.inSpan(state.entries, p).sort(newest);
  const spent = L.spentIn(entries, p);
  const got = L.receivedIn(entries, p);
  const t = today();
  const cats = L.byCategory(entries);
  const top = cats[0]?.amt || 1;
  let line = '';
  if (view.kind === 'month') {
    const b = L.budgetFor(state.budgets, p);
    const extra = entries.reduce((s, e) => s + (e.toBudget ? e.amt : 0), 0);
    line = spent > b + extra ? `<span class="over">${L.money(spent - b - extra)} over the ${L.money(b + extra)} budget</span>` : `spent of ${L.money(b + extra)}`;
  } else if (view.kind === 'week' && spent) {
    const n = Math.min(7, L.daysBetween(p.start, t) + 1);
    line = `spent, about ${L.rupees(spent / n)} a day`;
  } else line = 'spent';

  let last = '';
  const list = entries.map((e) => {
    const head = e.date !== last && view.kind !== 'day'
      ? `<div class="day"><span>${dayName(e.date)}</span><span class="n">${L.money(L.spentIn(entries, { start: e.date, end: e.date }))}</span></div>` : '';
    last = e.date;
    return head + entryRow(e);
  }).join('');

  return `<header class="title split"><h1>Activity</h1><button class="link" data-act="tab" data-v="months">All months</button></header>
  <div class="pad">${seg('kind', [['day', 'Day'], ['week', 'Week'], ['month', 'Month']], view.kind)}</div>
  <div class="step"><button data-act="step" data-v="-1" aria-label="Previous ${view.kind}">${icon('left')}</button><h2>${spanName(view.kind, p)}</h2>
    <button data-act="step" data-v="1" aria-label="Next ${view.kind}" ${p.end >= t ? 'disabled' : ''}>${icon('right')}</button></div>
  <div class="sum"><p class="fig n">${L.money(spent)}</p><p class="soft">${line}</p>${got ? `<p class="in">${L.money(got)} received</p>` : ''}</div>
  ${view.kind === 'day' ? '' : chart(p, entries)}
  ${cats.length > 1 || (cats.length && view.kind === 'month') ? `<section><div class="head"><h2>Where it went</h2></div>${cats.map(({ cat, amt }) => {
    const c = catOf(cat); const lim = view.kind === 'month' && c.limit;
    const hot = lim && amt > lim;
    return `<div class="cat">${icon(c.icon)}<b>${esc(c.name)}</b><span class="n"><b class="${hot ? 'over' : ''}">${L.money(amt)}</b>${lim ? ` <small>of ${L.money(lim)}</small>` : ''}</span><div class="bar"><i class="${hot ? 'hot' : ''}" style="width:${Math.min(100, (amt / (lim || top)) * 100)}%"></i></div></div>`;
  }).join('')}</section>` : ''}
  <section>${entries.length ? `<div class="head"><h2>Entries</h2></div>${list}` : `<p class="empty">No entries ${view.kind === 'day' ? 'on this day' : `in this ${view.kind}`}. Tap Add to record one.</p>`}</section>`;
}

/* ---------- Plan ---------- */
function planView() {
  const month = L.monthOf(today(), state.startDay);
  const bills = [...state.bills].sort((a, b) => a.day - b.day);
  const total = bills.reduce((s, b) => s + b.amt, 0);
  const cats = state.cats.filter((c) => c.kind === 'out' && !c.hidden);
  const install = installed ? '' : `<section><div class="head"><h2>Put Evenly on your Home Screen</h2></div>
    <p class="note">It opens full screen and works without internet.</p>${installEvent ? '<div class="act"><button class="btn" data-act="install">Install Evenly</button></div>' : `<ol class="note steps">${isIOS
      ? '<li>Tap Share in Safari</li><li>Choose Add to Home Screen</li><li>Use Back up below, then Restore in the new app, because iPhones keep the two separate</li>'
      : '<li>Open the browser menu</li><li>Choose Add to Home screen or Install app</li>'}</ol>`}</section>`;
  return `<header class="title"><h1>Plan</h1></header>
  <div class="budget"><div><p class="soft">Monthly budget</p><p class="fig n">${L.money(L.budgetFor(state.budgets, month))}</p></div><button class="btn" data-act="budget">Change</button></div>
  <button class="row" data-act="startday" style="margin-top:8px"><span class="badge">${icon('calendar')}</span><span class="mid"><b>Month starts on day ${state.startDay}</b><small>${short(month.start)} to ${short(month.end)}</small></span>${icon('right')}</button>
  <section><div class="head"><h2>Monthly bills</h2><button class="link" data-act="newbill">Add bill</button></div>
    ${bills.length ? bills.map((b) => `<button class="row" data-act="editbill" data-id="${b.id}"><span class="badge">${icon(catOf(b.cat).icon)}</span><span class="mid"><b>${esc(b.name)}</b><small>Day ${b.day} of each month</small></span><span class="n">${L.money(b.amt)}</span></button>`).join('') + (bills.length > 1 ? `<p class="note">${L.money(total)} a month in all</p>` : '')
    : '<p class="note">Rent, EMI, recharge. Evenly keeps this money aside so your daily amount is safe to spend.</p>'}</section>
  <section><div class="head"><h2>Categories</h2><button class="link" data-act="newcat">Add category</button></div>
    ${cats.map((c) => `<button class="row" data-act="editcat" data-id="${c.id}"><span class="badge">${icon(c.icon)}</span><span class="mid"><b>${esc(c.name)}</b></span><span class="${c.limit ? 'n' : 'soft'}">${c.limit ? L.money(c.limit) : 'No limit'}</span></button>`).join('')}</section>
  ${install}
  <section><div class="head"><h2>Your data</h2></div>
    <p class="note">Everything stays on this phone. Nobody else can see it, and it is lost if you clear your browser data, so back up now and then.</p>
    <div class="act"><button class="btn" data-act="backup">Back up</button><button class="btn" data-act="restore">Restore</button><button class="btn" data-act="csv">Export for Excel</button><button class="btn plain" data-act="erase">Erase everything</button></div></section>`;
}

/* ---------- First run ---------- */
function firstView() {
  const { step, typed, day } = first;
  if (step === 1) {
    const m = L.monthOf(today(), day);
    return `<div class="first"><div class="ask"><h1>When does your month start?</h1><p>Pick the day your salary or allowance arrives. This one runs ${short(m.start)} to ${short(m.end)}.</p></div>
      <div class="grid7" role="group" aria-label="Day of the month">${Array.from({ length: 28 }, (_, i) => `<button data-act="f-day" data-v="${i + 1}" aria-pressed="${i + 1 === day}">${i + 1}</button>`).join('')}</div>
      <button class="btn main" data-act="f-next">Start on day ${day}</button><button class="btn plain" data-act="f-back">Back</button></div>`;
  }
  const q = step === 0
    ? ['What is your monthly budget?', 'The most you want to spend in a month, with rent and bills included.']
    : ['Spent anything already?', `Enter roughly what has gone since ${long(L.monthOf(today(), day).start)}, so today's amount is right.`];
  const tip = step === 0 && !installed && isIOS ? '<div class="tip"><b>Add Evenly to your Home Screen first</b>Tap Share, then Add to Home Screen, and open it from there. What you enter here won\'t carry over.</div>' : '';
  return `<div class="first">${tip}<div class="ask"><h1>${q[0]}</h1><p>${q[1]}</p></div>${amountBox(typed)}${keypad()}
    <button class="btn main" data-act="f-next" ${step === 0 && !L.typedToPaise(typed) ? 'disabled' : ''}>${step === 0 ? 'Set budget' : L.typedToPaise(typed) ? 'Start tracking' : 'Nothing yet, start tracking'}</button>
    ${step === 0 ? '<button class="btn plain" data-act="restore">Restore a backup</button>' : '<button class="btn plain" data-act="f-back">Back</button>'}</div>`;
}
function firstNext() {
  const amt = L.typedToPaise(first.typed);
  if (first.step === 0) { if (!amt) return; first = { ...first, step: 1, budget: first.typed }; return render(true); }
  const month = L.monthOf(today(), first.day);
  if (first.step === 1 && month.start !== today()) { first = { ...first, step: 2, typed: '' }; return render(true); }
  state = { v: 1, startDay: first.day, budgets: [{ from: month.start, amount: L.typedToPaise(first.budget) }], entries: [], cats: L.DEFAULT_CATS.map((c) => ({ ...c })), bills: [] };
  if (first.step === 2 && amt) state.entries.push({ id: uid(), t: 'out', amt, cat: 'other', note: 'Spent before I started', date: month.start, ts: Date.now() });
  save();
  navigator.storage?.persist?.().catch(() => {});
  tab = 'home';
  render(true);
}

/* ---------- Render ---------- */
function render(moved) {
  const main = $('#view'); const nav = $('#nav');
  nav.hidden = !state;
  if (!state) { main.innerHTML = firstView(); if (moved) scrollTo(0, 0); return; }
  main.innerHTML = { home: homeView, activity: activityView, plan: planView, months: monthsView }[tab]();
  nav.innerHTML = [['home', 'Home'], ['activity', 'Activity'], ['plan', 'Plan']]
    .map(([k, l]) => `<button data-act="tab" data-v="${k}" ${(tab === 'months' ? 'activity' : tab) === k ? 'aria-current="page"' : ''}>${icon(k)}${l}</button>`).join('') + `<button class="add" data-act="add">${icon('plus')}Add</button>`;
  if (moved) { scrollTo(0, 0); main.focus({ preventScroll: true }); }
  if (tab === 'home') { fitBig(); settleTank(); }
}
function go(t) { tab = t; render(true); }

/* ---------- Toast ---------- */
let toastTimer;
function toast(msg, undo) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button>Undo</button>' : ''}`;
  el.classList.add('on');
  if (undo) $('button', el).onclick = () => { el.classList.remove('on'); undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), undo ? 6000 : 3200);
}
/** Change state, save, redraw, and offer a way back. */
function change(msg, fn, undoable = true) {
  const before = JSON.stringify(state);
  fn();
  save(); render();
  if (!storageFailed) toast(msg, undoable && (() => { state = JSON.parse(before); save(); render(); }));
}

/* ---------- Sheets ---------- */
const sheet = $('#sheet');
let pushed = false;
function openSheet(d) {
  draft = d;
  drawSheet();
  if (!sheet.open) {
    sheet.showModal();
    document.documentElement.classList.add('locked');
    history.pushState({ sheet: 1 }, ''); pushed = true; // so Android's back button closes the sheet
  }
  sheet.scrollTop = 0;
}
function closeSheet(fromBack) {
  if (!sheet.open) return;
  sheet.close(); draft = null; sheet.innerHTML = ''; sheet.className = ''; sheet.style.marginBottom = '';
  document.documentElement.classList.remove('locked');
  if (pushed && !fromBack) history.back();
  pushed = false;
}
addEventListener('popstate', () => closeSheet(true));
sheet.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); });
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });

const top = (title) => `<div class="sh-top"><h2 id="sheet-title">${title}</h2><button class="x" data-act="close" aria-label="Close">${icon('close')}</button></div>`;
const drawers = {
  entry(d) {
    const bill = d.billId && !d.id;
    return `<div class="sh-top">${bill ? `<h2 id="sheet-title">Pay ${esc(d.note)}</h2>` : `<div><span id="sheet-title" hidden>${d.id ? 'Edit entry' : 'Add entry'}</span>${seg('side', [['out', 'Spent'], ['in', 'Received']], d.t)}</div>`}<button class="x" data-act="close" aria-label="Close">${icon('close')}</button></div>
      ${amountBox(d.typed)}
      <div class="chips" role="group" aria-label="Category">${d.cats.map((c) => `<button data-act="cat" data-v="${c.id}" aria-pressed="${c.id === d.cat}">${icon(c.icon)}${esc(c.name)}</button>`).join('')}</div>
      <div class="two"><input class="inp" id="note" maxlength="80" placeholder="Note (optional)" aria-label="Note" autocomplete="off" enterkeyhint="done" value="${esc(d.note)}">
        <label class="date">${icon('calendar')}<span id="when">${d.date === today() ? 'Today' : short(d.date)}</span><input type="date" id="date" aria-label="Date" value="${d.date}" max="${today()}" required></label></div>
      ${d.t === 'in' ? `<label class="check"><span>Add to this month's budget<small>Raises what you have left to spend</small></span><input type="checkbox" role="switch" id="tobudget" ${d.toBudget ? 'checked' : ''}></label>` : ''}
      ${keypad()}<button class="btn main" data-act="save-entry" id="go"></button>
      ${d.id ? '<div class="sh-foot"><button class="btn plain" data-act="delete-entry">Delete entry</button></div>' : bill ? '<div class="sh-foot"><button class="btn plain" data-act="skip-bill">Skip this month</button></div>' : ''}`;
  },
  budget: (d) => `${top('Monthly budget')}<p class="soft" style="padding:0 4px">Applies from this month on. Past months keep theirs.</p>${amountBox(d.typed)}${keypad()}<button class="btn main" data-act="save-budget" id="go"></button>`,
  startday: (d) => `${top('Month starts on')}<div class="grid7" role="group">${Array.from({ length: 28 }, (_, i) => `<button data-act="pick-day" data-v="${i + 1}" aria-pressed="${i + 1 === d.day}">${i + 1}</button>`).join('')}</div>
    <button class="btn main" data-act="save-startday">Start on day ${d.day}</button>`,
  bill(d) {
    const month = L.monthOf(today(), state.startDay);
    const past = L.billDate(d.day, month) <= today();
    return `${top(d.id ? 'Edit bill' : 'Add bill')}${amountBox(d.typed)}
      <div class="chips" role="group" aria-label="Category">${d.cats.map((c) => `<button data-act="cat" data-v="${c.id}" aria-pressed="${c.id === d.cat}">${icon(c.icon)}${esc(c.name)}</button>`).join('')}</div>
      <div class="two"><input class="inp" id="note" maxlength="40" placeholder="Name, like Rent" aria-label="Bill name" autocomplete="off" enterkeyhint="done" value="${esc(d.note)}">
        <label class="date">${icon('calendar')}<select id="billday" class="inp" style="border:0;padding:0;background:none;min-height:44px" aria-label="Day it is due">${Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}" ${i + 1 === d.day ? 'selected' : ''}>Day ${i + 1}</option>`).join('')}</select></label></div>
      ${!d.id && past ? `<label class="check"><span>Already paid this month<small>Don't keep money aside for it</small></span><input type="checkbox" role="switch" id="billpaid" ${d.paid ? 'checked' : ''}></label>` : ''}
      ${keypad()}<button class="btn main" data-act="save-bill" id="go"></button>
      ${d.id ? '<div class="sh-foot"><button class="btn plain" data-act="delete-bill">Delete bill</button></div>' : ''}`;
  },
  cat: (d) => `${top(d.id ? esc(catOf(d.id).name) : 'Add category')}
      ${d.id === 'other' ? '' : `<label class="field"><span>Name</span><input class="inp" id="note" maxlength="24" autocomplete="off" enterkeyhint="done" value="${esc(d.note)}"></label>`}
      <p style="font-weight:600;padding:8px 4px 0">Monthly limit, if you want one</p>${amountBox(d.typed)}${keypad()}<button class="btn main" data-act="save-cat" id="go"></button>
      ${d.id && d.id !== 'other' ? '<div class="sh-foot"><button class="btn plain" data-act="delete-cat">Delete category</button></div>' : ''}`,
  erase: () => `${top('Erase everything?')}<p style="padding:4px 4px 18px">Your budget, bills and ${plural(state.entries.length, 'entry').replace('entrys', 'entries')} will be removed from this phone. There is no undo, so back up first if you might want them.</p>
      <button class="btn main" data-act="erase-yes">Erase everything</button><div class="sh-foot"><button class="btn plain" data-act="backup">Back up first</button></div>`,
};
function drawSheet() {
  sheet.innerHTML = `<div class="sh">${drawers[draft.kind](draft)}</div>`;
  sync();
  $('.chips [aria-pressed=true]', sheet)?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
}
/** Refresh the amount and the main button without rebuilding the sheet. */
function sync() {
  const typed = draft ? draft.typed : first.typed;
  const out = $('#amount', draft ? sheet : document);
  if (out && typed !== undefined) {
    out.textContent = L.typedLabel(typed);
    out.classList.toggle('zero', !typed); out.classList.toggle('long', typed.length > 6);
  }
  if (!draft) return;
  const go = $('#go', sheet);
  if (!go) return;
  const amt = L.typedToPaise(draft.typed);
  const label = L.typedLabel(draft.typed);
  const name = (draft.note || '').trim();
  const [text, ok] = {
    entry: () => [draft.id ? 'Save changes' : draft.billId ? `Mark ${label} paid` : !amt ? 'Enter an amount' : `Save ${label}${draft.cat ? ` ${draft.t === 'in' ? 'as' : 'for'} ${catOf(draft.cat).name}` : ''}`, amt > 0],
    budget: () => [`Set budget to ${label}`, amt > 0],
    bill: () => [draft.id ? 'Save changes' : !amt ? 'Enter an amount' : !name ? 'Add a name' : 'Add bill', amt > 0 && !!name],
    cat: () => [draft.id ? 'Save changes' : 'Add category', draft.id === 'other' || !!name],
  }[draft.kind]();
  go.textContent = text; go.disabled = !ok;
}
const typedOf = (paise) => (paise ? String(paise / 100) : '');
function openEntry(x = {}) {
  const t = x.t || 'out';
  openSheet({ kind: 'entry', t, typed: '', cat: '', note: '', date: today(), toBudget: true, ...x, cats: withCat(catsFor(t), x.cat) });
}
// Keeps a deleted category visible while editing something that still uses it.
const withCat = (cats, id) => (id && !cats.some((c) => c.id === id) ? [catOf(id), ...cats] : cats);

/* ---------- Files ---------- */
async function give(name, type, body) {
  const file = new File([body], name, { type });
  // iPhones handle the share sheet better than downloads, especially from the Home Screen.
  if (isIOS && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return true;
}
$('#file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let raw; try { raw = JSON.parse(await f.text()); } catch { raw = null; }
  const full = L.clean(raw);
  const old = !full && L.fromOldLedger(raw);
  if (full) {
    if (state) change('Backup restored', () => { state = full; });
    else { state = full; save(); tab = 'home'; render(true); toast('Backup restored'); }
  } else if (old && state) {
    const have = new Set(state.entries.map((x) => x.id));
    const fresh = old.filter((x) => !have.has(x.id));
    change(`${fresh.length} entries brought in`, () => { state.entries.push(...fresh); });
  } else toast(old ? 'Set your budget first, then restore this file from Plan' : 'That file is not an Evenly backup');
});

/* ---------- Actions ---------- */
const acts = {
  tab: (v) => go(v),
  add: () => openEntry(),
  close: () => closeSheet(),
  ripple: () => settleTank(7),
  open(v) { view = { kind: v, date: today() }; go('activity'); },
  month(v) { view = { kind: 'month', date: v }; go('activity'); },
  kind(v) { view = { kind: v, date: view.date > today() ? today() : view.date }; render(); },
  day(v) { view = { kind: 'day', date: v }; render(true); },
  step(v) {
    const p = L.periodOf(view.kind, view.date, state.startDay);
    view.date = v === '1' ? L.addDays(p.end, 1) : L.addDays(p.start, -1);
    render();
    const again = $(`[data-act=step][data-v="${v}"]`); if (again && !again.disabled) again.focus({ preventScroll: true });
  },
  edit(_, id) { const e = state.entries.find((x) => x.id === id); openEntry({ ...e, typed: typedOf(e.amt) }); },
  side(v) {
    draft.t = v; draft.cat = ''; draft.toBudget = true; draft.cats = catsFor(v); drawSheet();
    $(`[data-act=side][data-v=${v}]`, sheet).focus({ preventScroll: true });
  },
  cat(v) {
    draft.cat = draft.cat === v && draft.kind === 'entry' ? '' : v;
    sheet.querySelectorAll('[data-act=cat]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === draft.cat));
    // Salary is usually what the budget is made from, so counting it again would double it.
    if (draft.t === 'in') { draft.toBudget = draft.cat !== 'salary'; $('#tobudget', sheet).checked = draft.toBudget; }
    sync();
  },
  'save-entry'() {
    const d = draft;
    const amt = L.typedToPaise(d.typed); if (!amt) return;
    const rec = { id: d.id || uid(), t: d.t, amt, cat: d.cat || (d.t === 'in' ? 'otherin' : 'other'), note: d.note.trim(), date: d.date, ts: d.ts || Date.now(),
      ...(d.t === 'in' && { toBudget: d.toBudget }), ...(d.billId && d.t === 'out' && { billId: d.billId }) };
    closeSheet();
    change(d.id ? 'Changes saved' : d.billId ? `${rec.note} paid` : `${L.money(amt)} ${d.t === 'in' ? 'received' : 'spent'}`, () => {
      state.entries = [...state.entries.filter((e) => e.id !== rec.id), rec];
    });
  },
  'delete-entry'() { const { id } = draft; closeSheet(); change('Entry deleted', () => { state.entries = state.entries.filter((e) => e.id !== id); }); },
  pay(_, id) { const b = state.bills.find((x) => x.id === id); openEntry({ billId: id, typed: typedOf(b.amt), cat: b.cat, note: b.name }); },
  'skip-bill'() {
    const { billId, note } = draft; closeSheet();
    change(`${note} skipped this month`, () => { const b = state.bills.find((x) => x.id === billId); b.skips = [...(b.skips || []), L.monthOf(today(), state.startDay).start]; });
  },
  budget: () => openSheet({ kind: 'budget', typed: typedOf(L.budgetFor(state.budgets, L.monthOf(today(), state.startDay))), fresh: true }),
  'save-budget'() { const amt = L.typedToPaise(draft.typed); if (!amt) return; closeSheet(); change('Budget updated', () => { state.budgets = L.setBudget(state.budgets, L.monthOf(today(), state.startDay), amt); }); },
  startday: () => openSheet({ kind: 'startday', day: state.startDay }),
  'pick-day'(v) { draft.day = +v; drawSheet(); $(`[data-act=pick-day][data-v="${v}"]`, sheet).focus({ preventScroll: true }); },
  'save-startday'() { const { day } = draft; closeSheet(); change(`Month now starts on day ${day}`, () => { state.startDay = day; }); },
  newbill: () => openSheet({ kind: 'bill', typed: '', note: '', cat: 'bills', day: new Date().getDate(), cats: catsFor('out') }),
  editbill(_, id) { const b = state.bills.find((x) => x.id === id); openSheet({ kind: 'bill', ...b, typed: typedOf(b.amt), note: b.name, cats: withCat(catsFor('out'), b.cat) }); },
  'save-bill'() {
    const d = draft; const amt = L.typedToPaise(d.typed); const name = d.note.trim(); if (!amt || !name) return;
    const m = L.monthOf(today(), state.startDay);
    const old = state.bills.find((b) => b.id === d.id);
    const paid = !old && d.paid && L.billDate(d.day, m) <= today();
    const rec = { id: d.id || uid(), name, amt, day: d.day, cat: d.cat || 'bills', since: old?.since || m.start, skips: old?.skips || (paid ? [m.start] : []) };
    closeSheet();
    change(old ? 'Bill updated' : `${name} added`, () => { state.bills = [...state.bills.filter((b) => b.id !== rec.id), rec]; });
  },
  'delete-bill'() { const { id } = draft; closeSheet(); change('Bill deleted', () => { state.bills = state.bills.filter((b) => b.id !== id); }); },
  newcat: () => openSheet({ kind: 'cat', typed: '', note: '' }),
  editcat(_, id) { const c = catOf(id); openSheet({ kind: 'cat', id, typed: typedOf(c.limit), note: c.name }); },
  'save-cat'() {
    const { id, typed, note } = draft; const limit = L.typedToPaise(typed); const name = note.trim(); if (!name) return;
    closeSheet();
    change(id ? `${name} updated` : `${name} added`, () => {
      if (!id) state.cats.push({ id: `c${uid()}`, name, icon: 'other', kind: 'out', ...(limit && { limit }) });
      else { const c = catOf(id); c.name = name; if (limit) c.limit = limit; else delete c.limit; }
    });
  },
  'delete-cat'() { const { id } = draft; const { name } = catOf(id); closeSheet(); change(`${name} deleted. Its entries stay`, () => { catOf(id).hidden = true; }); },
  async install() { const e = installEvent; installEvent = null; e.prompt(); await e.userChoice; render(); },
  async backup() { if (await give(`evenly-backup-${today()}.json`, 'application/json', JSON.stringify(state, null, 1))) toast('Backup ready. Keep it somewhere safe'); },
  async csv() { if (await give(`evenly-${today()}.csv`, 'text/csv', L.toCSV(state))) toast('Export ready'); },
  restore: () => $('#file').click(),
  erase: () => openSheet({ kind: 'erase' }),
  'erase-yes'() { closeSheet(); try { localStorage.removeItem(KEY); } catch { /* nothing stored */ } state = null; first = { step: 0, typed: '', day: 1 }; tank.level = 0; render(true); },
  'f-day'(v) { first.day = +v; render(); $(`[data-act=f-day][data-v="${v}"]`).focus({ preventScroll: true }); },
  'f-next': firstNext,
  'f-back'() { first = { ...first, step: first.step - 1, typed: first.step === 1 ? first.budget : '' }; render(true); },
};
function key(k) {
  const o = draft || first;
  if (o.typed === undefined) return;
  // Opening "Change budget" shows the current figure; the first digit replaces it.
  if (o.fresh && k !== 'back') o.typed = '';
  o.fresh = false;
  o.typed = L.pressKey(o.typed, k);
  sync();
  if (!draft) { const b = $('[data-act=f-next]'); const has = L.typedToPaise(first.typed); if (first.step === 0) b.disabled = !has; else b.textContent = has ? 'Start tracking' : 'Nothing yet, start tracking'; }
}
document.addEventListener('click', (e) => {
  const k = e.target.closest('[data-key]');
  if (k) return key(k.dataset.key);
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) acts[b.dataset.act](b.dataset.v, b.dataset.id);
});
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!$('.keys', draft ? sheet : $('#view'))) return;
  if (/^[0-9.]$/.test(e.key)) key(e.key);
  else if (e.key === 'Backspace') { e.preventDefault(); key('back'); }
});
sheet.addEventListener('input', (e) => {
  const { id, value, checked } = e.target;
  if (id === 'note') draft.note = value;
  if (id === 'tobudget') draft.toBudget = checked;
  if (id === 'billpaid') draft.paid = checked;
  if (id === 'billday') { draft.day = +value; drawSheet(); }
  if (id === 'date') {
    if (!value) e.target.value = draft.date; else draft.date = value > today() ? today() : value;
    $('#when', sheet).textContent = draft.date === today() ? 'Today' : short(draft.date);
  }
  sync();
});
sheet.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'note') { e.preventDefault(); e.target.blur(); } });

/* While a note is being typed the phone keyboard needs the room, so the number pad steps aside. */
sheet.addEventListener('focusin', (e) => { if (e.target.id === 'note' && matchMedia('(pointer: coarse)').matches) sheet.classList.add('typing'); });
sheet.addEventListener('focusout', (e) => { if (e.target.id === 'note') setTimeout(() => sheet.classList.remove('typing'), 120); });
if (window.visualViewport) {
  const lift = () => { if (sheet.open) { const gap = innerHeight - visualViewport.height - visualViewport.offsetTop; sheet.style.marginBottom = gap > 60 ? `${gap}px` : ''; } };
  visualViewport.addEventListener('resize', lift); visualViewport.addEventListener('scroll', lift);
}

/* ---------- Start ---------- */
let seen = today();
document.addEventListener('visibilitychange', () => { if (!document.hidden && today() !== seen) { seen = today(); view.date = seen; if (!sheet.open) render(); } });
addEventListener('resize', () => { if (tab === 'home' && state) { fitBig(); drawTank(); } });
if (new URLSearchParams(location.search).has('add')) { history.replaceState(null, '', location.pathname); if (state) requestAnimationFrame(() => openEntry()); }
render();
document.fonts?.ready.then(() => { if (state && tab === 'home') fitBig(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
