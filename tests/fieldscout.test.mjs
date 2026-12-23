// node --test tests/fieldscout.test.mjs (Node 24). No network or Cloudflare account.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import worker from '../site/_worker.js';

const team = { teamNumber:90123, matches:3, projectedEPA:42, averageOffense:44, averageAuto:12,
  averageTeleop:22, averageEndgame:10, averageDefense:3, breakdownRate:1/3 };
const snapshot = { owner:90000, event:'fixture', updatedAt:'2026-01-01T00:00:00Z', revision:3, teams:[team] };

function database(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const DB = {
    batch: async statements => statements.map(s => s.run()),
    prepare(sql) {
      const stmt = () => db.prepare(sql);
      const bind = (...args) => ({ bind, run:() => stmt().run(...args),
        first:() => stmt().get(...args), all:() => ({ results:stmt().all(...args) }) });
      return bind();
    }
  };
  return {db, DB};
}

test('team and event boundaries, response filtering, failed replacement and disconnect', async t => {
  const {db, DB} = database(t);
  const env = { DB, FIELDSCOUT_ORIGIN:'https://scout.example' };
  const sid = () => crypto.randomUUID().replaceAll('-', '') + '0'.repeat(16);
  const admin = sid(), member = sid(), family = sid(), other = sid();
  const key = 'fs_read_' + sid() + '1'.repeat(16);
  async function call(user, method = 'GET', event = 'fixture', value = key) {
    const req = new Request('https://dashboard.example/api/fieldscout?event=' + event, {
      method, headers:{authorization:'Bearer ' + user}, body:method === 'PUT' ? JSON.stringify({ key:value }) : undefined
    });
    const res = await worker.fetch(req,env);
    const data = await res.json();
    assert.ok(!JSON.stringify(data).includes(key));
    return {status:res.status,...data};
  }
  const guest = await call(sid()); assert.equal(guest.status,401,guest.error);
  for (const user of [admin,member,family,other]) {
    db.prepare('INSERT INTO sessions(sid,team,name,exp,kind,admin) VALUES(?,?,?,?,?,?)')
      .run(user, user === other ? '90001' : '90000', 'test', Date.now()+60000, user === family ? 'family' : null, +(user === admin));
  }
  const requests = [];
  let reply = () => Response.json({...snapshot, teams:[{...team, comments:'private'}]});
  t.mock.method(globalThis,'fetch',(url,opt) => { requests.push({url,opt}); return reply(); });
  assert.equal((await call(family)).status,403);
  assert.equal((await call(member,'PUT')).status,403);
  assert.equal((await call(member,'DELETE')).status,403);
  assert.equal((await call(admin,'PUT','fixture',key.replace('read','publish'))).status,400);
  assert.equal((await call(admin,'PUT','../bad')).status,400);
  assert.equal(requests.length,0);
  assert.deepEqual((await call(admin,'PUT')).snapshot.teams,[team]);
  assert.equal(requests[0].url,'https://scout.example/v1/events/fixture/teams');
  assert.equal(requests[0].opt.redirect,'error');
  assert.equal(requests[0].opt.headers.Authorization,'Bearer ' + key);
  assert.deepEqual((await call(member)).snapshot.teams,[team]);
  assert.equal((await call(other)).connected,false);
  assert.equal((await call(member,'GET','next')).connected,false);
  const replacement = key.slice(0,-1) + '2';
  for (const bad of [{owner:90001},{event:'next'},{teams:[{}]},{teams:[team,team]}]) {
    reply = () => Response.json({...snapshot,...bad});
    assert.ok((await call(admin,'PUT','fixture',replacement)).error);
  }
  assert.equal(db.prepare('SELECT token FROM fieldscout_login').get().token,key);
  for (const status of [401,403,404]) {
    reply = () => new Response(null,{status});
    const result = await call(member);
    assert.equal(result.status,200);
    assert.ok(result.problem);
  }
  reply = () => { throw Error('offline'); };
  assert.equal((await call(member)).status,503);
  env.FIELDSCOUT_ORIGIN = 'https://another.example';
  const before = requests.length;
  assert.ok((await call(member)).problem);
  assert.equal(requests.length,before);
  assert.equal((await call(admin,'DELETE')).connected,false);
  assert.equal((await call(member)).connected,false);
  delete env.FIELDSCOUT_ORIGIN;
  assert.equal((await call(member)).enabled,false);
});

