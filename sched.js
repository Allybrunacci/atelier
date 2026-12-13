/* Atelier — classes and when they happen: repeats, school terms, changes to single dates, pay and earnings */
'use strict';

// Class colours, named after paints. White text on each passes 4.5:1.
const PIGMENTS = [['Ultramarine', '#3346A8'], ['Cadmium red', '#B83A2E'], ['Sap green', '#4A7A2F'], ['Yellow ochre', '#8E650E'], ['Burnt sienna', '#A3482A'], ['Cerulean', '#1D6F9A'],
  ['Dioxazine violet', '#6A3E9E'], ['Alizarin crimson', '#9E2442'], ['Viridian', '#1A7663'], ['Raw umber', '#6B5332'], ['Payne’s grey', '#44505F'], ['Quinacridone rose', '#A8366F']];

// NSW public school terms, Eastern division (Sydney), first to last days for students.
// From education.nsw.gov.au/schooling/calendars, checked 19 November 2026.
const NSW_TERMS = [
  ['Term 4 2026', '2026-10-13', '2026-12-17'],
  ['Term 1 2027', '2027-02-03', '2027-04-09'], ['Term 2 2027', '2027-04-29', '2027-07-02'],
  ['Term 3 2027', '2027-07-20', '2027-09-24'], ['Term 4 2027', '2027-10-11', '2027-12-17'],
];

function fixRep(r, start) {
  r = Object.assign({ type: 'weekly', every: 1, days: [dow(start)], month: 'date', end: 'never', until: '', count: 10 }, r || {});
  if (!['weekly', 'monthly', 'once'].includes(r.type)) r.type = 'weekly';
  r.days = (r.days || []).filter(n => n >= 0 && n <= 6);
  if (!r.days.length) r.days = [dow(start)];
  r.every = clamp(Math.round(+r.every) || 1, 1, 8);
  r.count = clamp(Math.round(+r.count) || 10, 1, 500);
  return r;
}
function fixClass(c) {
  c.kind = c.kind === 'group' ? 'group' : 'private';
  c.start = validDate(c.start) ? c.start : today();
  c.time = validTime(c.time) ? c.time : '16:00';
  c.mins = clamp(Math.round(+c.mins) || 60, 5, 600);
  c.rep = fixRep(c.rep, c.start);
  c.past = (c.past || []).filter(v => validDate(v.from || v.start) && validDate(v.to));
  c.skip = c.skip || {};
  c.moved = c.moved || {};
  c.extra = c.extra || {};
  c.pay = Object.assign({ mode: c.kind === 'group' ? 'student' : 'flat', flat: 0, term: 0, casual: 0 }, c.pay || {});
  if (c.kind === 'private') c.pay.mode = 'flat';
  c.students = (c.students || []).map(st => Object.assign({ id: uid(), name: '', type: 'casual', rate: null, from: '', to: '' }, st));
  c.color = c.color || PIGMENTS[0][1];
  c.name = c.name || 'Class';
  c.place = c.place || '';
  c.note = c.note || '';
  c.payer = c.payer || '';
  c.km = num(c.km) > 0 ? num(c.km) : 0;
  c.pauses = fixPauses(c.pauses);
  return c;
}
const liveClasses = () => Object.values(S.classes).filter(c => !c.archived).sort((a, b) => a.name.localeCompare(b.name));

/* ---------- school terms ---------- */
const sortedTerms = () => S.terms.slice().sort((a, b) => a.start.localeCompare(b.start));
const termOf = d => S.terms.find(t => d >= t.start && d <= t.end) || null;
const inTerms = d => S.terms.some(t => d >= t.start && d <= t.end);
// The term running on day d, or else the next one.
function currentTerm(d = today()) {
  const ts = sortedTerms();
  return ts.find(t => d >= t.start && d <= t.end) || ts.find(t => t.start > d) || null;
}

