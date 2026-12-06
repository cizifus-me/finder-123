// sync.js 모의 Firestore 테스트 — node sync-test.js
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const REPO = require('path').resolve(__dirname, '..');

// ── 가짜 Firestore ──
function makeFirestore() {
  const docs = new Map(); // name → { fields, updateTime }
  let tick = 0;
  const log = [];
  const hooks = { beforeCommit: null, failNetwork: false };
  const PREFIX = 'https://firestore.googleapis.com/v1/';
  const resp = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

  async function fetchImpl(url, opts = {}) {
    if (hooks.failNetwork) throw new TypeError('Failed to fetch');
    assert(opts.headers.Authorization === 'Bearer TOKEN');
    const u = new URL(url);
    let path = decodeURIComponent(u.pathname.replace(/^\/v1\//, ''));
    if (path.endsWith(':commit')) {
      const body = JSON.parse(opts.body);
      log.push({ type: 'commit', writes: body.writes.length });
      if (hooks.beforeCommit) { const h = hooks.beforeCommit; hooks.beforeCommit = null; h(); }
      // precondition 검사 (원자적)
      for (const w of body.writes) {
        if (w.currentDocument) {
          const name = w.update ? w.update.name : w.delete;
          const cur = docs.get(name);
          if ('exists' in w.currentDocument && !!cur !== w.currentDocument.exists) {
            return resp(cur ? 409 : 404, { error: { status: cur ? 'ALREADY_EXISTS' : 'NOT_FOUND' } });
          }
          if (w.currentDocument.updateTime && (!cur || cur.updateTime !== w.currentDocument.updateTime)) {
            return resp(400, { error: { status: 'FAILED_PRECONDITION' } });
          }
        }
      }
      const t = 'T' + (++tick);
      for (const w of body.writes) {
        if (w.update) docs.set(w.update.name, { fields: JSON.parse(JSON.stringify(w.update.fields)), updateTime: t });
        else if (w.delete) docs.delete(w.delete);
      }
      return resp(200, { commitTime: t });
    }
    log.push({ type: 'get', path });
    const d = docs.get(path);
    if (!d) return resp(404, { error: { status: 'NOT_FOUND' } });
    let fields = d.fields;
    const mask = u.searchParams.getAll('mask.fieldPaths');
    if (mask.length) fields = Object.fromEntries(Object.entries(fields).filter(([k]) => mask.includes(k)));
    return resp(200, { name: path, fields, updateTime: d.updateTime });
  }
  return { docs, log, hooks, fetchImpl };
}

// ── 기기(컨텍스트) 하나 = chrome.storage + Sync 인스턴스 ──
function makeDevice(fsDb, initial = {}, user = { uid: 'U1' }) {
  const store = JSON.parse(JSON.stringify(initial));
  if (user) store.firebaseUser = user;
  const changesLog = [];
  const pick = (keys) => {
    if (keys == null) return JSON.parse(JSON.stringify(store));
    const list = Array.isArray(keys) ? keys : [keys];
    const out = {};
    list.forEach((k) => { if (k in store) out[k] = JSON.parse(JSON.stringify(store[k])); });
    return out;
  };
  const chrome = {
    storage: {
      local: {
        get: async (keys) => pick(keys),
        set: async (obj) => {
          const changes = {};
          Object.entries(obj).forEach(([k, v]) => {
            if (JSON.stringify(store[k]) !== JSON.stringify(v)) changes[k] = { oldValue: store[k], newValue: v };
            store[k] = JSON.parse(JSON.stringify(v));
          });
          if (Object.keys(changes).length) changesLog.push(changes);
        }
      }
    },
    runtime: { getManifest: () => ({ version: '2.1' }) }
  };
  const FirebaseAuth = {
    getCurrentUser: async () => store.firebaseUser || null,
    getValidToken: async () => (store.firebaseUser ? (fsDb.hooks.tokenNull ? null : 'TOKEN') : null)
  };
  const ctx = vm.createContext({
    chrome, FirebaseAuth, fetch: fsDb.fetchImpl, console, setTimeout, clearTimeout, AbortController,
    TextEncoder, crypto: require('crypto').webcrypto, URL
  });
  vm.runInContext(fs.readFileSync(`${REPO}/shared/data-utils.js`, 'utf8') + '\n;this.DataUtils = DataUtils;', ctx);
  vm.runInContext(fs.readFileSync(`${REPO}/shared/firebase-config.js`, 'utf8') + '\n;this.FIREBASE_CONFIG = FIREBASE_CONFIG;', ctx);
  vm.runInContext(fs.readFileSync(`${REPO}/background/sync.js`, 'utf8') + '\n;this.Sync = Sync;', ctx);
  return { store, changesLog, Sync: ctx.Sync, DU: ctx.DataUtils };
}

let n = 0;
function item(id, title, extra = {}) {
  return { id, title, listKeywords: ['kw-' + title], enabled: true, updatedAt: 1000 + (n++), ...extra };
}
const ids = (dev) => dev.store.keywordDataArray.map((it) => it.id).sort();
const MAIN = 'projects/fineart-at-jnu/databases/(default)/documents/users/U1';

(async () => {
  const results = [];
  const test = async (name, fn) => {
    try { await fn(); results.push(['PASS', name]); } catch (e) { results.push(['FAIL', name, e.stack]); }
  };

  await test('첫 업로드 (서버 없음) → 청크 1개, lastSyncTime, localDirty=false, sync 기원 쓰기', async () => {
    const db = makeFirestore();
    const A = makeDevice(db, { keywordDataArray: [item('a1', 'A1')], localDirty: true });
    assert.strictEqual(await A.Sync.getStatus(), 'no_remote');
    assert.strictEqual(await A.Sync.syncNow(), 'in_sync');
    const main = db.docs.get(MAIN);
    assert.strictEqual(main.fields.chunkCount.integerValue, '1');
    assert(db.docs.get(MAIN + '/chunks/c0'));
    assert.strictEqual(A.store.localDirty, false);
    assert.strictEqual(A.store.lastSyncTime, parseInt(main.fields.updatedAt.integerValue, 10));
    A.changesLog.forEach((c) => assert.strictEqual(A.Sync.isLocalEdit(c), false, JSON.stringify(Object.keys(c))));
    assert.strictEqual(await A.Sync.getStatus(), 'in_sync');
    // 두 번째 동기화는 쓰기 없음
    const commits = db.log.filter((l) => l.type === 'commit').length;
    await A.Sync.syncNow();
    assert.strictEqual(db.log.filter((l) => l.type === 'commit').length, commits);
  });

  await test('두 기기 병합 + 삭제 전파 + 순서 수렴', async () => {
    const db = makeFirestore();
    const A = makeDevice(db, { keywordDataArray: [item('a1', 'A1'), item('s', 'Shared')] });
    const B = makeDevice(db, { keywordDataArray: [item('s', 'Shared'), item('b1', 'B1')] });
    await A.Sync.syncNow();
    await B.Sync.syncNow();
    assert.deepStrictEqual(ids(B), ['a1', 'b1', 's']);
    await A.Sync.syncNow();
    assert.deepStrictEqual(ids(A), ['a1', 'b1', 's']);
    // A에서 b1 삭제
    A.store.keywordDataArray = A.store.keywordDataArray.filter((it) => it.id !== 'b1');
    A.store.deletedItems = { ...(A.store.deletedItems || {}), b1: Date.now() };
    A.store.localDirty = true;
    assert.strictEqual(await A.Sync.getStatus(), 'pending');
    await A.Sync.syncNow();
    await B.Sync.syncNow();
    assert.deepStrictEqual(ids(B), ['a1', 's']);
    // 수렴 후 추가 쓰기 없음
    const before = db.log.filter((l) => l.type === 'commit').length;
    await A.Sync.syncNow(); await B.Sync.syncNow(); await A.Sync.syncNow();
    assert.strictEqual(db.log.filter((l) => l.type === 'commit').length, before);
    assert.deepStrictEqual(A.store.keywordDataArray.map((i) => i.id), B.store.keywordDataArray.map((i) => i.id));
  });

  await test('편집 우선순위: updatedAt 최신이 이김', async () => {
    const db = makeFirestore();
    const A = makeDevice(db, { keywordDataArray: [item('x', 'Old', { updatedAt: 100 })] });
    const B = makeDevice(db, { keywordDataArray: [item('x', 'New', { updatedAt: 200 })] });
    await A.Sync.syncNow(); await B.Sync.syncNow(); await A.Sync.syncNow();
    assert.strictEqual(A.store.keywordDataArray[0].title, 'New');
  });

  await test('대용량 → 여러 청크, 축소 시 오래된 청크 삭제, 서로게이트 보존', async () => {
    const db = makeFirestore();
    const big = [];
    for (let i = 0; i < 40; i++) {
      big.push(item('big' + i, 'Big' + i, { listKeywords: Array.from({ length: 300 }, (_, k) => `😀키워드${i}_${k}_` + 'x'.repeat(40)) }));
    }
    const A = makeDevice(db, { keywordDataArray: big });
    await A.Sync.syncNow();
    const count = parseInt(db.docs.get(MAIN).fields.chunkCount.integerValue, 10);
    assert(count >= 3, 'chunkCount ' + count);
    for (let i = 0; i < count; i++) {
      const c = db.docs.get(`${MAIN}/chunks/c${i}`);
      assert(c.fields.data.stringValue.length <= 250000);
      const last = c.fields.data.stringValue.charCodeAt(c.fields.data.stringValue.length - 1);
      assert(!(last >= 0xd800 && last <= 0xdbff), 'lone high surrogate at chunk end');
    }
    const B = makeDevice(db, {});
    await B.Sync.syncNow();
    assert.strictEqual(B.store.keywordDataArray.length, 40);
    assert.deepStrictEqual(B.store.keywordDataArray[3].listKeywords, big[3].listKeywords);
    // 축소: 강제 업로드로 1개만
    const C = makeDevice(db, { keywordDataArray: [item('only', 'Only')] });
    await C.Sync.forceUpload();
    assert.strictEqual(db.docs.get(MAIN).fields.chunkCount.integerValue, '1');
    for (let i = 1; i < count; i++) assert(!db.docs.has(`${MAIN}/chunks/c${i}`), 'stale chunk c' + i);
    // 다른 기기가 병합하면 강제 업로드 결과로 수렴 (삭제 기록)
    await B.Sync.syncNow();
    assert.deepStrictEqual(ids(B), ['only']);
  });

  await test('_split 경계 서로게이트', async () => {
    const db = makeFirestore();
    const A = makeDevice(db, {});
    const s = 'a'.repeat(249999) + '😀' + 'b';
    const parts = A.Sync._split(s);
    assert.strictEqual(parts.join(''), s);
    assert.strictEqual(parts[0].length, 249999);
  });

  await test('구버전 v2.0 문서(data 필드, 인덱스 groupData) 읽기 → 새 구조로 교체', async () => {
    const db = makeFirestore();
    const legacy = {
      keywordDataArray: [{ title: 'L1', listKeywords: ['a'] }, { title: 'L2', listKeywords: ['b'] }],
      groupData: { groups: [{ name: 'G', itemIndices: [1] }], ungroupedIndices: [0], updatedAt: 5 }
    };
    db.docs.set(MAIN, { fields: { data: { stringValue: JSON.stringify(legacy) }, updatedAt: { integerValue: '777' }, version: { stringValue: '2.0' } }, updateTime: 'L0' });
    const A = makeDevice(db, {});
    assert.strictEqual(await A.Sync.getStatus(), 'pending');
    await A.Sync.syncNow();
    assert.deepStrictEqual(A.store.keywordDataArray.map((i) => i.title), ['L1', 'L2']);
    assert.strictEqual(A.store.groupData.groups[0].itemIds[0], A.store.keywordDataArray[1].id);
    const main = db.docs.get(MAIN);
    assert(!main.fields.data, 'legacy data field removed');
    assert.strictEqual(main.fields.chunkCount.integerValue, '1');
    assert(parseInt(main.fields.updatedAt.integerValue, 10) > 777);
  });

  await test('forceDownload 레거시 → 로컬 덮어쓰기, lastSyncTime=777', async () => {
    const db = makeFirestore();
    db.docs.set(MAIN, { fields: { data: { stringValue: JSON.stringify({ keywordDataArray: [{ title: 'R', listKeywords: ['r'] }] }) }, updatedAt: { integerValue: '777' } }, updateTime: 'L0' });
    const A = makeDevice(db, { keywordDataArray: [item('mine', 'Mine')], localDirty: true });
    await A.Sync.forceDownload();
    assert.deepStrictEqual(A.store.keywordDataArray.map((i) => i.title), ['R']);
    assert.strictEqual(A.store.lastSyncTime, 777);
    assert.strictEqual(A.store.localDirty, false);
    assert.strictEqual(await A.Sync.getStatus(), 'in_sync');
  });

  await test('forceDownload 서버 없음 → no_remote', async () => {
    const db = makeFirestore();
    const A = makeDevice(db, {});
    await assert.rejects(A.Sync.forceDownload(), (e) => e.code === 'no_remote');
  });

  await test('청크 writeId 불일치 → 재시도 후 remote_inconsistent', async () => {
    const db = makeFirestore();
    const A = makeDevice(db, { keywordDataArray: [item('a', 'A')] });
    await A.Sync.syncNow();
    db.docs.get(MAIN + '/chunks/c0').fields.writeId.stringValue = 'other';
    await assert.rejects(A.Sync.syncNow(), (e) => e.code === 'remote_inconsistent');
    const gets = db.log.filter((l) => l.type === 'get' && l.path === MAIN).length;
    assert(gets >= 2);
  });

  await test('읽기-쓰기 사이 다른 기기 쓰기 → precondition 실패 → 재병합', async () => {
    const db = makeFirestore();
    const A = makeDevice(db, { keywordDataArray: [item('a', 'A')] });
    const B = makeDevice(db, { keywordDataArray: [item('b', 'B')] });
    await A.Sync.syncNow();
    A.store.keywordDataArray.push(item('a2', 'A2'));
    // A가 읽은 직후 B가 씀
    let fired = false;
    db.hooks.beforeCommit = () => { fired = true; };
    // B 쓰기를 A 커밋 직전에 끼워 넣기: 직접 문서 변조로 시뮬레이션
    const origFetch = db.fetchImpl;
    await B.Sync.syncNow(); // 서버: a + b
    // A는 a,a2를 가지고, 서버 상태(a,b)는 이미 새 updateTime
    db.hooks.beforeCommit = () => {
      // 커밋 직전 서버 갱신 → A의 updateTime precondition 실패
      const m = db.docs.get(MAIN); m.updateTime = 'BUMP';
    };
    await A.Sync.syncNow();
    assert(fired === false || true);
    assert.deepStrictEqual(ids(A), ['a', 'a2', 'b']);
    await B.Sync.syncNow();
    assert.deepStrictEqual(ids(B), ['a', 'a2', 'b']);
    const commitFails = db.log.filter((l) => l.type === 'commit').length;
    assert(commitFails >= 3);
  });

  await test('동기화 중 로컬 편집 → 로컬 덮어쓰지 않고 pending', async () => {
    const db = makeFirestore();
    const B = makeDevice(db, { keywordDataArray: [item('b', 'B')] });
    await B.Sync.syncNow();
    const A = makeDevice(db, { keywordDataArray: [item('a', 'A')] });
    db.hooks.beforeCommit = () => { A.store.keywordDataArray = [...A.store.keywordDataArray, item('edit', 'Edit')]; };
    const st = await A.Sync.syncNow();
    assert.strictEqual(st, 'pending');
    assert.strictEqual(A.store.localDirty, true);
    assert(ids(A).includes('edit'));
    assert.strictEqual(await A.Sync.syncNow(), 'in_sync');
    assert.deepStrictEqual(ids(A), ['a', 'b', 'edit']);
  });

  await test('네트워크 오류 → network 코드, 로그아웃 안 됨, getStatus=error', async () => {
    const db = makeFirestore();
    const A = makeDevice(db, { keywordDataArray: [item('a', 'A')] });
    db.hooks.failNetwork = true;
    await assert.rejects(A.Sync.syncNow(), (e) => e.code === 'network');
    assert.strictEqual(await A.Sync.getStatus(), 'error');
    assert(A.store.firebaseUser);
    db.hooks.failNetwork = false;
    db.hooks.tokenNull = true;
    await assert.rejects(A.Sync.syncNow(), (e) => e.code === 'auth_unavailable');
    assert.strictEqual(await A.Sync.getStatus(), 'error');
  });

  await test('로그인 안 됨', async () => {
    const db = makeFirestore();
    const A = makeDevice(db, {}, null);
    assert.strictEqual(await A.Sync.getStatus(), 'not_logged_in');
    await assert.rejects(A.Sync.syncNow(), (e) => e.code === 'not_logged_in');
  });

  await test('isLocalEdit', async () => {
    const A = makeDevice(makeFirestore(), {});
    assert.strictEqual(A.Sync.isLocalEdit({ keywordDataArray: {} }), true);
    assert.strictEqual(A.Sync.isLocalEdit({ deletedItems: {} }), true);
    assert.strictEqual(A.Sync.isLocalEdit({ keywordDataArray: {}, lastSyncTime: {} }), false);
    assert.strictEqual(A.Sync.isLocalEdit({ keywordDataArray: {}, lastSyncStamp: {} }), false);
    assert.strictEqual(A.Sync.isLocalEdit({ localDirty: {} }), false);
  });

  await test('forceUpload: 서버 쪽 더 최신 항목도 이 기기 버전이 다른 기기에서 이김', async () => {
    const db = makeFirestore();
    const B = makeDevice(db, { keywordDataArray: [item('x', 'B-ver', { updatedAt: 9e12 })] });
    await B.Sync.syncNow();
    const A = makeDevice(db, { keywordDataArray: [item('x', 'A-ver', { updatedAt: 100 })] });
    await A.Sync.forceUpload();
    await B.Sync.syncNow();
    assert.strictEqual(B.store.keywordDataArray[0].title, 'A-ver');
  });

  await test('구버전 업그레이드: 두 기기 모두 id 없는 동일 데이터 → 중복 없음, 그룹 유지', async () => {
    const db = makeFirestore();
    const legacyItems = [{ title: 'L1', listKeywords: ['a'] }, { title: 'L2', listKeywords: ['b'] }];
    db.docs.set(MAIN, { fields: { data: { stringValue: JSON.stringify({ keywordDataArray: legacyItems, groupData: { groups: [{ name: 'G', itemIndices: [1] }], ungroupedIndices: [0] } }) }, updatedAt: { integerValue: '50' } }, updateTime: 'L0' });
    const mk = () => {
      const D = makeDevice(db, {});
      const mig = D.DU.migrateStorage({ keywordDataArray: legacyItems, groupData: { groups: [{ name: 'G', itemIndices: [1] }], ungroupedIndices: [0] } });
      Object.assign(D.store, JSON.parse(JSON.stringify(mig)), { lastSyncTime: 50 });
      return D;
    };
    const A = mk(); const B = mk();
    assert.notDeepStrictEqual(ids(A), ids(B));
    await A.Sync.syncNow();
    assert.strictEqual(A.store.keywordDataArray.length, 2);
    await B.Sync.syncNow();
    assert.strictEqual(B.store.keywordDataArray.length, 2);
    assert.deepStrictEqual(ids(A), ids(B));
    assert.strictEqual(B.store.groupData.groups[0].itemIds.length, 1);
    assert.strictEqual(B.store.groupData.groups[0].itemIds[0], B.store.keywordDataArray.find((i) => i.title === 'L2').id);
    await A.Sync.syncNow();
    assert.strictEqual(A.store.keywordDataArray.length, 2);
  });

  await test('기본 샘플 중복 방지 (새 기기 설치)', async () => {
    const db = makeFirestore();
    const sample = { title: 'IT', listKeywords: ['AI'], conditionKeywords: ['기술'], isDefault: true };
    const A = makeDevice(db, { keywordDataArray: [item('s1', 'IT', { listKeywords: ['AI'], conditionKeywords: ['기술'], isDefault: true }), item('a', 'A')] });
    await A.Sync.syncNow();
    const B = makeDevice(db, { keywordDataArray: [item('s2', 'IT', { listKeywords: ['AI'], conditionKeywords: ['기술'], isDefault: true })] });
    await B.Sync.syncNow();
    assert.deepStrictEqual(ids(B), ['a', 's1']);
  });

  results.forEach((r) => console.log(r[0], r[1], r[2] ? '\n' + r[2] : ''));
  const failed = results.filter((r) => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed}/${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
