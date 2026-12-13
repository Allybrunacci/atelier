/* Atelier — pausing classes for a break (school or uni holidays, time off): their usual classes come off the calendar
   until they're back, and lessons planned in the break can move along to the classes after it */
'use strict';

// Southern seasons, by month, for naming the holidays.
const SOUTH_SEASONS = ['Summer', 'Summer', 'Autumn', 'Autumn', 'Autumn', 'Winter', 'Winter', 'Winter', 'Spring', 'Spring', 'Spring', 'Summer'];
const holName = h => `${SOUTH_SEASONS[+(h.to ? addDays(h.from, Math.floor(daysBetween(h.from, h.to) / 2)) : h.from).slice(5, 7) - 1]} holidays`;
// "3–19 Jul 2027", "18 Dec – 2 Feb 2027", "from 18 Dec"
function fmtRange(a, b) {
  if (!b) return `from ${fmtDate(a, { noDay: true })}`;
  if (a.slice(0, 7) === b.slice(0, 7)) return `${+a.slice(8)}–${fmtDate(b, { noDay: true })}`;
  return `${fmtDate(a, { noDay: true, year: a.slice(0, 4) === b.slice(0, 4) ? false : undefined })} – ${fmtDate(b, { noDay: true })}`;
}
const holDates = h => fmtRange(h.from, h.to);
// Pauses running today or still to come.
const livePauses = c => (c.pauses || []).filter(p => !p.to || p.to >= today());
const pauseBack = p => (p.to ? `back ${fmtDate(backOn(p))}` : 'until you restart it');

// The classes a set of pauses takes off between two dates, compared with the pauses in `base`: those on the dates, and
// any class moved from one of them (wherever it was moved to).
function offBy(c, base, ps, from, to) {
  const md = Object.entries(c.moved || {}).filter(([o]) => o >= from && o <= to).map(([, m]) => m.date);
  const lo = [from].concat(md).sort()[0], hi = [to].concat(md).sort().pop();
  const inRange = o => (o.date >= from && o.date <= to) || (o.moved && o.orig >= from && o.orig <= to);
  const before = withPauses(c, base, () => occurrences(lo, hi, c.id)).filter(inRange);
  const after = new Set(withPauses(c, ps, () => occurrences(lo, hi, c.id).map(o => o.key)));
  return before.filter(o => !after.has(o.key));
}
const undoTo = sn => () => { pauseRestore(sn); save(); refresh(); };
const lessonsUp = n => (n ? `. ${plural(n, 'lesson')} moved to fill the classes that are back` : '');

