// Pure budget maths. No DOM, no storage. Money is whole paise; dates are local 'YYYY-MM-DD' strings.

export const toISO = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const toDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = toDate(s); d.setDate(d.getDate() + n); return toISO(d); };
export const daysBetween = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
const span = (start, end) => ({ start, end, days: daysBetween(start, end) + 1 });

/** The budget month containing `date`. It can begin on any day from 1 to 28, e.g. salary day. */
export function monthOf(date, startDay = 1) {
  const d = toDate(date);
  const back = d.getDate() >= startDay ? 0 : 1;
  const start = new Date(d.getFullYear(), d.getMonth() - back, startDay);
  const end = new Date(start.getFullYear(), start.getMonth() + 1, startDay - 1);
  return span(toISO(start), toISO(end));
}

/** Monday to Sunday. */
export function weekOf(date) {
  const start = addDays(date, -((toDate(date).getDay() + 6) % 7));
  return span(start, addDays(start, 6));
}

export function periodOf(kind, date, startDay) {
  if (kind === 'day') return span(date, date);
  return kind === 'week' ? weekOf(date) : monthOf(date, startDay);
}

/** Budgets are kept with the month they started in, so changing one never rewrites the past. */
export function budgetFor(budgets, month) {
  const sorted = [...budgets].sort((a, b) => a.from.localeCompare(b.from));
  const past = sorted.filter((b) => b.from <= month.end);
  return (past.length ? past[past.length - 1] : sorted[0])?.amount ?? 0;
}

export function setBudget(budgets, month, amount) {
  return [...budgets.filter((b) => b.from < month.start), { from: month.start, amount }];
}

export const inSpan = (entries, p) => entries.filter((e) => e.date >= p.start && e.date <= p.end);
const sum = (list, f = (e) => e.amt) => list.reduce((s, e) => s + f(e), 0);
export const spentIn = (entries, p) => sum(inSpan(entries, p).filter((e) => e.t === 'out'));
export const receivedIn = (entries, p) => sum(inSpan(entries, p).filter((e) => e.t === 'in'));

/** Date a bill falls due inside a budget month; day 31 becomes the last day of shorter months. */
export function billDate(day, month) {
  for (let i = 0; i < month.days; i++) {
    const s = addDays(month.start, i);
    const d = toDate(s);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    if (d.getDate() === Math.min(day, last)) return s;
  }
  return month.end;
}

export function unpaidBills(state, month) {
  const paid = new Set(inSpan(state.entries, month).map((e) => e.billId).filter(Boolean));
  return state.bills
    .filter((b) => b.since <= month.end && !paid.has(b.id) && !(b.skips || []).includes(month.start))
    .map((b) => ({ ...b, due: billDate(b.day, month) }))
    .sort((a, b) => a.due.localeCompare(b.due));
}

/** Everything the home screen shows. */
export function summary(state, today) {
  const month = monthOf(today, state.startDay);
  const entries = inSpan(state.entries, month);
  const out = entries.filter((e) => e.t === 'out');
  const added = sum(entries.filter((e) => e.t === 'in' && e.toBudget));
  const total = budgetFor(state.budgets, month) + added;
  const spent = sum(out);
  const left = total - spent;

  const due = unpaidBills(state, month);
  const reserved = sum(due);
  const paidBills = sum(out.filter((e) => e.billId));

  const daysLeft = daysBetween(today, month.end) + 1; // counts today
  const spentToday = sum(out.filter((e) => e.date === today && !e.billId));
  const free = left - reserved;
  const share = Math.max(0, Math.floor((free + spentToday) / daysLeft));
  const tomorrow = daysLeft > 1 ? Math.max(0, Math.floor(free / (daysLeft - 1))) : 0;

  // Where an even spender would be tonight, once bills are set aside.
  const everyday = Math.max(0, total - paidBills - reserved);
  const expectedAfter = (day) => reserved + everyday * (1 - day / month.days);
  const dayNo = daysBetween(month.start, today) + 1;

  return {
    month, total, added, spent, left, due, reserved, free, daysLeft, dayNo,
    spentToday, share, todayLeft: share - spentToday, tomorrow, expectedAfter,
    pace: left - expectedAfter(dayNo),
  };
}