// The holidays after the term running on day d (or the holidays d is in): from the day after that term ends to the
// day before the next one starts (to is '' when the next term's dates aren't in yet).
function holidayAfter(d = today()) {
  const ts = sortedTerms(), prev = ts.filter(t => t.start <= d).pop();
  if (!prev) return null;
  const next = ts.find(t => t.start > prev.end), from = addDays(prev.end, 1), to = next ? addDays(next.start, -1) : '';
  return to && to < from ? null : { from, to, after: prev.name };
}
// The holidays coming up from day d (the one d is in first), up to n of them.
function holidaysFrom(d = today(), n = 3) {
  const out = [];
  let h = holidayAfter(d);
  while (h && out.length < n) {
    out.push(h);
    const ts = sortedTerms(), nextTerm = h.to ? ts.find(t => t.start > h.to) : null;
    h = nextTerm ? holidayAfter(nextTerm.start) : null;
  }
  return out;
}

/* ---------- pauses: breaks when a class doesn't run (holidays, time off) ---------- */
// c.pauses: [{ id, from, to }], the first and last days off ('' = until it's restarted). While paused, a class's
// usual sessions come off the calendar, earnings and reminders, except any already ticked as taught. Extras still show.
const pauseIn = (ps, d) => ps.find(p => d >= p.from && (!p.to || d <= p.to)) || null;
const pauseAt = (c, d) => pauseIn(c.pauses || [], d);
const taughtOn = (cid, orig) => { const s = S.sessions[keyOf(cid, orig)]; return !!(s && s.done); };
// Is the usual class on day d off for one of these pauses? Not if it was taught, or moved to a day outside them.
function offIn(ps, moved, cid, d) {
  if (!ps.length || !pauseIn(ps, d) || taughtOn(cid, d)) return false;
  const m = moved && moved[d];
  return !(m && !pauseIn(ps, m.date));
}
const pausedOn = (c, d) => offIn(c.pauses || [], c.moved, c.id, d);
// Runs fn as if class c had these pauses, then puts its own back.
function withPauses(c, ps, fn) { const keep = c.pauses; c.pauses = ps; try { return fn(); } finally { c.pauses = keep; } }
// Sorted, with overlapping or back-to-back pauses joined into one.
function mergePauses(ps) {
  const out = [];
  for (const p of ps.slice().sort((a, b) => a.from.localeCompare(b.from))) {
    const last = out[out.length - 1];
    if (last && (!last.to || p.from <= addDays(last.to, 1))) last.to = !last.to || !p.to ? '' : p.to > last.to ? p.to : last.to;
    else out.push({ id: p.id || uid(), from: p.from, to: p.to || '' });
  }
  return out;
}
const fixPauses = ps => mergePauses((Array.isArray(ps) ? ps : []).filter(p => p && validDate(p.from) && (!p.to || (validDate(p.to) && p.to >= p.from))));
const sameDays = (a, b) => JSON.stringify(mergePauses(a).map(p => [p.from, p.to])) === JSON.stringify(mergePauses(b).map(p => [p.from, p.to]));
// The pause running on day d, or else the next one to come.
const pauseNowOrNext = (c, d = today()) => pauseAt(c, d) || (c.pauses || []).find(p => p.from > d) || null;
// "Wed 3 Feb": the day a pause ends and classes can run again.
const backOn = p => (p.to ? addDays(p.to, 1) : '');

