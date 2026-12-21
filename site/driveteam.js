// ===== Drive team: usual lineup, per-match changes, and who is on safety =====
(() => {
  const KEY = 'frcTracker.drive.v1', view = $('driveView');
  const ROLES = [['driver', 'Driver'], ['operator', 'Operator'], ['coach', 'Coach'], ['human', 'Human player'], ['tech', 'Technician'], ['media', 'Media']];
  let D = { roster:{}, def:{}, ov:{}, pool:[], safe:'' };
  try { const j = JSON.parse(localStorage.getItem(KEY)); if (j && typeof j === 'object') D = { ...D, ...j }; } catch {}
  if (D.people) { ROLES.forEach(([r]) => { D.roster[r] = Array.from(new Set([...(D.roster[r] || []), ...D.people])); }); delete D.people; }
  ROLES.forEach(([r]) => { D.roster[r] = D.roster[r] || []; });
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch {} };
  syncOn(KEY, () => { const j = JSON.parse(localStorage.getItem(KEY)); if (!j || typeof j !== 'object') return; D = { roster:{}, def:{}, ov:{}, pool:[], safe:'', ...j }; ROLES.forEach(([r]) => { D.roster[r] = D.roster[r] || []; }); paint(); if (open) { if (window.staffSec && window.staffSec() !== 'drive') window.staffTick?.(1); else draw(); } }, view);
  const bx = t => String(t).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  let key = null, open = false, pick = null, edit = false;   // pick = { m:'all'|matchKey, r:role } while the name picker is open
  const mine = () => { try { return sortMatches(lastMatches).filter(m => sideOf(m, curTeam())); } catch { return []; } };
  const isOv = (k, r) => !!(D.ov[k] && D.ov[k][r] !== undefined && D.ov[k][r] !== (D.def[r] || ''));
  const who = (r, k) => (k && D.ov[k] && D.ov[k][r] !== undefined ? D.ov[k][r] : D.def[r]) || '';

  function paint() {   // the Next Match card and the safety strip
    $('ourDrive').innerHTML = key ? ROLES.map(([r, n]) => who(r, key) ? `<i>${n}</i><b>${bx(who(r, key))}</b>` : '').join('') : '';
    const pl = key && D.plan && D.plan[key] ? String(D.plan[key]).trim() : ''; $('ourPlan').innerHTML = pl ? '<b>Plan</b> ' + bx(pl) : '';
    const st = $('safety'); st.hidden = !D.safe;
    $('safetyTxt').innerHTML = D.safe ? '<small>Safety</small><b>' + bx(D.safe) + '</b>' : '';
    st.style.setProperty('--sl', Math.max(.55, Math.min(1, 13 / Math.max(1, D.safe.length))).toFixed(2));
  }
  window.driveSync = k => { key = k; paint(); if (open && document.activeElement?.id !== 'dvPlan') { if (window.staffSec && window.staffSec() !== 'drive') window.staffTick?.(); else draw(); } };
  window.driveRedraw = () => { if (open) draw(); };
  window.driveSafety = { get: () => ({ safe:D.safe || '', pool:D.pool.slice() }), set: n => { n = String(n || '').trim(); if (n && !D.pool.includes(n)) D.pool.push(n); D.safe = n; save(); paint(); }, del: n => { D.pool = D.pool.filter(x => x !== n); if (D.safe === n) D.safe = ''; save(); paint(); } };
  window.driveData = () => ({ D, who, key: () => key, ROLES });   // read-only use by the staffing board
  view.addEventListener('input', e => { if (e.target.id !== 'dvPlan' || !key) return; D.plan = D.plan || {}; D.plan[key] = e.target.value; const keep = new Set(mine().filter(m => !done(m)).map(m => m.key)); Object.keys(D.plan).forEach(k => { if (!keep.has(k) && k !== key) delete D.plan[k]; }); save(); paint(); });

  const cell = (m, r) => {
    const name = m === 'all' ? (D.def[r] || '') : who(r, m), chg = m !== 'all' && isOv(m, r);
    return `<button type="button" class="dv-c ${m === 'all' ? 'usual' : ''} ${chg ? 'chg' : ''} ${name ? '' : 'empty'}" data-a="cell" data-m="${m}" data-r="${r}"><i class="dv-rl">${bx((ROLES.find(x => x[0] === r) || [0, ''])[1])}</i>${name ? bx(name) : (m === 'all' ? 'Tap to set' : '\u2014')}</button>`;
  };
  function draw() {
    if (window.staffSec && window.staffSec() !== 'drive') { window.staffDraw(view); return; }   // Pit / Scouting / People sections live in staffing.js
    const ms = mine(), played = m => m.alliances.red.score >= 0 && m.alliances.blue.score >= 0;
    const rows = ms.map(m => `<div class="dv-m ${m.key === key ? 'dv-row-next' : ''} ${played(m) ? 'dv-played' : ''}" style="${played(m) ? 'opacity:.45' : ''}" ${m.key === key ? 'id="dvNext"' : ''}><span>${bx(label(m))}${m.key === key ? '<span class="tag">NEXT</span>' : ''}</span><small>${bx(clock(when(m)))}</small></div>`
      + ROLES.map(([r]) => played(m) ? `<div class="dv-pc" style="opacity:.45">${cell(m.key, r)}</div>` : cell(m.key, r)).join('')).join('');
    view.innerHTML = (window.staffBar ? window.staffBar('drive') : '') + `<div class="dv-wrap">
      <div class="dv-card"><h2>Drive team</h2>
        <p class="dv-help">Set the <b>usual lineup</b> once. Then only touch a match if someone different is going out for it. Tap any box to pick a name.</p>
        <div class="dv-grid">
          <div class="dv-h"></div>${ROLES.map(([, n]) => `<div class="dv-h">${n}</div>`).join('')}
          <div class="dv-m"><span>Usual lineup</span><small>every match</small></div>${ROLES.map(([r]) => cell('all', r)).join('')}
          <div class="dv-div"></div>
          ${rows || '<div class="dv-help" style="grid-column:1/-1">Your matches show up here once the schedule is loaded.</div>'}
        </div>
        <div class="dv-legend">Plain boxes follow the usual lineup. <i style="background:var(--accent)"></i> A colored box means that match is different from usual.</div></div>
      <div class="dv-side"><div class="dv-card"><h2>${key ? 'Plan for ' + bx(label(mine().find(x => x.key === key) || { comp_level:'qm', match_number:'' })) : 'Match plan'}</h2>
        ${key ? `<p class="dv-help">Strategy for our next match. It shows under the next match on the Match Tracker.</p><textarea id="dvPlan" class="dv-plan" placeholder="e.g. Defend 3476 after auto, climb at 20 s">${bx((D.plan || {})[key] || '')}</textarea>` : '<p class="dv-help">Shows up once your next match is known.</p>'}</div></div></div>`
      + (pick ? modal() : '');
  }
  function modal() {
    const { m, r } = pick, rn = ROLES.find(x => x[0] === r)[1], all = m === 'all';
    const cur = all ? (D.def[r] || '') : who(r, m), ml = (mine().find(x => x.key === m) || {});
    const usual = !all ? `<button type="button" class="${!isOv(m, r) ? 'on' : ''}" data-a="usual">${D.def[r] ? 'Usual: ' + bx(D.def[r]) : 'Usual (nobody)'}</button>` : '';
    const names = D.roster[r].filter(n => all || n !== D.def[r] || isOv(m, r) || true).map(n =>
      `<div class="nm"><button type="button" class="${n === cur && (all || isOv(m, r)) ? 'on' : ''}" data-a="name" data-n="${bx(n)}">${bx(n)}</button>${edit === 'names' ? `<button type="button" class="x" data-a="delp" data-n="${bx(n)}" title="Remove from list">&times;</button>` : ''}</div>`).join('');
    return `<div class="dv-modal" data-a="close"><div class="dv-pick">
      <h3>${rn}${all ? ' \u2014 usual' : ' for ' + bx(ml.key ? label(ml) : '')}</h3>
      <p class="sub2">${all ? 'Used for every match unless you change one.' : 'Only changes this match.'}</p>
      ${usual}${names}
      <button type="button" class="add" data-a="new">+ New ${rn.toLowerCase()}</button>
      ${all || isOv(m, r) || !D.def[r] ? `<button type="button" class="add" data-a="none">Nobody</button>` : '<button type="button" class="add" data-a="none">Nobody for this match</button>'}
      <div class="foot"><button type="button" data-a="editnames">${edit === 'names' ? 'Done removing' : 'Remove names\u2026'}</button><button type="button" data-a="close">Cancel</button></div></div></div>`;
  }
  const put = (m, r, v) => {
    if (m === 'all') D.def[r] = v;
    else { const o = D.ov[m] = D.ov[m] || {}; if (v === (D.def[r] || '')) delete o[r]; else o[r] = v; if (!Object.keys(o).length) delete D.ov[m]; }
  };
  view.addEventListener('click', e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a, n = b.dataset.n;
    if (b.classList.contains('dv-modal') && e.target !== b) return;
    const pm = pick && pick.m, pr = pick && pick.r;
    if (a === 'cell') { pick = { m:b.dataset.m, r:b.dataset.r }; edit = false; }
    else if (a === 'close') { pick = null; edit = false; }
    else if (a === 'name') { put(pm, pr, n); pick = null; edit = false; }
    else if (a === 'usual') { if (D.ov[pm]) { delete D.ov[pm][pr]; if (!Object.keys(D.ov[pm]).length) delete D.ov[pm]; } pick = null; edit = false; }
    else if (a === 'none') { put(pm, pr, ''); pick = null; edit = false; }
    else if (a === 'new') { const v = (prompt('Name?') || '').trim(); if (!v) return; if (!D.roster[pr].includes(v)) D.roster[pr].push(v); put(pm, pr, v); pick = null; edit = false; }
    else if (a === 'editnames') edit = edit === 'names' ? false : 'names';
    else if (a === 'delp') { D.roster[pr] = D.roster[pr].filter(x => x !== n); if (D.def[pr] === n) delete D.def[pr]; for (const k in D.ov) { if (D.ov[k][pr] === n) delete D.ov[k][pr]; if (!Object.keys(D.ov[k]).length) delete D.ov[k]; } }
    else if (a === 'safe') D.safe = D.safe === n ? '' : n;
    else if (a === 'newsafe') { const v = (prompt('Safety person name?') || '').trim(); if (!v) return; if (!D.pool.includes(v)) D.pool.push(v); D.safe = v; }
    else if (a === 'nosafe') D.safe = '';
    else if (a === 'editsafe') edit = edit === 'safe' ? false : 'safe';
    else if (a === 'delsafe') { D.pool = D.pool.filter(x => x !== n); if (D.safe === n) D.safe = ''; }
    else return;
    save(); paint(); draw();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && open && pick) { pick = null; edit = false; draw(); } });
  window.driveIsOpen = () => open;
  window.driveSet = v => { open = !!v; view.hidden = !open; syncViewTabs(); if (open) { window.staffOpened?.(); pick = null; edit = false; draw(); const nx = $('dvNext'); if (nx && (!window.staffSec || window.staffSec() === 'drive')) nx.scrollIntoView({ block:'center' }); } };
  paint();
})();