/** Every budget month from the first entry to now, newest first, with how each one ended. */
export function monthHistory(state, today) {
  const now = monthOf(today, state.startDay);
  const first = state.entries.reduce((m, e) => (e.date < m ? e.date : m), today);
  const list = [];
  for (let m = now; m.end >= first && list.length < 240; m = monthOf(addDays(m.start, -1), state.startDay)) {
    const entries = inSpan(state.entries, m);
    const total = budgetFor(state.budgets, m) + sum(entries.filter((e) => e.t === 'in' && e.toBudget));
    const spent = sum(entries.filter((e) => e.t === 'out'));
    list.push({ ...m, total, spent, left: total - spent, count: entries.length, current: m.start === now.start });
  }
  return list;
}

export function byCategory(entries, t = 'out') {
  const map = new Map();
  entries.filter((e) => e.t === t).forEach((e) => map.set(e.cat, (map.get(e.cat) || 0) + e.amt));
  return [...map].map(([cat, amt]) => ({ cat, amt })).sort((a, b) => b.amt - a.amt);
}

/** Bar scale. One huge day (rent) should not flatten the rest, so it is cut and drawn as cut. */
export function barScale(values) {
  const s = [...values].sort((a, b) => b - a);
  const top = s[0] || 0;
  const next = s[1] || 0;
  return next > 0 && top > next * 3 ? { max: next * 1.6, cut: true } : { max: top || 1, cut: false };
}

const inr = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export function money(paise) {
  const v = Math.abs(paise) / 100;
  return `${paise < 0 ? '−' : ''}₹${(Number.isInteger(v) ? inr : inr2).format(v)}`;
}
/** Rounded down to whole rupees, for amounts that are guidance rather than records. */
export const rupees = (paise) => money(Math.trunc(paise / 100) * 100);

/** Keypad text ('1250.5') to paise. */
export const typedToPaise = (s) => Math.round(Number(s || 0) * 100);
export function pressKey(cur, k) {
  if (k === 'back') return cur.slice(0, -1);
  if (k === '.') return cur.includes('.') ? cur : `${cur || '0'}.`;
  if (cur.includes('.')) return cur.split('.')[1].length >= 2 ? cur : cur + k;
  if (cur === '0') return k;
  return cur.length >= 8 ? cur : cur + k;
}
export function typedLabel(s) {
  const [a, b] = (s || '0').split('.');
  return `₹${inr.format(Number(a))}${b === undefined ? '' : `.${b}`}`;
}

export function toCSV(state) {
  const names = Object.fromEntries(state.cats.map((c) => [c.id, c.name]));
  // A leading = + - @ would run as a formula when the file is opened in a spreadsheet.
  const q = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  const rows = [...state.entries].sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => [e.date, e.t === 'out' ? 'Spent' : 'Received', q(names[e.cat]), q(e.note), (e.amt / 100).toFixed(2)].join(','));
  return `\ufeff${['Date,Type,Category,Note,Amount', ...rows].join('\r\n')}`;
}

export const DEFAULT_CATS = [
  ['food', 'Food'], ['grocery', 'Groceries'], ['travel', 'Travel'], ['rent', 'Rent'], ['bills', 'Bills'],
  ['shopping', 'Shopping'], ['health', 'Health'], ['fun', 'Fun'], ['family', 'Family'], ['other', 'Other'],
].map(([id, name]) => ({ id, name, icon: id, kind: 'out' })).concat([
  ['salary', 'Salary'], ['paidback', 'Paid back'], ['refund', 'Refund'], ['gift', 'Gift'], ['otherin', 'Other'],
].map(([id, name]) => ({ id, name, icon: id === 'otherin' ? 'other' : id, kind: 'in' })));

