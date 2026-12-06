importScripts('/shared/data-utils.js', '/shared/firebase-config.js', '/shared/firebase-auth.js', '/background/sync.js');

const AUTO_SYNC_DELAY = 3000;
const SYNC_ALARM = 'kf-sync';
const SYNC_PERIOD_MIN = 30;
const SUB_ALARM = 'kf-subscriptions';
const SUB_PERIOD_MIN = 360;
const SUB_TIMEOUT = 15000;
const SUB_MAX_BYTES = 2 * 1024 * 1024;
const BADGE_COLOR = '#E61E2B';
const BADGE_OFF_COLOR = '#6B7280';

function errCode(e) {
  return (e && (e.code || e.message)) || 'unknown';
}

// -------------------------
// 직렬화 잠금: 동기화 / 구독 갱신 / 마이그레이션의 읽기-수정-쓰기가 겹치지 않게
// -------------------------
let opChain = Promise.resolve();
function withLock(fn) {
  const run = opChain.then(fn, fn);
  opChain = run.catch(() => {});
  return run;
}

// -------------------------
// 설치 / 업데이트 / 시작: 스키마 마이그레이션, 기본값, 알람
// -------------------------
async function migrate() {
  const all = await chrome.storage.local.get(null);
  const out = DataUtils.migrateStorage(all);
  if (out) await chrome.storage.local.set(out);
}

async function installDefaults() {
  const res = await chrome.storage.local.get(['keywordDataArray', 'groupData', ...Object.keys(DataUtils.SETTINGS_DEFAULTS)]);
  const update = {};
  Object.entries(DataUtils.SETTINGS_DEFAULTS).forEach(([key, value]) => {
    if (res[key] === undefined) update[key] = Array.isArray(value) ? value.slice() : value;
  });

  try {
    // 2.1과 동일: 기본 샘플을 코드에 내장, 삭제 가능(isDefault 없음)
    const raw = {
      title: 'IT 용어 리스트 샘플',
      description: 'IT 관련 주요 키워드',
      conditionKeywords: ['기술', '개발'],
      listKeywords: ['클라우드', 'AI', '블록체인'],
      highlightColor: '#CC3517',
      enabled: true
    };
    const { item } = DataUtils.normalizeItem(raw);
    if (item) {
      const items = Array.isArray(res.keywordDataArray) ? res.keywordDataArray.slice() : [];
      items.push(item);
      update.keywordDataArray = items;
      // groupData.updatedAt은 올리지 않음 (첫 동기화 때 서버의 그룹 구성이 이기도록)
      update.groupData = DataUtils.normalizeGroupData(res.groupData, items);
    }
  } catch (error) {
    console.error('Failed to add default list:', error);
  }
  if (Object.keys(update).length) await chrome.storage.local.set(update);
}

async function ensureAlarms() {
  const [syncAlarm, subAlarm] = await Promise.all([chrome.alarms.get(SYNC_ALARM), chrome.alarms.get(SUB_ALARM)]);
  if (!syncAlarm) await chrome.alarms.create(SYNC_ALARM, { periodInMinutes: SYNC_PERIOD_MIN });
  if (!subAlarm) await chrome.alarms.create(SUB_ALARM, { delayInMinutes: 1, periodInMinutes: SUB_PERIOD_MIN });
}

chrome.runtime.onInstalled.addListener((details) => {
  withLock(async () => {
    await migrate();
    if (details.reason === 'install') await installDefaults();
  }).catch((e) => console.error('Install/update migration failed:', e));
  ensureAlarms().catch((e) => console.warn('Alarm setup failed:', e));
  refreshGlobalBadge().catch(() => {});
});

chrome.runtime.onStartup.addListener(() => {
  withLock(migrate).catch((e) => console.error('Startup migration failed:', e));
  ensureAlarms().catch((e) => console.warn('Alarm setup failed:', e));
  refreshGlobalBadge().catch(() => {});
  runAutoSync('startup');
});

// -------------------------
// 배지: 탭별·프레임별 하이라이트 수 합계 (SW가 종료될 수 있으므로 storage.session에 보관)
// -------------------------
const BADGE_KEY = 'kfBadge';
let badgeState = null; // { [tabId]: { [frameId]: total } }
let badgeChain = Promise.resolve();
let globalEnabledCache = null;

async function isGlobalEnabled() {
  if (globalEnabledCache === null) {
    const { globalEnabled } = await chrome.storage.local.get('globalEnabled');
    globalEnabledCache = globalEnabled !== false;
  }
  return globalEnabledCache;
}

function badgeText(sum) {
  if (!(sum > 0)) return null; // null → 탭별 텍스트 해제 (전역 텍스트로 대체)
  return sum > 999 ? '999+' : String(sum);
}

