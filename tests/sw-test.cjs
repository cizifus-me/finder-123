// service-worker.js 스텁 테스트 — node sw-test.js
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const REPO = require('path').resolve(__dirname, '..');

function makeEvent() {
  const ls = [];
  return { addListener: (f) => ls.push(f), fire: (...a) => ls.map((f) => f(...a)), ls };
}

const store = {};
const session = {};
const badge = { global: null, tabs: {}, color: null };
const sentToTabs = [];
const alarms = {};
const remoteFiles = {};

async function getImpl(keys) {
  const src = JSON.parse(JSON.stringify(store));
  if (keys == null) return src;
  const out = {};
  (Array.isArray(keys) ? keys : [keys]).forEach((k) => { if (k in src) out[k] = src[k]; });
  return out;
}
const chrome = {
  runtime: {
    id: 'EXT', onInstalled: makeEvent(), onStartup: makeEvent(), onMessage: makeEvent(),
    getURL: (p) => 'chrome-extension://EXT/' + p, getManifest: () => ({ version: '2.1' })
  },
  storage: {
    onChanged: makeEvent(),
    local: {
      get: (keys, cb) => { const p = getImpl(keys); if (cb) p.then(cb); return p; },
      _unused: async (keys) => {
        const src = JSON.parse(JSON.stringify(store));
        if (keys == null) return src;
        const out = {};
        (Array.isArray(keys) ? keys : [keys]).forEach((k) => { if (k in src) out[k] = src[k]; });
        return out;
      },
      set: async (obj) => {
        const changes = {};
        Object.entries(obj).forEach(([k, v]) => {
          if (JSON.stringify(store[k]) !== JSON.stringify(v)) changes[k] = { oldValue: store[k], newValue: v };
          store[k] = JSON.parse(JSON.stringify(v));
        });
        if (Object.keys(changes).length) setTimeout(() => chrome.storage.onChanged.fire(changes, 'local'), 0);
      }
    },
    session: {
      get: async (k) => (k in session ? { [k]: JSON.parse(JSON.stringify(session[k])) } : {}),
      set: async (o) => Object.assign(session, JSON.parse(JSON.stringify(o)))
    }
  },
  action: {
    setBadgeText: async ({ tabId, text }) => { if (tabId === undefined) badge.global = text; else badge.tabs[tabId] = text; },
    setBadgeBackgroundColor: async ({ color }) => { badge.color = color; }
  },
  tabs: {
    onRemoved: makeEvent(), onUpdated: makeEvent(),
    query: async () => [{ id: 7 }],
    sendMessage: async (tabId, msg, opts) => { sentToTabs.push({ tabId, msg, opts }); throw new Error('no receiver'); }
  },
  commands: { onCommand: makeEvent() },
  permissions: { onAdded: makeEvent() },
  alarms: {
    onAlarm: makeEvent(),
    get: async (n) => alarms[n],
    create: async (n, o) => { alarms[n] = o; }
  }
};

async function fakeFetch(url) {
  if (url === 'chrome-extension://EXT/data.json') {
    return { ok: true, json: async () => JSON.parse(fs.readFileSync(`${REPO}/data.json`, 'utf8')) };
  }
  if (!(url in remoteFiles)) throw new TypeError('Failed to fetch');
  const body = remoteFiles[url];
  return {
    ok: true, status: 200,
    headers: { get: () => null },
    body: null,
    text: async () => body
  };
}

const ctx = vm.createContext({
  chrome, console, setTimeout, clearTimeout, AbortController, TextEncoder, TextDecoder, URL,
  crypto: require('crypto').webcrypto, fetch: fakeFetch
});
ctx.importScripts = (...files) => files.forEach((f) => {
  const name = { 'data-utils.js': 'DataUtils', 'firebase-config.js': 'FIREBASE_CONFIG', 'firebase-auth.js': 'FirebaseAuth', 'sync.js': 'Sync' }[f];
  vm.runInContext(fs.readFileSync(`${REPO}/${f}`, 'utf8') + `\n;this.${name} = ${name};`, ctx);
});
vm.runInContext(fs.readFileSync(`${REPO}/service-worker.js`, 'utf8'), ctx);

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const PAGE = { id: 'EXT', url: 'chrome-extension://EXT/popup.html' };
function send(msg, sender = PAGE) {
  return new Promise((resolve) => {
    let done = false;
    const ret = chrome.runtime.onMessage.ls.map((f) => f(msg, sender, (r) => { done = true; resolve(r === undefined ? r : JSON.parse(JSON.stringify(r))); }));
    if (!ret.includes(true) && !done) setTimeout(() => resolve('__nores'), 50);
  });
}