const isDate = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && toISO(toDate(s)) === s;
const text = (s, n = 80) => String(s ?? '').slice(0, n);
const paise = (n) => (Number.isFinite(n) && n > 0 && n <= 1e12 ? Math.round(n) : 0);
const okId = (s) => /^[\w-]{1,60}$/.test(s);

/** Accepts only well-formed data, so a damaged or edited backup cannot break the app. */
export function clean(raw) {
  if (!raw || raw.v !== 1 || !Array.isArray(raw.entries) || !Array.isArray(raw.budgets)) return null;
  const budgets = raw.budgets.filter((b) => isDate(b?.from) && paise(b.amount)).map((b) => ({ from: b.from, amount: paise(b.amount) }));
  if (!budgets.length) return null;
  const cats = (raw.cats || []).filter((c) => c && okId(c.id) && c.name).map((c) => ({
    id: c.id, name: text(c.name, 24), icon: okId(c.icon) ? c.icon : 'other', kind: c.kind === 'in' ? 'in' : 'out',
    ...(paise(c.limit) && { limit: paise(c.limit) }), ...(c.hidden && { hidden: true }),
  }));
  DEFAULT_CATS.forEach((d) => { if (!cats.some((c) => c.id === d.id)) cats.push({ ...d }); });
  const known = new Set(cats.map((c) => c.id));
  return {
    v: 1,
    startDay: Math.min(28, Math.max(1, Math.trunc(raw.startDay) || 1)),
    budgets,
    cats,
    entries: raw.entries.filter((e) => e && okId(e.id) && isDate(e.date) && paise(e.amt)).map((e) => {
      const t = e.t === 'in' ? 'in' : 'out';
      return {
        id: e.id, t, amt: paise(e.amt), date: e.date, note: text(e.note), ts: Number(e.ts) || 0,
        cat: known.has(e.cat) ? e.cat : t === 'in' ? 'otherin' : 'other',
        ...(t === 'in' && { toBudget: !!e.toBudget }), ...(okId(e.billId || '') && { billId: e.billId }),
      };
    }),
    bills: (raw.bills || []).filter((b) => b && okId(b.id) && paise(b.amt) && b.name).map((b) => ({
      id: b.id, name: text(b.name, 40), amt: paise(b.amt), day: Math.min(31, Math.max(1, Math.trunc(b.day) || 1)),
      cat: known.has(b.cat) ? b.cat : 'bills', since: isDate(b.since) ? b.since : budgets[0].from,
      skips: (b.skips || []).filter(isDate),
    })),
  };
}

/** Entries from a backup of the older desktop ledger, which this app grew out of. */
export function fromOldLedger(raw) {
  if (!raw || !Array.isArray(raw.transactions) || !raw.profile) return null;
  const guess = [
    [/rent/i, 'rent'], [/petrol|fuel|bus|cab|auto|train|bike/i, 'travel'], [/recharge|wifi|electric|bill|emi/i, 'bills'],
    [/grocer/i, 'grocery'], [/food|lunch|dinner|snack|tea|coffee/i, 'food'], [/netflix|movie|cricket/i, 'fun'],
    [/mother|home|family|parent/i, 'family'], [/doctor|medic|health/i, 'health'],
  ];
  return raw.transactions.filter((t) => t && isDate(t.date) && paise(t.amount * 100)).map((t, i) => {
    const isIn = t.type === 'Income';
    const note = text(t.description);
    return {
      id: `old-${okId(String(t.id)) ? t.id : i}`, t: isIn ? 'in' : 'out', amt: paise(t.amount * 100), date: t.date, note, ts: i,
      cat: isIn ? (/salary/i.test(note) ? 'salary' : 'otherin') : (guess.find(([r]) => r.test(note)) || [0, 'other'])[1],
      ...(isIn && { toBudget: false }),
    };
  });
}