test('pit retains summaries during an outage, drops them on revocation, logout or event switch', async () => {
  const elements = {};
  const $ = id => elements[id] ||= { classList:{ toggle() {} }, querySelector:()=>({}), querySelectorAll:()=>[], addEventListener() {} };
  const cfg = {event:'fixture'};
  const window = { teamSid:() => 'session', teamCall:async () => ({snapshot}), addEventListener() {} };
  const document = {hidden:true, addEventListener() {}};
  runInNewContext(readFileSync(new URL('../site/fieldscout.js',import.meta.url),'utf8'), {
    window, document, cfg, $, MutationObserver:class { observe() {} }, setInterval() {}
  });
  document.hidden = false;
  const fs = window.fieldScout;
  await fs.refresh(true);
  assert.equal(fs.summary('90123').projectedEPA,42);
  window.teamCall = async () => { throw Error('offline'); };
  await fs.refresh(true);
  assert.equal(fs.summary('90123').matches,3);
  assert.match($('fsPit').textContent,/saved data/);
  window.teamCall = async () => ({problem:'revoked'});
  await fs.refresh(true);
  assert.equal(fs.numbers().length,0);
  let finish;
  window.teamCall = () => new Promise(resolve => { finish = resolve; });
  const old = fs.refresh(true);
  cfg.event = 'next';
  finish({snapshot});
  await old;
  assert.equal(fs.numbers().length,0);
  window.teamCall = async () => ({snapshot:{...snapshot,event:'next'}});
  await fs.refresh(true);
  assert.equal(fs.numbers().length,1);
  window.teamSid = () => '';
  await fs.refresh();
  assert.equal(fs.numbers().length,0);
  assert.equal($('fsPit').hidden,true);
});

const script = name => readFileSync(new URL('../site/' + name, import.meta.url), 'utf8');
function screen(state) {
  const elements = {}, handlers = {};
  const $ = id => elements[id] ||= { validity:{valid:true}, classList:{toggle(){}},
    querySelector:()=>({}), querySelectorAll:()=>[], addEventListener(){} };
  const window = {teamSid:()=>state.sid, teamCall:()=>state.call(),
    addEventListener:(event, cb)=>{handlers[event]=cb;}};
  const document = {hidden:true, addEventListener(){}};
  const localStorage = {getItem:k=>state.disk.get(k) ?? null, setItem:(k,v)=>state.disk.set(k,v), removeItem:k=>state.disk.delete(k)};
  const env = {window,document,$,cfg:state.cfg,crypto,TextEncoder,localStorage,
    navigator:{serviceWorker:{getRegistration:async()=>null,register:async()=>({active:{state:'activated'}})}},
    Date:class extends Date {static now(){return state.now;}}, MutationObserver:class {observe(){}}, setInterval(){}};
  runInNewContext(script('fieldscout-cache.js'),env);
  runInNewContext(script('fieldscout.js'),env);
  return { $, fs:window.fieldScout, cache:window.fsCache, handlers, document };
}
function fixture() {
  const sid = crypto.randomUUID(), cfg = {event:'fixture'};
  const disk = new Map([['frcTeam.session.v1',JSON.stringify({sid,team:'90000'})],['frcTracker.v1',JSON.stringify(cfg)]]);
  return {sid,cfg,disk,now:Date.parse(snapshot.updatedAt),call:async()=>({snapshot})};
}
async function boot(state) {
  const view = screen(state);
  // Wait for the asynchronous session check before the first visible poll.
  await view.fs.ready;
  view.document.hidden = false;
  await view.fs.refresh(true);
  return view;
}
async function saveOffline(view) {
  const toggle = view.$('fsKeep');
  toggle.checked = true;
  await toggle.onchange();
  assert.ok(toggle.checked);
  assert.ok(await view.cache.load());
}

test('saved summaries survive offline reload, age while polling, and expire or clear on access changes', async () => {
  const state = fixture();
  const view = await boot(state);
  assert.equal(view.fs.hasProblem(),false);
  assert.equal(await view.cache.load(),null);
  await saveOffline(view);
  assert.ok(!state.disk.get(view.cache.key).includes(state.sid));
  state.now += 15*60000;
  await view.fs.refresh(true);
  assert.match(view.$('fsPit').textContent,/15\+ min/);
  state.call = async () => {throw Error('offline');};
  const restored = await boot(state);
  assert.equal(restored.fs.summary(team.teamNumber).matches,3);
  assert.match(restored.$('fsProgress').textContent,/saved data/);
  const saved = state.disk.get(view.cache.key);
  for (const [key,value] of [['frcTeam.session.v1','{}'],['frcTracker.role.v1','family'],
    ['frcTracker.v1','{"event":"other"}'],['frcTracker.v1','{"event":"fixture","demo":true}']]) {
    const copy = {...state,disk:new Map(state.disk).set(key,value)};
    assert.equal(await screen(copy).cache.load(),null);
  }
  state.now += view.cache.lifetime;
  await restored.fs.refresh(true);
  assert.equal(restored.fs.numbers().length,0);
  assert.equal(state.disk.has(view.cache.key),false);
  state.now -= view.cache.lifetime;
  for (const result of [{problem:'revoked'},{connected:false}]) {
    state.disk.set(view.cache.key,saved);
    state.call = async()=>result;
    const after = await boot(state);
    assert.equal(after.fs.numbers().length,0);
    assert.equal(state.disk.has(view.cache.key),false);
  }
});

