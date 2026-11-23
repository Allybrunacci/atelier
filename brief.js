/* Atelier — client summaries: what we’ll do and what to have ready, to send before a class, as a message or a PDF */
'use strict';

/* ---------- building a summary ----------
   A summary is plain data, so it can be edited, kept with a class session, and turned into a message or a PDF:
   { kind, to, lead, title, when, where, meta, intro, runHead, rowsKind, rows: [{ m, h, t }], matHead, mat: [{ t, who }],
     notes: { key: true }, extra, sign, contact } */
const BRIEF_NOTES = [
  ['mess', 'Please wear clothes that can get messy, or bring an apron or an old shirt.'],
  ['allergy', 'Please let me know about any allergies, sensitivities or access needs before we start.'],
  ['share', 'There’s no right or wrong way to do any of this, and sharing is always optional.'],
  ['outside', 'Part of the session is outside, so please bring a hat, sunscreen and a water bottle.'],
  ['snack', 'Please pack a snack and a water bottle.'],
  ['early', 'Please arrive a few minutes early so we can start on time.'],
];
const BRIEF_NOTE_BY = Object.fromEntries(BRIEF_NOTES);
// Things only the client can bring, like a photo of themselves or something from home.
const BR_PERSONAL = /\b(from home|your own|own garden|of yourself|treasured|keepsakes?|photo of the person|photo of each person)\b/i;
const BR_MESSY = /\b(paints?|inks?|clay|dyes?|charcoal|chalk pastels?|plaster|gloop|dough|shaving cream|glitter|mud)\b/i;
const BR_ALLERGY = /\b(flour|dough|wool|roving|lavender|scents?|scented|spices?|beans|lentils|nuts?|latex|soap|shaving cream|cornflour|essential oils?|seeds|petals|flowers)\b/i;
const BR_OUTSIDE = /\b(sunscreen|sun safety|sun-safe)\b/i;

