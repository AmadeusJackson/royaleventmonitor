// ===== Staffing board (inside the Drive Team tab): Pit crew, Pit scouting, Stands scouting for EVERY qualification, People, logins and messages =====
// driveteam.js draws the Drive section and calls staffBar()/staffDraw()/staffTick() here. Data: one synced key, frcStaff.v1:
//   p:{id:{n:name, t:[tags], s:'away', l:login name_id}}  pit:{id:roleText}  ps:{id:roleText}  st:{qualNumber:{r1..b3:personId}}  cfg:{on,rest,q}
// Everything is objects keyed by id/slot so the 3-way merge (m3 in extras.js) keeps two people's edits to different slots.
(() => {
  const KEY = 'frcStaff.v1', UIK = 'frcStaff.ui.v1', MEK = 'frcStaff.me.v1', REMK = 'frcStaff.rem.v1', ROFF = 'frcStaff.remoff.v1';
  const view = $('driveView');
  const SL = ['r1', 'r2', 'r3', 'b1', 'b2', 'b3'], SN = { r1:'Red 1', r2:'Red 2', r3:'Red 3', b1:'Blue 1', b2:'Blue 2', b3:'Blue 3' };
  const PRESET_TAGS = ['Drive', 'Pit', 'Scouting', 'Parent', 'Mentor'];
  const PRESETS = ['Come to the pit', 'Head to queue', "You're up", 'Switch positions'];
  const bx = t => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const J = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const norm = j => { const o = j && typeof j === 'object' && !Array.isArray(j) ? j : {}; ['p', 'pit', 'ps', 'st', 'cfg'].forEach(f => { if (!o[f] || typeof o[f] !== 'object' || Array.isArray(o[f])) o[f] = {}; }); return o; };
  let S = norm(J(KEY));
  const ui = Object.assign({ sec:'drive', n:6 }, J(UIK) || {});
  if (!['drive', 'pit', 'scout', 'people'].includes(ui.sec)) ui.sec = 'drive';
  const saveUI = () => { try { localStorage.setItem(UIK, JSON.stringify({ sec:ui.sec, n:ui.n })); } catch {} };
  const DISK = 'frcStaff.disp.v1', disp = Object.assign({ tn:0, pl:0 }, J(DISK) || {});   // per-device display options (not synced)
  let pop = null;
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  const rid = () => 'p' + Math.random().toString(36).slice(2, 8);
  const me = () => (window.teamMe && window.teamMe()) || null;
  const isRO = () => { const m = me(); return !!(m && m.fam); };
  const open = () => !!(window.driveIsOpen && window.driveIsOpen());
  const T = { q:'', pq:'', pf:'all', focus:null, brush:null, flt:'all', tag:'', limit:30, played:false, follow:null, scrolled:false, sec2:'' };
  let ctx = null, QL = [], undoS = [], redoS = [], undoBar = null, undoT = 0, drag = null, justDragged = false, mem = [], onl = new Set(), memAt = 0, sheet = null, sig = '';

  // who is who
  const dd = () => (window.driveData ? window.driveData() : null);
  const lc = t => String(t || '').trim().toLowerCase();
  function driveAt(mkey) { const d = dd(), s = new Set(); if (!d) return s; d.ROLES.forEach(([r]) => { const n = d.who(r, mkey); if (n) s.add(lc(n)); }); return s; }
  // the person's real role in a match (Driver, Human player, ...) or '' when unknown
  function roleAt(mkey, name) { const d = dd(); if (!d) return ''; const r = d.ROLES.find(([x]) => lc(d.who(x, mkey)) === lc(name)); return r ? r[1] : ''; }
  function driveNow() { const d = dd(); return d ? [...new Set(d.ROLES.map(([r]) => d.who(r, d.key())).filter(Boolean))] : []; }
  function driveUsual() { const d = dd(), s = new Set(); if (d) { d.ROLES.forEach(([r]) => { const n = d.D.def[r]; if (n) s.add(lc(n)); }); Object.keys(d.D.ov || {}).forEach(k => d.ROLES.forEach(([r]) => { const n = (d.D.ov[k] || {})[r]; if (n) s.add(lc(n)); })); } return s; }
  function quals() {
    let ms = []; try { ms = sortMatches(lastMatches || []).filter(m => m.comp_level === 'qm'); } catch {}
    if (ms.length) return ms.map(m => { let dn = false, o = false; try { dn = done(m); o = !!sideOf(m, curTeam()); } catch {} return { n:m.match_number, m, t:when(m) || 0, done:dn, our:o, key:m.key }; });
    const N = Math.max(0, Math.min(200, +S.cfg.q || 0));
    return Array.from({ length:N }, (_, i) => ({ n:i + 1, m:null, t:0, done:false, our:false, key:'' }));
  }
  const nextI = ql => { const i = ql.findIndex(r => !r.done); return i < 0 ? ql.length : i; };
  const teamAt = (r, k) => r.m ? String((r.m.alliances[k[0] === 'r' ? 'red' : 'blue'].team_keys || [])[+k[1] - 1] || '').replace(/^frc/, '') : '';
  const nm = id => (S.p[id] || {}).n || '';
  const byName = n => Object.keys(S.p).filter(id => lc(S.p[id].n) === lc(n));
  const sorted = ids => ids.sort((a, b) => nm(a).localeCompare(nm(b), undefined, { sensitivity:'base', numeric:true }));
  function mkCtx() {
    const DS = new Set([...driveUsual(), ...driveNow().map(lc)]), QLx = quals(), cnt = {}, up = {}, nxt = {}, upl = {};
    QLx.forEach(r => { const a = S.st[r.n]; if (!a) return; SL.forEach(k => { const id = a[k]; if (!id || !S.p[id]) return; if (r.done) cnt[id] = (cnt[id] || 0) + 1; else { up[id] = (up[id] || 0) + 1; if (!nxt[id]) nxt[id] = 'Qual ' + r.n + ' ' + SN[k]; const u = upl[id] = upl[id] || []; if (!u.includes(r.n)) u.push(r.n); } }); });
    const dnames = new Map(); const dn = key => { if (!dnames.has(key)) dnames.set(key, driveAt(key)); return dnames.get(key); };
    QL = QLx; ctx = { DS, cnt, up, upl, nxt, dn, ni:nextI(QLx), wins:null, blk:null };
    if (T.fu && QLx.some(r => r.n === T.focus && r.done)) T.fu = false;
    if (!T.fu || T.focus == null || !QLx.some(r => r.n === T.focus)) T.focus = QLx.length ? (QLx[Math.min(ctx.ni, QLx.length - 1)].n) : null;
    return ctx;
  }
  const placeOf = id => { const p = S.p[id]; if (!p) return ''; if (ctx.DS.has(lc(p.n))) return 'drive'; if (id in S.pit) return 'pit'; if (id in S.ps) return 'ps'; return 'stands'; };
  const placeLbl = { drive:'Drive', pit:'Pit', ps:'Pit scouting', stands:'Stands' };
  const pool = () => sorted(Object.keys(S.p).filter(id => { const pl = placeOf(id); return (pl === 'stands' || pl === 'drive') && S.p[id].s !== 'away'; }));
  // drive-team availability: busy from BEFORE min ahead of our match until AFTER min after it ends
  const cfgN = (f, d, mx) => { const v = S.cfg[f]; return v == null || v === '' ? d : Math.max(0, Math.min(mx, +v || 0)); };
  const BF = () => cfgN('bf', 25, 180), AF = () => cfgN('af', 10, 180), MLEN = 300, phone = () => matchMedia('(max-width:700px)').matches;
  function wins() {
    if (ctx.wins) return ctx.wins;
    const bf = BF(), af = AF(), nb = Math.round(bf / 6.25), na = Math.round(af / 6.25), out = [];
    QL.forEach((o, j) => { if (!o.our) return; const names = ctx.dn(o.key); if (!names.size) return;
      out.push({ o, j, names, a:o.t ? o.t - bf * 60 : 0, b:o.t ? o.t + MLEN + af * 60 : 0, ja:j - nb, jb:Math.min(QL.length - 1, j + na) }); });
    return ctx.wins = out;
  }
  const inWin = (w, r, i) => (r.t && w.o.t) ? (r.t + MLEN >= w.a && r.t <= w.b) : (i >= w.ja && i <= w.jb);
  // null when free, else { q, at, free, l1, l2, text }: why this drive-team person cannot scout row r
  function busyFor(id, r, i) {
    const p = S.p[id]; if (!p || !r || r.done || !ctx.DS.has(lc(p.n))) return null; const n = lc(p.n);
    for (const w of wins()) { if (!w.names.has(n) || !inWin(w, r, i)) continue;
      const free = w.o.t ? clock(w.b) : 'Qual ' + QL[w.jb].n, at = w.o.t ? clock(w.o.t) : '';
      const role = roleAt(w.o.key, p.n), rl = role ? (role === 'Media' ? 'on Media' : 'the ' + role) : 'on the drive team';
      return { q:w.o.n, at, free, role, l1:p.n + ' is ' + rl + ' in Qual ' + w.o.n + (at ? ' (' + at + ')' : ''), l2:'Free to scout again after ' + free, text:(role || 'On the drive team') + ' in Qual ' + w.o.n + (at ? ' at ' + at : '') + ', free after ' + free }; }
    return null;
  }
  // rows where some drive-team person is blocked: index -> { from, to, first }
  function blocks() {
    if (ctx.blk) return ctx.blk; const m = {};
    wins().forEach(w => { const idx = []; QL.forEach((r, i) => { if (!r.done && inWin(w, r, i)) idx.push(i); }); if (!idx.length) return;
      const from = QL[idx[0]].n, to = QL[idx[idx.length - 1]].n; idx.forEach((i, x) => { if (!m[i]) m[i] = { from, to, o:w.o.n, first:x === 0 }; }); });
    return ctx.blk = m;
  }
  const driveP = id => !!S.p[id] && ctx.DS.has(lc(S.p[id].n));
  function warnsFor(r, i) {
    const a = S.st[r.n] || {}, w = [], seen = {}; SL.forEach(k => { const id = a[k]; if (id && S.p[id]) (seen[id] = seen[id] || []).push(k); });
    Object.keys(seen).forEach(id => { if (seen[id].length > 1) w.push({ t:'dbl', k:seen[id], s:nm(id) + ' is in ' + seen[id].length + ' slots at once' }); });
    if (r.done) return w;
    SL.forEach(k => { const id = a[k]; if (!id || !S.p[id]) return; const bz = busyFor(id, r, i); if (bz) w.push({ t:'drv', k:[k], s:bz.l1 + '. ' + bz.l2 }); else if (id in S.pit) w.push({ t:'pit', k:[k], s:nm(id) + ' is on the pit crew' }); else if (S.p[id].s === 'away') w.push({ t:'away', k:[k], s:nm(id) + ' is marked away' }); });
    const soon = r.t ? (r.t - Date.now() / 1000 < 600 && r.t - Date.now() / 1000 > -300) : (i - ctx.ni <= 1);
    const emp = SL.filter(k => !a[k] || !S.p[a[k]]); if (soon && emp.length) w.push({ t:'emp', k:emp, s:emp.map(k => SN[k]).join(', ') + ' empty' });
    return w;
  }

  // changes with undo / redo (patches, so a teammate's newer edits are never rolled back)
  const clone = o => JSON.parse(JSON.stringify(o));
  const snap = () => ({ p:clone(S.p), pit:clone(S.pit), ps:clone(S.ps), st:clone(S.st), cfg:clone(S.cfg) });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function diff(A, B) {
    const ops = [];
    ['p', 'pit', 'ps', 'cfg'].forEach(c => new Set([...Object.keys(A[c]), ...Object.keys(B[c])]).forEach(a => { if (!same(A[c][a], B[c][a])) ops.push({ c, a, o:A[c][a], n:B[c][a] }); }));
    new Set([...Object.keys(A.st), ...Object.keys(B.st)]).forEach(q => new Set([...Object.keys(A.st[q] || {}), ...Object.keys(B.st[q] || {})]).forEach(k => { const o = (A.st[q] || {})[k], n = (B.st[q] || {})[k]; if (o !== n) ops.push({ c:'st', a:q, b:k, o, n }); }));
    return ops;
  }
  function apply(ops, dir) {
    ops.forEach(op => {
      const v = dir === 'undo' ? op.o : op.n;
      if (op.c === 'st') { const row = S.st[op.a] = S.st[op.a] || {}; if (v === undefined) delete row[op.b]; else row[op.b] = v; if (!Object.keys(row).length) delete S.st[op.a]; }
      else if (v === undefined) delete S[op.c][op.a]; else S[op.c][op.a] = v;
    });
  }
  function act(label, fn) {
    if (isRO()) return false;
    const A = snap(); fn(); const ops = diff(A, S); if (!ops.length) return false;
    undoS.push({ label, ops }); if (undoS.length > 60) undoS.shift(); redoS.length = 0;
    save(); showUndo(label); redraw(); return true;
  }
  function doUndo() { const x = undoS.pop(); if (!x) return; apply(x.ops, 'undo'); redoS.push(x); save(); showUndo('Undid: ' + x.label, true); redraw(); }
  function doRedo() { const x = redoS.pop(); if (!x) return; apply(x.ops, 'redo'); undoS.push(x); save(); showUndo('Redid: ' + x.label, false, true); redraw(); }
  function showUndo(text, redo, undone) {
    if (!undoBar) { undoBar = document.createElement('div'); undoBar.className = 'st-undo'; undoBar.setAttribute('role', 'status'); document.body.appendChild(undoBar); undoBar.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; if (b.dataset.s === 'undo') doUndo(); else if (b.dataset.s === 'redo') doRedo(); }); }
    undoBar.innerHTML = '<span>' + bx(text) + '</span>' + (redo ? '<button type="button" data-s="redo">Redo</button>' : undone ? '<button type="button" data-s="undo">Undo</button>' : '<button type="button" data-s="undo">Undo</button>');
    undoBar.hidden = false; clearTimeout(undoT); undoT = setTimeout(() => { undoBar.hidden = true; }, 7000);
  }

  // basic edits
  const place = (q, k, id) => { const row = S.st[q] = S.st[q] || {}; row[k] = id; };
  const clearSlot = (q, k) => { const row = S.st[q]; if (!row) return; delete row[k]; if (!Object.keys(row).length) delete S.st[q]; };
  function removePerson(id) { delete S.p[id]; delete S.pit[id]; delete S.ps[id]; Object.keys(S.st).forEach(q => SL.forEach(k => { if (S.st[q][k] === id) clearSlot(q, k); })); if (T.brush === id) T.brush = null; }
  function addNames(txt, tag) {
    const raw = String(txt || ''), parts = (/\n/.test(raw) ? raw.split(/\r?\n/) : raw.split(/[,;]/)).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const have = new Set(Object.keys(S.p).map(id => lc(S.p[id].n))); let n = 0;
    act('Added ' + parts.length + ' ' + (parts.length === 1 ? 'person' : 'people'), () => parts.forEach(x => { x = x.slice(0, 40); if (have.has(lc(x))) return; have.add(lc(x)); S.p[rid()] = tag ? { n:x, t:[tag] } : { n:x }; n++; }));
    return n;
  }

  // presence / logins
  async function fetchPres(force) {
    const m = me(); if (!m || m.fam || !window.teamCall) return; if (!force && Date.now() - memAt < 15000) return; memAt = Date.now();
    try { const d = await window.teamCall('/api/team'); mem = d.members || []; onl = new Set((d.online || []).filter(o => o.role !== 'family').map(o => lc(o.name))); softDraw(); } catch {}
  }
  const canNet = () => { const m = me(); return !!(m && !m.fam); };
  const isOn = id => !!(S.p[id] && S.p[id].l && onl.has(S.p[id].l));
  const dot = id => { const p = S.p[id]; if (!p || !p.l) return ''; return '<i class="st-dot ' + (onl.has(p.l) ? 'on' : 'lk') + '" title="' + (onl.has(p.l) ? 'Linked, online now' : 'Linked to a login, not online') + '"></i>'; };
  const memName = l => { const m = mem.find(x => x.name_id === l); return m ? m.name : l; };
  const suggest = id => { const p = S.p[id]; if (!p || p.l || !mem.length) return null; const taken = new Set(Object.keys(S.p).map(i => S.p[i].l).filter(Boolean)); return mem.find(m => lc(m.name) === lc(p.n) && !taken.has(m.name_id)) || null; };
  function link(id, l) { act(l ? 'Linked ' + nm(id) + ' to ' + memName(l) : 'Unlinked ' + nm(id), () => { if (l) Object.keys(S.p).forEach(o => { if (S.p[o].l === l) delete S.p[o].l; }); if (l) S.p[id].l = l; else delete S.p[id].l; }); }
  function myId() {
    const m = me(); if (m) { const id = Object.keys(S.p).find(i => S.p[i].l === m.id); if (id) return id; }
    const d = localStorage.getItem(MEK); return d && S.p[d] ? d : null;
  }

  // tools on the stands board
  const idxOf = n => QL.findIndex(r => r.n === n);
  const rangeRows = (from, n) => { const i = idxOf(from); return i < 0 ? [] : QL.slice(i, i + n); };
  const N = () => Math.max(1, Math.min(60, +ui.n || 6));
  const skipNote = sk => { if (sk) showUndo(sk + ' slot' + (sk === 1 ? '' : 's') + ' left empty: those drive team members are busy then.'); };
  function copyFocus(n) { const i = idxOf(T.focus); if (i < 0) return; const src = clone(S.st[T.focus] || {}); let sk = 0;
    act('Copied Qual ' + T.focus + ' scouts to the next ' + n, () => QL.slice(i + 1, i + 1 + n).forEach((r, j) => { SL.forEach(k => { if (src[k] && !busyFor(src[k], r, i + 1 + j)) place(r.n, k, src[k]); else { if (src[k]) sk++; clearSlot(r.n, k); } }); })); skipNote(sk); }
  function rotate(n) { const i = idxOf(T.focus); if (i < 0) return; const src = S.st[T.focus] || {}; let sk = 0;
    act('Rotated scouts over the next ' + n + ' matches', () => { const base = clone(src); QL.slice(i + 1, i + 1 + n).forEach((r, j) => SL.forEach((k, s) => { const from = base[SL[((s - (j + 1)) % 6 + 6) % 6]]; if (from && !busyFor(from, r, i + 1 + j)) place(r.n, k, from); else { if (from) sk++; clearSlot(r.n, k); } })); }); skipNote(sk); }
  function shift(dir) { const i = idxOf(T.focus); if (i < 0) return; let sk = 0;
    act('Moved everyone ' + (dir > 0 ? 'one match later' : 'one match earlier') + ' from Qual ' + T.focus, () => {
      const rows = QL.slice(i), a = rows.map(r => clone(S.st[r.n] || {}));
      rows.forEach((r, j) => { const from = a[j - dir]; SL.forEach(k => { if (from && from[k] && !busyFor(from[k], r, i + j)) place(r.n, k, from[k]); else { if (from && from[k]) sk++; clearSlot(r.n, k); } }); });
    }); skipNote(sk); }
  function clearRange(n) { const rows = rangeRows(T.focus, n); act('Cleared ' + rows.length + ' match' + (rows.length === 1 ? '' : 'es'), () => rows.forEach(r => SL.forEach(k => clearSlot(r.n, k)))); }
  function followTeam(id, team, from, n) {
    team = String(team || '').replace(/^frc/i, '').trim(); const rows = rangeRows(from, n); let c = 0; T.sk = 0;
    if (!id || !team || !rows.length) return 0;
    act(nm(id) + ' follows team ' + team, () => rows.forEach(r => { if (!r.m || r.done) return; const k = SL.find(x => teamAt(r, x) === team); if (k) { if (busyFor(id, r, idxOf(r.n))) { T.sk++; return; } SL.forEach(o => { if (S.st[r.n] && S.st[r.n][o] === id && o !== k) clearSlot(r.n, o); }); place(r.n, k, id); c++; } }));
    return c;
  }
  // Works out what auto-fill would do WITHOUT changing anything (used by the preview and by Apply).
  function planAuto(n) {
    const rows = rangeRows(T.focus, n), i0 = idxOf(T.focus), on = Math.max(1, +S.cfg.on || 3), rest = Math.max(0, S.cfg.rest == null ? 1 : +S.cfg.rest), ids = pool();
    const plan = { rows, on, rest, fills:[], empties:0, short:0, people:new Set(), drv:0, pool:ids.length, drvPool:ids.filter(driveP).length };
    if (!rows.length || !ids.length) { plan.empties = rows.length * 6; plan.short = plan.empties; return plan; }
    const st = {}; ids.forEach(id => { st[id] = { run:0, rest:99, cnt:0, last:-9 }; });
    for (let j = Math.max(0, i0 - (on + rest + 1)); j < i0; j++) { const a = S.st[QL[j].n] || {}; ids.forEach(id => { const s = st[id]; if (SL.some(k => a[k] === id)) { s.run++; s.rest = 0; s.last = j; } else { s.rest++; if (s.rest >= rest) s.run = 0; } }); }
    const prevSlot = {}; if (i0 > 0) { const a = S.st[QL[i0 - 1].n] || {}; SL.forEach(k => { if (a[k]) prevSlot[a[k]] = k; }); }
    rows.forEach((r, j) => {
      const orig = S.st[r.n] || {}, row = clone(orig), inRow = new Set(SL.map(k => row[k]).filter(Boolean)), empty = SL.filter(k => !row[k] || !S.p[row[k]]), gi = i0 + j;
      plan.empties += empty.length;
      const cand = ids.filter(id => !inRow.has(id) && st[id].run < on && !busyFor(id, r, gi));
      cand.sort((x, y) => ((st[y].run > 0 && st[y].run < on ? 1 : 0) - (st[x].run > 0 && st[x].run < on ? 1 : 0)) || st[x].cnt - st[y].cnt || st[x].last - st[y].last || nm(x).localeCompare(nm(y)));
      const pick = cand.slice(0, empty.length), left = empty.slice(), done = new Set();
      pick.forEach(id => { const want = prevSlot[id], k = left.includes(want) ? want : null; if (k) { row[k] = id; left.splice(left.indexOf(k), 1); done.add(id); } });
      pick.filter(id => !done.has(id)).forEach(id => { const k = left.shift(); if (k) row[k] = id; });
      SL.forEach(k => { if (row[k] && row[k] !== orig[k]) { plan.fills.push({ q:r.n, k, id:row[k] }); plan.people.add(row[k]); if (driveP(row[k])) plan.drv++; } });
      const now = new Set(SL.map(k => row[k]).filter(Boolean));
      ids.forEach(id => { const s = st[id]; if (now.has(id)) { s.run++; s.rest = 0; s.cnt++; s.last = gi; } else { s.rest++; if (s.rest >= rest) s.run = 0; } });
      Object.keys(prevSlot).forEach(x => delete prevSlot[x]); SL.forEach(k => { if (row[k]) prevSlot[row[k]] = k; });
    });
    plan.short = plan.empties - plan.fills.length;
    return plan;
  }
  const qr = rows => rows.length ? 'Qual ' + rows[0].n + (rows.length > 1 ? '-' + rows[rows.length - 1].n : '') : '';
  function autoText(plan) {
    if (!plan.rows.length) return 'There are no matches to fill from here.';
    if (!plan.pool) return 'Nobody is available to place. Add people first, or mark people as here instead of away.';
    if (!plan.fills.length) return plan.empties ? 'Nobody is free for the empty slots in ' + qr(plan.rows) + ' (everyone is resting or busy on the drive team). Try a smaller rest time in Options.' : 'Nothing to fill: every slot in ' + qr(plan.rows) + ' already has a scout.';
    const f = plan.fills.length, pc = plan.people.size;
    return 'Fills ' + f + ' empty slot' + (f === 1 ? '' : 's') + ' in ' + qr(plan.rows) + ' using ' + pc + ' ' + (pc === 1 ? 'person' : 'people') + '. Everyone scouts ' + plan.on + ' match' + (plan.on === 1 ? '' : 'es') + ' in a row, then rests ' + plan.rest + '. Slots that already have a scout are kept.'
      + (plan.drvPool ? ' Drive team members are used when free' + (plan.drv ? ' (' + plan.drv + ' slot' + (plan.drv === 1 ? '' : 's') + ' here)' : '') + ', never while they are busy with a match.' : '')
      + (plan.short ? ' ' + plan.short + ' slot' + (plan.short === 1 ? '' : 's') + ' will stay empty: not enough free people.' : '');
  }
  function autofill(n) {
    const plan = planAuto(n); if (!plan.fills.length) return;
    act('Auto-filled ' + plan.fills.length + ' slot' + (plan.fills.length === 1 ? '' : 's') + ' in ' + qr(plan.rows) + (plan.drv ? ' (' + plan.drv + ' by free drive team members)' : ''), () => plan.fills.forEach(f => place(f.q, f.k, f.id)));
  }

  // html
  const LEDE = { drive:'Who drives our matches. Set the roles for each match below. Anyone with no match role soon can also scout (see the Scouting tab).', pit:'The pit crew works on the robot between matches. Add them here; they are not scouting in the stands.', people:'Everyone helping at this event. Add names and link logins here. Place people in the Drive, Pit and Scouting tabs.', scout:'' };
  // (the numbered setup guide was removed on purpose; restore it by re-adding a strip above the section here)
  const ub = () => isRO() ? '' : `<button type="button" class="st-b" data-s="undo" ${undoS.length ? '' : 'disabled'} title="Ctrl+Z">Undo</button><button type="button" class="st-b" data-s="redo" ${redoS.length ? '' : 'disabled'} title="Ctrl+Y">Redo</button>`;
  const whoBtn = () => `<button type="button" class="st-b" data-s="pop" data-p="who" aria-haspopup="true">Who's where</button>`;
  function barHTML() {
    const seg = [['drive', 'Drive', 'Who drives our matches'], ['pit', 'Pit', 'Pit crew'], ['scout', 'Scouting', 'Stands and pit scouts'], ['people', 'People', 'Everyone and where they go']], sc = ui.sec === 'scout';
    return `<div class="st-top"><div class="st-seg" role="tablist" aria-label="Staffing sections">${seg.map(([v, n, h]) => `<button type="button" role="tab" aria-selected="${ui.sec === v}" class="${ui.sec === v ? 'on' : ''}" data-s="sec" data-v="${v}" title="${h}">${n}${v === 'pit' ? ' <small>' + Object.keys(S.pit).filter(id => S.p[id]).length + '</small>' : v === 'people' ? ' <small>' + Object.keys(S.p).length + '</small>' : ''}</button>`).join('')}</div>
      ${sc ? '' : `<div class="st-ub">${whoBtn()}${ub()}</div>`}</div>${sc ? '' : `<p class="st-lede">${bx(LEDE[ui.sec] || '')}</p>`}`;
  }
  function allWarns() { const o = []; QL.forEach((r, i) => { if (r.done) return; warnsFor(r, i).forEach(x => { if (x.t !== 'emp') o.push({ q:r.n, s:x.s }); }); }); return o; }
  // ONE always-visible compact tool strip above the grid (hints are tooltips only)
  function folHTML() {
    const fa = T.follow; if (!fa) return '';
    return `<div class="st-fol st-fol1"><label>Scout <select class="st-in" id="stFP">${sorted(pool().concat(fa.id && !pool().includes(fa.id) ? [fa.id] : [])).map(id => `<option value="${id}" ${id === fa.id ? 'selected' : ''}>${bx(nm(id))}</option>`).join('')}</select></label><label>follows team <input class="st-in st-num" id="stFT" inputmode="numeric" maxlength="5" value="${bx(fa.team || '')}" placeholder="254" aria-label="Team number"></label><button type="button" class="st-b pri" data-s="followGo" title="Puts that scout on that team's robot in each of the next matches">Follow for ${nsp()} matches</button><button type="button" class="st-b" data-s="follow">Close</button></div>`;
  }
  function clearCounts() { let slots = 0, rows = 0; Object.keys(S.st).forEach(q => { const n = SL.filter(k => S.st[q][k]).length; if (n) { slots += n; rows++; } }); return { slots, rows, ps:Object.keys(S.ps).length }; }
  function tbHTML() {
    const ro = isRO(), r = QL.find(x => x.n === T.focus), aw = allWarns().length, d = r ? '' : ' disabled', from = r ? 'Qual ' + r.n : 'the selected match', cc = clearCounts();
    const bt = (a, l, t, c) => `<button type="button" class="st-b ${c || ''}" data-s="${a}" title="${bx(t)}"${d}>${l}</button>`;
    const g = (x, lb) => `<span class="st-g" role="group"${lb ? ` aria-label="${lb}"` : ''}>${x}</span>`;
    const ed = ro ? '' : g(bt('auto', 'Auto-fill \u25B8', 'Preview, then fill empty slots from ' + from, 'pri'), 'Auto-fill')
      + g(bt('copy1', 'Copy to next', 'Copy the six scouts of ' + from + ' into the next match') + bt('copyN', 'Same for', 'Copy the six scouts of ' + from + ' forward for N matches') + `<input type="number" class="st-in st-num st-nn" min="1" max="60" id="stN" value="${N()}" aria-label="How many matches the tools change" title="How many matches the tools change">`
        + bt('rotate', 'Rotate', 'Move each scout one robot over, over the next N matches') + bt('shiftE', '\u25C0 Shift', 'Pull everyone one match earlier (a match was dropped)') + bt('shiftL', 'Shift \u25B6', 'Push everyone one match later (a match was added)')
        + bt('follow', 'Follow a team', 'A scout goes to whichever slot that team has in each match', T.follow ? 'on' : '') + bt('clrN', 'Clear N', 'Empty the next N matches from ' + from), 'Fill tools');
    const hist = ro ? '' : g(`<button type="button" class="st-b" data-s="undo" ${undoS.length ? '' : 'disabled'} title="Ctrl+Z">Undo</button><button type="button" class="st-b" data-s="redo" ${redoS.length ? '' : 'disabled'} title="Ctrl+Y">Redo</button>`, 'History');
    const nav = g(whoBtn() + `<button type="button" class="st-b" data-s="jump" title="Scroll to the next match">Jump to next</button>` + (aw ? `<button type="button" class="st-b warn" data-s="pop" data-p="warn" aria-haspopup="true">${aw} to check</button>` : '') + `<button type="button" class="st-b" data-s="pop" data-p="opts" aria-haspopup="true">Options \u25BE</button><button type="button" class="st-b st-q" data-s="pop" data-p="key" aria-label="How to read the board" title="How to read the board">?</button>`, 'View');
    const clr = ro ? '' : g(`<button type="button" class="st-b dng" data-s="clearall" ${cc.slots || cc.ps ? '' : 'disabled'} title="Remove every stands assignment (one undo step)">Clear all</button>`, 'Danger');
    return `<div class="st-tb" role="toolbar" aria-label="Scouting tools">${ed}${hist}${nav}${clr}</div>${ro ? '' : folHTML()}`;
  }
  window.staffSec = () => ui.sec;
  window.staffBar = () => { mkCtx(); return barHTML(); };

  const POOLF = [['all', 'Everyone'], ['np', 'Not placed'], ['drive', 'Drive team'], ['pit', 'Pit'], ['scout', 'Scouting']];
  const chip = (id, o = {}) => {
    const p = S.p[id]; if (!p) return '';
    const away = p.s === 'away', pl = placeOf(id); let sub = o.sub, cls = o.cls || '', ttl = '';
    if (o.pool) {
      if (pl === 'drive') { const r = QL.find(x => x.n === T.focus), b = r ? busyFor(id, r, idxOf(r.n)) : null; if (b) { cls += ' busy'; sub = 'drive team \u00b7 busy'; ttl = b.text + ' (checked for Qual ' + r.n + ')'; } else { sub = 'drive team'; ttl = 'Drive team member. Free to scout when they have no match role.'; } }
      else if (o.pool === 'pit' && id in S.pit) { cls += ' sel'; sub = 'in pit crew'; }
      else if (pl === 'pit') sub = 'pit crew'; else if (pl === 'ps') sub = 'pit scout'; else if (away) sub = 'away';
    }
    return `<span class="st-chip ${cls} ${T.brush === id && o.pool !== 'pit' ? 'sel' : ''} ${away ? 'away' : ''}" data-pid="${id}" data-src="${o.src || 'pool'}" ${ttl ? `title="${bx(ttl)}"` : ''} ${o.q ? `data-q="${o.q}" data-k="${o.k}"` : ''} ${o.tap === false ? '' : `data-s="${o.pool === 'pit' ? 'pitadd' : 'sel'}"`} ${o.tap === false ? '' : `role="button" tabindex="0" aria-pressed="${T.brush === id}"`}>${dot(id)}<b>${bx(p.n)}</b>${sub ? '<small>' + bx(sub) + '</small>' : ''}${ctx.up[id] && !o.src ? '<em>\u00d7' + ctx.up[id] + '</em>' : ''}</span>`;
  };
  function poolIds(pit) {
    const q = lc(T.pq), f = T.pf;
    return sorted(Object.keys(S.p)).filter(id => {
      if (q && !lc(nm(id)).includes(q)) return false; const pl = placeOf(id), p = S.p[id]; if (pit && pl === 'drive') return false;
      if (f === 'np') return pl === 'stands' && !ctx.up[id] && p.s !== 'away'; if (f === 'drive') return pl === 'drive';
      if (f === 'pit') return pl === 'pit'; if (f === 'scout') return pl === 'stands' || pl === 'ps'; return true; });
  }
  const poolHTML = pit => {
    const ids = poolIds(pit);
    return ids.length ? ids.map(id => chip(id, { pool:pit ? 'pit' : 'stands' })).join('') : `<p class="st-empty">${T.pq ? 'Nobody matches that search.' : T.pf !== 'all' ? 'Nobody in this group. Choose "Everyone" to see all.' : 'No people yet.'}</p>`;
  };
  const poolCard = pit => `<div class="st-card st-poolc" data-drop="pool"><h3>${pit ? 'Pick people for the pit' : 'People to place'} <small>${poolIds(pit).length}</small></h3>
    <input type="search" class="st-in" id="stPoolQ" placeholder="Search people" value="${bx(T.pq)}" autocomplete="off" data-lpignore="true" aria-label="Search people">
    <div class="st-fl st-pf" role="group" aria-label="Show">${POOLF.filter(x => !pit || x[0] !== 'drive').map(([v, n]) => `<button type="button" class="st-b ${T.pf === v ? 'on' : ''}" data-s="pf" data-v="${v}" aria-pressed="${T.pf === v}">${n}</button>`).join('')}</div>
    <p class="st-help">${pit ? 'Tap a name to add them to the pit crew (tap again to remove). Or drag a name into a list.' : T.brush ? 'Placing <b>' + bx(nm(T.brush)) + '</b>. Tap slots in the grid. Tap the name again, or Done, to stop.' : 'Drag a name onto the grid, down a column to fill many matches. Or tap a name, then tap slots. A \u00d7 number is how many matches they already have.'}</p>
    <div class="st-chips" id="stPool">${poolHTML(pit)}</div></div>`;
  const msgBtn = (w, label) => canNet() && !isRO() ? `<button type="button" class="st-b" data-s="msg" data-w="${w}">${label || 'Message'}</button>` : '';
  function noPeopleHTML() {
    const d = dd(), have = new Set(Object.keys(S.p).map(id => lc(S.p[id].n))), roster = d ? [...new Set([...d.ROLES.flatMap(([r]) => d.D.roster[r] || []), ...(d.D.pool || [])])].filter(x => x && !have.has(lc(x))) : [];
    if (isRO()) return '<div class="st-card"><p class="st-help">No people have been added yet.</p></div>';
    return `<div class="st-card st-bigadd" id="stAddCard"><h3>Add your people</h3><p class="st-help">Everyone helping at this event: drive team, pit crew, scouts, parents. Paste a list with one name per line. You can set tags and logins afterwards.</p>
      <textarea id="stAdd" class="st-in st-ta" rows="6" placeholder="Sam Rivera&#10;Alex Chen&#10;Jordan Lee" autocomplete="off" aria-label="Names, one per line"></textarea>
      <div class="st-row2"><button type="button" class="st-b pri" data-s="addnames">Add these people</button>${roster.length ? `<button type="button" class="st-b" data-s="import">Use the ${roster.length} name${roster.length === 1 ? '' : 's'} from the Drive roster</button>` : ''}<span class="st-help">Ctrl+Enter also adds.</span></div></div>`;
  }

  // Pit / Pit scouting columns
  function listCard(f, title, help) {
    const ids = sorted(Object.keys(S[f]).filter(id => S.p[id])), ro = isRO();
    return `<div class="st-card st-col" id="stCard_${f}" data-drop="${f}"><h3>${title} <small>${ids.length}</small></h3><p class="st-help">${help}</p>
      <div class="st-list">${ids.map(id => `<div class="st-li"><span class="st-chip" data-pid="${id}" data-src="${f}">${dot(id)}<b>${bx(nm(id))}</b></span>
        ${ro ? `<span class="st-role">${bx(S[f][id])}</span>` : `<input class="st-in st-roleIn" data-s="role" data-f="${f}" data-pid="${id}" value="${bx(S[f][id])}" maxlength="24" placeholder="role (optional)" aria-label="Role for ${bx(nm(id))}" autocomplete="off"><button type="button" class="st-x" data-s="rm" data-f="${f}" data-pid="${id}" title="Remove from ${title}" aria-label="Remove ${bx(nm(id))}">\u00d7</button>`}</div>`).join('') || '<p class="st-empty">Nobody yet. Tap a name in the list, or press Add people.</p>'}</div>
      ${ro ? '' : `<div class="st-row2"><button type="button" class="st-b pri" data-s="add" data-f="${f}">+ Add people</button>${ids.length ? `<button type="button" class="st-b" data-s="clr" data-f="${f}">Remove everyone</button>` : ''}${ids.length ? msgBtn('f:' + f, 'Message ' + title.toLowerCase()) : ''}</div>`}</div>`;
  }
  function safeCard() {
    const A = window.driveSafety; if (!A) return ''; const sf = A.get(), ro = isRO();
    const names = sorted([...new Set([...sf.pool, ...Object.keys(S.p).map(nm)].filter(Boolean))]); if (sf.safe && !names.includes(sf.safe)) names.push(sf.safe);
    return `<div class="st-card st-safec" id="stSafe"><h3>Safety person</h3>${ro ? `<p class="st-help"><b>${sf.safe ? bx(sf.safe) : 'Nobody'}</b> is on safety.</p>` : `<div class="st-row2"><select class="st-in" data-s="safe" aria-label="Safety person"><option value="">Nobody on safety</option>${names.map(n => `<option value="${bx(n)}" ${n === sf.safe ? 'selected' : ''}>${bx(n)}</option>`).join('')}</select><input class="st-in" id="stSafeNew" placeholder="Someone not listed" maxlength="40" autocomplete="off" aria-label="New safety person name"><button type="button" class="st-b" data-s="safeadd">Set as safety</button></div>`}<p class="st-help">Shows in the yellow strip on the Match Tracker (hidden on phones).</p></div>`;
  }
  const pitHTML = () => Object.keys(S.p).length ? `<div class="st-wrap st-two">${safeCard()}${isRO() ? '' : poolCard(true)}${listCard('pit', 'Pit crew', 'People in the pit right now (not the drive team). Optional short role: tools, battery cart.')}</div>` : `<div class="st-wrap">${safeCard()}${noPeopleHTML()}</div>`;

  // Scouting: my assignment, pit scouting, tools, board
  function qlist(ids) { const a = ids.slice(0, 4).join(', ') + (ids.length > 4 ? ' +' + (ids.length - 4) + ' more' : ''); return 'Qual ' + a; }
  function myCard() {
    const id = myId(), ro = isRO();
    if (!id) {
      if (!Object.keys(S.p).length || localStorage.getItem(MEK) === 'none') return '';
      return `<div class="st-card st-me"><h3>Which one are you?</h3><p class="st-help">Pick your name once and this device shows your next matches first.</p><div class="st-chips">${sorted(Object.keys(S.p)).map(i => `<button type="button" class="st-chip" data-s="iam" data-pid="${i}"><b>${bx(S.p[i].n)}</b></button>`).join('')}<button type="button" class="st-chip st-nobody" data-s="iam" data-pid="none"><b>I'm not on the list</b></button></div></div>`;
    }
    const rows = []; for (let i = ctx.ni; i < QL.length && rows.length < 3; i++) { const a = S.st[QL[i].n] || {}, k = SL.find(x => a[x] === id); if (k) rows.push({ r:QL[i], k, i }); }
    const here = id in S.pit ? `<div class="st-mebar">You're on the <b>pit crew</b>${S.pit[id] ? ': ' + bx(S.pit[id]) : ''}.</div>` : id in S.ps ? `<div class="st-mebar">You're on <b>pit scouting</b>${S.ps[id] ? ': ' + bx(S.ps[id]) : ''}.</div>` : ctx.DS.has(lc(nm(id))) ? `<div class="st-mebar">You're on the <b>drive team</b>${ctx.upl[id] ? ' and also scouting ' + bx(qlist(ctx.upl[id])) : ''}.</div>` : '';
    const nowS = Date.now() / 1000;
    return `<div class="st-card st-me"><h3>${bx(nm(id))}: your next matches ${ro ? '' : '<button type="button" class="st-lnk" data-s="iam" data-pid="reset">not you?</button>'}</h3>${here}
      ${rows.length ? `<div class="st-mine">${rows.map(({ r, k }) => { const mins = r.t ? Math.round((r.t - nowS) / 60) : null; return `<div class="st-mi ${k[0]}"><span class="q">Qual ${r.n}<small>${r.t ? clock(r.t) + (mins != null && mins >= 0 ? ' \u00b7 in ' + mins + ' min' : '') : ''}</small></span><span class="s">${SN[k]}</span><span class="t">${teamAt(r, k) ? 'Team ' + teamAt(r, k) : ''}</span></div>`; }).join('')}</div>` : '<p class="st-help">No stands matches assigned to you yet.</p>'}</div>`;
  }
  const nsp = () => '<span class="stn">' + N() + '</span>';
  const msgBtnTool = (w, label) => canNet() && !isRO() ? `<button type="button" class="st-tl" data-s="msg" data-w="${w}"><b>${bx(label)}</b></button>` : '';
  function optsPop() {
    const ro = isRO(), on = +S.cfg.on || 3, rest = S.cfg.rest == null ? 1 : +S.cfg.rest, num = (f, v, mx, lbl) => `<input type="number" class="st-in st-num" min="${f === 'on' ? 1 : 0}" max="${mx}" data-s="cfg" data-f="${f}" value="${v}" aria-label="${lbl}">`;
    return `<h4>Display <small>this device only</small></h4>
      <label class="st-chk"><input type="checkbox" data-s="disp" data-f="tn" ${disp.tn ? 'checked' : ''}> Hide team numbers</label>
      <label class="st-chk"><input type="checkbox" data-s="disp" data-f="pl" ${disp.pl ? 'checked' : ''}> Hide position label (R1, B2...)</label>
      ${ro ? '' : `<h4>Rest rules</h4><div class="st-ol">Everyone scouts ${num('on', on, 20, 'Matches in a row')} matches in a row, then rests ${num('rest', rest, 20, 'Matches to rest')} match${rest === 1 ? '' : 'es'}.</div>
      <h4>Drive team</h4><div class="st-ol">Drive team can scout when their own match is more than ${num('bf', BF(), 180, 'Minutes before their match')} min away, and ${num('af', AF(), 180, 'Minutes after their match')} min after it ends.</div>
      <p class="st-help">Without match times the app counts matches instead (about 6 min each).</p>`}
      ${canNet() ? `<h4>Reminders</h4><label class="st-chk"><input type="checkbox" id="stRem" ${remOn() ? 'checked' : ''}> Remind linked scouts 2 matches before their slot</label>` : ''}`;
  }
  const keyPop = () => `<h4>How to read the board</h4><div class="st-key"><ul><li><i class="k-r"></i>Red alliance slot</li><li><i class="k-b"></i>Blue alliance slot</li><li><i class="k-o"></i>Outlined row: our match</li><li><i class="k-p"></i>Faded row: already played</li>
    <li><i class="k-d"></i>Striped bar on a Qual: drive team is busy then, so they cannot be placed</li><li><i class="k-e"></i>Dashed amber slot: empty and the match starts soon</li><li><i class="k-w"></i>Solid amber slot: needs a look (hover for why)</li></ul></div>
    <p class="st-help">Drag a name from the list, or the grip on a filled slot, down a column to fill many matches. Tap a filled slot to clear it.</p>`;
  function warnPop() {
    const w = allWarns();
    return `<h4>${w.length} to check</h4>` + (w.length ? `<div class="st-tlg">${w.slice(0, 40).map(x => `<button type="button" class="st-tl" data-s="gotoq" data-q="${x.q}"><b>Qual ${x.q}</b><small>${bx(x.s)}</small></button>`).join('')}</div>${w.length > 40 ? '<p class="st-help">And ' + (w.length - 40) + ' more.</p>' : ''}` : '<p class="st-help">Nothing needs attention.</p>');
  }
  function whoPop() {
    const r = QL[ctx.ni], a = r ? S.st[r.n] || {} : {}, net = canNet() && !isRO();
    const grp = (title, items, w) => `<section class="st-wg"><div class="st-wh"><h4>${title}</h4>${net && w && msgIds(w).length ? `<button type="button" class="st-b" data-s="msg" data-w="${w}">Message</button>` : ''}</div>${items.length ? `<ul>${items.map(x => `<li>${x}</li>`).join('')}</ul>` : '<p class="st-none">Nobody</p>'}</section>`;
    const lst = f => sorted(Object.keys(S[f]).filter(id => S.p[id])).map(id => bx(nm(id)) + (S[f][id] ? ` <small>${bx(S[f][id])}</small>` : ''));
    return `<div class="st-dh"><h3>Who's where</h3><button type="button" class="st-x" data-s="popx" aria-label="Close">\u00d7</button></div>
      ${grp('Drive team, next match', driveNow().map(bx), 'drive')}${grp('Pit crew', lst('pit'), 'f:pit')}${grp('Pit scouts', lst('ps'), 'f:ps')}${grp(r ? 'Stands, Qual ' + r.n + (r.t ? ' (' + clock(r.t) + ')' : '') : 'Stands scouts', r ? SL.filter(k => a[k] && S.p[a[k]]).map(k => `<span class="st-pos ${k[0]}">${SN[k]}</span> ${bx(nm(a[k]))}`) : [], r ? 'q:' + r.n : '')}
      ${net ? '<button type="button" class="st-b pri" data-s="msg" data-w="now">Message everyone listed here</button>' : ''}`;
  }
  function pmPop() {
    const id = pop.pid, p = S.p[id]; if (!p) return ''; const net = canNet(), sg = suggest(id), tl = (a, label, hint, cls, extra) => `<button type="button" class="st-tl ${cls || ''}" data-s="${a}" data-pid="${id}" ${extra || ''}><b>${label}</b>${hint ? `<small>${bx(hint)}</small>` : ''}</button>`;
    return `<h4>${bx(p.n)}</h4><label class="st-nl">Name <input class="st-in st-name" data-s="name" data-pid="${id}" value="${bx(p.n)}" maxlength="40" autocomplete="off"></label>
      <div class="st-tlg">${tl('tags', 'Tags', (p.t || []).join(', ') || 'none yet')}${net ? (p.l ? tl('unlink', 'Unlink login', memName(p.l)) : '') : ''}${tl('away', p.s === 'away' ? 'Mark as here' : 'Mark as away', 'Away people are skipped by auto-fill')}${net ? tl('msg', 'Message', '', '', `data-w="p:${id}"`) : ''}${tl('del', 'Remove from the event', '', 'dng')}</div>`;
  }
  function rowHTML(r, i, ub2) {
    const a = S.st[r.n] || {}, w = warnsFor(r, i), bad = {}, tip = {}; w.forEach(x => x.k.forEach(k => { bad[k] = x.t; tip[k] = x.s; }));
    const bk = r.done ? null : blocks()[i], bb = T.brush && busyFor(T.brush, r, i), nx = i === ctx.ni;
    const cell = k => { const id = a[k], p = id && S.p[id]; if (ub2 && p) return '<span class="st-ph" aria-hidden="true"></span>'; const tm = teamAt(r, k), lab = [disp.pl ? '' : SN[k].replace('Red ', 'R').replace('Blue ', 'B'), disp.tn || !tm ? '' : tm].filter(Boolean).join(' \u00b7 ');
      return `<button type="button" class="st-slot ${k[0]} ${p ? 'fill' : ''} ${bad[k] ? 'warn w-' + bad[k] : ''} ${bb && !(p && id === T.brush) ? 'blk' : ''}" data-drop="slot" data-s="slot" data-q="${r.n}" data-k="${k}" ${p ? `data-pid="${id}" data-src="slot"` : ''} ${bad[k] ? `title="${bx(tip[k])}"` : ''} aria-label="Qual ${r.n} ${SN[k]}${tm ? ' team ' + tm : ''}: ${p ? bx(p.n) : 'empty, tap to choose someone'}">${lab ? `<i>${lab}</i>` : ''}<b class="${p && p.n.length > 20 ? 'xl' : p && p.n.length > 13 ? 'lg' : ''}">${p ? dot(id) + bx(p.n) : '+'}</b>${p ? `<u class="st-hnd" data-pid="${id}" data-src="slot" data-q="${r.n}" data-k="${k}" title="Drag to fill more matches"></u>` : ''}</button>`; };
    return `<div class="st-r ${r.our ? 'our' : ''} ${r.done ? 'played' : ''} ${nx ? 'next' : ''} ${r.n === T.focus ? 'foc' : ''}" data-rq="${r.n}"><button type="button" class="st-qn ${bk ? 'dbz' : ''}" data-s="focus" data-q="${r.n}" title="${bk ? bx('Drive team is busy around our Qual ' + bk.o + ' (Qual ' + bk.from + (bk.to !== bk.from ? '-' + bk.to : '') + '). Tap to start the tools here.') : 'Start the tools from this match'}"><b>Qual ${r.n}${r.our ? '<em>OUR</em>' : ''}</b><small>${[r.t ? clock(r.t) : '', nx ? 'NEXT' : ''].filter(Boolean).join(' \u00b7 ') || '&nbsp;'}</small></button>${SL.map(cell).join('')}</div>`;
  }
  function blkHTML(first, last) {
    const W = {}, out = []; for (let i = first; i < last; i++) W[i] = warnsFor(QL[i], i);
    SL.forEach((k, ci) => { let i = first; while (i < last) {
      const r = QL[i], id = (S.st[r.n] || {})[k]; if (!id || !S.p[id]) { i++; continue; }
      let j = i; while (j + 1 < last) { const r2 = QL[j + 1]; if ((S.st[r2.n] || {})[k] !== id || r2.done !== r.done) break; j++; }
      const ws = []; for (let x = i; x <= j; x++) W[x].forEach(w => { if (w.t !== 'emp' && w.k.includes(k) && !ws.some(y => y.s === w.s)) ws.push(w); });
      const teams = []; if (!disp.tn) for (let x = i; x <= j; x++) { const t = teamAt(QL[x], k); if (t) teams.push(t); }
      const lab = [disp.pl ? '' : SN[k].replace('Red ', 'R').replace('Blue ', 'B'), teams.join(' \u00b7 ')].filter(Boolean).join(' \u00b7 '), p = S.p[id], n = j - i + 1, qa = r.n, qb = QL[j].n;
      const sel = !!(T.selB && T.selB.pid === id && T.selB.k === k && T.selB.q >= qa && T.selB.q <= qb);
      out.push(`<div class="st-blk ${k[0]} ${ws.length ? 'warn w-' + ws[0].t : ''} ${sel ? 'sel' : ''} ${r.done ? 'played' : ''} ${n > 1 ? 'tall' : ''}" role="button" tabindex="0" aria-pressed="${sel}" data-s="blk" data-drop="blk" data-pid="${id}" data-src="blk" data-q="${qa}" data-k="${k}" data-n="${n}" style="grid-row:${i - first + 1} / span ${n};grid-column:${ci + 2}" ${ws.length ? `title="${bx(ws.map(w => w.s).join('. '))}"` : ''} aria-label="${bx(p.n)}, ${SN[k]}, Qual ${qa}${n > 1 ? ' to ' + qb : ''}">${lab ? `<i>${bx(lab)}</i>` : ''}<b class="${p.n.length > 20 ? 'xl' : p.n.length > 13 ? 'lg' : ''}">${dot(id)}${bx(p.n)}</b>${driveP(id) ? '<em class="st-dt">Drive</em>' : ''}${isRO() ? '' : '<u class="st-rs" title="Drag to extend or shorten"></u>'}</div>`);
      i = j + 1; } });
    return out.join('');
  }
  function coach() {
    const filled = Object.keys(S.st).some(q => Object.keys(S.st[q]).length), r = QL[ctx.ni], a = r ? S.st[r.n] || {} : {}, emp = r ? SL.filter(k => !a[k] || !S.p[a[k]]).length : 0;
    if (T.selB && S.p[T.selB.pid]) return nm(T.selB.pid) + ' selected. Delete clears, drag the bottom edge to resize, drag the block to move it, or tap an empty slot to add them.';
    if (T.brush) return 'Placing ' + nm(T.brush) + ': tap slots to assign. Tap a filled slot to clear it. Done or Esc stops.';
    if (!filled) return 'Drag a name onto the grid, down a column to fill many matches. Or tap a name, then tap slots. Or press Auto-fill.';
    if (r && emp) return 'Qual ' + r.n + ' (next) has ' + emp + ' empty slot' + (emp === 1 ? '' : 's') + '. Drag a name down a column to fill many matches.';
    return 'Drag a name over slots to fill them. Drag a block\u2019s bottom edge to make it longer.';
  }
  function boardHTML() {
    if (!QL.length) return `<div class="st-card" id="stBoard"><h3>No schedule yet</h3><p class="st-help">The qualification schedule has not been posted, so there are no matches to plan. It fills in by itself once the event posts it. Or type how many qualification matches there will be and rows appear now (team numbers fill in later).</p>${isRO() ? '' : `<div class="st-row2"><label>Qualification matches at this event <input type="number" class="st-in st-num" min="0" max="200" data-s="qn" value="${+S.cfg.q || ''}" placeholder="e.g. 60"></label></div>`}</div>`;
    const first = T.played ? 0 : Math.max(0, ctx.ni - 1), last = Math.min(QL.length, Math.max(ctx.ni, first) + T.limit), ro = isRO();
    return `<div class="st-board" id="stBoard">${ro ? '' : `<p class="st-coach" role="status">${bx(coach())}</p>`}<div class="st-hd"><span>Qual</span>${SL.map(k => `<span class="${k[0]}">${SN[k]}</span>`).join('')}</div>
      ${first > 0 ? `<button type="button" class="st-more" data-s="played">Show ${first} played match${first === 1 ? '' : 'es'} above</button>` : ''}
      ${phone() ? QL.slice(first, last).map((r, j) => rowHTML(r, first + j)).join('') : `<div class="st-body">${QL.slice(first, last).map((r, j) => rowHTML(r, first + j, true)).join('')}<div class="st-bl" style="--nr:${last - first}" data-first="${first}" data-cnt="${last - first}">${blkHTML(first, last)}</div></div>`}
      ${last < QL.length ? `<button type="button" class="st-more" data-s="more">Show ${Math.min(30, QL.length - last)} more (${QL.length - last} left)</button>` : ''}</div>`;
  }
  const remOn = () => localStorage.getItem(ROFF) !== '1';
  function scoutHTML() {
    const ro = isRO();
    if (!Object.keys(S.p).length) return `<div class="st-wrap">${noPeopleHTML()}</div>`;
    const filled = Object.keys(S.st).some(q => Object.keys(S.st[q]).length);
    const brush = T.brush && S.p[T.brush] ? `<div class="st-brush" role="status"><span>Placing: <b>${bx(nm(T.brush))}</b> <small>tap slots in the grid</small></span><button type="button" class="st-b pri" data-s="sel" data-pid="${T.brush}">Done</button></div>` : '';
    return `<div class="st-wrap st-scout">${myCard()}${brush}<div class="st-side">${ro ? '' : poolCard()}${listCard('ps', 'Pit scouting', 'People scouting teams in the pits (not in the stands).')}</div>
      <div class="st-main">${tbHTML()}${!ro && QL.length && !filled ? '<div class="st-card st-call"><b>Nothing assigned yet.</b> Drag a name from the list onto the grid, or press <b>Auto-fill</b>.</div>' : ''}${boardHTML()}</div></div>`;
  }

  // People
  function filterOK(id) {
    const p = S.p[id], q = lc(T.q), f = T.flt, pl = placeOf(id);
    if (q && !lc(p.n).includes(q) && !(p.t || []).some(t => lc(t).includes(q))) return false;
    if (T.tag && !(p.t || []).includes(T.tag)) return false;
    if (f === 'free') return pl === 'stands' && !ctx.up[id] && p.s !== 'away';
    if (f === 'away') return p.s === 'away';
    if (f === 'unlinked') return !p.l;
    if (f !== 'all') return pl === f;
    return true;
  }
  function statusOf(id) {
    const p = S.p[id], pl = placeOf(id), u = ctx.up[id] || 0, sc = 'Scouting ' + u + ' match' + (u === 1 ? '' : 'es');
    if (p.s === 'away') return { t:'Away', c:'away' }; if (pl === 'drive') return u ? { t:sc, c:'drive' } : { t:'Drive team', c:'drive' };
    if (pl === 'pit') return { t:'Pit crew', c:'pit' }; if (pl === 'ps') return { t:'Pit scouting', c:'ps' };
    return u ? { t:sc, c:'stands' } : { t:'Not placed', c:'warn' };
  }
  function personRow(id) {
    const p = S.p[id], pl = placeOf(id), ro = isRO(), s = statusOf(id), sg = suggest(id);
    const lk = p.l ? `<button type="button" class="st-b st-lk on" data-s="link" data-pid="${id}" title="Change the linked login">${dot(id)}${bx(memName(p.l))}</button>` : ro ? '<span class="st-help">Not linked</span>' : sg ? `<button type="button" class="st-b st-lk" data-s="dolink" data-pid="${id}" data-l="${bx(sg.name_id)}" title="Same name as a login">Link ${bx(sg.name)}</button>` : `<button type="button" class="st-b st-lk" data-s="link" data-pid="${id}">Link login</button>`;
    return `<div class="st-pr ${s.c === 'warn' ? 'free' : ''} ${p.s === 'away' ? 'away' : ''}" data-pid="${id}"><div class="st-pn">${p.l ? '' : dot(id)}<b>${bx(p.n)}</b>${pl === 'drive' ? '<em class="st-dt">Drive</em>' : ''}</div><span class="st-badge ${s.c}">${bx(s.t)}</span>
      ${ro ? '' : `${lk}<button type="button" class="st-b st-dots" data-s="pop" data-p="pm" data-pid="${id}" aria-label="More for ${bx(p.n)}" aria-haspopup="true" title="Away, tags, message, remove">\u2026</button>`}</div>`;
  }
  function peopleList() {
    mkCtx(); const ids = sorted(Object.keys(S.p).filter(filterOK));
    const un = ids.filter(id => placeOf(id) === 'stands' && !ctx.up[id] && S.p[id].s !== 'away'), rest = ids.filter(id => !un.includes(id));
    return (un.length ? `<h4 class="st-sub">Not placed yet <small>${un.length}</small></h4>${un.map(personRow).join('')}` : '') + (rest.length ? `<h4 class="st-sub">${un.length ? 'Everyone else' : 'People'} <small>${rest.length}</small></h4>${rest.map(personRow).join('')}` : '') + (ids.length ? '' : '<p class="st-empty">Nobody matches.</p>');
  }
  function peopleHTML() {
    const ro = isRO(), d = dd(), have = new Set(Object.keys(S.p).map(id => lc(S.p[id].n)));
    const roster = d ? [...new Set([...d.ROLES.flatMap(([r]) => d.D.roster[r] || []), ...(d.D.pool || [])])].filter(x => x && !have.has(lc(x))) : [];
    const sug = Object.keys(S.p).filter(id => suggest(id));
    const flts = [['all', 'All'], ['free', 'Not placed'], ['drive', 'Drive'], ['pit', 'Pit'], ['ps', 'Pit scouting'], ['stands', 'Scouting'], ['away', 'Away'], ['unlinked', 'Not linked']];
    return `<div class="st-wrap st-ppl">
      ${ro ? '' : `<div class="st-card" id="stAddCard"><h3>Add people</h3>
        <textarea id="stAdd" class="st-in st-ta st-bigta" rows="4" placeholder="Type or paste names, one per line" autocomplete="off" aria-label="Names, one per line"></textarea>
        <div class="st-row2"><button type="button" class="st-b pri st-addbtn" data-s="addnames">Add</button><span class="st-help">Ctrl+Enter also adds.</span>${roster.length ? `<button type="button" class="st-lnk" data-s="import">Add the ${roster.length} name${roster.length === 1 ? '' : 's'} from the Drive roster</button>` : ''}${sug.length && canNet() ? `<button type="button" class="st-lnk" data-s="linkall">Link ${sug.length} to matching logins</button>` : ''}</div></div>`}
      <div class="st-card" id="stPplCard"><div class="st-filters"><input type="search" id="stPQ" class="st-in" placeholder="Search" value="${bx(T.q)}" autocomplete="off" data-lpignore="true">
        <div class="st-fl">${flts.map(([v, n]) => `<button type="button" class="st-b ${T.flt === v ? 'on' : ''}" data-s="flt" data-v="${v}">${n}</button>`).join('')}</div></div>
        <p class="st-help st-leg"><i class="st-dot on"></i> linked, online <i class="st-dot lk"></i> linked, offline. Use the \u2026 menu to mark away, set tags, message or remove. Placement is done in the Drive, Pit and Scouting tabs.</p>
        <div id="stPeople">${peopleList()}</div></div></div>`;
  }

  // draw
  function bodyHTML() {
    if (ui.sec === 'pit') return pitHTML();
    if (ui.sec === 'scout') return scoutHTML();
    if (ui.sec === 'people') return peopleHTML();
    return '';
  }
  window.staffDraw = v => {
    mkCtx(); const keep = v.scrollTop;
    v.innerHTML = barHTML() + bodyHTML(); v.classList.toggle('st-brushing', ui.sec === 'scout' && !!T.brush);
    sig = signature(); fix(v, keep);
  };
  function fix(v, keep) {
    const tb = v.querySelector('.st-tb'); v.style.setProperty('--tbh', (tb ? tb.offsetHeight : 0) + 'px');
    if (keep) v.scrollTop = keep;
  }
  const signature = () => JSON.stringify([ui.sec, ctx.ni, QL.length, QL.filter(r => r.done).length, Math.floor(Date.now() / 60000), onl.size, mem.length, driveNow().join('|'), phone()]);
  function redraw() { if (open() && ui.sec !== 'drive') window.staffDraw(view); else if (open()) window.driveRedraw && window.driveRedraw(); popRefresh(); }
  const busy = () => { const a = document.activeElement; return !!(drag && drag.on) || !!sheet || !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && view.contains(a)); };
  function softDraw() { if (open() && !busy()) redraw(); }
  let lastPh = phone(); addEventListener('resize', () => { if (phone() !== lastPh) { lastPh = phone(); softDraw(); } });
  window.staffTick = force => { if (!open()) return; if (busy()) return; mkCtx(); if (force || signature() !== sig) redraw(); };
  syncOn(KEY, () => { S = norm(J(KEY)); if (open()) { if (busy()) return; redraw(); } }, view);

  // sheets (pickers, link, tags, message): live outside the board so typing is never wiped
  const host = document.createElement('div'); host.id = 'stHost'; document.body.appendChild(host);
  function openSheet(s) { sheet = s; renderSheet(); }
  function closeSheet() { sheet = null; host.innerHTML = ''; }
  function personBtn(id, extra, cls) { return `<button type="button" class="st-chip ${cls || ''}" data-h="pick" data-pid="${id}">${dot(id)}<b>${bx(nm(id))}</b>${extra || ''}</button>`; }
  function sheetList() {
    const q = lc(sheet.q);
    if (sheet.type === 'slot') {
      let ids = sheet.all ? sorted(Object.keys(S.p)) : pool(); ids = ids.filter(id => !q || lc(nm(id)).includes(q));
      const a = S.st[sheet.q0] || {}, here = new Set(SL.map(k => a[k]));
      const rr = QL.find(x => x.n == sheet.q0), ri = rr ? idxOf(rr.n) : -1, bz = {}; ids.forEach(id => { bz[id] = busyFor(id, rr, ri); });
      ids.sort((x, y) => (bz[x] ? 1 : 0) - (bz[y] ? 1 : 0) || (ctx.up[x] || 0) - (ctx.up[y] || 0));
      return ids.map(id => personBtn(id, (bz[id] ? '<small>' + bx(bz[id].text) + '</small>' : here.has(id) ? '<small>in this match</small>' : placeOf(id) === 'drive' ? '<small>drive team \u00b7 free then</small>' : placeOf(id) !== 'stands' ? '<small>' + placeLbl[placeOf(id)] + '</small>' : ctx.up[id] ? '<small>\u00d7' + ctx.up[id] + '</small>' : ''), bz[id] ? 'busy' : '')).join('') || '<p class="st-empty">Nobody matches.</p>';
    }
    if (sheet.type === 'add') {
      const f = sheet.f, ids = sorted(Object.keys(S.p).filter(id => !(id in S.pit) && !(id in S.ps) && !ctx.DS.has(lc(nm(id))) || id in S[f])).filter(id => !q || lc(nm(id)).includes(q));
      return ids.map(id => `<button type="button" class="st-chip ${id in S[f] ? 'sel' : ''}" data-h="toggle" data-pid="${id}">${dot(id)}<b>${bx(nm(id))}</b>${id in S[f] ? '<small>added</small>' : ''}</button>`).join('') || '<p class="st-empty">Nobody free. Add people on the People tab.</p>';
    }
    if (sheet.type === 'link') {
      const taken = {}; Object.keys(S.p).forEach(i => { if (S.p[i].l) taken[S.p[i].l] = nm(i); });
      return mem.filter(m => !q || lc(m.name).includes(q)).map(m => `<button type="button" class="st-chip" data-h="dolink" data-l="${bx(m.name_id)}"><i class="st-dot ${onl.has(m.name_id) ? 'on' : 'lk'}"></i><b>${bx(m.name)}</b>${taken[m.name_id] ? '<small>now ' + bx(taken[m.name_id]) + '</small>' : ''}</button>`).join('') || '<p class="st-empty">' + (mem.length ? 'Nobody matches.' : 'No team logins yet. Teammates appear here after they sign in.') + '</p>';
    }
    return '';
  }
  function recips(ids) { const ps = [...new Set(ids)].map(i => S.p[i]).filter(Boolean), lk = [...new Set(ps.filter(p => p.l).map(p => p.l))]; return { total:ps.length, linked:lk, online:lk.filter(l => onl.has(l)).length }; }
  function msgIds(w) {
    const r = QL.find(x => x.n === T.focus) || QL[ctx.ni]; let ids = [];
    if (w === 'drive') ids = driveNow().flatMap(byName);
    else if (w.startsWith('f:')) ids = Object.keys(S[w.slice(2)]);
    else if (w.startsWith('q:')) { const a = S.st[w.slice(2)] || {}; ids = SL.map(k => a[k]).filter(Boolean); }
    else if (w.startsWith('p:')) ids = [w.slice(2)];
    else if (w === 'now') ids = assignedNow();
    return ids.filter(id => S.p[id]);
  }
  function assignedNow() { const a = S.st[(QL[ctx.ni] || {}).n] || {}; return [...new Set([...driveNow().flatMap(byName), ...Object.keys(S.pit), ...Object.keys(S.ps), ...SL.map(k => a[k]).filter(Boolean)])].filter(id => S.p[id]); }
  function renderSheet() {
    if (!sheet) { host.innerHTML = ''; return; }
    let h = '', title = '', foot = '<button type="button" class="st-b" data-h="close">Done</button>', search = true;
    if (sheet.type === 'slot') { title = 'Who scouts Qual ' + sheet.q0 + ' ' + SN[sheet.k0] + '?'; h = (sheet.warn ? `<div class="st-recip warn st-sw2" role="alert"><span class="st-wt"><b>${bx(sheet.warn.l1)}</b><span>${bx(sheet.warn.l2)}</span></span><span class="st-row2"><button type="button" class="st-b pri" data-h="force">Place anyway</button><button type="button" class="st-b" data-h="unwarn">Choose someone else</button></span></div>` : '') + `<p class="st-help">Dimmed names are drive team members who are busy with a match then.</p><label class="st-chk"><input type="checkbox" id="stAll" ${sheet.all ? 'checked' : ''}> Show everyone, including pit crew and people marked away</label>`; }
    else if (sheet.type === 'auto') { search = false; const pl = planAuto(ui.n); title = 'Auto-fill the next ' + N() + ' matches'; h = `<label class="st-chk">Matches to fill <input type="number" class="st-in st-num" min="1" max="60" id="stAutoN" value="${N()}"></label><p class="st-recip" id="stAutoTxt" role="status">${bx(autoText(pl))}</p>`; foot = `<button type="button" class="st-b" data-h="close">Cancel</button><button type="button" class="st-b pri" id="stAutoGo" data-h="autoGo" ${pl.fills.length ? '' : 'disabled'}>Apply</button>`; }
    else if (sheet.type === 'clearall') { search = false; const cc = clearCounts(); title = 'Clear all scouting assignments?'; h = `<p class="st-help">This clears ${cc.slots} stands slot${cc.slots === 1 ? '' : 's'} across ${cc.rows} match${cc.rows === 1 ? '' : 'es'}${cc.ps ? ' and removes ' + cc.ps + (cc.ps === 1 ? ' person' : ' people') + ' from pit scouting' : ''}. People stay on the list. The pit crew and drive team are not touched. You can undo this.</p>`; foot = '<button type="button" class="st-b" data-h="close" id="stCancel">Cancel</button><button type="button" class="st-b dng2" data-h="doclear">Clear all</button>'; }
    else if (sheet.type === 'add') title = sheet.f === 'pit' ? 'Add to the pit crew' : 'Add to pit scouting';
    else if (sheet.type === 'link') title = 'Link ' + nm(sheet.pid) + ' to a login';
    else if (sheet.type === 'tags') { search = false; const p = S.p[sheet.pid]; title = 'Tags for ' + p.n; const all = [...new Set([...PRESET_TAGS, ...Object.keys(S.p).flatMap(i => S.p[i].t || [])])]; h = `<div class="st-chips">${all.map(t => `<button type="button" class="st-chip ${(p.t || []).includes(t) ? 'sel' : ''}" data-h="tag" data-t="${bx(t)}"><b>${bx(t)}</b></button>`).join('')}</div><div class="st-row2"><input class="st-in" id="stNewTag" maxlength="20" placeholder="New tag" autocomplete="off"><button type="button" class="st-b pri" data-h="newtag">Add tag</button></div>`; }
    else if (sheet.type === 'msg') {
      search = false; const r = recips(sheet.ids), net = canNet(); title = 'Message ' + sheet.title;
      h = `<p class="st-recip ${r.linked.length === r.total ? '' : 'warn'}" id="stRecip">${net ? `<b>${r.linked.length} of ${r.total}</b> will see this${r.linked.length ? ' (' + r.online + ' online now)' : ''}.${r.linked.length < r.total ? ' The rest have no linked login, so tell them in person.' : ''}` : 'Sign in to your team on royaleventmonitor.com to send messages.'}</p>
        <div class="st-chips">${PRESETS.map(t => `<button type="button" class="st-chip" data-h="preset" data-t="${bx(t)}"><b>${bx(t)}</b></button>`).join('')}</div>
        <textarea id="stMsg" class="st-in st-ta" rows="2" maxlength="280" placeholder="Type a message (280 characters max)">${bx(sheet.text || '')}</textarea>
        <div class="st-row2"><button type="button" class="st-b pri" data-h="send" id="stSend" ${net && r.linked.length ? '' : 'disabled'}>Send to ${r.linked.length}</button><span class="st-help" id="stSendNote"></span></div>`;
      foot = '<button type="button" class="st-b" data-h="close">Cancel</button>';
    }
    host.innerHTML = `<div class="st-modal" data-h="bg"><div class="st-sheet" role="dialog" aria-label="${bx(title)}"><h3>${bx(title)}</h3>${search ? `<input type="search" class="st-in" id="stShQ" placeholder="Search" value="${bx(sheet.q || '')}" autocomplete="off" data-lpignore="true">` : ''}${h}${search ? `<div class="st-chips st-shl" id="stShL">${sheetList()}</div>` : ''}<div class="st-foot">${foot}</div></div></div>`;
    if (sheet.type === 'clearall') { const c = host.querySelector('#stCancel'); if (c) c.focus(); return; }
    const f = host.querySelector('#stMsg') || host.querySelector('#stShQ') || host.querySelector('#stNewTag'); if (f && !matchMedia('(max-width:700px)').matches) f.focus();
  }
  host.addEventListener('input', e => {
    if (!sheet) return;
    if (e.target.id === 'stShQ') { sheet.q = e.target.value; host.querySelector('#stShL').innerHTML = sheetList(); }
    else if (e.target.id === 'stMsg') sheet.text = e.target.value;
    else if (e.target.id === 'stAutoN') { ui.n = Math.max(1, Math.min(60, +e.target.value || 1)); saveUI(); const pl = planAuto(ui.n); host.querySelector('#stAutoTxt').textContent = autoText(pl); host.querySelector('#stAutoGo').disabled = !pl.fills.length; host.querySelector('h3').textContent = 'Auto-fill the next ' + N() + ' matches'; }
  });
  host.addEventListener('change', e => { if (e.target.id === 'stAll' && sheet) { sheet.all = e.target.checked; renderSheet(); } });
  host.addEventListener('click', async e => {
    const b = e.target.closest('[data-h]'); if (!b || !sheet) return; const h = b.dataset.h;
    if (h === 'bg') { if (e.target === b) closeSheet(); return; }
    if (h === 'close') { closeSheet(); return; }
    if (h === 'doclear') { const cc = clearCounts(); closeSheet(); T.selB = null; hideRefuse(); act('Cleared ' + cc.slots + ' slot' + (cc.slots === 1 ? '' : 's') + (cc.ps ? ' and ' + cc.ps + ' pit scout' + (cc.ps === 1 ? '' : 's') : '') + '.', () => { S.st = {}; S.ps = {}; }); return; }
    if (h === 'pick' || h === 'force') {
      const { q0, k0 } = sheet, id = h === 'force' ? sheet.warn.pid : b.dataset.pid, rr = QL.find(x => x.n == q0), bz = rr && busyFor(id, rr, idxOf(rr.n));
      if (h === 'pick' && bz) { sheet.warn = { pid:id, l1:bz.l1, l2:bz.l2 }; renderSheet(); return; }
      closeSheet(); hideRefuse(); act('Placed ' + nm(id) + ' in Qual ' + q0 + ' ' + SN[k0] + (bz ? ' (while busy on the drive team)' : ''), () => place(q0, k0, id)); return; }
    if (h === 'unwarn') { sheet.warn = null; renderSheet(); return; }
    if (h === 'autoGo') { closeSheet(); autofill(N()); return; }
    if (h === 'toggle') { const f = sheet.f, id = b.dataset.pid; act(id in S[f] ? 'Removed ' + nm(id) : 'Added ' + nm(id), () => { if (id in S[f]) delete S[f][id]; else S[f][id] = ''; }); renderSheet(); return; }
    if (h === 'dolink') { const id = sheet.pid; closeSheet(); link(id, b.dataset.l); return; }
    if (h === 'tag') { const id = sheet.pid, t = b.dataset.t; act('Changed tags', () => { const a = new Set(S.p[id].t || []); if (a.has(t)) a.delete(t); else a.add(t); if (a.size) S.p[id].t = [...a]; else delete S.p[id].t; }); renderSheet(); return; }
    if (h === 'newtag') { const t = host.querySelector('#stNewTag').value.trim().slice(0, 20), id = sheet.pid; if (!t) return; act('Added tag ' + t, () => { S.p[id].t = [...new Set([...(S.p[id].t || []), t])]; }); renderSheet(); return; }
    if (h === 'preset') { sheet.text = b.dataset.t; host.querySelector('#stMsg').value = sheet.text; host.querySelector('#stMsg').focus(); return; }
    if (h === 'send') {
      const text = (host.querySelector('#stMsg').value || '').trim(), r = recips(sheet.ids), note = host.querySelector('#stSendNote');
      if (!text) { note.textContent = 'Type a message or tap a preset.'; return; }
      b.disabled = true; note.textContent = 'Sending...';
      try { await window.teamCall('/api/msgs', { method:'POST', body:JSON.stringify({ to:r.linked, text }) }); closeSheet(); showUndo('Sent to ' + r.linked.length + ' ' + (r.linked.length === 1 ? 'person' : 'people') + ' (' + r.online + ' online now).'); undoBar.querySelector('button').hidden = true; }
      catch (er) { note.textContent = er.message || 'Could not send.'; b.disabled = false; }
    }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheet) { closeSheet(); e.stopPropagation(); } }, true);

  // message bar: big, two lines, never a tiny toast (busy drive-team person, drag stopped)
  let refBar = null, refRun = null, refT = 0;
  function hideRefuse() { refRun = null; clearTimeout(refT); if (refBar) refBar.hidden = true; }
  function showRefuse(l1, l2, run) {
    if (!refBar) { refBar = document.createElement('div'); refBar.className = 'st-refuse'; refBar.setAttribute('role', 'alert'); document.body.appendChild(refBar);
      refBar.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b) return; const r = refRun; hideRefuse(); if (b.dataset.s === 'force' && r) r(); }); }
    refRun = run || null; refBar.innerHTML = `<div class="st-rt"><b>${bx(l1)}</b>${l2 ? '<span>' + bx(l2) + '</span>' : ''}</div><div class="st-ra">${run ? '<button type="button" data-s="force">Place anyway</button><button type="button" data-s="cancel" class="alt">Cancel</button>' : '<button type="button" data-s="cancel">OK</button>'}</div>`;
    refBar.hidden = false; clearTimeout(refT); refT = setTimeout(hideRefuse, run ? 20000 : 9000);
  }
  // place `id` in a stands slot; a busy drive-team person is refused unless the user taps "Place anyway"
  function putGuard(q, k, id, label, doIt) {
    const r = QL.find(x => x.n == q), bz = r && busyFor(id, r, idxOf(r.n));
    if (bz) { showRefuse(bz.l1, bz.l2, () => act(label + ' (while busy on the drive team)', doIt)); return false; }
    hideRefuse(); return act(label, doIt);
  }

  // popovers: Tools, Options, legend, warnings, Who's where (side drawer), person menu
  const popHost = document.createElement('div'); popHost.id = 'stPop'; document.body.appendChild(popHost);
  function closePop() { pop = null; popHost.innerHTML = ''; }
  function openPop(type, el, extra) {
    if (pop && pop.type === type && (!extra || extra.pid === pop.pid)) { closePop(); return; }
    closeSheet(); hideRefuse(); pop = Object.assign({ type, r:el ? el.getBoundingClientRect() : null }, extra || {}); renderPop();
  }
  function renderPop() {
    if (!pop) { popHost.innerHTML = ''; return; }
    const t = pop.type, map = { opts:optsPop, key:keyPop, warn:warnPop, who:whoPop, pm:pmPop }, h = map[t] ? map[t]() : '';
    if (!h) { closePop(); return; }
    popHost.innerHTML = `<div class="st-pop ${t === 'who' ? 'st-drawer' : ''}" role="dialog" aria-label="${t}">${h}</div>`;
    const el = popHost.firstChild;
    if (t !== 'who' && pop.r && !phone()) { const r = pop.r, left = Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8)), top = Math.max(8, Math.min(r.bottom + 4, innerHeight - 140)); el.style.left = left + 'px'; el.style.top = top + 'px'; el.style.maxHeight = (innerHeight - top - 8) + 'px'; }
  }
  function popRefresh() { if (!pop) return; const a = document.activeElement; if (a && popHost.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) return; renderPop(); }
  document.addEventListener('pointerdown', e => { if (pop && !e.target.closest('#stPop') && !e.target.closest('[data-p]')) closePop(); }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pop) { closePop(); e.stopPropagation(); } }, true);
  popHost.addEventListener('click', e => { const b = e.target.closest('button[data-s]'); if (!b) return; handle(b); if (b.dataset.s !== 'follow') closePop(); });
  popHost.addEventListener('change', e => onChange(e.target));
  popHost.addEventListener('input', e => { const t = e.target; if (t.id === 'stN') { ui.n = Math.max(1, Math.min(60, +t.value || 1)); saveUI(); document.querySelectorAll('.stn').forEach(s => { s.textContent = ui.n; }); } });

  // clicks on the board
  view.addEventListener('click', e => {
    if (justDragged) { e.preventDefault(); e.stopPropagation(); return; }
    if (e.target.closest('.st-hnd')) return;
    const b = e.target.closest('[data-s]'); if (!b || !view.contains(b) || b.tagName === 'INPUT' || b.tagName === 'SELECT') return;
    handle(b);
  });
  function handle(b) {
    const a = b.dataset.s, id = b.dataset.pid, ro = isRO();
    if (a === 'sec') { ui.sec = b.dataset.v; saveUI(); T.scrolled = false; closeSheet(); closePop(); hideRefuse(); if (ui.sec !== 'drive') fetchPres(); window.driveRedraw && window.driveRedraw(); return; }
    if (a === 'undo') return doUndo(); if (a === 'redo') return doRedo();
    if (a === 'jump') { const el = view.querySelector('.st-r.next') || view.querySelector('.st-r'); if (el) el.scrollIntoView({ block:'center', behavior:'smooth' }); return; }
    if (a === 'pop') { openPop(b.dataset.p, b, { pid:id }); return; }
    if (a === 'popx') { closePop(); return; }
    if (ro) return;
    if (a === 'sel') { T.brush = T.brush === id ? null : id; hideRefuse(); redraw(); return; }
    if (a === 'pitadd') { act(id in S.pit ? 'Removed ' + nm(id) + ' from the pit crew' : 'Put ' + nm(id) + ' on the pit crew', () => { if (id in S.pit) delete S.pit[id]; else { delete S.ps[id]; S.pit[id] = ''; } }); return; }
    if (a === 'pf') { T.pf = b.dataset.v; redraw(); return; }
    if (a === 'slot') {
      const q = b.dataset.q, k = b.dataset.k, cur = (S.st[q] || {})[k];
      const wp = T.brush || (T.selB && S.p[T.selB.pid] ? T.selB.pid : null);
      if (wp && wp !== cur) { const bid = wp; putGuard(q, k, bid, 'Placed ' + nm(bid) + ' in Qual ' + q + ' ' + SN[k], () => place(q, k, bid)); }
      else if (cur) act('Cleared Qual ' + q + ' ' + SN[k], () => clearSlot(q, k));
      else openSheet({ type:'slot', q0:q, k0:k, q:'' });
      return;
    }
    if (a === 'blk') { T.selB = b.classList.contains('sel') ? null : { pid:id, k:b.dataset.k, q:+b.dataset.q }; redraw(); return; }
    if (a === 'safeadd') { const i = view.querySelector('#stSafeNew'); if (i && i.value.trim() && window.driveSafety) { window.driveSafety.set(i.value); redraw(); } return; }
    if (a === 'focus') { T.focus = +b.dataset.q; T.fu = true; redraw(); return; }
    if (a === 'gotoq') { const q = +b.dataset.q, i = idxOf(q); if (i >= 0) { T.limit = Math.max(T.limit, i - ctx.ni + 6); T.focus = q; T.fu = true; redraw(); const el = view.querySelector('[data-rq="' + q + '"]'); if (el) el.scrollIntoView({ block:'center' }); } return; }
    if (a === 'more') { T.limit += 30; redraw(); return; }
    if (a === 'played') { T.played = true; redraw(); return; }
    if (a === 'copy1') return copyFocus(1); if (a === 'copyN') return copyFocus(N());
    if (a === 'rotate') return rotate(N()); if (a === 'auto') { openSheet({ type:'auto' }); return; }
    if (a === 'shiftL') return shift(1); if (a === 'shiftE') return shift(-1);
    if (a === 'clrN') return clearRange(N());
    if (a === 'clearall') { if (clearCounts().slots || clearCounts().ps) openSheet({ type:'clearall' }); return; }
    if (a === 'follow') { T.follow = T.follow ? null : { id:T.brush || '', team:'' }; redraw(); return; }
    if (a === 'followGo') { const n = N(), pid = view.querySelector('#stFP').value, tm = view.querySelector('#stFT').value, c = followTeam(pid, tm, T.focus, n); T.follow = { id:pid, team:tm }; showUndo((c ? nm(pid) + ' placed in ' + c + ' match' + (c === 1 ? '' : 'es') + ' with team ' + tm.replace(/^frc/i, '') + '.' : 'Team ' + tm + ' is not in those matches (or ' + nm(pid) + ' is busy then).') + (T.sk ? ' ' + T.sk + ' skipped: busy on the drive team.' : '')); return; }
    if (a === 'add') { openSheet({ type:'add', f:b.dataset.f, q:'' }); return; }
    if (a === 'rm') { const f = b.dataset.f; act('Removed ' + nm(id), () => { delete S[f][id]; }); return; }
    if (a === 'clr') { const f = b.dataset.f; act('Cleared ' + (f === 'pit' ? 'the pit crew' : 'pit scouting'), () => { S[f] = {}; }); return; }
    if (a === 'msg') { const w = b.dataset.w; const ids = msgIds(w); closePop(); openSheet({ type:'msg', ids, title:w === 'now' ? 'everyone assigned now' : w === 'drive' ? 'the drive team' : w.startsWith('p:') ? nm(w.slice(2)) : w.startsWith('q:') ? 'Qual ' + w.slice(2) + ' scouts' : w === 'f:pit' ? 'the pit crew' : 'pit scouting', text:'' }); return; }
    if (a === 'iam') { try { localStorage.setItem(MEK, id === 'reset' ? '' : id); } catch {} redraw(); return; }
    if (a === 'addnames') { const t = view.querySelector('#stAdd'), n = addNames(t.value, (view.querySelector('#stAddTag') || {}).value); if (n || !t.value.trim()) { const el = view.querySelector('#stAdd'); if (el) { el.value = ''; el.focus(); } } return; }
    if (a === 'import') { const d = dd(), have = new Set(Object.keys(S.p).map(i => lc(S.p[i].n))); const l = [...new Set([...d.ROLES.flatMap(([r]) => d.D.roster[r] || []), ...(d.D.pool || [])])].filter(x => x && !have.has(lc(x))); addNames(l.join('\n'), ''); return; }
    if (a === 'linkall') { act('Linked people to logins', () => { Object.keys(S.p).forEach(i => { const m = suggest(i); if (m) S.p[i].l = m.name_id; }); }); return; }
    if (a === 'flt') { T.flt = b.dataset.v; T.tag = ''; redraw(); return; }
    if (a === 'tags') { openSheet({ type:'tags', pid:id }); return; }
    if (a === 'away') { act('Marked ' + nm(id) + (S.p[id].s === 'away' ? ' here' : ' away'), () => { if (S.p[id].s === 'away') delete S.p[id].s; else S.p[id].s = 'away'; }); return; }
    if (a === 'link') { fetchPres(true); openSheet({ type:'link', pid:id, q:'' }); return; }
    if (a === 'dolink') return link(id, b.dataset.l);
    if (a === 'unlink') return link(id, '');
    if (a === 'del') { act('Removed ' + nm(id), () => removePerson(id)); return; }
  }
  function onChange(t) {
    if (t.id === 'stRem') { try { localStorage.setItem(ROFF, t.checked ? '' : '1'); } catch {} return; }
    const a = t.dataset.s; if (!a) return;
    if (a === 'disp') { disp[t.dataset.f] = t.checked ? 1 : 0; try { localStorage.setItem(DISK, JSON.stringify(disp)); } catch {} redraw(); return; }
    if (isRO()) return;
    if (a === 'name') { const v = t.value.replace(/\s+/g, ' ').trim().slice(0, 40), id = t.dataset.pid; if (!v) { t.value = nm(id); return; } act('Renamed ' + nm(id), () => { S.p[id].n = v; }); }
    else if (a === 'role') { const f = t.dataset.f, id = t.dataset.pid; act('Changed role', () => { S[f][id] = t.value.trim().slice(0, 24); }); }
    else if (a === 'safe') { if (window.driveSafety) window.driveSafety.set(t.value); redraw(); }
    else if (a === 'cfg') { const f = t.dataset.f, mx = f === 'bf' || f === 'af' ? 180 : 20; act(f === 'bf' || f === 'af' ? 'Changed the drive team buffer' : 'Changed the rotation setting', () => { S.cfg[f] = Math.max(f === 'on' ? 1 : 0, Math.min(mx, +t.value || 0)); }); }
    else if (a === 'qn') { act('Set the number of quals', () => { S.cfg.q = Math.max(0, Math.min(200, +t.value || 0)); }); }
  }
  view.addEventListener('change', e => onChange(e.target));
  view.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'stN') { ui.n = Math.max(1, Math.min(60, +t.value || 1)); saveUI(); document.querySelectorAll('.stn').forEach(x => { x.textContent = ui.n; }); }
    else if (t.id === 'stPoolQ') { T.pq = t.value; const el = view.querySelector('#stPool'); if (el) el.innerHTML = poolHTML(ui.sec === 'pit'); }
    else if (t.id === 'stPQ') { T.q = t.value; const el = view.querySelector('#stPeople'); if (el) el.innerHTML = peopleList(); }
  });
  view.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && (e.target.classList.contains('st-chip') || e.target.classList.contains('st-blk')) && e.target.dataset.s) { e.preventDefault(); e.target.click(); return; }
    if (e.target.id === 'stSafeNew' && e.key === 'Enter') { e.preventDefault(); view.querySelector('[data-s="safeadd"]').click(); }
    else if (e.target.id === 'stAdd' && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); view.querySelector('[data-s="addnames"]').click(); }
    else if (e.key === 'Enter' && e.target.matches('input.st-in')) e.target.blur();
  });
  document.addEventListener('keydown', e => {
    if (!open() || isRO()) return; const a = document.activeElement;
    if (e.key === 'Escape' && !sheet && (T.brush || refRun || T.selB)) { T.brush = null; T.selB = null; hideRefuse(); redraw(); return; }
    if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && T.selB && ui.sec === 'scout' && !sheet) { const el = view.querySelector('.st-blk.sel'); e.preventDefault(); if (!el) { T.selB = null; return; } const k = el.dataset.k, i = idxOf(+el.dataset.q), rows = QL.slice(i, i + (+el.dataset.n)), who = nm(el.dataset.pid); T.selB = null; act('Cleared ' + who + ' from ' + rows.length + ' match' + (rows.length === 1 ? '' : 'es'), () => rows.forEach(r => clearSlot(r.n, k))); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
  });

  // drag-paint (pointer events + pointer capture)
  // Drag a name (list chip, or the grip of a filled slot) over slots: every slot passed over gets that person. One undo step on release.
  // Touch: only the grip (touch-action:none) drags; chips need a 0.3 s press; everything else uses tap / brush mode.
  let ghost = null, raf = 0;
  const clean = d => { if (d) clearTimeout(d.timer); if (ghost) ghost.remove(); ghost = null; cancelAnimationFrame(raf); raf = 0; view.querySelectorAll('.st-pv,.st-pvx,.st-over,.moving').forEach(x => x.classList.remove('st-pv', 'st-pvx', 'st-over', 'moving')); document.body.classList.remove('st-dragging'); };
  const cellEl = c => view.querySelector(`[data-drop="slot"][data-q="${c.q}"][data-k="${c.k}"]`);
  const same2 = (a, b) => !!(a && b && a.q === b.q && a.k === b.k);
  function paintGhost() { if (!ghost || !drag) return; const d = drag, n = d.b ? (d.mode === 'rs' ? d.b.end - d.b.i0 + 1 : 0) : d.path.length + (d.move ? 1 : 0); ghost.classList.toggle('stop', !!d.stop); ghost.textContent = nm(d.pid) + (d.stop ? ' \u2022 stopped: ' + d.stop.l1 : n ? ' \u2022 ' + n + (d.b ? ' match' + (n === 1 ? '' : 'es') : ' slot' + (n === 1 ? '' : 's')) : ''); }
  // continuous blocks: resize by the bottom edge, move by the body (geometry of the overlay grid)
  const geo = () => { const bl = view.querySelector('.st-bl'); if (!bl) return null; const row = view.querySelector('.st-body .st-r'); return { top:bl.getBoundingClientRect().top, rh:row ? row.getBoundingClientRect().height : 64, first:+bl.dataset.first, cnt:+bl.dataset.cnt, hs:[...view.querySelectorAll('.st-hd span')].slice(1).map(x => x.getBoundingClientRect()) }; };
  const rowAt = (g, y) => g.first + Math.max(0, Math.min(g.cnt - 1, Math.floor((y - g.top) / (g.rh + 3))));
  const colAt = (g, x) => { let b = 0, bd = 1e9; g.hs.forEach((r, i) => { const dd2 = x < r.left ? r.left - x : x > r.right ? x - r.right : 0; if (dd2 < bd) { bd = dd2; b = i; } }); return b; };
  function okCell(pid, q, k, own) {
    const r = QL.find(x => x.n === q); if (!r) return { l1:'That match is not on the board.', l2:'' };
    const row = S.st[q] || {}, cur = row[k];
    if (cur && cur !== pid && S.p[cur]) return { l1:nm(cur) + ' is already in Qual ' + q + ' ' + SN[k], l2:'Clear or move that block first.' };
    const o = SL.find(x => x !== k && row[x] === pid && !own.has(q + '|' + x)); if (o) return { l1:nm(pid) + ' is already in Qual ' + q + ' (' + SN[o] + ')', l2:'One person can only scout one robot per match.' };
    const bz = busyFor(pid, r, idxOf(q)); if (bz) return { l1:bz.l1, l2:bz.l2, busy:true };
    return null;
  }
  function updateBlk(d, x, y) {
    const g = geo(), b = d.b; if (!g || !b) return;
    if (d.mode === 'rs') {
      const t = Math.max(b.i0, Math.min(g.first + g.cnt - 1, rowAt(g, y))); let end = b.i1; d.stop = null;
      if (t > b.i1) { for (let i = b.i1 + 1; i <= t; i++) { const bk = okCell(d.pid, QL[i].n, b.k, b.own); if (bk) { d.stop = Object.assign({ c:{ q:QL[i].n, k:b.k } }, bk); break; } end = i; } } else end = t;
      b.end = end; b.el.style.gridRow = (b.i0 - g.first + 1) + ' / span ' + (end - b.i0 + 1);
    } else {
      const n = b.i1 - b.i0 + 1, ts = Math.max(g.first, Math.min(g.first + g.cnt - n, rowAt(g, y) - b.off)), tc = colAt(g, x); let bad = null;
      for (let i = ts; i < ts + n && !bad; i++) { bad = okCell(d.pid, QL[i].n, SL[tc], b.own); if (bad) bad.c = { q:QL[i].n, k:SL[tc] }; }
      if (bad) d.stop = bad; else { d.stop = null; b.ts = ts; b.tc = tc; }
      b.el.style.gridRow = (b.ts - g.first + 1) + ' / span ' + n; b.el.style.gridColumn = String(b.tc + 2); b.el.classList.toggle('r', SL[b.tc][0] === 'r'); b.el.classList.toggle('b', SL[b.tc][0] === 'b');
    }
    paintGhost();
  }
  const updAny = (d, x, y) => d.mode ? updateBlk(d, x, y) : updatePaint(d, x, y);
  function startDrag() {
    drag.on = true; drag.path = []; drag.stop = null; drag.move = null; drag.over = null; drag.last = drag.src === 'slot' ? { q:drag.q, k:drag.k } : null;
    ghost = document.createElement('div'); ghost.className = 'st-ghost'; ghost.style.transform = `translate(${drag.px + 12}px,${drag.py + 12}px)`; document.body.appendChild(ghost); document.body.classList.add('st-dragging');
    if (drag.mode) { const el = drag.el, q = +el.dataset.q, n = +el.dataset.n, k = el.dataset.k, i0 = idxOf(q), own = new Set(), g = geo(); for (let x = 0; x < n; x++) own.add(QL[i0 + x].n + '|' + k);
      drag.b = { el, k, i0, i1:i0 + n - 1, end:i0 + n - 1, own, ts:i0, tc:SL.indexOf(k), off:g ? Math.max(0, Math.min(n - 1, rowAt(g, drag.sy) - i0)) : 0 }; el.classList.add('moving'); }
    try { drag.el.setPointerCapture(drag.id); } catch {}
    paintGhost(); loop();
  }
  // cells between the last cell and c along a column (same slot, other matches) or along a row; otherwise just c
  function between(last, c) {
    if (!last) return [c]; if (same2(last, c)) return [];
    const a = idxOf(last.q), b = idxOf(c.q);
    if (last.k === c.k && a >= 0 && b >= 0) { const s = b > a ? 1 : -1, o = []; for (let i = a + s; i !== b + s; i += s) o.push({ q:QL[i].n, k:c.k }); return o; }
    if (last.q === c.q) { const a2 = SL.indexOf(last.k), b2 = SL.indexOf(c.k), s = b2 > a2 ? 1 : -1, o = []; for (let i = a2 + s; i !== b2 + s; i += s) o.push({ q:c.q, k:SL[i] }); return o; }
    return [c];
  }
  // why this slot cannot take the dragged person (null = fine)
  function cellBlock(d, c) {
    const r = QL.find(x => x.n === c.q); if (!r) return { l1:'That match is not on the board.', l2:'' };
    const row = S.st[c.q] || {}, painted = d.path.filter(p => p.q === c.q).map(p => p.k), o = SL.find(x => x !== c.k && (row[x] === d.pid || painted.includes(x)));
    if (o) return { l1:nm(d.pid) + ' is already in Qual ' + c.q + ' (' + SN[o] + ')', l2:'One person can only scout one robot per match.' };
    const bz = busyFor(d.pid, r, idxOf(c.q)); if (bz) return { l1:bz.l1, l2:bz.l2, busy:true };
    return null;
  }
  function paintPreview(d) {
    view.querySelectorAll('.st-pv,.st-pvx').forEach(x => x.classList.remove('st-pv', 'st-pvx'));
    d.path.forEach(c => { const e = cellEl(c); if (e) e.classList.add('st-pv'); });
    if (d.move) { const e = cellEl(d.move); if (e) e.classList.add('st-pv'); }
    if (d.stop) { const e = cellEl(d.stop.c); if (e) e.classList.add('st-pvx'); }
    paintGhost();
  }
  function setOver(d, el) { if (d.over === el) return; if (d.over) d.over.classList.remove('st-over'); d.over = el; if (el) el.classList.add('st-over'); }
  function updatePaint(d, x, y) {
    const t = document.elementFromPoint(x, y), el = t && t.closest ? t.closest('[data-drop]') : null;
    if (!el || el.dataset.drop !== 'slot') { setOver(d, el); return; }
    setOver(d, null);
    for (const s of between(d.last, { q:+el.dataset.q, k:el.dataset.k })) {
      const bi = d.path.findIndex(p => same2(p, s)); d.last = s;
      if (bi >= 0) { d.path.length = bi + 1; d.stop = null; continue; }   // went back over painted cells: shorten
      if (d.move && s.q === d.q && s.k === d.k) d.move = null;
      if (d.stop || d.move) continue;
      if (d.src === 'slot' && !d.path.length && s.q === d.q && s.k !== d.k) { d.move = s; continue; }   // along the same match = move
      if ((S.st[s.q] || {})[s.k] === d.pid) continue;
      const bk = cellBlock(d, s); if (bk) { d.stop = Object.assign({ c:s }, bk); continue; }
      d.path.push(s);
    }
    paintPreview(d);
  }
  function loop() {
    raf = requestAnimationFrame(() => {
      if (!drag || !drag.on) return;
      const r = view.getBoundingClientRect(), bd = view.querySelector('#stBoard'), br = bd && bd.getBoundingClientRect(), top = r.top + (parseFloat(getComputedStyle(view).paddingTop) || 0) + 90, bot = r.bottom - 70; let dy = 0;
      if (br && drag.px >= br.left && drag.px <= br.right) { if (drag.py < top) dy = -Math.ceil((top - drag.py) / 5); else if (drag.py > bot) dy = Math.ceil((drag.py - bot) / 5); }
      dy = Math.max(-30, Math.min(30, dy));
      if (dy) { view.scrollTop += dy; updAny(drag, drag.px, drag.py); }
      loop();
    });
  }
  function showStop(d) { const s = d.stop; showRefuse(s.l1, s.l2, s.busy ? () => act('Placed ' + nm(d.pid) + ' in Qual ' + s.c.q + ' ' + SN[s.c.k] + ' (while busy on the drive team)', () => place(s.c.q, s.c.k, d.pid)) : null); }
  view.addEventListener('pointerdown', e => {
    if (isRO() || (e.button != null && e.button > 0) || e.target.closest('input,textarea,select')) return;
    const el = e.target.closest('[data-pid][data-src]'); if (!el || !S.p[el.dataset.pid]) return;
    const grip = !!e.target.closest('.st-hnd,.st-rs'), touch = e.pointerType === 'touch';
    if (touch && el.dataset.src === 'slot' && !grip) return;
    drag = { mode:e.target.closest('.st-rs') ? 'rs' : el.dataset.src === 'blk' ? 'mv' : '', pid:el.dataset.pid, src:el.dataset.src, q:+el.dataset.q || 0, k:el.dataset.k, sx:e.clientX, sy:e.clientY, px:e.clientX, py:e.clientY, id:e.pointerId, el, on:false, touch, grip, timer:0 };
    if (touch && !grip) drag.timer = setTimeout(() => { if (drag && !drag.on) { startDrag(); if (navigator.vibrate) try { navigator.vibrate(15); } catch {} } }, 320);
  });
  document.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.px = e.clientX; drag.py = e.clientY;
    if (!drag.on) { if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < (drag.touch && !drag.grip ? 10 : 5)) return; if (drag.touch && !drag.grip) { clean(drag); drag = null; return; } startDrag(); }
    if (ghost) ghost.style.transform = `translate(${e.clientX + 12}px,${e.clientY + 12}px)`;
    updAny(drag, e.clientX, e.clientY);
  });
  document.addEventListener('touchmove', e => { if (drag && drag.on && e.cancelable) e.preventDefault(); }, { passive:false });
  const finish = (e, ok) => {
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null;
    if (!d.on) { clean(d); return; }
    if (ok) updAny(d, e.clientX, e.clientY);
    if (d.mode) {
      const b = d.b; clean(d); justDragged = true; setTimeout(() => { justDragged = false; }, 60);
      if (ok && b) {
        if (d.mode === 'rs') {
          if (b.end > b.i1) act('Extended ' + nm(d.pid) + ' to Qual ' + QL[b.end].n, () => { for (let i = b.i1 + 1; i <= b.end; i++) place(QL[i].n, b.k, d.pid); });
          else if (b.end < b.i1) act('Shortened ' + nm(d.pid) + ' to end at Qual ' + QL[b.end].n, () => { for (let i = b.end + 1; i <= b.i1; i++) clearSlot(QL[i].n, b.k); });
          if (d.stop) showStop(d);
        } else {
          const n = b.i1 - b.i0 + 1, nk = SL[b.tc];
          if (b.ts !== b.i0 || nk !== b.k) { act('Moved ' + nm(d.pid) + ' to Qual ' + QL[b.ts].n + ' ' + SN[nk], () => { for (let x = 0; x < n; x++) clearSlot(QL[b.i0 + x].n, b.k); for (let x = 0; x < n; x++) place(QL[b.ts + x].n, nk, d.pid); }); T.selB = { pid:d.pid, k:nk, q:QL[b.ts].n }; }
          if (d.stop) showRefuse(d.stop.l1, d.stop.l2);
        }
      }
      redraw(); return;
    }
    const card = d.over && d.over.dataset.drop; clean(d); justDragged = true; setTimeout(() => { justDragged = false; }, 60);
    if (!ok) return;
    if (d.move) { const { q, k } = d.move, cur = (S.st[q] || {})[k]; putGuard(q, k, d.pid, 'Moved ' + nm(d.pid) + ' to Qual ' + q + ' ' + SN[k], () => { if (cur) place(d.q, d.k, cur); else clearSlot(d.q, d.k); place(q, k, d.pid); }); return; }
    if (d.path.length) {
      const c = d.path, qs = c.map(x => x.q), lo = Math.min(...qs), hi = Math.max(...qs); hideRefuse();
      act('Placed ' + nm(d.pid) + ' in ' + (c.length === 1 ? 'Qual ' + c[0].q + ' ' + SN[c[0].k] : c.length + ' slots (Qual ' + lo + (hi !== lo ? '-' + hi : '') + ')'), () => c.forEach(x => place(x.q, x.k, d.pid)));
      if (d.stop) showStop(d); return;
    }
    if (d.stop) { showStop(d); return; }
    if (card === 'pit' || card === 'ps') act('Put ' + nm(d.pid) + ' on ' + (card === 'pit' ? 'the pit crew' : 'pit scouting'), () => { if (d.src === 'slot') clearSlot(d.q, d.k); if (d.src === 'pit' || d.src === 'ps') delete S[d.src][d.pid]; if (!(d.pid in S[card])) S[card][d.pid] = ''; });
    else if (card === 'pool') act('Moved ' + nm(d.pid) + ' to the stands pool', () => { if (d.src === 'slot') clearSlot(d.q, d.k); else if (d.src === 'pit' || d.src === 'ps') delete S[d.src][d.pid]; });
  };
  document.addEventListener('pointerup', e => finish(e, true));
  document.addEventListener('pointercancel', e => finish(e, false));
  view.addEventListener('dragstart', e => e.preventDefault());

  // gentle reminders for linked scouts (this device only, once per assignment)
  function remind() {
    const m = me(); if (!m || m.fam || !remOn() || !open0()) return;
    const id = myId(); if (!id) return; mkCtx();
    const done0 = J(REMK) || {}, nowT = Date.now(); let ch = false;
    Object.keys(done0).forEach(k => { if (nowT - done0[k] > 864e5) { delete done0[k]; ch = true; } });
    for (let i = ctx.ni; i < QL.length && i <= ctx.ni + 2; i++) {
      const r = QL[i], a = S.st[r.n] || {}, k = SL.find(x => a[x] === id); if (!k) continue; const key = r.n + k + id;
      if (done0[key]) continue; done0[key] = nowT; ch = true;
      const mins = r.t ? Math.round((r.t - nowT / 1000) / 60) : null, tm = teamAt(r, k);
      try { showToast("You're scouting " + SN[k] + (tm ? ' (team ' + tm + ')' : '') + ' in Qual ' + r.n + (mins != null && mins > 0 ? ', about ' + mins + ' min' : '') + '.', true); } catch {}
      break;
    }
    if (ch) { try { localStorage.setItem(REMK, JSON.stringify(done0)); } catch {} }
  }
  const open0 = () => !document.hidden;
  setInterval(() => { try { remind(); } catch {} }, 15000);
  setInterval(() => { if (open() && ui.sec !== 'drive' && !document.hidden) fetchPres(); }, 20000);
  window.staffRemind = remind;
  window.staffOpened = () => { fetchPres(true); T.scrolled = false; };
})();