/* ---------- the pause sheet: new pauses (one class or several) and changing one ---------- */
// opts: { cid } a class's own page · { cid, from } from one of its dates · { date } a day picked on the calendar
// · { edit: { cid, id } } change a pause · onSaved: called once it's saved (before the screen redraws)
function openPause(opts = {}) {
  const t = today(), cls = liveClasses();
  const ed = opts.edit ? S.classes[opts.edit.cid] : null, ep = ed ? (ed.pauses || []).find(p => p.id === opts.edit.id) : null;
  if (opts.edit && !ep) { toast('That pause has ended or been removed.'); return; }
  if (!ep && !cls.length) { toast('Add a class first'); return; }
  const day = opts.from || opts.date || '', hols = S.terms.length ? holidaysFrom(day || t, 3) : [];
  const holOf = d => hols.find(h => d >= h.from && (!h.to || d <= h.to)) || null;
  let from, back, open, err = '', move = true;
  if (ep) { from = ep.from; open = !ep.to; back = ep.to ? backOn(ep) : addDays(ep.from, 7); }
  else if (day) { const h = holOf(day); from = day; open = !!h && !h.to; back = h && h.to ? addDays(h.to, 1) : addDays(day, 7); }
  else if (hols[0]) { const h = hols[0]; from = h.from; open = !h.to; back = h.to ? addDays(h.to, 1) : addDays(h.from, 7); }
  else { from = t; open = false; back = addDays(t, 7); }
  const base = c => (ep ? (c.pauses || []).filter(p => p.id !== ep.id) : c.pauses || []);
  const toDay = () => (open ? '' : addDays(back, -1));
  const valid = () => validDate(from) && (open || (validDate(back) && back > from));
  const planned = c => mergePauses(base(c).concat([{ id: ep ? ep.id : 'new', from, to: toDay() }]));
  // Which classes start ticked: the one it's for, or (from the calendar) every class the dates take classes off.
  const sel = new Set(ep ? [ed.id] : opts.cid ? [opts.cid] : []);
  if (!ep && !opts.cid && valid()) cls.forEach(c => { if (offBy(c, base(c), planned(c), from, toDay() || addDays(from, 365)).length) sel.add(c.id); });
  if (!sel.size) cls.forEach(c => sel.add(c.id));

  const holChips = () => hols.map((h, i) => chip(`<b>${holName(h)}</b><small>${holDates(h)}</small>`, from === h.from && (h.to ? !open && back === addDays(h.to, 1) : open), `data-act="hol" data-i="${i}" aria-label="${holName(h)}, after ${esc(h.after)}: ${h.to ? `${fmtDate(h.from, { long: true })} to ${fmtDate(h.to, { long: true })}` : `from ${fmtDate(h.from, { long: true })}`}"`)).join('');
  const saveLabel = () => (ep ? 'Save' : sel.size > 1 ? `Pause ${sel.size} classes` : 'Pause class');
  const live = () => {
    if (!valid()) return '<p class="fine" style="margin-top:12px">Choose the first day off and the day classes are back.</p>';
    const to = toDay(), hi = to || addDays(from, 365);
    let movable = 0, stuck = 0;
    const rows = (ep ? [ed] : cls).map(c => {
      const ps = planned(c), off = offBy(c, base(c), ps, from, hi).filter(o => !o.extra);
      const kept = withPauses(c, ps, () => occurrences(from, hi, c.id).filter(o => !o.extra && o.s && o.s.done).length);
      let txt = !off.length ? `No classes on these dates${c.termsOnly ? ' (it only runs in school terms)' : ''}`
        : to ? `${plural(off.length, 'class', 'classes')} off: ${fmtDate(off[0].date)}${off.length > 1 ? ` to ${fmtDate(off[off.length - 1].date)}` : ''}` : `Off from ${fmtDate(off[0].date)}`;
      if (kept) txt += ` · ${plural(kept, 'ticked class stays', 'ticked classes stay')}`;
      if (sel.has(c.id)) {
        const rT = dryRun([c], () => repause(c, base(c), ps, { move: true, at: from }));
        if (!ep) movable += rT.on;
        else if (rT.sig !== dryRun([c], () => repause(c, base(c), ps, { move: false, at: from })).sig) movable += rT.up + rT.later;
        stuck += rT.stuck;
      }
      return ep ? `<p class="fine pz-one">${txt}</p>` : `<label class="check"><input type="checkbox" name="pc" value="${c.id}"${sel.has(c.id) ? ' checked' : ''}><span><b>${esc(c.name)}</b><small>${txt}</small></span></label>`;
    });
    let h = ep ? rows.join('') : `<h3>Which classes</h3><div class="list pz-list">${rows.join('')}</div>`;
    if (movable) h += ep ? `<label class="check" style="margin-top:8px"><input type="checkbox" name="pmove"${move ? ' checked' : ''}><span>Move planned lessons to fit the new dates<small>${plural(movable, 'lesson moves', 'lessons move')}, so the course keeps its order.</small></span></label>`
      : `<label class="check" style="margin-top:8px"><input type="checkbox" name="pmove"${move ? ' checked' : ''}><span>Move ${movable === 1 ? 'the lesson' : `the ${movable} lessons`} planned in the break to the classes after it<small>Lessons planned for later move along to make room, so a term plan keeps its order.</small></span></label>`;
    if (stuck) h += `<p class="fine" style="margin-top:8px">${icon('info', 'sm')} ${plural(stuck, 'lesson is', 'lessons are')} planned in the break. ${to ? `There aren’t enough classes after it to move ${stuck === 1 ? 'it' : 'them'} to, so ${stuck === 1 ? 'it stays' : 'they stay'} with ${stuck === 1 ? 'its date' : 'their dates'}.` : `${stuck === 1 ? 'It stays' : 'They stay'} with ${stuck === 1 ? 'its date' : 'their dates'} for now. When you restart, Atelier offers to move ${stuck === 1 ? 'it' : 'them'} to the next classes.`}</p>`;
    return h;
  };
  let liveHtml = '', holHtml = '';
  const tpl = () => framed(sheetHead(ep ? 'Change this pause' : 'Pause classes', ep ? esc(ed.name) : 'For a break, like the school holidays. Their usual classes come off the calendar until they’re back.'),
    `${err ? `<p class="err" role="alert" style="margin:0 0 12px">${err}</p>` : ''}
    ${hols.length ? `<div class="g-l">School holidays</div><div class="chips pz-hols">${holHtml = holChips()}</div>` : ''}
    <div class="two" style="margin-top:${hols.length ? 16 : 0}px"><label class="field"><span class="f-l">First day off</span><input type="date" name="pfrom" value="${esc(from)}"></label><label class="field"><span class="f-l">Back on</span><input type="date" name="pback" value="${esc(back)}"${open ? ' disabled' : ''}></label></div>
    <label class="check" style="margin-top:-8px"><input type="checkbox" name="popen"${open ? ' checked' : ''}><span>Until I restart it<small>No end date. Restart from the class’s page when you’re back.</small></span></label>
    <div class="pz-live">${liveHtml = live()}</div>
    ${ep ? `<div class="btn-row"><button type="button" class="btn danger-ghost" data-act="premove">${icon('trash')} Remove this pause</button></div>`
    : S.terms.length ? `<p class="fine" style="margin-top:16px">${icon('info', 'sm')} If a class never runs in the school holidays, you can turn on “School terms only” in Edit class instead. It then skips every holiday by itself.</p>` : ''}`,
    `<button type="button" class="btn" data-close>Cancel</button><button type="button" class="btn primary grow" data-act="psave">${saveLabel()}</button>`);
  // Redraws only what's changed, so a date box keeps its place, and a tap on Save that blurs a date box (which fires
  // "change" mid-tap) isn't lost: WebKit drops the click if the button's contents are replaced under the finger.
  const partial = keep => {
    const lv = $('.pz-live', sh.el), hc = $('.pz-hols', sh.el), sb = $('[data-act=psave]', sh.el);
    const L = live(), Hh = holChips(), lab = saveLabel();
    if (lv && L !== liveHtml) { lv.innerHTML = L; liveHtml = L; }
    if (hc && Hh !== holHtml) { hc.innerHTML = Hh; holHtml = Hh; }
    if (sb && sb.textContent !== lab) sb.textContent = lab;
    if (keep) { const el = $(`.pz-live [name="${keep.name}"][value="${keep.value}"]`, sh.el); if (el) el.focus({ preventScroll: true }); }
  };
  const readDates = () => {
    const f = $('[name=pfrom]', sh.el), b = $('[name=pback]', sh.el), o = $('[name=popen]', sh.el);
    if (f && f.value) from = f.value;
    if (b && b.value) back = b.value;
    if (o) open = o.checked;
  };
  const doSave = () => {
    readDates();
    const cs = ep ? [ed] : [...sel].map(id => S.classes[id]).filter(Boolean);
    err = !validDate(from) ? 'Choose the first day off.' : !open && !validDate(back) ? 'Choose the day classes are back, or tick “Until I restart it”.'
      : !open && back <= from ? 'The day classes are back needs to be after the first day off.' : !cs.length ? 'Choose at least one class.' : '';
    if (err) { sh.set(tpl()); $('.sheet-scroll', sh.el).scrollTop = 0; return; }
    const to = toDay(), sn = pauseSnap(cs);
    let moved = 0;
    for (const c of cs) {
      const r = repause(c, base(c), base(c).concat([{ id: ep ? ep.id : uid(), from, to }]), { move, at: from });
      moved += ep ? r.up + r.later : r.on;
    }
    save();
    sh.close();
    if (opts.onSaved) opts.onSaved();
    refresh();
    const who = cs.length === 1 ? esc(cs[0].name) : plural(cs.length, 'class', 'classes');
    toast(`${icon('pause')} ${ep ? `Pause changed. ${who} is` : `${who} ${cs.length === 1 ? 'is' : 'are'}`} paused ${to ? `from ${fmtDate(from)}, back ${fmtDate(back)}` : `from ${fmtDate(from)} until you restart`}${moved ? `. ${plural(moved, 'lesson')} moved ${ep ? 'to fit the new dates' : 'after the break'}` : ''}`, { undo: undoTo(sn), ms: 8000 });
  };
  const sh = openSheet(tpl(), {
    label: ep ? 'Change this pause' : 'Pause classes',
    act: {
      hol: a => { const h = hols[+a.dataset.i]; if (!h) return; from = h.from; open = !h.to; if (h.to) back = addDays(h.to, 1); err = ''; sh.set(tpl()); },
      psave: doSave,
      premove: async () => {
        const back2 = ep.from < t ? withPauses(ed, base(ed), () => occurrences(ep.from, addDays(t, -1), ed.id).filter(o => !(o.s && o.s.done)).length) : 0;
        if (back2 && !(await ask({ title: 'Remove this pause?', body: `${plural(back2, 'class', 'classes')} from the break ${back2 === 1 ? 'has' : 'have'} already gone by, and ${back2 === 1 ? 'it' : 'they'}’ll come back as not ticked. To end the break today instead, use Restart now on the class’s page.`, ok: 'Remove it', cancel: 'Keep it' }))) return;
        const sn = pauseSnap([ed]), r = repause(ed, base(ed), base(ed), { move });
        save();
        sh.close();
        refresh();
        toast(`${icon('undo')} Pause removed. ${esc(ed.name)}’s classes are back on the calendar${lessonsUp(r.up + r.later)}`, { undo: undoTo(sn), ms: 8000 });
      },
    },
    change: e => {
      const el = e.target;
      if (el.name === 'pfrom' || el.name === 'pback') { readDates(); err = ''; partial(); }
      else if (el.name === 'popen') { readDates(); sh.set(tpl()); }
      else if (el.name === 'pc') { if (el.checked) sel.add(el.value); else sel.delete(el.value); partial({ name: 'pc', value: el.value }); }
      else if (el.name === 'pmove') move = el.checked;
    },
  });
  return sh;
}