async function setTabBadge(tabId, text) {
  try {
    await chrome.action.setBadgeText({ tabId, text });
  } catch (e) {
    // 닫힌 탭이거나 null을 지원하지 않는 버전
    if (text === null) {
      try { await chrome.action.setBadgeText({ tabId, text: '' }); } catch (e2) { /* 무시 */ }
    }
  }
}

async function renderTabBadge(tabId) {
  const frames = (badgeState && badgeState[tabId]) || {};
  const sum = Object.values(frames).reduce((a, n) => a + (Number.isFinite(n) ? n : 0), 0);
  const enabled = await isGlobalEnabled();
  await setTabBadge(Number(tabId), enabled ? badgeText(sum) : null);
}

// mutator(state) → 다시 그릴 tabId 배열
function updateBadge(mutator) {
  badgeChain = badgeChain.then(async () => {
    if (!badgeState) {
      const res = await chrome.storage.session.get(BADGE_KEY);
      badgeState = (res && res[BADGE_KEY]) || {};
    }
    const tabIds = mutator(badgeState) || [];
    await chrome.storage.session.set({ [BADGE_KEY]: badgeState });
    for (const tabId of tabIds) await renderTabBadge(tabId);
  }).catch((e) => console.warn('Badge update failed:', e));
  return badgeChain;
}

// 전역 ON/OFF 표시 — OFF면 전역 'OFF' + 탭별 텍스트 해제
async function refreshGlobalBadge() {
  const enabled = await isGlobalEnabled();
  await chrome.action.setBadgeBackgroundColor({ color: enabled ? BADGE_COLOR : BADGE_OFF_COLOR });
  await chrome.action.setBadgeText({ text: enabled ? '' : 'OFF' });
  await updateBadge((state) => Object.keys(state));
}

chrome.tabs.onRemoved.addListener((tabId) => {
  updateBadge((state) => {
    delete state[tabId];
    return [];
  });
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status !== 'loading') return;
  // 새 페이지 로드 시작 → 이전 결과 초기화 (각 프레임이 다시 보고)
  updateBadge((state) => {
    if (!state[tabId]) return [];
    delete state[tabId];
    return [tabId];
  });
});

function handleResults(msg, sender) {
  const tabId = sender.tab && sender.tab.id;
  if (!Number.isInteger(tabId) || tabId < 0) return { ok: false };
  const frameId = Number.isInteger(sender.frameId) ? sender.frameId : 0;
  const total = Math.max(0, Math.min(1e6, parseInt(msg.total, 10) || 0));
  updateBadge((state) => {
    const frames = state[tabId] || (state[tabId] = {});
    if (total > 0) frames[frameId] = total;
    else delete frames[frameId];
    if (!Object.keys(frames).length) delete state[tabId];
    return [tabId];
  });
  return { ok: true };
}

// -------------------------
// 단축키
// -------------------------
chrome.commands.onCommand.addListener((command) => {
  if (command === 'toggle-all') {
    chrome.storage.local.get('globalEnabled')
      .then(({ globalEnabled }) => chrome.storage.local.set({ globalEnabled: globalEnabled === false }))
      .catch((e) => console.warn('Toggle failed:', e));
    return;
  }
  if (command === 'next-highlight' || command === 'prev-highlight') {
    const direction = command === 'next-highlight' ? 'next' : 'prev';
    chrome.tabs.query({ active: true, lastFocusedWindow: true })
      .then(([tab]) => {
        if (!tab || tab.id === undefined) return null;
        return chrome.tabs.sendMessage(tab.id, { action: 'kfJump', direction }, { frameId: 0 });
      })
      .catch(() => { /* content script 없는 페이지 */ });
  }
});

// -------------------------
// URL 구독 리스트
// -------------------------
const CONTENT_FIELDS = ['title', 'description', 'conditionKeywords', 'conditionMode', 'conditionMin',
  'listKeywords', 'keywordNotes', 'matchMode', 'sites', 'ignoreCap', 'ignoreSpace'];