/* ---------- repeats ---------- */
// The schedules a class has had: earlier ones kept in c.past, and the current one (in use from c.since). Each carries
// the class's pauses and moved classes, so a run of "after N classes" doesn't count the classes a break skips.
function versions(c) {
  const x = { cid: c.id, pauses: c.pauses || [], moved: c.moved || {} };
  return c.past.map(v => Object.assign({}, v, x)).concat([Object.assign({ from: c.since || '', to: '', start: c.start, time: c.time, mins: c.mins, rep: c.rep, termsOnly: !!c.termsOnly, cur: true }, x)]);
}
const versionAt = (c, d) => versions(c).find(v => (!v.from || d >= v.from) && (!v.to || d <= v.to)) || null;
// Does this schedule land on day d (before any one-off changes)?
function ruleHits(v, d) {
  if (d < v.start || (v.from && d < v.from) || (v.to && d > v.to)) return false;
  const r = v.rep;
  if (r.end === 'date' && validDate(r.until) && d > r.until) return false;
  if (v.termsOnly && !inTerms(d)) return false;
  if (r.type === 'once') return d === v.start;
  if (r.type === 'weekly') {
    if (!r.days.includes(dow(d))) return false;
    return Math.round(daysBetween(mondayOf(v.start), mondayOf(d)) / 7) % r.every === 0;
  }
  if (r.type === 'monthly') {
    const sd = D(v.start).getUTCDate(), dd = D(d).getUTCDate(), n = daysInMonth(d);
    if (r.month === 'date') return dd === Math.min(sd, n);
    if (dow(d) !== dow(v.start)) return false;
    if (r.month === 'last') return dd + 7 > n;
    return Math.ceil(dd / 7) === Math.min(4, Math.ceil(sd / 7));
  }
  return false;
}
// The last day a schedule can run ('' = no end). For "after N classes" it counts them (and remembers the answer); classes
// a pause skips don't count, unless they were taught anyway or moved out of the break (the same rule as the calendar).
const END_CACHE = new Map();
const vPaused = (v, d) => offIn(v.pauses || [], v.moved, v.cid, d);
const taughtInPauses = v => Object.entries(S.sessions).filter(([k, s]) => s.done && s.c === v.cid && !k.includes('@x') && pauseIn(v.pauses, k.slice(k.lastIndexOf('@') + 1))).map(([k]) => k).sort();
const movedInPauses = v => Object.entries(v.moved || {}).filter(([o]) => pauseIn(v.pauses, o)).map(([o, m]) => `${o}>${m.date}`).sort();
function seriesEnd(v) {
  const r = v.rep;
  if (r.type === 'once') return v.start;
  let end = r.end === 'date' && validDate(r.until) ? r.until : '';
  if (r.end === 'count') {
    const sig = JSON.stringify([v.from, v.to, v.start, r, v.termsOnly, v.termsOnly ? S.terms : 0, v.pauses && v.pauses.length ? [v.pauses, taughtInPauses(v), movedInPauses(v)] : 0]);
    if (END_CACHE.has(sig)) end = END_CACHE.get(sig);
    else {
      const probe = Object.assign({}, v, { rep: Object.assign({}, r, { end: 'never' }) });
      const want = r.count, lim = addDays(v.start, 366 * 6);
      let n = 0;
      end = lim;
      for (let d = v.from > v.start ? v.from : v.start; d <= lim; d = addDays(d, 1)) if (ruleHits(probe, d) && !vPaused(v, d) && ++n >= want) { end = d; break; }
      END_CACHE.set(sig, end);
    }
  }
  if (v.to && (!end || v.to < end)) end = v.to;
  return end;
}
const keyOf = (cid, orig) => `${cid}@${orig}`;
function occ(c, v, orig, date, time, kind) {
  const key = keyOf(c.id, orig);
  return { key, c, orig, date, time, mins: v ? v.mins : c.mins, moved: kind === 'moved', extra: kind === 'extra', cancelled: kind === 'cancelled', paused: kind === 'paused', s: S.sessions[key] || null };
}
// Every class between two dates (inclusive), in time order. withCancelled adds cancelled ones, flagged; withPaused adds
// the ones a pause takes off the calendar, flagged. A moved class is off only if both its dates are in a pause.
function occurrences(from, to, onlyId, withCancelled, withPaused) {
  const out = [];
  for (const c of Object.values(S.classes)) {
    if (c.archived || (onlyId && c.id !== onlyId)) continue;
    for (const v of versions(c)) {
      const end = seriesEnd(v);
      let lo = from;
      if (v.start > lo) lo = v.start;
      if (v.from > lo) lo = v.from;
      const hi = end && end < to ? end : to;
      for (let d = lo; d <= hi; d = addDays(d, 1)) {
        if (!ruleHits(v, d) || c.moved[d]) continue;
        if (pausedOn(c, d)) { if (withPaused && !c.skip[d]) out.push(occ(c, v, d, d, v.time, 'paused')); } else if (c.skip[d]) { if (withCancelled) out.push(occ(c, v, d, d, v.time, 'cancelled')); } else out.push(occ(c, v, d, d, v.time));
      }
    }
    for (const [o, m] of Object.entries(c.moved)) {
      if (m.date < from || m.date > to) continue;
      const v = versionAt(c, o), end = v && seriesEnd(v);
      if (!v || !ruleHits(v, o) || (end && o > end)) continue;
      if (pausedOn(c, o)) { if (withPaused && !c.skip[o]) out.push(occ(c, v, o, m.date, m.time || v.time, 'paused')); } else if (c.skip[o]) { if (withCancelled) out.push(occ(c, v, o, m.date, m.time || v.time, 'cancelled')); } else out.push(occ(c, v, o, m.date, m.time || v.time, 'moved'));
    }
    for (const [x, t] of Object.entries(c.extra)) if (x >= from && x <= to) out.push(occ(c, null, 'x' + x, x, t || c.time, 'extra'));
  }
  return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.c.name.localeCompare(b.c.name));
}
function occByKey(key) {
  const i = key.lastIndexOf('@'), c = S.classes[key.slice(0, i)], orig = key.slice(i + 1);
  if (!c) return null;
  if (orig[0] === 'x') { const d = orig.slice(1); return c.extra[d] !== undefined ? occ(c, null, orig, d, c.extra[d] || c.time, 'extra') : null; }
  const v = versionAt(c, orig) || versions(c).pop(), m = c.moved[orig];
  if (c.skip[orig]) return occ(c, v, orig, m ? m.date : orig, (m && m.time) || v.time, 'cancelled');
  if (pausedOn(c, orig)) return occ(c, v, orig, m ? m.date : orig, (m && m.time) || v.time, 'paused');
  return m ? occ(c, v, orig, m.date, m.time || v.time, 'moved') : occ(c, v, orig, orig, v.time);
}
// The class's next session that isn't ticked off (today counts until it's ticked).
function nextOcc(c, from = today()) { return occurrences(from, addDays(from, 400), c.id).find(o => o.date > from || !(o.s && o.s.done)) || null; }
const upcoming = (c, n, from = today()) => occurrences(from, addDays(from, 400), c.id).filter(o => o.date > from || !(o.s && o.s.done)).slice(0, n);
const classCountIn = (c, from, to) => occurrences(from, to, c.id).length;