/* ---------- restarting early ---------- */
// Ends the pause running today, so classes are back from today. Past days in the break stay off, so they don't come
// back as "not ticked". The lessons after the break move up to fill the classes that are back; then it offers to move
// lessons planned in the break itself to the next classes.
async function restartClass(c) {
  const t = today(), p = pauseAt(c, t);
  if (!p) return;
  const sn = pauseSnap([c]), next = p.from >= t ? c.pauses.filter(x => x !== p) : c.pauses.map(x => (x === p ? Object.assign({}, x, { to: addDays(t, -1) }) : x));
  const r = repause(c, next, next, { move: true });
  save();
  refresh();
  const nx = nextOcc(c);
  toast(`${icon('play')} ${esc(c.name)} is back on${nx ? `. Next class ${relDay(nx.date) === 'Today' ? 'today' : relDay(nx.date) === 'Tomorrow' ? 'tomorrow' : fmtDate(nx.date)}, ${fmtTime(nx.time)}` : ''}${lessonsUp(r.up + r.later)}`, { undo: undoTo(sn), ms: 8000 });
  const still = c.pauses.find(x => x.id === p.id), shf = still ? lessonShift(c, still) : null;
  if (!shf || !shf.fits) return;
  const yes = await ask({ title: 'Move the planned lessons?', body: `${plural(shf.n, 'lesson was', 'lessons were')} planned for classes in the break. Move ${shf.n === 1 ? 'it' : 'them'} to ${esc(c.name)}’s next classes? Lessons planned for later move along to make room.`, ok: shf.n === 1 ? 'Move it' : 'Move them', cancel: 'Leave them' });
  if (!yes || pauseAt(c, today())) return;
  const again = c.pauses.find(x => x.id === p.id), now = again ? lessonShift(c, again) : null;
  if (!now || !now.fits) return;
  const sn2 = pauseSnap([c]);
  applyShift(c, now);
  save();
  refresh();
  toast(`${icon('check')} ${plural(now.n, 'lesson')} moved to the next classes`, { undo: undoTo(sn2), ms: 8000 });
}