test('service worker falls back only for dashboard navigation and viewer helper, never API requests', async () => {
  const handlers = {}, cached = new Map();
  const self = {location:{origin:'https://pit.example'}, addEventListener:(k,f)=>{handlers[k]=f;}};
  const caches = {open:async()=>({addAll:paths=>paths.forEach(p=>cached.set(p,p)),match:p=>cached.get(p)})};
  let online = true;
  runInNewContext(script('fieldscout-sw.js'),{self,caches,URL,fetch:async()=>{if(online)return 'live'; throw Error();}});
  let job;
  handlers.install({waitUntil:p=>{job=p;}});
  await job;
  function get(path,mode='navigate') {
    let response;
    handlers.fetch({request:{url:new URL(path,self.location.origin),mode,method:'GET'},respondWith:p=>{response=p;}});
    return response;
  }
  assert.equal(await get('/'),'live');
  online = false;
  assert.equal(await get('/'),'/fieldscout-offline.html');
  assert.equal(await get('/fieldscout-cache.js','same-origin'),'/fieldscout-cache.js');
  for (const url of ['/api/fieldscout','/?invite=example','/admin','https://elsewhere.example/'])
    assert.equal(get(url),undefined);
});

// Optional cross-repository rehearsal. Nothing leaves this Node process.
test('60 qualifiers through FieldScout scanner, both Workers and pit display', {
  skip: !process.env.FIELDSCOUT_DIR && 'Set FIELDSCOUT_DIR to a local FieldScout checkout'
}, async t => {
  const {default:worker} = await import('../site/_worker.js?rehearsal');
  const root = resolve(process.env.FIELDSCOUT_DIR);
  const require = createRequire(import.meta.url);
  const core = require(resolve(root,'Windows/src/core.js'));
  const { summaries } = require(resolve(root,'Windows/src/cloud.cjs'));
  const { default:cloud, digest, token } = require(resolve(root,'Cloud/worker.mjs'));
  const source = database(t), dashboard = database(t), state = fixture();
  source.db.exec(readFileSync(resolve(root,'Cloud/schema.sql'),'utf8'));
  const secret = token('publish');
  source.db.prepare('INSERT INTO publishers VALUES (?,?)').run(90000,await digest(secret));
  const origin = 'https://scout.example';
  async function publish(route,method,body) {
    const res = await cloud.fetch(new Request(origin+'/v1/events/fixture/'+route,{
      method,body:JSON.stringify(body),headers:{authorization:'Bearer '+secret}
    }),source);
    assert.equal(res.status,200);
    return res.json();
  }
  const {key} = await publish('keys','POST',{name:'Pit'});
  t.mock.method(globalThis,'fetch',(url,opt)=>cloud.fetch(new Request(url,opt),source));
  const env = {DB:dashboard.DB,FIELDSCOUT_ORIGIN:origin};
  state.sid = crypto.randomUUID().replaceAll('-','') + '0'.repeat(16);
  state.disk.set('frcTeam.session.v1',JSON.stringify({sid:state.sid,team:'90000'}));
  await worker.fetch(new Request('https://pit.example/api/ping'),env);
  dashboard.db.prepare('INSERT INTO sessions(sid,team,name,exp,admin) VALUES(?,?,?,?,1)')
    .run(state.sid,'90000','test',Date.now()+600000);
  let connected = false, online = true, revision = 0, sheet = core.createDocument();
  state.call = async () => {
    if (!online) throw Error('offline');
    const res = await worker.fetch(new Request('https://pit.example/api/fieldscout?event=fixture',{
      method:connected?'GET':'PUT', headers:{authorization:'Bearer '+state.sid},
      body:connected?undefined:JSON.stringify({key})
    }),env);
    assert.equal(res.status,200);
    connected = true;
    return res.json();
  };
  let view;
  for (let match=1; match<=60; match++) {
    for (let slot=0; slot<6; slot++) {
      const fields = Array(29).fill('');
      Object.assign(fields,{0:'fixture',1:String(match),2:String(90100+((match-1)*6+slot)%36),
        5:'10',10:String(match+slot),15:'L2',24:'4'});
      const raw = fields.join('\t');
      const scan = core.ingestScan(sheet,raw);
      assert.ok(scan.accepted);
      sheet = scan.document;
      if (slot===0) assert.equal(core.ingestScan(sheet,raw).accepted,false);
    }
    online = match<21 || match>30;
    if (match===25) {
      sheet = JSON.parse(JSON.stringify(sheet));
      view = await boot(state);
    }
    if (online) {
      const result = await publish('snapshot','PUT',{teams:summaries(sheet),revision});
      revision = result.revision;
      state.now = Date.parse(result.updatedAt);
    }
    if (!view) {
      view = await boot(state);
      await saveOffline(view);
    } else await view.fs.refresh(true);
    const total = view.$('fsTotal');
    total.value = String(match*6);
    total.oninput();
    assert.equal(view.$('fsGap').textContent,online?'Counts match':'Estimated missing: '+(match-20)*6);
    assert.equal(view.fs.hasProblem(),!online);
  }
  assert.equal(view.fs.numbers().length,36);
  for (const n of view.fs.numbers()) assert.equal(view.fs.summary(n).matches,10);
  view.fs.reset();
  assert.equal(await view.cache.load(),null);
});