/* ---------- the record for one session (made the first time anything is saved on it) ---------- */
function sessionOf(o, create) {
  let s = S.sessions[o.key];
  if (!s && create) s = S.sessions[o.key] = { c: o.c.id, d: o.date, t: o.time, done: false, att: {}, refs: [], art: [], note: '', topic: '', tech: [], plan: null };
  if (s) { s.d = o.date; s.t = o.time; o.s = s; }
  return s;
}

/* ---------- planned lessons when a pause changes ---------- */
const hasLesson = s => !!(s && !s.done && (s.topic || s.plan || (s.tech || []).length || (s.refs || []).length));
// Does the class's usual pattern land on day d (pauses aside)?
const runsOn = (c, d) => { const v = versionAt(c, d), end = v && seriesEnd(v); return !!v && ruleHits(v, d) && (!end || d <= end); };
// A class's place in the course: its day and time, then its key, so two classes at the same time always sort one way.
const posOf = o => `${o.date} ${o.time}|${o.key}`;
// The class's planned (untaught) lessons, in course order, each on the class it's for: usual, moved or extra (like a term
// plan, which goes onto those too), at that class's real day and time. Cancelled classes keep theirs out of it.
// off: a pause takes the class off; runs: it's still a class of the course (extras always are).
function lessonRecs(c) {
  const out = [];
  for (const [k, s] of Object.entries(S.sessions)) {
    if (s.c !== c.id || !hasLesson(s)) continue;
    const o = occByKey(k);
    if (o && !o.cancelled) out.push({ k, d: o.date, orig: o.orig, moved: !!c.moved[o.orig], pos: posOf(o), off: o.paused, runs: o.extra || runsOn(c, o.orig) });
  }
  return out.sort((a, b) => a.pos.localeCompare(b.pos));
}
// The classes from day `from` that a lesson can go to, in course order: on the calendar (usual, moved or extra), not taught.
const lessonSlots = (c, from) => occurrences(from, addDays(from, 730), c.id).filter(o => !(o.s && o.s.done)).map(o => Object.assign(o, { pos: posOf(o) })).sort((a, b) => a.pos.localeCompare(b.pos));
// Lessons planned on the classes pause p takes off (including a class moved out of p's days, whose own day p takes),
// and where they'd go: in order onto the class's next classes after it. Lessons already planned from then on move along
// only as far as they need to (an empty class takes up the slack), so a course carries on where it left off; a lesson
// left in another break is a fixed point nothing moves past. Returns null when the pause hides no planned lessons,
// else { n (hidden), fits, pairs: [[fromKey, toKey]] }.
function lessonShift(c, p) {
  const t = today(), inP = d => d >= p.from && (!p.to || d <= p.to), recs = lessonRecs(c);
  const hidden = recs.filter(r => r.off && (inP(r.d) || (r.moved && inP(r.orig))));
  if (!hidden.length) return null;
  const from = hidden[0].d > t ? hidden[0].d : t, hid = new Set(hidden.map(r => r.k));
  const all = lessonSlots(c, from), onSlot = new Set(all.map(o => o.key));
  const wall = (recs.find(r => r.off && r.runs && !hid.has(r.k) && r.d >= from) || {}).pos || '';
  const slots = all.filter(o => !wall || o.pos < wall);
  const later = recs.filter(r => onSlot.has(r.k) && (!wall || r.pos < wall));
  const seq = hidden.map(r => Object.assign(r, { hid: true })).concat(later).sort((a, b) => a.pos.localeCompare(b.pos));
  const pairs = [];
  let i = 0;
  for (const r of seq) {
    while (i < slots.length && !r.hid && slots[i].pos < r.pos) i++;
    if (i >= slots.length) return { n: hidden.length, fits: false, pairs: [] };
    pairs.push([r.k, slots[i++].key]);
  }
  return { n: hidden.length, fits: true, pairs };
}
// When classes come back (a pause ends early, is shortened or removed), the lessons after them move up to fill them, in
// order, so a course carries on from the first class back (only if `chain`). A lesson moves up only through an unbroken
// run of lessons: a class that was empty anyway stops the run, so a lesson planned further ahead stays put. Lessons with
// no class any more (past the end of an "after N classes" course) take part at their old place in the course; any still
// without a class then go in at that place, the lessons after them moving along (or, if there's no room after, the ones
// before them moving up). A lesson left in a break is a fixed point nothing moves past. Unless `strict`, a lesson that
// can't be placed in order still goes on the nearest free class, so none are lost. `before`: the pauses before the
// change. Returns null if nothing moves, else { n, pairs: [[fromKey, toKey]] }.
function lessonPull(c, before, chain, strict) {
  const t = today(), slots = lessonSlots(c, t);
  const was = new Set(withPauses(c, before, () => lessonSlots(c, t).map(o => o.key)));
  const recs = lessonRecs(c).filter(r => r.d >= t), has = new Set(recs.map(r => r.k)), onSlot = new Set(slots.map(o => o.key));
  const walls = recs.filter(r => !onSlot.has(r.k) && r.off && r.runs).map(r => r.pos);
  const stranded = recs.filter(r => !onSlot.has(r.k) && !(r.off && r.runs));
  // The course from today: each class, and each lesson with no class at its old place, split into stretches by walls.
  const cells = slots.map(o => ({ pos: o.pos, key: o.key, slot: true, l: has.has(o.key) ? o.key : null, hole: !!chain && !was.has(o.key) && !has.has(o.key) }))
    .concat(stranded.map(r => ({ pos: r.pos, slot: false, l: r.k }))).sort((a, b) => a.pos.localeCompare(b.pos));
  cells.forEach(x => { x.seg = walls.filter(w => w < x.pos).length; });
  if (!stranded.length && !cells.some(x => x.hole)) return null;
  if (chain) {
    for (let j = 0; j < cells.length; j++) {
      const x = cells[j];
      if (!x.l) continue;
      let h = -1;
      for (let i = j - 1; i >= 0 && cells[i].seg === x.seg; i--) {
        const y = cells[i];
        if (!y.slot) continue;
        if (y.hole) h = i; else if (!y.l) break;
      }
      if (h < 0) continue;
      Object.assign(cells[h], { l: x.l, hole: false });
      x.l = null;
      if (x.slot) x.hole = true;
    }
  }
  if (!strict) {
    const posOfKey = new Map(recs.map(r => [r.k, r.pos]));
    for (const x of cells.filter(y => !y.slot && y.l)) {
      // its place: after every class holding a lesson that comes before it in the course
      const ss = cells.filter(y => y.slot && y.seg === x.seg);
      let at = ss.findIndex(y => y.pos > x.pos);
      if (at < 0) at = ss.length;
      ss.forEach((y, i) => { if (y.l && i >= at && posOfKey.get(y.l) < x.pos) at = i + 1; });
      let e = -1, g = -1;
      for (let i = at; i < ss.length && e < 0; i++) if (!ss[i].l) e = i;
      for (let i = at - 1; i >= 0 && e < 0 && g < 0; i--) if (!ss[i].l) g = i;
      if (e >= 0) { for (let i = e; i > at; i--) ss[i].l = ss[i - 1].l; ss[at].l = x.l; x.l = null; }
      else if (g >= 0) { for (let i = g; i < at - 1; i++) ss[i].l = ss[i + 1].l; ss[at - 1].l = x.l; x.l = null; }
      else {
        const free = cells.filter(y => y.slot && !y.l), near = free.find(y => y.pos > x.pos) || free[free.length - 1];
        if (near) { near.l = x.l; x.l = null; }
      }
    }
  }
  const pairs = cells.filter(x => x.slot && x.l && x.l !== x.key).map(x => [x.l, x.key]);
  return pairs.length ? { n: pairs.length, pairs } : null;
}
// Moves lessons (topic, techniques, lesson plan, references) all at once; notes, artworks and who came stay with their
// dates, and saved term plans follow their lessons. Nothing moves if a class can't be found or a lesson would be
// written over. Returns how many lessons moved.
function applyPairs(c, pairs) {
  const moves = (pairs || []).filter(([a, b]) => a !== b && S.sessions[a]);
  if (!moves.length) return 0;
  const from = new Set(moves.map(([a]) => a)), tos = moves.map(([, b]) => occByKey(b));
  if (tos.some(o => !o) || moves.some(([, b]) => !from.has(b) && hasLesson(S.sessions[b]))) return 0;
  const taken = moves.map(([a]) => { const s = S.sessions[a]; return { topic: s.topic || '', tech: s.tech || [], plan: s.plan || null, refs: s.refs || [] }; });
  moves.forEach(([a]) => Object.assign(S.sessions[a], { topic: '', tech: [], plan: null, refs: [] }));
  tos.forEach((o, i) => Object.assign(sessionOf(o, true), taken[i]));
  const map = new Map(moves);
  for (const pl of Object.values(S.plans)) if (pl.cid === c.id && Array.isArray(pl.keys)) pl.keys = pl.keys.map(k => map.get(k) || k);
  return moves.length;
}
const applyShift = (c, sh) => (sh && sh.fits ? applyPairs(c, sh.pairs) : 0);
const dayOfKey = k => { const o = occByKey(k); return o ? o.date + o.time : k.slice(k.lastIndexOf('@') + 1); };
// Changes class c's pauses, keeping its planned lessons in order. With opts.move it works like removing the old pause and
// adding the new one, in two steps: first the pauses become `keep` and the lessons after classes that come back move up
// to fill them; then they become `next` and lessons on the days newly taken off by the pause that includes opts.at go to
// the classes after it. If that last part can't be done (no opts.move, or not enough classes after the break), nothing
// moves after all. Either way, lessons left with no class under `next` (past the end of a course) then go after the
// last lesson. Returns what happened overall: { up: on earlier classes now, later: on later ones, on: moved out of the
// break, stuck: left in it, sig: the moves, to compare two runs }.
function repause(c, keep, next, opts = {}) {
  const before = c.pauses || [], res = { up: 0, later: 0, on: 0, stuck: 0, sig: '' };
  keep = mergePauses(keep);
  next = mergePauses(next);
  let pos;
  const track = () => { pos = new Map(lessonRecs(c).map(r => [r.k, r.k])); };
  const follow = pairs => { const m = new Map(pairs); for (const [o, k] of pos) if (m.has(k)) pos.set(o, m.get(k)); };
  const shiftFor = () => { const p = opts.at && !sameDays(next, keep) ? pauseIn(next, opts.at) : null; return p ? lessonShift(c, p) : null; };
  track();
  const sn = pauseSnap([c]);
  let done = false;
  if (opts.move) {
    if (!sameDays(keep, before)) { c.pauses = keep; const pl = lessonPull(c, before, true, true); if (pl && applyPairs(c, pl.pairs)) follow(pl.pairs); }
    c.pauses = next;
    const sh = shiftFor();
    if (!sh) done = true;
    else if (sh.fits && applyPairs(c, sh.pairs)) { follow(sh.pairs); res.on = sh.n; done = true; }
  }
  if (!done) {
    pauseRestore(sn);
    track();
    c.pauses = next;
  }
  const pl = lessonPull(c, before, false);
  if (pl && applyPairs(c, pl.pairs)) follow(pl.pairs);
  if (!done) { const sh = shiftFor(); if (sh) res.stuck = sh.n; }
  const moved = [...pos].filter(([o, k]) => o !== k);
  moved.forEach(([o, k]) => { if (dayOfKey(k) < dayOfKey(o)) res.up++; else res.later++; });
  res.sig = JSON.stringify(moved.sort());
  return res;
}
// Everything a pause change can touch for these classes (their pauses, sessions and saved plans), to put back with Undo
// or after a trial run. Putting back keeps the same objects, so anything holding a session still sees it.
function pauseSnap(cs) {
  const ids = new Set(cs.map(c => c.id)), copy = x => JSON.parse(JSON.stringify(x));
  return {
    ids, cls: cs.map(c => [c, c.pauses, (c.pauses || []).map(p => [p, Object.assign({}, p)])]),
    ses: Object.entries(S.sessions).filter(([, s]) => ids.has(s.c)).map(([k, s]) => [k, s, copy(s)]),
    plans: Object.values(S.plans).filter(p => ids.has(p.cid)).map(p => [p, (p.keys || []).slice()]),
  };
}
function pauseRestore(sn) {
  sn.cls.forEach(([c, arr, ps]) => { c.pauses = arr || []; c.pauses.splice(0, c.pauses.length, ...ps.map(([p, v]) => { Object.keys(p).forEach(f => delete p[f]); return Object.assign(p, v); })); });
  const kept = new Set(sn.ses.map(([k]) => k));
  for (const [k, s] of Object.entries(S.sessions)) if (sn.ids.has(s.c) && !kept.has(k)) delete S.sessions[k];
  sn.ses.forEach(([k, s, v]) => { Object.keys(s).forEach(f => delete s[f]); Object.assign(s, JSON.parse(JSON.stringify(v))); S.sessions[k] = s; });
  sn.plans.forEach(([p, keys]) => { p.keys = keys.slice(); });
}
// Works out what fn would do to these classes, then puts everything back.
function dryRun(cs, fn) { const sn = pauseSnap(cs); try { return fn(); } finally { pauseRestore(sn); } }

