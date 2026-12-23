// One trusted screen, one event. The read key never reaches this cache.
window.fsCache = (() => {
  const key = 'rem.fieldscout.v1';
  const lifetime = 24 * 60 * 60 * 1000;
  const read = name => JSON.parse(localStorage.getItem(name) || 'null');
  const clear = () => { try { localStorage.removeItem(key); } catch {} };
  async function scope() {
    const session = read('frcTeam.session.v1'), config = read('frcTracker.v1');
    if (!session?.sid || session.kind === 'family' || config?.demo || !config?.event ||
        localStorage.getItem('frcTracker.role.v1') === 'family') return '';
    const bytes = new TextEncoder().encode(JSON.stringify([session.sid, session.team, config.event.trim().toLowerCase()]));
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).join('.');
  }
  async function load() {
    const record = read(key);
    if (!record) return null;
    const id = await scope();
    const age = Date.now() - record.saved;
    if (!id || record.id !== id || !(age >= 0 && age < lifetime) ||
        !Array.isArray(record.snapshot?.teams) || record.snapshot.event !== read('frcTracker.v1')?.event?.trim().toLowerCase()) {
      clear();
      return null;
    }
    return record;
  }
  async function enable() {
    if (!navigator.serviceWorker) throw Error('Offline storage needs HTTPS and service worker support.');
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (existing?.active && existing.active.scriptURL !== new URL('/fieldscout-sw.js', location.origin).href)
      throw Error('A different offline app already controls this site.');
    const reg = await navigator.serviceWorker.register('/fieldscout-sw.js');
    const worker = reg.active || reg.installing || reg.waiting;
    if (!worker) throw Error('Offline view unavailable.');
    if (worker.state !== 'activated') await new Promise((resolve, reject) => {
      const check = () => {
        if (worker.state === 'activated') resolve();
        if (worker.state === 'redundant') reject(Error('Offline installation failed.'));
      };
      worker.addEventListener('statechange', check);
      check();
    });
  }
  function save(id, snapshot, saved = Date.now()) {
    if (!id) throw Error('No saved team session');
    localStorage.setItem(key, JSON.stringify({id, saved, snapshot}));
  }
  return { key, lifetime, scope, load, save, clear, enable };
})();
