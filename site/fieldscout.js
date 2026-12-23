// FieldScout publishes event summaries, not individual scouting entries.
// Keep only this screen's current event in memory. Never put keys in shared settings.
(() => {
  const eventCode = () => (cfg.event || '').trim().toLowerCase();
  const valid = ev => /^[a-z0-9_-]{1,48}$/.test(ev);
  const session = () => window.__remSandbox || cfg.demo || window.fanRole?.() === 'family'
    ? '' : window.teamSid?.() || '';
  function context() {
    const sid = session(), event = eventCode();
    return sid && valid(event) ? sid + ':' + event : '';
  }
  const path = ev => '/api/fieldscout?event=' + encodeURIComponent(ev);
  let current = '', data = null, problem = '', checked = 0, request = 0;
  const rows = new Map();
  const active = () => current && current === context();
  const summary = n => data && active() ? rows.get(String(n)) : undefined;
  const stamp = snapshot => new Date(snapshot.updatedAt).toLocaleString();
  const cache = window.fsCache, keep = $('fsKeep'), storage = $('fsStorage'), total = $('fsTotal');
  let cacheId = '', lastWarning = false, loadedAt = 0, cacheAttempt = 0;
  const stale = () => data && Date.now() - Date.parse(data.updatedAt) >= 15 * 60000;
  const warning = () => !!(active() && (problem || stale()));
  const count = () => data.teams.reduce((n,t) => n + t.matches, 0);
  const status = () => active() ? [problem, stale() && 'No changes for 15+ min',
    data && (count() + ' team-match rows published · ' + data.teams.length + ' teams · Updated ' + stamp(data))].filter(Boolean).join(' · ') : '';

  function gap() {
    const diff = Number(total.value) - (data ? count() : 0);
    $('fsGap').textContent = !total.value || !total.validity.valid ? '' :
      diff > 0 ? 'Estimated missing: ' + diff : diff === 0 ? 'Counts match' : 'Published count exceeds sheet total';
  }
  total.oninput = gap;
  function paintSync() {
    $('fsSync').hidden = !active() || !data;
    $('fsProgress').textContent = data ? 'FieldScout · ' + status() : '';
    $('fsSync').classList.toggle('fs-warn', warning());
    gap();
  }
  function forget(message = '') {
    cacheAttempt++;
    cacheId = '';
    cache?.clear();
    keep.checked = keep.disabled = false;
    storage.textContent = message;
  }
  function store() {
    if (!cacheId || !data) return;
    try {
      cache.save(cacheId, data, loadedAt);
      storage.textContent = 'Offline copy saved until ' + new Date(loadedAt + cache.lifetime).toLocaleString() + '.';
    } catch { forget('Could not save. Keep FieldScout available.'); }
  }
  keep.onchange = async () => {
    if (!keep.checked) return forget();
    const attempt = ++cacheAttempt;
    keep.disabled = true;
    storage.textContent = 'Preparing offline view…';
    try {
      await cache.enable();
      const id = await cache.scope();
      if (attempt !== cacheAttempt || !active() || !data) return;
      cacheId = id;
      if (!id) return forget('Save your dashboard settings first.');
      store();
    } catch { if (attempt === cacheAttempt) forget('Offline view unavailable. Check your connection and browser settings.'); }
    finally { if (attempt === cacheAttempt) keep.disabled = false; }
  };
  async function restore() {
    const attempt = ++cacheAttempt;
    try {
      const record = await cache.load();
      if (attempt !== cacheAttempt || !active() || !record || record.snapshot.event !== eventCode()) return;
      cacheId = record.id;
      keep.checked = true;
      if (!data) loadedAt = record.saved;
      storage.textContent = 'Using saved offline copy.';
      if (data) store();
      else display(record.snapshot, 'Showing saved data');
    } catch { if (attempt === cacheAttempt) forget(); }
  }

  function paintPit() {
    const note = $('fsPit'), label = status();
    note.hidden = !label || !$('teams').querySelector('.team[data-t]');
    note.textContent = label ? 'FieldScout · Projected EPA · ' + label : '';
    note.classList.toggle('fs-warn', warning());
    for (const cell of $('teams').querySelectorAll('.team[data-t] .tn')) {
      const t = summary(cell.closest('.team').dataset.t);
      let value = cell.querySelector('.fs-epa');
      if (!t) { value?.remove(); continue; }
      if (!value) { value = document.createElement('small'); value.className = 'fs-epa'; cell.append(value); }
      const text = ' · ' + t.projectedEPA.toFixed(1);
      if (value.textContent !== text) value.textContent = text;
      value.title = 'FieldScout projected EPA · ' + t.matches + ' matches · Breakdown ' + Math.round(100 * t.breakdownRate) + '%';
    }
  }
  function display(snapshot, message = '') {
    if (data === snapshot && problem === message) return;
    if (data && snapshot && data.event === snapshot.event && data.revision === snapshot.revision &&
        data.updatedAt === snapshot.updatedAt && problem === message) return;
    data = snapshot;
    problem = message;
    rows.clear();
    for (const t of data?.teams || []) rows.set(String(t.teamNumber), t);
    lastWarning = warning();
    paintSync();
    paintPit();
    window.scoutFieldChanged?.();
  }
  function reset() {
    request++;
    checked = 0;
    forget();
    total.value = '';
    current = context();
    display(null);
  }
  function accept(result) {
    if (result.snapshot?.event === eventCode()) {
      loadedAt = Date.now();
      display(result.snapshot);
      store();
    } else {
      forget();
      total.value = '';
      display(null, result.problem);
    }
  }
  function failure(error) {
    if (error?.status === 403 || error?.status === 401) accept({problem:'FieldScout access denied'});
    else if (data) display(data, 'Refresh failed · Showing saved data');
  }
  async function refresh(force = false) {
    if (context() !== current) reset();
    if (data && cache && Date.now() - loadedAt >= cache.lifetime) accept({problem:'Saved data expired'});
    if (lastWarning !== warning()) {
      lastWarning = warning();
      paintSync();
      paintPit();
      window.scoutFieldChanged?.();
    }
    if (!current || document.hidden || (!force && Date.now() - checked < 60000)) return;
    checked = Date.now();
    const id = ++request;
    try {
      const result = await window.teamCall(path(eventCode()));
      if (id !== request || current !== context()) return;
      accept(result);
    } catch (error) {
      if (id === request && current === context()) failure(error);
    }
  }
  window.fieldScout = { summary, status, paintPit, refresh, reset,
    hasProblem: warning,
    numbers: () => active() ? [...rows.keys()] : [] };
  setInterval(() => refresh(), 5000);
  document.addEventListener('visibilitychange', () => refresh());
  window.addEventListener('online', () => refresh(true));
  $('btnRefresh').addEventListener('click', () => refresh(true));
  current = context();
  window.fieldScout.ready = cache && current ? restore().then(() => refresh()) : refresh();
  window.addEventListener('offline', () => {
    if (active() && data) display(data, 'Offline · Showing saved data');
  });
  window.addEventListener('storage', e => {
    if (cache && e.key === cache.key && !e.newValue && cacheId) reset();
  });

  const input = $('fsKey'), code = $('fsEvent'), msg = $('fsStatus'), save = $('fsConnect'), off = $('fsDisconnect');
  let check = 0;
  async function settings(method = 'GET') {
    const id = ++check, sid = session(), event = code.value.trim().toLowerCase();
    const admin = !!window.teamMe?.()?.admin;
    const key = method === 'PUT' ? input.value.trim() : '';
    if (method === 'PUT') input.value = '';
    if (method !== 'GET' && !admin) return;
    $('fsControls').hidden = true;
    off.hidden = true;
    if (!sid) { msg.textContent = 'Sign in as a team member outside demo mode.'; return; }
    if (!valid(event)) { msg.textContent = 'Enter the event code from FieldScout.'; return; }
    if (method === 'PUT' && !/^fs_read_[a-f0-9]{64}$/.test(key)) {
      msg.textContent = 'Paste the event’s read-only key. Publisher credentials are not accepted.';
      $('fsControls').hidden = !admin;
      off.hidden = !admin || !data || event !== eventCode();
      return;
    }
    msg.textContent = 'Checking FieldScout…';
    code.disabled = true;
    try {
      const result = await window.teamCall(path(event), { method, ...(method === 'PUT' ? { body:JSON.stringify({ key }) } : {}) });
      if (sid !== session() || (id !== check && method === 'GET')) return;
      if (event === eventCode()) {
        if (current !== context()) reset();
        request++;
        checked = Date.now();
        accept(result);
      }
      if (id !== check) return;
      if (result.enabled === false) {
        msg.textContent = 'The site operator needs to configure FIELDSCOUT_ORIGIN.';
        off.hidden = !admin || !result.saved;
        return;
      }
      off.hidden = !admin || !result.connected;
      $('fsControls').hidden = !admin;
      const d = result.snapshot;
      msg.textContent = (result.problem || (d ? 'Connected · ' + d.teams.length + ' teams · Updated ' + stamp(d) : 'Not connected.')) +
        (event !== eventCode() ? ' Displayed only when the dashboard event matches ' + event + '.' : '') +
        (admin ? '' : ' Only team admins can change this connection.');
    } catch (e) {
      if (id !== check || sid !== session()) return;
      if (event === eventCode() && method === 'GET' && active()) failure(e);
      msg.textContent = e.message;
      $('fsControls').hidden = !admin;
      off.hidden = !admin;
    } finally { if (id === check) code.disabled = false; }
  }
  code.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); code.blur(); } };
  input.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); settings('PUT'); }
  };
  save.onclick = () => settings('PUT');
  off.onclick = () => { if (confirm('Disconnect FieldScout for this event on all team screens?')) settings('DELETE'); };
  code.oninput = () => { input.value = ''; $('fsControls').hidden = off.hidden = true; msg.textContent = 'Press Tab to check this event.'; };
  code.onchange = () => { input.value = ''; settings(); };
  new MutationObserver(() => {
    check++;
    input.value = '';
    code.disabled = false;
    code.value = eventCode();
    msg.textContent = '';
    if ($('dlg').open) settings();
  }).observe($('dlg'), { attributes:true, attributeFilter:['open'] });
})();