/* ---------- pay ---------- */
const activeStudents = (c, d) => c.students.filter(st => (!st.from || st.from <= d) && (!st.to || st.to >= d));
// Term students are counted every class (they've paid for the term); casual students only when ticked as there.
const isHere = (s, st) => { const a = s && s.att ? s.att[st.id] : undefined; return st.type === 'term' ? a !== 0 : a === 1; };
const rateOf = (c, st) => (hasNum(st.rate) ? num(st.rate) : num(st.type === 'term' ? c.pay.term : c.pay.casual));
function payLines(c, s, d) {
  if (c.kind === 'private') return [['Private class', num(c.pay.flat)]];
  if (c.pay.mode === 'flat') return [['Class fee', num(c.pay.flat)]];
  const lines = [];
  for (const st of activeStudents(c, d)) {
    if (st.type === 'term') lines.push([`${st.name || 'Student'} · term`, rateOf(c, st), isHere(s, st) ? '' : 'away, paid for the term', st.id]);
    else if (isHere(s, st)) lines.push([`${st.name || 'Student'} · ${st.from && st.from === st.to ? 'drop-in' : 'casual'}`, rateOf(c, st), '', st.id]);
  }
  return lines;
}
const round2 = n => Math.round(n * 100) / 100;
const linesTotal = lines => round2(sum(lines.map(l => l[1])));
// What a session is worth: the saved amount once ticked, otherwise worked out from the class's settings.
function payOf(o) {
  const s = o.s || S.sessions[o.key];
  if (s && hasNum(s.adj)) return num(s.adj);
  if (s && s.done && s.pay) return s.pay.total;
  return linesTotal(payLines(o.c, s, o.date));
}
function snapPay(o, s) { const lines = payLines(o.c, s, o.date); s.pay = { total: linesTotal(lines), lines }; }
function setDone(o, done) {
  const s = sessionOf(o, true);
  s.done = !!done;
  s.at = done ? Date.now() : 0;
  if (done) snapPay(o, s); else s.pay = null;
  save();
}
// Works the saved amount out again (after attendance or rates change on a ticked session).
function refreshPay(o) { const s = o.s || S.sessions[o.key]; if (s && s.done) snapPay(o, s); }
const amountOf = s => (hasNum(s.adj) ? num(s.adj) : s.pay ? s.pay.total : 0);