(async () => {
  const results = [];
  const test = async (name, fn) => {
    console.error('>>', name); try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.stack]); }
  };

  await test('설치: 마이그레이션 + 기본 항목 + 설정 기본값 + 알람', async () => {
    chrome.runtime.onInstalled.fire({ reason: 'install' });
    await tick(50);
    assert.strictEqual(store.schemaVersion, 2);
    assert.strictEqual(store.keywordDataArray.length, 1);
    const it = store.keywordDataArray[0];
    assert.strictEqual(it.isDefault, undefined); // 2.1부터 기본 샘플은 삭제 가능
    assert.strictEqual(it.title, 'IT 용어 리스트 샘플');
    assert.strictEqual(it.enabled, true);
    assert(/^i_/.test(it.id));
    assert.deepStrictEqual(store.groupData.ungroupedIds, [it.id]);
    assert.strictEqual(store.groupData.updatedAt, 0);
    assert.strictEqual(store.globalEnabled, true);
    assert.deepStrictEqual(store.excludedSites, ['youtube.com']);
    assert.strictEqual(store.autoSyncEnabled, false);
    assert(alarms['kf-sync'] && alarms['kf-subscriptions']);
    assert.strictEqual(store.localDirty, true); // 사용자 데이터 변경으로 표시됨
  });

  await test('업데이트: 구버전 데이터 마이그레이션', async () => {
    delete store.schemaVersion;
    store.keywordDataArray.push({ title: 'old', listKeywords: ['x'] });
    store.groupData = { groups: [{ name: 'G', itemIndices: [1] }], ungroupedIndices: [0] };
    chrome.runtime.onInstalled.fire({ reason: 'update' });
    await tick(50);
    assert.strictEqual(store.schemaVersion, 2);
    assert.strictEqual(store.groupData.groups[0].itemIds[0], store.keywordDataArray[1].id);
    assert.strictEqual(store.keywordDataArray.length, 2);
  });

  await test('배지: 프레임 합산, 999+, 로딩 시 초기화, 탭 닫힘, OFF', async () => {
    await send({ action: 'kfResults', total: 3 }, { id: 'EXT', tab: { id: 5 }, frameId: 0, url: 'https://a.com' });
    await send({ action: 'kfResults', total: 4 }, { id: 'EXT', tab: { id: 5 }, frameId: 12, url: 'https://b.com' });
    await tick();
    assert.strictEqual(badge.tabs[5], '7');
    await send({ action: 'kfResults', total: 1000 }, { id: 'EXT', tab: { id: 6 }, frameId: 0 });
    await tick();
    assert.strictEqual(badge.tabs[6], '999+');
    assert.deepStrictEqual(session.kfBadge['5'], { 0: 3, 12: 4 });
    chrome.tabs.onUpdated.fire(5, { status: 'loading' }, {});
    await tick();
    assert.strictEqual(badge.tabs[5], null);
    assert(!session.kfBadge['5']);
    chrome.tabs.onRemoved.fire(6);
    await tick();
    assert(!session.kfBadge['6']);
    await send({ action: 'kfResults', total: 2 }, { id: 'EXT', tab: { id: 5 }, frameId: 0 });
    await tick();
    assert.strictEqual(badge.tabs[5], '2');
    // 전체 끄기 (단축키)
    chrome.commands.onCommand.fire('toggle-all');
    await tick(50);
    assert.strictEqual(store.globalEnabled, false);
    assert.strictEqual(badge.global, 'OFF');
    assert.strictEqual(badge.tabs[5], null);
    chrome.commands.onCommand.fire('toggle-all');
    await tick(50);
    assert.strictEqual(store.globalEnabled, true);
    assert.strictEqual(badge.global, '');
    assert.strictEqual(badge.tabs[5], '2');
  });

  await test('단축키 next/prev → 활성 탭 frameId 0, 오류 무시', async () => {
    chrome.commands.onCommand.fire('next-highlight');
    chrome.commands.onCommand.fire('prev-highlight');
    await tick();
    assert.deepStrictEqual(sentToTabs.map((s) => [s.tabId, s.msg.action, s.msg.direction, s.opts.frameId]),
      [[7, 'kfJump', 'next', 0], [7, 'kfJump', 'prev', 0]]);
  });

  await test('구독: https 필수, 추가, 새로고침(유지/갱신/삭제), 오류 시 유지', async () => {
    let r = await send({ action: 'kfSubscribe', url: 'http://x.com/l.json' });
    assert.deepStrictEqual(r, { ok: false, error: 'https_required' });
    r = await send({ action: 'kfSubscribe', url: 'https://x.com/l.json' }, { id: 'EXT', tab: { id: 1 }, url: 'https://evil.com' });
    assert.strictEqual(r.error, 'forbidden');
    const U = 'https://x.com/l.json';
    remoteFiles[U] = JSON.stringify([
      { title: 'S0', listKeywords: ['a'], highlightColor: '#00ff00' },
      { title: '' },
      { title: 'S2', listKeywords: ['c'], id: 'evil', isDefault: true, source: { url: 'https://other' } }
    ]);
    r = await send({ action: 'kfSubscribe', url: U });
    assert.deepStrictEqual(r, { ok: true, count: 2 });
    let subs = store.keywordDataArray.filter((i) => i.source);
    assert.deepStrictEqual(subs.map((i) => [i.title, i.source.index, i.enabled]), [['S0', 0, true], ['S2', 2, true]]);
    assert(subs[1].id !== 'evil' && !subs[1].isDefault);
    subs.forEach((s) => assert(store.groupData.ungroupedIds.includes(s.id)));
    // 사용자 변경: 색상/비활성/그룹
    const s0 = store.keywordDataArray.find((i) => i.title === 'S0');
    s0.highlightColor = '#123456'; s0.enabled = false;
    const s2id = subs[1].id;
    store.groupData.groups.push({ id: 'g1', name: 'Sub', collapsed: false, itemIds: [s0.id] });
    store.groupData.ungroupedIds = store.groupData.ungroupedIds.filter((id) => id !== s0.id);
    const s0updated = s0.updatedAt;
    // 원격 변경: 0 내용 변경, 2 삭제, 3 추가
    remoteFiles[U] = JSON.stringify({ keywordDataArray: [{ title: 'S0-new', listKeywords: ['a', 'b'] }, null, null, { title: 'S3', listKeywords: ['d'] }] });
    await tick(5);
    r = await send({ action: 'kfRefreshSubscriptions' });
    assert.deepStrictEqual(r, { ok: true, updated: 3, errors: [] });
    const n0 = store.keywordDataArray.find((i) => i.id === s0.id);
    assert.strictEqual(n0.title, 'S0-new');
    assert.strictEqual(n0.highlightColor, '#123456');
    assert.strictEqual(n0.enabled, false);
    assert(n0.updatedAt >= s0updated);
    assert.deepStrictEqual(store.groupData.groups.find((g) => g.id === 'g1').itemIds, [s0.id]);
    assert(!store.keywordDataArray.some((i) => i.id === s2id));
    assert(store.deletedItems[s2id] > 0);
    assert(store.keywordDataArray.some((i) => i.title === 'S3' && i.source.index === 3));
    // 변경 없음 → updated 0
    r = await send({ action: 'kfRefreshSubscriptions' });
    assert.deepStrictEqual(r, { ok: true, updated: 0, errors: [] });
    // 가져오기 실패 → 항목 유지
    const before = store.keywordDataArray.length;
    delete remoteFiles[U];
    r = await send({ action: 'kfRefreshSubscriptions' });
    assert.deepStrictEqual(r.errors, [{ url: U, error: 'fetch_failed' }]);
    assert.strictEqual(store.keywordDataArray.length, before);
    // 잘못된 JSON
    remoteFiles['https://y.com/bad'] = '{nope';
    r = await send({ action: 'kfSubscribe', url: 'https://y.com/bad' });
    assert.deepStrictEqual(r, { ok: false, error: 'invalid_json' });
  });

  await test('동기화 메시지: 로그인 안 됨', async () => {
    let r = await send({ action: 'kfGetSyncStatus' });
    assert.deepStrictEqual(r, { status: 'not_logged_in' });
    r = await send({ action: 'kfSyncNow' });
    assert.deepStrictEqual(r, { ok: false, error: 'not_logged_in' });
    r = await send({ action: 'kfSyncForce', direction: 'sideways' });
    assert.deepStrictEqual(r, { ok: false, error: 'invalid_direction' });
    r = await send({ action: 'unknown' });
    assert.strictEqual(r, '__nores');
  });

  results.forEach((r) => console.log(r[0], r[1], r[2] ? '\n' + r[2] : ''));
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
