// data-utils.js — 데이터 스키마, 검증/정규화, 마이그레이션, 동기화 병합
// DOM 비의존: 페이지 / content script / service worker 공용.
//
// ── 스키마 (schemaVersion 2) ─────────────────────────────────────────
// storage.local
//   keywordDataArray : Item[]
//   groupData        : { groups: [{ id, name, collapsed, itemIds: string[] }],
//                        ungroupedIds: string[], updatedAt: number }
//   deletedItems     : { [itemId]: deletedAtMs }   (동기화용 삭제 기록)
//   alertEnabled     : boolean (기본 true)
//   globalEnabled    : boolean (기본 true)  — 전체 켜기/끄기
//   excludedSites    : string[] (호스트 패턴, 기본 ['youtube.com'])
//   autoSyncEnabled, lastSyncTime, localDirty, firebaseUser, lang
//   schemaVersion    : 2
//
// Item
//   id, title, description,
//   conditionKeywords: string[], conditionMode: 'auto'|'any'|'all'|'min', conditionMin: int>=1,
//   listKeywords: string[], keywordNotes: { [keyword]: note },
//   highlightColor, enabled, ignoreCap, ignoreSpace,
//   matchMode: 'partial'|'word'|'prefix',
//   sites: string[]  (비어 있으면 모든 사이트),
//   source?: { url, index }   (URL 구독 리스트),
//   isDefault?: true, updatedAt: number
const DataUtils = (() => {
  const SCHEMA_VERSION = 2;
  const DEFAULT_COLOR = '#E61E2B';
  const MAX_TITLE = 50;
  const MAX_DESC = 500;
  const MAX_KEYWORDS = 500;
  const MAX_KEYWORD_LEN = 100;
  const MAX_NOTE_LEN = 200;
  const MAX_SITES = 50;
  const TOMBSTONE_TTL = 90 * 24 * 60 * 60 * 1000;

  const MATCH_MODES = ['partial', 'word', 'prefix'];
  const CONDITION_MODES = ['auto', 'any', 'all', 'min'];

  const SETTINGS_DEFAULTS = {
    alertEnabled: true,
    globalEnabled: true,
    excludedSites: ['youtube.com'],
    autoSyncEnabled: false
  };

  // 백업/복원 대상 (토큰 등 민감 정보 제외)
  const BACKUP_KEYS = ['keywordDataArray', 'groupData', 'alertEnabled', 'globalEnabled', 'excludedSites', 'lang', 'autoSyncEnabled'];
  // 클라우드 동기화 대상
  const SYNC_KEYS = ['keywordDataArray', 'groupData', 'deletedItems'];

  // ── 기본 유틸 ──────────────────────────────────────────────
  function genId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return 'i_' + crypto.randomUUID();
    return 'i_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }

  function isValidId(id) {
    return typeof id === 'string' && /^[\w-]{1,80}$/.test(id);
  }

  function sanitizeColor(color) {
    return typeof color === 'string' && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)
      ? color
      : DEFAULT_COLOR;
  }

  function touch(item) {
    item.updatedAt = Date.now();
    return item;
  }

  // ── 사이트 패턴 ───────────────────────────────────────────
  // 'https://www.Example.com/path' → 'example.com', '*.example.com' → 'example.com'
  function normalizeHost(input) {
    if (typeof input !== 'string') return '';
    let s = input.trim().toLowerCase();
    if (!s) return '';
    try {
      if (/^[a-z][a-z0-9+.-]*:\/\//.test(s)) s = new URL(s).hostname;
    } catch (e) {
      return '';
    }
    s = s.replace(/^\*\./, '').replace(/^www\./, '').replace(/[/:].*$/, '').replace(/\.$/, '');
    return /^[a-z0-9.-]+$/.test(s) ? s : '';
  }

  // hostname이 패턴(도메인 또는 그 하위 도메인)에 해당하는지
  function hostMatches(hostname, patterns) {
    const host = normalizeHost(hostname);
    if (!host || !Array.isArray(patterns)) return false;
    return patterns.some((p) => {
      const pat = normalizeHost(p);
      return pat && (host === pat || host.endsWith('.' + pat));
    });
  }

  function _siteList(value) {
    const list = Array.isArray(value)
      ? value
      : (typeof value === 'string' ? value.split(/[,\n]/) : []);
    return [...new Set(list.map(normalizeHost).filter(Boolean))].slice(0, MAX_SITES);
  }

  // ── 조건 키워드 규칙 ──────────────────────────────────────
  // auto: 1개면 그 키워드 포함, 2개 이상이면 그중 2개 이상 포함 (기존 동작)
  function conditionMet(matched, total, mode, min) {
    if (total === 0) return true;
    switch (mode) {
      case 'any': return matched >= 1;
      case 'all': return matched === total;
      case 'min': return matched >= Math.min(Math.max(1, min | 0), total);
      default: return total === 1 ? matched === 1 : matched >= 2;
    }
  }

  // 키워드 메모/카운트 조회용 정규화 키
  function canonicalKeyword(text, ignoreCap, ignoreSpace) {
    let s = String(text);
    if (ignoreSpace) s = s.replace(/\s+/g, '');
    if (ignoreCap) s = s.toLowerCase();
    return s;
  }

  // ── 키워드 메모 텍스트 <-> 객체 ("키워드 | 메모" 한 줄에 하나) ──
  function parseNotes(text) {
    const notes = {};
    String(text || '').split('\n').forEach((line) => {
      const i = line.indexOf('|');
      if (i < 0) return;
      const kw = line.slice(0, i).trim();
      const note = line.slice(i + 1).trim();
      if (kw && note) notes[kw.slice(0, MAX_KEYWORD_LEN)] = note.slice(0, MAX_NOTE_LEN);
    });
    return notes;
  }

  function formatNotes(notes) {
    return Object.entries(notes || {}).map(([k, v]) => `${k} | ${v}`).join('\n');
  }

  // ── 항목 정규화 ──────────────────────────────────────────
  function _keywordArray(value) {
    if (!Array.isArray(value)) return null;
    const seen = new Set();
    return value
      .filter((kw) => typeof kw === 'string' || (typeof kw === 'number' && Number.isFinite(kw)))
      .map((kw) => String(kw).trim().slice(0, MAX_KEYWORD_LEN))
      .filter((kw) => kw && !seen.has(kw) && seen.add(kw));
  }

  function _notes(value, keywords) {
    const out = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
    const allowed = new Set(keywords);
    Object.entries(value).forEach(([k, v]) => {
      const kw = String(k).trim();
      if (allowed.has(kw) && typeof v === 'string' && v.trim()) out[kw] = v.trim().slice(0, MAX_NOTE_LEN);
    });
    return out;
  }

  // 외부 입력 항목 정규화. 실패 시 { error: 'invalid'|'title'|'titleLength'|'keywords'|'keywordsLength' }
  // opts.trusted: 복원/동기화/자체 저장 데이터 → id, updatedAt, isDefault, source 유지
  function normalizeItem(raw, opts = {}) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { error: 'invalid' };
    if (typeof raw.title !== 'string' || !raw.title.trim()) return { error: 'title' };
    if (raw.title.trim().length > MAX_TITLE) return { error: 'titleLength' };

    const conditionKeywords = _keywordArray(raw.conditionKeywords ?? []);
    const listKeywords = _keywordArray(raw.listKeywords);
    if (!conditionKeywords || !listKeywords) return { error: 'keywords' };
    if (listKeywords.length > MAX_KEYWORDS) return { error: 'keywordsLength' };

    const trusted = opts.trusted === true;
    const item = {
      id: trusted && isValidId(raw.id) ? raw.id : genId(),
      title: raw.title.trim(),
      description: typeof raw.description === 'string' ? raw.description.slice(0, MAX_DESC) : '',
      conditionKeywords,
      conditionMode: CONDITION_MODES.includes(raw.conditionMode) ? raw.conditionMode : 'auto',
      conditionMin: Math.max(1, Math.min(MAX_KEYWORDS, parseInt(raw.conditionMin, 10) || 1)),
      listKeywords,
      keywordNotes: _notes(raw.keywordNotes, listKeywords),
      highlightColor: sanitizeColor(raw.highlightColor),
      // 신뢰 출처에서 enabled 필드가 없으면 켜짐 (구버전 content script는 '=== false'만 끔으로 처리)
      enabled: raw.enabled === true || (trusted && raw.enabled === undefined),
      ignoreCap: raw.ignoreCap === true,
      ignoreSpace: raw.ignoreSpace === true,
      matchMode: MATCH_MODES.includes(raw.matchMode) ? raw.matchMode : 'partial',
      sites: _siteList(raw.sites),
      updatedAt: trusted && Number.isFinite(raw.updatedAt) ? raw.updatedAt : Date.now()
    };
    if (trusted && raw.isDefault === true) item.isDefault = true;
    if (trusted && raw.source && typeof raw.source.url === 'string' && /^https:\/\//i.test(raw.source.url)) {
      item.source = { url: raw.source.url, index: Math.max(0, parseInt(raw.source.index, 10) || 0) };
    }
    return { item };
  }

  // ── 그룹 정규화 (구버전 itemIndices/ungroupedIndices도 수용) ──
  function normalizeGroupData(groupData, items) {
    const ids = items.map((it) => it.id);
    const idSet = new Set(ids);
    const seen = new Set();
    const resolve = (list, legacyList) => {
      let src = Array.isArray(list) ? list : null;
      if (!src && Array.isArray(legacyList)) {
        src = legacyList.map((i) => (Number.isInteger(i) ? ids[i] : undefined));
      }
      return (src || []).filter((id) => {
        if (!idSet.has(id) || seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    };

    const src = groupData && typeof groupData === 'object' ? groupData : {};
    const groupIds = new Set();
    const groups = (Array.isArray(src.groups) ? src.groups : [])
      .filter((g) => g && typeof g === 'object')
      .map((g, n) => {
        let id = isValidId(g.id) ? g.id : `g_${Date.now().toString(36)}_${n}`;
        while (groupIds.has(id)) id += '_';
        groupIds.add(id);
        return {
          id,
          name: typeof g.name === 'string' && g.name.trim() ? g.name.slice(0, 30) : 'Group',
          collapsed: g.collapsed === true,
          itemIds: resolve(g.itemIds, g.itemIndices)
        };
      });
    const ungroupedIds = resolve(src.ungroupedIds, src.ungroupedIndices);
    ids.forEach((id) => { if (!seen.has(id)) { seen.add(id); ungroupedIds.push(id); } });
    return {
      groups,
      ungroupedIds,
      updatedAt: Number.isFinite(src.updatedAt) ? src.updatedAt : 0
    };
  }

  // 신뢰 출처 전체 정규화: 잘못된 항목 제거, id 중복 해소, groupData 보정
  // (구버전 인덱스 기반 groupData는 정규화 전 원본 배열 기준으로 해석)
  function normalizeDataset(keywordDataArray, groupData) {
    const rawArr = Array.isArray(keywordDataArray) ? keywordDataArray : [];
    const usedIds = new Set();
    const byOldIndex = [];
    const items = [];
    rawArr.forEach((raw) => {
      const { item } = normalizeItem(raw, { trusted: true });
      if (item) {
        while (usedIds.has(item.id)) item.id = genId();
        usedIds.add(item.id);
        items.push(item);
      }
      byOldIndex.push(item ? item.id : undefined);
    });

    let gd = groupData;
    const isLegacy = gd && typeof gd === 'object' && (
      (!Array.isArray(gd.ungroupedIds) && Array.isArray(gd.ungroupedIndices)) ||
      (Array.isArray(gd.groups) && gd.groups.some((g) => g && !Array.isArray(g.itemIds) && Array.isArray(g.itemIndices)))
    );
    if (isLegacy) {
      // 구버전: 인덱스를 원본 배열 기준 id로 변환
      const mapIdx = (list) => (Array.isArray(list) ? list : []).map((i) => byOldIndex[i]).filter(Boolean);
      gd = {
        groups: (gd.groups || []).map((g) => ({ ...g, itemIds: Array.isArray(g.itemIds) ? g.itemIds : mapIdx(g.itemIndices) })),
        ungroupedIds: Array.isArray(gd.ungroupedIds) ? gd.ungroupedIds : mapIdx(gd.ungroupedIndices),
        updatedAt: gd.updatedAt
      };
    }
    return { keywordDataArray: items, groupData: normalizeGroupData(gd, items) };
  }

  // 저장소 상태를 최신 스키마로 → 저장할 객체 반환 (변경 없으면 null)
  function migrateStorage(res) {
    if (res.schemaVersion === SCHEMA_VERSION) return null;
    const ds = normalizeDataset(res.keywordDataArray, res.groupData);
    const out = {
      keywordDataArray: ds.keywordDataArray,
      groupData: ds.groupData,
      schemaVersion: SCHEMA_VERSION
    };
    // 기존 manifest에 하드코딩돼 있던 YouTube 제외를 설정으로 이전
    if (!Array.isArray(res.excludedSites)) out.excludedSites = SETTINGS_DEFAULTS.excludedSites.slice();
    if (!res.deletedItems || typeof res.deletedItems !== 'object') out.deletedItems = {};
    return out;
  }

  // 그룹 조회: itemId → group
  function buildGroupLookup(groupData) {
    const map = new Map();
    ((groupData && groupData.groups) || []).forEach((g) => {
      (g.itemIds || []).forEach((id) => map.set(id, g));
    });
    return map;
  }

  // ── 동기화 병합 ──────────────────────────────────────────
  // 항목: id별 updatedAt 최신 우선, 삭제 기록이 더 최신이면 제거
  // 그룹: groupData.updatedAt 최신 쪽 채택 후 병합 결과에 맞게 보정
  // a 쪽 순서를 우선 유지하고 b에만 있는 항목은 뒤에 추가
  function mergeDatasets(a, b) {
    const now = Date.now();
    const deletedItems = {};
    [a.deletedItems, b.deletedItems].forEach((d) => {
      Object.entries(d || {}).forEach(([id, ts]) => {
        if (Number.isFinite(ts) && now - ts < TOMBSTONE_TTL) {
          deletedItems[id] = Math.max(deletedItems[id] || 0, ts);
        }
      });
    });

    const A = normalizeDataset(a.keywordDataArray, a.groupData);
    const B = normalizeDataset(b.keywordDataArray, b.groupData);

    const order = [];
    const byId = new Map();
    [...A.keywordDataArray, ...B.keywordDataArray].forEach((item) => {
      const cur = byId.get(item.id);
      if (!cur) {
        order.push(item.id);
        byId.set(item.id, item);
      } else if (item.updatedAt > cur.updatedAt) {
        byId.set(item.id, item);
      }
    });
    const items = order
      .map((id) => byId.get(id))
      .filter((item) => !(deletedItems[item.id] >= item.updatedAt));

    const gdA = a.groupData ? A.groupData : null;
    const gdB = b.groupData ? B.groupData : null;
    let gd = gdA || gdB;
    if (gdA && gdB) gd = gdB.updatedAt > gdA.updatedAt ? gdB : gdA;
    const groupData = normalizeGroupData(gd, items);
    groupData.updatedAt = Math.max(gdA ? gdA.updatedAt : 0, gdB ? gdB.updatedAt : 0);

    return { keywordDataArray: items, groupData, deletedItems };
  }

  // 동기화 대상 데이터 비교용 지문
  function datasetFingerprint(ds) {
    return JSON.stringify([ds.keywordDataArray || [], ds.groupData || null, ds.deletedItems || {}]);
  }

  return {
    SCHEMA_VERSION, DEFAULT_COLOR, MAX_TITLE, MAX_KEYWORDS, MATCH_MODES, CONDITION_MODES,
    SETTINGS_DEFAULTS, BACKUP_KEYS, SYNC_KEYS,
    genId, isValidId, sanitizeColor, touch,
    normalizeHost, hostMatches, conditionMet, canonicalKeyword, parseNotes, formatNotes,
    normalizeItem, normalizeGroupData, normalizeDataset, migrateStorage, buildGroupLookup,
    mergeDatasets, datasetFingerprint
  };
})();

if (typeof module !== 'undefined') module.exports = DataUtils;