/* ---------- earnings ---------- */
// Ticked sessions between two dates, from every class (including ones archived or deleted since).
function doneBetween(from, to) {
  return Object.entries(S.sessions).filter(([, s]) => s.done && s.d >= from && s.d <= to)
    .map(([key, s]) => ({ key, s, c: S.classes[s.c] || null, amt: amountOf(s) }))
    .sort((a, b) => (a.s.d + (a.s.t || '')).localeCompare(b.s.d + (b.s.t || '')));
}
const earnedBetween = (from, to) => round2(sum(doneBetween(from, to).map(x => x.amt)));
function weekSummary(mon) {
  const sun = addDays(mon, 6), t = today();
  const occs = occurrences(mon, sun), done = doneBetween(mon, sun);
  const open = occs.filter(o => !(o.s && o.s.done));
  const ahead = open.filter(o => o.date >= t), missed = open.filter(o => o.date < t);
  return { mon, sun, occs, done, earned: round2(sum(done.map(x => x.amt))), ahead, aheadAmt: round2(sum(ahead.map(payOf))), missed, missedAmt: round2(sum(missed.map(payOf))) };
}
// Past classes (last 8 weeks) that haven't been ticked as taught.
const notTicked = () => occurrences(addDays(today(), -56), addDays(today(), -1)).filter(o => !(o.s && o.s.done));
// The Australian financial year (1 July to 30 June) that day d falls in.
const finYearStart = d => (+d.slice(5, 7) >= 7 ? `${d.slice(0, 4)}-07-01` : `${+d.slice(0, 4) - 1}-07-01`);
const finYearEnd = d => `${+finYearStart(d).slice(0, 4) + 1}-06-30`;
const finYearName = d => { const y = +finYearStart(d).slice(0, 4); return `${y}–${String(y + 1).slice(2)}`; };