const brFirst = s => { const m = /^[\s\S]*?[.!?](?=\s|$)/.exec(s || ''); return (m ? m[0] : s || '').trim(); };
const brLc = s => (s && !/^[A-Z]{2}/.test(s) ? s[0].toLowerCase() + s.slice(1) : s || '');
const brQuote = s => `“${String(s || '').trim().replace(/^[“"]+|[”"]+$/g, '')}”`;
// A friendly first name for “Hi …”: “Sarah Brown” → “Sarah”, “Dr Lee” stays whole.
function brName(s) {
  const w = String(s || '').replace(/\(.*?\)/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '';
  if (/^the$/i.test(w[0])) return w.slice(1).join(' ');
  return /^(mr|mrs|ms|miss|dr|mx)\.?$/i.test(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0];
}
// Teacher-facing steps read better for a client without “Invite everyone to…”.
const brStep = s => String(s || '').trim().replace(/^(?:Invite|Ask|Encourage|Get) (?:everyone|each person|students|the group|the class|people|participants|the children|children|each student|them) to (\S)/i, (m, c) => c.toUpperCase());
// Preparation the teacher does beforehand isn’t part of the client’s run-through (anything to bring is in the materials).
const BR_PREP = /^(Before (the )?(class|session|lesson)|(A|One) (week|day|few days) (ahead|before)|The day before|Ahead of (the )?(class|session)|In advance|Beforehand)\b/i;
function brMat(list, dflt) {
  const seen = new Set(), out = [];
  (list || []).forEach(raw => {
    const t = String(raw || '').trim(), k = t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (!t || seen.has(k)) return;
    seen.add(k);
    out.push({ t, who: BR_PERSONAL.test(t) ? 'them' : dflt });
  });
  return out;
}
// A holiday workshop or seasonal idea by its title (each title is used once).
function brIdea(t) {
  if (typeof HOLIDAY_WORKSHOPS !== 'undefined') { const w = HOLIDAY_WORKSHOPS.find(x => x.t === t); if (w) return w; }
  if (typeof SEASONS !== 'undefined') for (const s of SEASONS) { const x = s.ideas.find(i => i.t === t); if (x) return x; }
  return null;
}
const brTechMat = ids => (ids || []).flatMap(id => (id.startsWith('a:') ? (THERAPY_BY[id.slice(2)] || {}).mat : (TECH_BY[id] || {}).mat) || []);
function brPlanMat(p, techIds) {
  if (p && p.mat && p.mat.length) return p.mat;
  if (p && p.act && THERAPY_BY[p.act]) return THERAPY_BY[p.act].mat;
  if (p && (p.kind === 'workshop' || p.kind === 'season')) { const x = brIdea(p.t); if (x && x.mat) return x.mat; }
  return brTechMat(p && p.tech && p.tech.length ? p.tech : techIds);
}
// How the session will run, in words for the client: timed parts from the plan.
function brRows(p, mins) {
  if (!p) return [];
  if (p.parts) return p.parts.map(x => ({ m: x[0], h: x[1], t: x[2] }));
  if (p.kind === 'therapy' && typeof therapySheet === 'function') {
    const q = Object.assign({}, p, {
      open: p.open ? `A gentle check-in to start, such as ${brQuote(p.open)}` : 'A gentle check-in to start.',
      share: 'A chance to look back at the work and talk about it, if you’d like to. Sharing is always optional.',
    });
    return therapySheet(q, mins).map(r => ({ m: r[0], h: r[1], t: r[2] }));
  }
  const ids = (p.tech || []).filter(id => TECH_BY[id]), t0 = TECH_BY[ids[0]];
  let demo = p.demo;
  if (p.kind !== 'season' && ids.length) demo = `A short demonstration of ${joinAnd(ids.map(id => brLc(TECH_BY[id].n)))}${ids.length === 1 && t0.sum ? `: ${brLc(t0.sum)}` : '.'}`;
  return runSheet(Object.assign({}, p, { demo, kids: '' }), mins, p.age).map(r => ({ m: r[0], h: r[1], t: r[2] }));
}
function brIntro(p, techIds) {
  if (p && p.act && THERAPY_BY[p.act]) { const a = THERAPY_BY[p.act]; return `${a.sum} ${brFirst(a.purpose)}`; }
  if (p && (p.kind === 'workshop' || p.kind === 'season') && p.aim) return p.aim;
  const t = TECH_BY[((p && p.tech && p.tech.length ? p.tech : techIds) || []).find(id => TECH_BY[id])];
  if (t) return brFirst(t.what);
  return (p && p.aim) || '';
}
// Outdoor activities say so in their care notes (sun safety), so only those are checked for it.
function brNotes({ mess, text, therapy, mins, care = '' }) {
  return { mess: mess === undefined ? BR_MESSY.test(text) : mess >= 2, allergy: BR_ALLERGY.test(text), share: !!therapy, outside: BR_OUTSIDE.test(care), snack: mins >= 120, early: false };
}
function brSign() { const b = typeof biz === 'function' ? biz() : {}; return { sign: (b.person || b.name || S.name || '').trim(), contact: [b.phone, b.email].filter(Boolean).join(' · ') }; }
const brWhen = o => `${fmtDate(o.date, { long: true, year: false })}, ${fmtSpan(o.time, o.mins)}`;

// For a class session: its plan, or the techniques and activities added to it.
function briefFromSession(o) {
  const c = o.c, s = o.s || {}, tech = (s.tech || []).slice(), dflt = c.briefMat || (c.kind === 'private' ? 'them' : 'me');
  let p = s.plan || null;
  const actId = p && p.act ? p.act : (tech.find(x => x.startsWith('a:')) || '').slice(2), act = THERAPY_BY[actId] || null;
  if (!p && act) p = wellbeingPlan(act, { mins: o.mins });
  else if (!p && tech.some(id => TECH_BY[id])) {
    const ids = tech.filter(id => TECH_BY[id]);
    p = buildLesson({ t: s.topic || TECH_BY[ids[0]].n, tech: ids, make: `A small finished piece using ${joinAnd(ids.map(id => brLc(TECH_BY[id].n)))}.`, w: (ids[0].length * 7) % 18 }, { n: '' }, 0, { age: 'adult', planName: '' });
  }
  const rows = brRows(p, o.mins), mat = brMat(brPlanMat(p, tech), dflt);
  const text = [mat.map(x => x.t).join(' '), rows.map(r => r.t).join(' '), act ? `${act.steps.join(' ')} ${act.care || ''}` : ''].join(' ');
  return Object.assign({
    kind: 'session', to: c.kind === 'group' ? 'everyone' : brName(classPayer(c)),
    lead: 'Here’s a quick look at our next art class, so you know what we’ll be doing and what to have ready.',
    title: s.topic || (p && p.t) || (tech[0] ? techName(tech[0]) : '') || c.name, when: brWhen(o), where: c.place || '', meta: '',
    intro: brIntro(p, tech), runHead: 'How it will run', rowsKind: 'timed', rows, matHead: c.kind === 'private' ? 'Please have ready' : 'Please bring', mat,
    notes: brNotes({ mess: act ? act.mess : undefined, text, therapy: !!act, mins: o.mins, care: act ? act.care : '' }), extra: '',
  }, brSign());
}
function briefFromActivity(a) {
  const text = [a.mat.join(' '), a.steps.join(' '), a.care || ''].join(' ');
  return Object.assign({
    kind: 'activity', to: '', lead: 'Here’s a quick look at an art activity we’ll be doing together, so you know what to expect and what to have ready.',
    title: a.n, when: '', where: '', meta: `About ${fmtMins(a.mins)}`, intro: `${a.sum} ${brFirst(a.purpose)}`,
    runHead: 'What we’ll do', rowsKind: 'steps', rows: a.steps.filter(t => !BR_PREP.test(t)).map(t => ({ m: '', h: '', t: brStep(t) })), matHead: 'Please bring', mat: brMat(a.mat, S.prefs.briefMat || 'me'),
    notes: brNotes({ mess: a.mess, text, therapy: true, mins: a.mins, care: a.care }), extra: '',
  }, brSign());
}
function briefFromPlan(a, p, mins) {
  const rows = brRows(p, mins), text = [a.mat.join(' '), a.steps.join(' '), a.care || ''].join(' ');
  return Object.assign({
    kind: 'plan', to: '', lead: 'Here’s a quick look at our next art session, so you know what we’ll be doing and what to have ready.',
    title: a.n, when: '', where: '', meta: `${fmtMins(mins)} session`, intro: `${a.sum} ${brFirst(a.purpose)}`,
    runHead: 'How it will run', rowsKind: 'timed', rows, matHead: 'Please bring', mat: brMat(a.mat, S.prefs.briefMat || 'me'),
    notes: brNotes({ mess: a.mess, text, therapy: true, mins, care: a.care }), extra: '',
  }, brSign());
}
function briefFromWorkshop(w) {
  const rows = w.parts.map(x => ({ m: x[0], h: x[1], t: x[2] }));
  return Object.assign({
    kind: 'workshop', to: '', lead: 'Here’s what’s planned for the holiday workshop, so you know what we’ll be doing and what to bring.',
    title: w.t, when: '', where: '', meta: fmtMins(w.mins), intro: w.sum, runHead: 'How the day will run', rowsKind: 'timed', rows,
    matHead: 'Please bring', mat: brMat(w.mat, S.prefs.briefMat || 'me'),
    notes: brNotes({ text: `${w.mat.join(' ')} ${rows.map(r => r.t).join(' ')}`, therapy: false, mins: w.mins }), extra: '',
  }, brSign());
}
function briefFromProgram(p) {
  const acts = p.weeks.map(w => THERAPY_BY[w.a]).filter(Boolean), text = acts.map(a => `${a.mat.join(' ')} ${a.care || ''}`).join(' ');
  // Over several weeks the full list gets long, so just what people bring themselves, and the rest in one line.
  const own = brMat(acts.flatMap(a => a.mat), 'me').filter(x => x.who === 'them');
  return Object.assign({
    kind: 'program', to: '', lead: `Here’s an overview of the program, so you know what we’ll be doing each week and what to have ready.`,
    title: p.n, when: '', where: '', meta: `${plural(p.weeks.length, 'week')} · ${fmtMins(p.mins)} sessions`, intro: p.sum,
    runHead: 'Week by week', rowsKind: 'weeks', rows: p.weeks.map((w, i) => ({ m: '', h: `Week ${i + 1}: ${w.t}`, t: THERAPY_BY[w.a] ? THERAPY_BY[w.a].sum : '' })),
    matHead: 'Please bring', mat: own.concat([{ t: 'All the art materials for each session', who: 'me' }]),
    notes: brNotes({ mess: Math.max(0, ...acts.map(a => a.mess)), text, therapy: true, mins: p.mins }), extra: '',
  }, brSign());
}

/* ---------- the summary as a message ---------- */
const brThem = br => br.mat.filter(x => x.who === 'them' && x.t.trim());
const brMe = br => br.mat.filter(x => x.who !== 'them' && x.t.trim());
const brNoteList = br => BRIEF_NOTES.filter(([k]) => br.notes[k]).map(x => x[1]).concat(String(br.extra || '').split('\n').map(x => x.trim()).filter(Boolean));
const brRowsOk = br => br.rows.filter(r => String(r.t || '').trim() || String(r.h || '').trim());
const brBye = br => (br.kind === 'session' ? 'Any questions, just let me know. See you then!' : 'Any questions, just let me know.');
function briefText(br) {
  const L = [`Hi${br.to.trim() ? ` ${br.to.trim()}` : ''},`, ''];
  if (br.lead.trim()) L.push(br.lead.trim(), '');
  L.push(br.title.trim());
  if (br.when.trim()) L.push(`When: ${br.when.trim()}`);
  if (br.where.trim()) L.push(`Where: ${br.where.trim()}`);
  if (br.meta.trim()) L.push(br.meta.trim());
  if (br.intro.trim()) L.push('', br.intro.trim());
  const rows = brRowsOk(br);
  if (rows.length) {
    L.push('', `${br.runHead}:`);
    rows.forEach((r, i) => {
      const h = String(r.h || '').trim(), t = String(r.t || '').trim(), ht = h && t ? `${h}: ${t}` : h || t;
      L.push(br.rowsKind === 'steps' ? `${i + 1}. ${ht}` : r.m ? `• ${r.m} min · ${ht}` : `• ${ht}`);
    });
  }
  const them = brThem(br), me = brMe(br);
  if (them.length) { L.push('', `${br.matHead}:`); them.forEach(x => L.push(`• ${x.t.trim()}`)); }
  if (me.length) { L.push('', them.length || me.length < 2 ? 'I’ll bring:' : 'I’ll bring everything we need, including:'); me.forEach(x => L.push(`• ${x.t.trim()}`)); }
  const notes = brNoteList(br);
  if (notes.length) { L.push('', 'Good to know:'); notes.forEach(n => L.push(`• ${n}`)); }
  L.push('', brBye(br));
  if (br.sign.trim()) L.push(br.sign.trim());
  if (br.contact.trim()) L.push(br.contact.trim());
  return L.join('\n');
}

/* ---------- the summary as an A4 page ---------- */
function brPalette(g, x, y) {
  g.save();
  g.translate(x, y);
  g.rotate(-0.2);
  g.beginPath();
  g.ellipse(0, 0, 17, 12.5, 0, 0, Math.PI * 2);
  g.fillStyle = '#FFF1D0';
  g.fill();
  g.lineWidth = 0.6;
  g.strokeStyle = DOCK.ink;
  g.stroke();
  g.beginPath();
  g.arc(8, 5, 2.6, 0, Math.PI * 2);
  g.fillStyle = '#fff';
  g.fill();
  g.stroke();
  [[-9, -3, '#FF6B6B'], [-3, -7, '#FFD23F'], [4, -6.5, '#8EDB5A'], [10, -2, '#59B8FF'], [-8, 4.5, '#A77BFF']].forEach(([px, py, c]) => { g.beginPath(); g.arc(px, py, 2.4, 0, Math.PI * 2); g.fillStyle = c; g.fill(); g.lineWidth = 0.4; g.stroke(); });
  g.restore();
}
function briefPages(br, o = {}) {
  const W = o.W || DOCK.W, b = typeof biz === 'function' ? biz() : {}, pages = [], BOTTOM = 275;
  let g, y = 0;
  const page = () => {
    const p = pageCanvas(W);
    pages.push(p);
    g = p.g;
    dDecor(g, `brief:${br.title}:${pages.length}`);
    if (pages.length > 1) { dText(g, `${br.title.trim()}, continued`, 20, 18, dFont(700, 3.4), DOCK.ink3); y = 30; }
  };
  const room = h => { if (y + h > BOTTOM) page(); };
  const para = (s, font, color, lh, x = 20, w = 170) => dWrap(g, s, w, font).forEach(l => { room(lh); dText(g, l, x, y, font, color); y += lh; });
  // A bold label with its text running on after it, wrapped to the width.
  const labelled = (label, text, x, w, fb, fr, lh) => {
    const out = [];
    g.font = fb;
    const lw = label ? g.measureText(`${label} `).width : 0;
    if (lw > w * 0.6) {
      dWrap(g, label, w, fb).forEach(l => out.push({ b: l, r: '', lw: 0 }));
      if (text) dWrap(g, text, w, fr).forEach(l => out.push({ b: '', r: l, lw: 0 }));
      return out.map(l => Object.assign(l, { x, fb, fr, lh }));
    }
    g.font = fr;
    const words = String(text || '').split(/\s+/).filter(Boolean);
    let cur = '', first = true;
    for (const wd of words) {
      const t = cur ? `${cur} ${wd}` : wd;
      if (cur && g.measureText(t).width > (first ? w - lw : w)) { out.push({ b: first ? label : '', r: cur }); first = false; cur = wd; } else cur = t;
    }
    out.push({ b: first ? label : '', r: cur });
    return out.map(l => Object.assign(l, { lw: l.b ? lw : 0, x, fb, fr, lh }));
  };
  const drawLabelled = ls => ls.forEach(l => { if (l.b) dText(g, l.b, l.x, y, l.fb, DOCK.ink); if (l.r) dText(g, l.r, l.x + l.lw, y, l.fr, DOCK.ink2); y += l.lh; });
  let hue = 0;
  // Section headings stay with the start of what follows them.
  const heading = (s, keep = 10) => {
    room(13 + keep);
    y += 4;
    g.fillStyle = RAINBOW_C[hue++ % RAINBOW_C.length];
    dRound(g, 20, y - 4.4, 2.6, 5.8, 1.3);
    g.fill();
    dText(g, s, 26, y, dFont(800, 4.4), DOCK.ink);
    y += 7;
  };
  page();
  brPalette(g, 172, 30);
  y = 24;
  dText(g, br.kind === 'program' ? 'Program overview' : 'What to expect', 20, y, dFont(800, 3.5), DOCK.accent);
  y += 10;
  dWrap(g, br.title.trim() || 'Art session', 128, dFont(600, 9, true)).forEach(l => { dText(g, l, 20, y, dFont(600, 9, true)); y += 10; });
  const metaRow = (k, v) => { if (!v.trim()) return; dText(g, k, 20, y, dFont(800, 3.3), DOCK.ink3); dWrap(g, v.trim(), 128, dFont(700, 3.8)).forEach(l => { dText(g, l, 38, y, dFont(700, 3.8), DOCK.ink2); y += 5.4; }); };
  metaRow('When', br.when);
  metaRow('Where', br.where);
  if (br.meta.trim()) { dText(g, br.meta.trim(), 20, y, dFont(700, 3.8), DOCK.ink2); y += 5.4; }
  y = Math.max(y, 50) + 5;
  para(`Hi${br.to.trim() ? ` ${br.to.trim()}` : ''},`, dFont(700, 3.9), DOCK.ink, 5.8);
  if (br.lead.trim()) para(br.lead.trim(), dFont(400, 3.7), DOCK.ink2, 5.2);
  if (br.intro.trim()) { y += 2; para(br.intro.trim(), dFont(400, 3.7), DOCK.ink2, 5.2); }

  const rows = brRowsOk(br);
  if (rows.length) {
    const fb = dFont(800, 3.6), fr = dFont(400, 3.6), lh = 4.9;
    const laid = rows.map((r, i) => {
      const h = String(r.h || '').trim(), t = String(r.t || '').trim();
      if (br.rowsKind === 'steps') return { r, i, ls: labelled('', h && t ? `${h}: ${t}` : h || t, 30, 160, fb, fr, lh) };
      return { r, i, ls: labelled(h && t ? `${h}:` : h, t, r.m ? 41 : 20, r.m ? 149 : 170, fb, fr, lh) };
    });
    heading(br.runHead, laid[0].ls.length * lh + 2);
    laid.forEach(({ r, i, ls }) => {
      room(ls.length * lh + 2.4);
      if (br.rowsKind === 'steps') {
        g.beginPath();
        g.arc(23.2, y - 1.3, 3.1, 0, Math.PI * 2);
        g.fillStyle = `${RAINBOW_C[i % 6]}55`;
        g.fill();
        dText(g, String(i + 1), 23.2, y, dFont(800, 3.1), DOCK.ink, 'center');
      } else if (r.m) {
        g.fillStyle = '#F3ECFF';
        dRound(g, 20, y - 4.3, 17, 6.2, 3.1);
        g.fill();
        dText(g, `${r.m} min`, 28.5, y, dFont(800, 3), DOCK.accent, 'center');
      }
      drawLabelled(ls);
      y += 2.4;
    });
  }

  // Materials: what to bring and what I’ll bring side by side, or one list over two columns, with boxes to tick.
  const them = brThem(br), me = brMe(br);
  if (them.length || me.length) {
    const font = dFont(400, 3.45), lh = 4.6, colW = 79, wrap = x => dWrap(g, x.t.trim(), colW - 8, font), both = them.length && me.length;
    let cols;
    if (both) cols = [{ t: br.matHead, items: them.map(wrap) }, { t: 'I’ll bring', items: me.map(wrap) }];
    else { const list = (them.length ? them : me).map(wrap), half = Math.ceil(list.length / 2); cols = [{ t: them.length ? br.matHead : me.length < 2 ? 'I’ll bring' : 'I’ll bring everything we need, including', items: list.slice(0, half) }, { t: '', items: list.slice(half) }]; }
    const colH = cols.map(c => c.items.reduce((n, ls) => n + ls.length * lh + 1.8, 0)), h = 14 + Math.max(...colH) + 3;
    const item = (ls, x) => { g.strokeStyle = DOCK.ink2; g.lineWidth = 0.35; dRound(g, x, y - 3, 3.1, 3.1, 0.7); g.stroke(); ls.forEach((l, j) => dText(g, l, x + 5.4, y + j * lh, font, DOCK.ink2)); y += ls.length * lh + 1.8; };
    heading(them.length ? 'What you’ll need' : 'Materials', Math.min(h, 40));
    if (h > BOTTOM - 40) {
      // Too long for one box on a page: a plain list that runs on.
      cols.forEach(c => { if (c.t) { room(8); dText(g, c.t, 20, y, dFont(800, 3.7), DOCK.ink); y += 6; } c.items.forEach(ls => { room(ls.length * lh + 1.8); item(ls, 20); }); y += 2; });
    } else {
      if (y + h > BOTTOM) page();
      const top = y - 2;
      g.fillStyle = them.length ? '#FFF6DA' : '#E8F4FF';
      dRound(g, 16, top, 178, h, 5);
      g.fill();
      g.strokeStyle = them.length ? '#FFD23F' : '#59B8FF';
      g.lineWidth = 0.45;
      g.stroke();
      if (both) {
        g.strokeStyle = '#EBC65A';
        g.setLineDash([1.2, 1.4]);
        g.beginPath();
        g.moveTo(105, top + 5);
        g.lineTo(105, top + h - 5);
        g.stroke();
        g.setLineDash([]);
      }
      cols.forEach((c, ci) => {
        const cx = 22 + ci * (colW + 7);
        if (c.t) dText(g, dWrap(g, c.t, both ? colW : 170, dFont(800, 3.8))[0], cx, top + 8, dFont(800, 3.8), DOCK.ink);
        y = top + 15;
        c.items.forEach(ls => item(ls, cx));
      });
      y = top + h + 4;
    }
  }
  const notes = brNoteList(br);
  if (notes.length) {
    const font = dFont(400, 3.6), lh = 5, laid = notes.map(n => dWrap(g, n, 162, font));
    heading('Good to know', laid[0].length * lh);
    laid.forEach((ls, i) => {
      room(ls.length * lh + 1.6);
      g.beginPath();
      g.arc(22, y - 1.2, 1.3, 0, Math.PI * 2);
      g.fillStyle = RAINBOW_C[(i + 2) % 6];
      g.fill();
      ls.forEach((l, j) => dText(g, l, 27, y + j * lh, font, DOCK.ink2));
      y += ls.length * lh + 1.6;
    });
  }
  room(22);
  y += 5;
  para(brBye(br), dFont(600, 3.8), DOCK.ink, 5.6);
  if (br.sign.trim()) { y += 1.5; dText(g, br.sign.trim(), 20, y, dFont(600, 6, true)); y += 6; }
  if (br.contact.trim()) para(br.contact.trim(), dFont(700, 3.4), DOCK.ink2, 4.8);
  const foot = [b.name, b.email].filter(Boolean).join(' · ');
  pages.forEach((p, i) => {
    p.g.strokeStyle = DOCK.line;
    p.g.lineWidth = 0.3;
    p.g.beginPath();
    p.g.moveTo(20, 283);
    p.g.lineTo(190, 283);
    p.g.stroke();
    const txt = [foot, pages.length > 1 ? `Page ${i + 1} of ${pages.length}` : ''].filter(Boolean).join('   ·   ');
    if (txt) dText(p.g, txt, 105, 289, dFont(600, 2.9), DOCK.ink3, 'center');
  });
  return pages.map(p => p.cv);
}
async function briefPdf(br) {
  await docFontsReady();
  return pdfFromCanvases(briefPages(br), `${br.title.trim() || 'Art session'}: what to expect`);
}
const briefFileName = br => `${(br.title.trim() || 'Art session').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').slice(0, 50)}, what to expect.pdf`;

/* ---------- editing and sending ---------- */
const BRIEF_MEM = {}; // summaries for activities, workshops and programs, kept while the app is open
const briefClone = br => JSON.parse(JSON.stringify(br));
// Opens the summary editor. opts: { sub, saveTo(br), sent, onSent(how), reset(), onClose() }
function openBrief(br, opts = {}) {
  br = briefClone(br);
  let mode = 'edit', timer = 0, pdfTimer = 0, dirty = false;
  const pdf = { sig: '', blob: null };
  const sig = () => JSON.stringify([br, S.biz, APP_VERSION]);
  const makePdf = () => { clearTimeout(pdfTimer); pdfTimer = setTimeout(async () => { const s0 = sig(); if (pdf.sig === s0) return; try { const blob = await briefPdf(br); if (s0 === sig()) { pdf.sig = s0; pdf.blob = blob; } } catch (e) { /* made again when shared */ } }, 1200); };
  const changed = redraw => { dirty = true; clearTimeout(timer); timer = setTimeout(() => { if (opts.saveTo) opts.saveTo(br); }, 500); makePdf(); if (redraw) sh.set(tpl()); };
  const total = () => sum(br.rows.map(r => +r.m || 0));
  const rowEd = (r, i) => {
    const del = `<button type="button" class="icon-btn" data-act="rowdel" data-i="${i}" aria-label="Remove this part">${icon('trash')}</button>`;
    if (br.rowsKind === 'steps') return `<div class="b-row steps"><span class="b-no" aria-hidden="true">${i + 1}</span><textarea class="inp" data-rf="t" data-i="${i}" rows="2" aria-label="Step ${i + 1}">${esc(r.t)}</textarea>${del}</div>`;
    return `<div class="b-row ${br.rowsKind === 'timed' ? 'timed' : 'weeks'}">${br.rowsKind === 'timed' ? `<input class="inp b-m" data-rf="m" data-i="${i}" value="${esc(r.m)}" inputmode="numeric" pattern="[0-9]*" maxlength="3" aria-label="Minutes for part ${i + 1}">` : ''}<input class="inp" data-rf="h" data-i="${i}" value="${esc(r.h)}" placeholder="Part ${i + 1}" aria-label="Name of part ${i + 1}" autocomplete="off">${del}
      <textarea class="inp b-t" data-rf="t" data-i="${i}" rows="2" aria-label="What happens in part ${i + 1}">${esc(r.t)}</textarea></div>`;
  };
  const matEd = (x, i) => `<div class="b-mat"><input class="inp" data-mi="${i}" value="${esc(x.t)}" aria-label="Material ${i + 1}" autocomplete="off">
    <button type="button" class="chip b-who${x.who === 'them' ? ' them' : ''}" data-act="mwho" data-i="${i}" aria-label="${x.who === 'them' ? 'They bring this' : 'You bring this'}. Tap to change.">${x.who === 'them' ? 'They bring' : 'I’ll bring'}</button>
    <button type="button" class="icon-btn" data-act="matdel" data-i="${i}" aria-label="Remove ${esc(x.t)}">${icon('trash')}</button></div>`;
  const tpl = () => {
    const head = sheetHead('Client summary', opts.sub || esc(br.title));
    let b = `${seg('bmode', [['edit', `${icon('edit', 'sm')} Edit`], ['preview', `${icon('eye', 'sm')} Preview`]], mode, 'aria-label="Edit or preview"')}`;
    if (opts.sent && opts.sent()) b += `<div class="b-sent"><p>${icon('check', 'sm')} ${esc(opts.sent())}</p><button type="button" class="btn sm ghost" data-act="unsent">Mark as not sent</button></div>`;
    else if (opts.setSent) b += `<div class="b-sent todo"><p>Not sent yet.</p><button type="button" class="btn sm ghost" data-act="marksent">Mark as sent</button></div>`;
    if (mode === 'preview') {
      b += `<div class="doc-pages" id="bpages" role="img" aria-label="${esc(`What to expect: ${br.title}`)}"><p class="fine">Drawing the page…</p></div>
        <h3>As a message</h3><div class="b-msg">${esc(briefText(br))}</div>`;
    } else {
      const tt = total();
      b += `<p class="fine" style="margin:12px 0 16px">Change anything you like. It’s sent from your phone, so nothing leaves Atelier until you share it.</p>
        <div class="two">${field('Hi…', `<input name="to" value="${esc(br.to)}" placeholder="Name" autocomplete="off">`)}${field('Signed', `<input name="sign" value="${esc(br.sign)}" placeholder="Your name" autocomplete="name">`)}</div>
        ${field('Opening', `<textarea name="lead" rows="2">${esc(br.lead)}</textarea>`)}
        ${field('Title', `<input name="title" value="${esc(br.title)}" autocomplete="off">`)}
        ${br.kind === 'session' ? `<div class="two">${field('When', `<input name="when" value="${esc(br.when)}" autocomplete="off">`)}${field('Where', `<input name="where" value="${esc(br.where)}" placeholder="Leave blank to skip" autocomplete="off">`)}</div>` : field('Details', `<input name="meta" value="${esc(br.meta)}" autocomplete="off">`)}
        ${field('About it', `<textarea name="intro" rows="3" placeholder="A sentence or two about what we’re doing">${esc(br.intro)}</textarea>`)}
        <h3>${esc(br.runHead)}</h3>${br.rowsKind === 'timed' && br.rows.length ? `<p class="fine" style="margin-top:-4px">Adds up to ${fmtMins(tt)}${opts.mins && tt !== opts.mins ? ` (the class is ${fmtMins(opts.mins)})` : ''}.</p>` : ''}
        ${br.rows.length ? br.rows.map(rowEd).join('') : '<p class="fine">Nothing planned yet. Add the parts of the session here, or add a technique or activity to the class first.</p>'}
        <button type="button" class="btn sm soft" data-act="rowadd">${icon('plus', 'sm')} Add ${br.rowsKind === 'steps' ? 'a step' : br.rowsKind === 'weeks' ? 'a week' : 'a part'}</button>
        <h3>Materials</h3><p class="fine" style="margin-top:-4px">Tap each one to say who brings it.</p>
        <div class="btn-row" style="margin:0 0 10px"><button type="button" class="btn sm" data-act="matall" data-v="me">I’ll bring it all</button><button type="button" class="btn sm" data-act="matall" data-v="them">They bring it all</button></div>
        ${br.mat.map(matEd).join('')}
        <div class="b-add"><input class="inp" name="newmat" placeholder="Add something to the list" aria-label="Add a material" autocomplete="off" enterkeyhint="done"><button type="button" class="btn" data-act="matadd">${icon('plus', 'sm')} Add</button></div>
        <h3>Good to know</h3>${BRIEF_NOTES.map(([k, t]) => `<label class="check"><input type="checkbox" data-note="${k}"${br.notes[k] ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}
        ${field('Anything else', `<textarea name="extra" rows="2" placeholder="Parking, what to wear, a reminder about payment…">${esc(br.extra)}</textarea>`)}
        ${field('Your phone or email', `<input name="contact" value="${esc(br.contact)}" placeholder="Optional" autocomplete="off">`)}
        ${opts.reset ? `<div class="btn-row"><button type="button" class="btn ghost" data-act="reset">${icon('undo')} Start again from the plan</button></div>` : ''}`;
    }
    const foot = `<button type="button" class="btn b-pdf" data-act="share" data-how="pdf">${icon('download')} PDF</button><button type="button" class="btn primary" data-act="share" data-how="text">${icon('share')} Send as a message</button>`;
    return framed(head, b, foot);
  };
  const shareNow = async (how, btn) => {
    let r = 'none';
    if (how === 'text') {
      const txt = briefText(br);
      try { if (navigator.share) { await navigator.share({ title: br.title, text: txt }); r = 'shared'; } } catch (e) { if (e && e.name === 'AbortError') return; }
      if (r !== 'shared') { try { await navigator.clipboard.writeText(txt); r = 'copied'; } catch (e) { toast(`${icon('warn')} Couldn’t share from this browser`); return; } }
    } else {
      if (btn) btn.disabled = true;
      try {
        let blob = pdf.sig === sig() ? pdf.blob : null;
        if (!blob) { toast('Making the PDF…', { ms: 20000 }); blob = await briefPdf(br); pdf.sig = sig(); pdf.blob = blob; }
        r = await shareFile(blob, briefFileName(br), br.title);
      } catch (e) { toast(`${icon('warn')} ${esc(e.message || 'Couldn’t make the PDF.')}`, { ms: 6000 }); return; } finally { if (btn) btn.disabled = false; }
      if (r === 'cancelled') return;
    }
    const undo = opts.onSent && r === 'shared' ? opts.onSent(how) : null;
    const msg = r === 'copied' ? `${icon('copy')} Copied. Paste it into a message or email.` : r === 'downloaded' ? `${icon('download')} PDF saved to your downloads` : `${icon('check')} Shared`;
    toast(undo ? `${msg} · marked as sent` : msg, undo ? { undo: () => { undo(); if (!sh.closed) sh.set(tpl()); }, undoLabel: 'Not sent' } : {});
    if (!sh.closed) sh.set(tpl());
  };
  const act = {
    share: a => shareNow(a.dataset.how, a),
    marksent: () => { if (opts.setSent) { opts.setSent(true); sh.set(tpl()); } },
    unsent: () => { if (opts.setSent) { opts.setSent(false); sh.set(tpl()); } },
    rowadd: () => { br.rows.push({ m: br.rowsKind === 'timed' ? 5 : '', h: br.rowsKind === 'weeks' ? `Week ${br.rows.length + 1}: ` : '', t: '' }); changed(true); const els = $$('[data-rf]', sh.el); const last = els[els.length - 1]; if (last) last.focus(); },
    rowdel: a => { const i = +a.dataset.i, gone = br.rows.splice(i, 1)[0]; changed(true); toast('Part removed', { undo: () => { br.rows.splice(i, 0, gone); changed(true); } }); },
    mwho: a => { const x = br.mat[+a.dataset.i]; if (x) { x.who = x.who === 'them' ? 'me' : 'them'; changed(true); } },
    matall: a => { br.mat.forEach(x => { x.who = a.dataset.v; }); if (opts.matDefault) opts.matDefault(a.dataset.v); changed(true); },
    matdel: a => { const i = +a.dataset.i, gone = br.mat.splice(i, 1)[0]; changed(true); toast(`${esc(gone.t)} removed`, { undo: () => { br.mat.splice(i, 0, gone); changed(true); } }); },
    matadd: () => { const el = $('[name=newmat]', sh.el), t = el ? el.value.trim() : ''; if (!t) { if (el) el.focus(); return; } br.mat.push({ t, who: br.mat.length && br.mat.every(x => x.who === 'them') ? 'them' : BR_PERSONAL.test(t) ? 'them' : (br.mat[0] && br.mat[0].who) || 'me' }); changed(true); const n = $('[name=newmat]', sh.el); if (n) n.focus(); },
    reset: () => { const was = br; br = briefClone(opts.reset()); changed(true); toast('Started again from the plan', { undo: () => { br = was; changed(true); } }); },
  };
  const sh = openSheet(tpl(), {
    label: 'Client summary', act,
    input: e => {
      const el = e.target;
      if (['to', 'sign', 'lead', 'title', 'when', 'where', 'meta', 'intro', 'extra', 'contact'].includes(el.name)) { br[el.name] = el.value; if (el.name === 'when') br.whenEd = true; if (el.name === 'where') br.whereEd = true; changed(); }
      else if (el.dataset.rf) { const r = br.rows[+el.dataset.i]; if (!r) return; r[el.dataset.rf] = el.dataset.rf === 'm' ? (el.value.replace(/\D/g, '') ? clamp(+el.value.replace(/\D/g, ''), 0, 600) : '') : el.value; changed(); }
      else if (el.dataset.mi !== undefined) { const x = br.mat[+el.dataset.mi]; if (x) { x.t = el.value; changed(); } }
    },
    change: e => { const el = e.target; if (el.dataset.note) { br.notes[el.dataset.note] = el.checked; changed(); } },
    onSet: s => {
      if (mode !== 'preview') return;
      (async () => {
        await docFontsReady();
        const box = $('#bpages', s.el);
        if (!box || s.closed) return;
        box.innerHTML = '';
        briefPages(br, { W: 1100 }).forEach(cv => { cv.className = 'doc-page'; box.append(cv); });
      })().catch(e => { const box = $('#bpages', s.el); if (box) box.innerHTML = `<p class="err">Couldn’t draw the page: ${esc(e.message || e)}</p>`; });
    },
    onClose: () => { clearTimeout(pdfTimer); if (dirty) { clearTimeout(timer); if (opts.saveTo) opts.saveTo(br); } if (opts.onClose) opts.onClose(); },
  });
  sh.el.addEventListener('click', e => {
    const b = e.target.closest('[data-seg]');
    if (!b || b.dataset.seg !== 'bmode') return;
    mode = b.dataset.v;
    sh.set(tpl());
    const sc = $('.sheet-scroll', sh.el);
    if (sc) sc.scrollTop = 0;
  });
  sh.el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.name === 'newmat') { e.preventDefault(); act.matadd(); } });
  makePdf();
  sh.brief = () => br;
  return sh;
}

/* ---------- where summaries come from ---------- */
// A class session: the summary is kept with the session once you change it, and marked as sent when shared.
function openSessionBrief(key, o2 = {}) {
  const o = occByKey(key);
  if (!o) { toast('That class isn’t on the calendar any more.'); return null; }
  const fresh = briefFromSession(o), saved = o.s && o.s.brief;
  const br = saved ? Object.assign({}, fresh, saved, { kind: 'session', when: saved.whenEd ? saved.when : fresh.when, where: saved.whereEd ? saved.where : fresh.where }) : fresh;
  return openBrief(br, {
    sub: `${esc(o.c.name)} · ${fmtDate(o.date, { long: true })}`, mins: o.mins,
    sent: () => { const x = occByKey(key), s = x && x.s && x.s.briefSent; return s ? `Sent ${relDay(s.d).toLowerCase() === 'today' ? 'today' : fmtDate(s.d, { long: true })}${s.how === 'pdf' ? ' as a PDF' : ''}` : ''; },
    saveTo: b => { const x = occByKey(key); if (!x) return; const s = sessionOf(x, true); s.brief = briefClone(b); save(); },
    matDefault: v => { const x = occByKey(key); if (x) { x.c.briefMat = v; save(); } },
    onSent: how => {
      const x = occByKey(key);
      if (!x) return null;
      const s = sessionOf(x, true), before = s.briefSent || null, wasOn = !!x.c.briefOn;
      s.briefSent = { d: today(), how };
      x.c.briefOn = true;
      save();
      return () => { s.briefSent = before; x.c.briefOn = wasOn; save(); if (o2.onUndo) o2.onUndo(); };
    },
    setSent: on => {
      const x = occByKey(key);
      if (!x) return;
      const s = sessionOf(x, true);
      if (on) { s.briefSent = { d: today(), how: 'other' }; x.c.briefOn = true; } else delete s.briefSent;
      save();
    },
    reset: () => { const x = occByKey(key); return briefFromSession(x || o); },
    onClose: o2.onClose,
  });
}
function openMemBrief(memKey, make, sub) {
  const br = BRIEF_MEM[memKey] || make();
  return openBrief(br, {
    sub,
    saveTo: b => { BRIEF_MEM[memKey] = briefClone(b); },
    matDefault: v => { S.prefs.briefMat = v; save(); },
    reset: () => { delete BRIEF_MEM[memKey]; return make(); },
  });
}
const openActivityBrief = a => openMemBrief(`act:${a.id}`, () => briefFromActivity(a), esc(a.n));
const openPlanBrief = (a, p, mins) => openMemBrief(`plan:${a.id}:${mins}:${p.warm}`, () => briefFromPlan(a, p, mins), `${esc(a.n)} · ${fmtMins(mins)}`);
const openWorkshopBrief = w => openMemBrief(`ws:${w.id}`, () => briefFromWorkshop(w), `Holiday workshop · ${esc(w.t)}`);
const openProgramBrief = p => openMemBrief(`prog:${p.id}`, () => briefFromProgram(p), `Program · ${esc(p.n)}`);

// For Today: the next two days’ classes that usually get a summary and haven’t had one yet.
function briefsDue(t = today()) {
  return occurrences(addDays(t, 1), addDays(t, 2)).filter(o => !o.cancelled && o.c.briefOn && !(o.s && o.s.briefSent));
}