function subError(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

function validateSubUrl(url) {
  let u;
  try {
    u = new URL(String(url || '').trim());
  } catch (e) {
    throw subError('invalid_url');
  }
  if (u.protocol !== 'https:') throw subError('https_required');
  u.hash = '';
  return u.href;
}

// 응답 본문을 크기 제한 안에서 읽기
async function readLimitedText(res) {
  const len = parseInt(res.headers.get('content-length') || '0', 10);
  if (len > SUB_MAX_BYTES) throw subError('too_large');
  if (!res.body || !res.body.getReader) {
    const text = await res.text();
    if (text.length > SUB_MAX_BYTES) throw subError('too_large');
    return text;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > SUB_MAX_BYTES) {
      reader.cancel().catch(() => {});
      throw subError('too_large');
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(size);
  let off = 0;
  chunks.forEach((c) => { buf.set(c, off); off += c.byteLength; });
  return new TextDecoder('utf-8').decode(buf);
}

// → [{ index, item }]  (index = 원본 배열에서의 위치; 잘못된 항목은 건너뜀)
async function fetchSubscription(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SUB_TIMEOUT);
  let text;
  try {
    let res;
    try {
      res = await fetch(url, { credentials: 'omit', cache: 'no-store', redirect: 'follow', signal: ctrl.signal });
    } catch (e) {
      throw subError(ctrl.signal.aborted ? 'timeout' : 'fetch_failed');
    }
    if (!res.ok) throw subError(`http_${res.status}`);
    try {
      text = await readLimitedText(res);
    } catch (e) {
      if (e.code) throw e;
      throw subError(ctrl.signal.aborted ? 'timeout' : 'fetch_failed');
    }
  } finally {
    clearTimeout(timer);
  }

  let data;
  try {
    data = JSON.parse(text.replace(/^﻿/, ''));
  } catch (e) {
    throw subError('invalid_json');
  }
  let list;
  if (Array.isArray(data)) list = data;
  else if (data && typeof data === 'object' && Array.isArray(data.keywordDataArray)) list = data.keywordDataArray;
  else if (data && typeof data === 'object') list = [data];
  else throw subError('invalid_format');

  const out = [];
  list.slice(0, 500).forEach((raw, index) => {
    const { item } = DataUtils.normalizeItem(raw);
    if (item) out.push({ index, item });
  });
  if (!out.length) throw subError('no_valid_items');
  return out;
}

// 가져온 리스트를 저장소에 반영 (잠금 안에서 호출)
async function applySubscription(url, fetched) {
  const st = await chrome.storage.local.get(['keywordDataArray', 'groupData', 'deletedItems']);
  const ds = DataUtils.normalizeDataset(st.keywordDataArray, st.groupData);
  const items = ds.keywordDataArray;
  const deletedItems = { ...(st.deletedItems && typeof st.deletedItems === 'object' ? st.deletedItems : {}) };
  const now = Date.now();

  const existing = new Map();
  items.forEach((it) => {
    if (it.source && it.source.url === url && !existing.has(it.source.index)) existing.set(it.source.index, it);
  });

  let added = 0;
  let updated = 0;
  let removed = 0;
  const fetchedIdx = new Set();
  fetched.forEach(({ index, item }) => {
    fetchedIdx.add(index);
    const cur = existing.get(index);
    if (cur) {
      // id, enabled, highlightColor, 그룹 소속 유지 — 내용만 교체
      const changed = CONTENT_FIELDS.some((k) => JSON.stringify(cur[k]) !== JSON.stringify(item[k]));
      if (changed) {
        CONTENT_FIELDS.forEach((k) => { cur[k] = item[k]; });
        DataUtils.touch(cur);
        updated++;
      }
    } else {
      item.source = { url, index };
      item.enabled = true;
      DataUtils.touch(item);
      items.push(item);
      delete deletedItems[item.id];
      added++;
    }
  });

  const removeIds = new Set();
  existing.forEach((it, index) => {
    if (!fetchedIdx.has(index)) removeIds.add(it.id);
  });
  removeIds.forEach((id) => { deletedItems[id] = now; });
  removed = removeIds.size;

  if (!added && !updated && !removed) return { added, updated, removed };

  const nextItems = items.filter((it) => !removeIds.has(it.id));
  // 새 항목은 normalizeGroupData가 ungroupedIds 끝에 추가, 삭제 항목은 제거
  // (groupData.updatedAt은 올리지 않음: 다른 기기의 그룹 편집을 덮지 않도록)
  const groupData = DataUtils.normalizeGroupData(ds.groupData, nextItems);
  await chrome.storage.local.set({ keywordDataArray: nextItems, groupData, deletedItems });
  return { added, updated, removed };
}

async function subscribe(url) {
  const cleanUrl = validateSubUrl(url);
  const fetched = await fetchSubscription(cleanUrl);
  await withLock(() => applySubscription(cleanUrl, fetched));
  return { ok: true, count: fetched.length };
}

async function refreshSubscriptions() {
  const { keywordDataArray } = await chrome.storage.local.get('keywordDataArray');
  const urls = [...new Set((Array.isArray(keywordDataArray) ? keywordDataArray : [])
    .map((it) => it && it.source && typeof it.source.url === 'string' ? it.source.url : null)
    .filter((u) => u && /^https:\/\//i.test(u)))];

  let updated = 0;
  const errors = [];
  for (const url of urls) {
    try {
      const fetched = await fetchSubscription(url);
      const r = await withLock(() => applySubscription(url, fetched));
      updated += r.added + r.updated + r.removed;
    } catch (e) {
      // 가져오기 실패 시 기존 항목은 그대로 둠
      errors.push({ url, error: errCode(e) });
    }
  }
  return { ok: true, updated, errors };
}

// -------------------------
// 자동 동기화 (팝업이 닫혀도 동작하도록 service worker에서 수행)
// -------------------------
let autoSyncTimer = null;

function syncOp(fn) {
  return withLock(fn);
}

async function runAutoSync(reason) {
  try {
    const { autoSyncEnabled, firebaseUser } = await chrome.storage.local.get(['autoSyncEnabled', 'firebaseUser']);
    if (!autoSyncEnabled || !firebaseUser) return;
    await syncOp(() => Sync.syncNow());
  } catch (e) {
    console.warn(`Auto sync (${reason}) failed:`, errCode(e));
  }
}

function scheduleAutoSync() {
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    autoSyncTimer = null;
    runAutoSync('edit');
  }, AUTO_SYNC_DELAY);
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SYNC_ALARM) {
    runAutoSync('alarm');
  } else if (alarm.name === SUB_ALARM) {
    refreshSubscriptions()
      .then((r) => { if (r.errors.length) console.warn('Subscription refresh errors:', r.errors); })
      .catch((e) => console.warn('Subscription refresh failed:', errCode(e)));
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;

  if ('globalEnabled' in changes) {
    globalEnabledCache = changes.globalEnabled.newValue !== false;
    refreshGlobalBadge().catch((e) => console.warn('Badge refresh failed:', e));
  }

  // 사용자 편집 → dirty 표시 후 자동 동기화 예약
  if (Sync.isLocalEdit(changes)) {
    chrome.storage.local.set({ localDirty: true })
      .catch(() => {})
      .then(scheduleAutoSync);
  } else if (changes.autoSyncEnabled && changes.autoSyncEnabled.newValue === true) {
    scheduleAutoSync();
  }
});

// -------------------------
// 메시지
// -------------------------
function isExtensionPage(sender) {
  return sender && sender.id === chrome.runtime.id &&
    typeof sender.url === 'string' && sender.url.startsWith(chrome.runtime.getURL(''));
}

const PAGE_HANDLERS = {
  kfSubscribe: (msg) => subscribe(msg.url),
  kfRefreshSubscriptions: () => refreshSubscriptions(),
  kfSyncNow: async () => ({ ok: true, status: await syncOp(() => Sync.syncNow()) }),
  kfSyncForce: async (msg) => {
    if (msg.direction === 'upload') return { ok: true, status: await syncOp(() => Sync.forceUpload()) };
    if (msg.direction === 'download') return { ok: true, status: await syncOp(() => Sync.forceDownload()) };
    return { ok: false, error: 'invalid_direction' };
  },
  kfGetSyncStatus: async () => ({ status: await Sync.getStatus() })
};

// 팝업이 권한 요청 중 닫힌 경우: 권한이 추가되면 대기 중인 구독을 이어서 처리
chrome.permissions.onAdded.addListener(async (perms) => {
  try {
    const { pendingSubscription: pending } = await chrome.storage.local.get('pendingSubscription');
    if (!pending || !pending.url || Date.now() - pending.at > 10 * 60 * 1000) return;
    const origin = new URL(pending.url).origin + '/*';
    if (!(perms.origins || []).includes(origin)) return;
    await chrome.storage.local.remove('pendingSubscription');
    const res = await subscribe(pending.url);
    if (!res || !res.ok) console.warn('Pending subscription failed:', res && res.error);
  } catch (e) {
    console.warn('Pending subscription failed:', errCode(e));
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object' || typeof msg.action !== 'string') return false;

  if (msg.action === 'kfResults') {
    sendResponse(handleResults(msg, sender));
    return false;
  }

  const handler = PAGE_HANDLERS[msg.action];
  if (!handler) return false;
  if (!isExtensionPage(sender)) {
    sendResponse({ ok: false, error: 'forbidden' });
    return false;
  }
  Promise.resolve()
    .then(() => handler(msg, sender))
    .then((res) => sendResponse(res), (e) => sendResponse({ ok: false, error: errCode(e) }))
    .catch(() => { /* 응답 채널이 이미 닫힘 */ });
  return true; // 비동기 응답
});

// SW 기동 시마다 (설치/시작 외의 재기동 포함) 알람과 배지 색 보장
ensureAlarms().catch(() => {});
isGlobalEnabled()
  .then((enabled) => chrome.action.setBadgeBackgroundColor({ color: enabled ? BADGE_COLOR : BADGE_OFF_COLOR }))
  .catch(() => {});