/* ---------- words ---------- */
function repeatText(c, short) {
  const r = c.rep;
  if (r.type === 'once') return `Once, ${fmtDate(c.start, { long: !short })}`;
  let s;
  if (r.type === 'weekly') {
    const days = r.days.slice().sort((a, b) => a - b).map(i => (short ? DAY_SHORT[i] : DAY_LONG[i]));
    s = r.every === 1 ? `Every ${joinAnd(days)}` : r.every === 2 ? `Every second ${joinAnd(days)}` : `Every ${ordinal(r.every)} week on ${joinAnd(days)}`;
  } else {
    const sd = D(c.start).getUTCDate(), wd = DAY_LONG[dow(c.start)];
    s = r.month === 'date' ? `Monthly on the ${ordinal(sd)}` : r.month === 'last' ? `Monthly on the last ${wd}` : `Monthly on the ${ordinal(Math.min(4, Math.ceil(sd / 7)))} ${wd}`;
  }
  if (c.termsOnly) s += short ? ', in term' : ', school terms only';
  if (!short) {
    if (r.end === 'date' && validDate(r.until)) s += `, until ${fmtDate(r.until, { noDay: true })}`;
    if (r.end === 'count') s += `, ${plural(r.count, 'class', 'classes')} from ${fmtDate(c.since && c.since > c.start ? c.since : c.start, { noDay: true })}`;
  }
  return s;
}
function payText(c) {
  if (c.kind === 'private' || c.pay.mode === 'flat') return `${money(c.pay.flat)} a class`;
  const types = new Set(c.students.filter(st => !(st.from && st.from === st.to)).map(st => st.type)), parts = [];
  if (types.has('term') || !types.size) parts.push(`term ${money(c.pay.term)}`);
  if (types.has('casual') || !types.size) parts.push(`casual ${money(c.pay.casual)}`);
  return `${parts.join(', ')} a student`;
}
const regulars = c => c.students.filter(st => !(st.from && st.from === st.to) && (!st.to || st.to >= today()));
const kindLabel = c => (c.kind === 'group' ? `Group · ${plural(regulars(c).length, 'student')}` : `Private${c.students[0] && c.students[0].name ? ` · ${esc(c.students[0].name)}` : ''}`);