/* ---------- pause notes for other screens ---------- */
// A class's history: where a break began.
const pauseMark = p => `<div class="tl tl-pause"><div class="tl-h"><span>${icon('pause', 'sm')} <b>Paused</b></span></div><p class="tl-sub" style="margin:2px 0 0">${fmtDate(p.from, { long: true })}${p.to ? ` to ${fmtDate(p.to, { long: true })}` : ', until restarted'}</p></div>`;
// The class page: each pause running now or still to come.
function pauseCallout(c, p) {
  const now = p.from <= today();
  const txt = now ? (p.to ? `<b>Paused</b>, back on ${fmtDate(backOn(p), { long: true })}.` : `<b>Paused</b> since ${fmtDate(p.from, { long: true })}, until you restart it.`)
    : `<b>Pause coming up</b>: from ${fmtDate(p.from, { long: true })}, ${p.to ? `back on ${fmtDate(backOn(p), { long: true })}` : 'until you restart it'}.`;
  return `<div class="callout pause">${icon('pause')}<div><p>${txt}</p>
    <div class="btn-row" style="margin-top:8px">${now ? `<button type="button" class="btn sm" data-act="prestart">${icon('play', 'sm')} Restart now</button>` : ''}<button type="button" class="btn sm ghost" data-act="pedit" data-id="${esc(p.id)}">Change</button></div></div></div>`;
}
// Today: classes on a break, grouped by when they're back.
function pausedToday() {
  const t = today(), groups = new Map();
  for (const c of liveClasses()) { const p = pauseAt(c, t); if (p) { const k = backOn(p); groups.set(k, (groups.get(k) || []).concat([c])); } }
  if (!groups.size) return '';
  const parts = [...groups.entries()].sort((a, b) => (a[0] || '9').localeCompare(b[0] || '9'))
    .map(([k, cs]) => `${k ? `back ${relDay(k) === 'Tomorrow' ? 'tomorrow' : fmtDate(k)}` : 'until you restart'}: ${cs.map(c => `<a href="#/class/${c.id}">${esc(c.name)}</a>`).join(', ')}`);
  return `<p class="fine pz-note">${icon('pause', 'sm')} Paused, ${parts.join('. Paused, ')}.</p>`;
}
