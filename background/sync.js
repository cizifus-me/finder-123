// sync.js — Firestore 동기화 모듈 (REST API, 병합 기반, 청크 저장)
// service worker에서 실행된다 (페이지는 chrome.runtime 메시지로 요청).
// getStatus()/isLocalEdit()는 페이지에서 직접 호출해도 안전하다.
//
// ── Firestore 구조 ─────────────────────────────────────────
//   users/{uid}                : updatedAt(int), version(string), chunkCount(int), writeId(string)
//   users/{uid}/chunks/c{i}    : data(string ≤ CHUNK_SIZE), writeId(string), index(int)
//   payload = JSON.stringify({ keywordDataArray, groupData, deletedItems }) 를 청크로 분할
//   (구버전 v2.0: users/{uid}.data 에 payload 전체 — 읽기만 지원, 다음 쓰기에서 새 구조로 교체)
//
// ── 로컬 상태 키 ───────────────────────────────────────────
//   lastSyncTime  — 마지막으로 서버와 일치시킨 시점의 서버 updatedAt
//   localDirty    — lastSyncTime 이후 로컬에서 동기화 대상 데이터가 바뀌었는지
//   lastSyncStamp — 동기화 기원 쓰기 표식 (lastSyncTime 값이 그대로여도 편집으로 오인하지 않게)
const Sync = (() => {
  const SYNC_KEYS = DataUtils.SYNC_KEYS;
  const CHUNK_SIZE = 250000;
  const MAX_COMMIT_BYTES = 9.5 * 1024 * 1024; // Firestore 요청 한도 10MiB
  const REQUEST_TIMEOUT = 20000;
  const API_BASE = 'https://firestore.googleapis.com/v1/';

  function _dbPath() {
    return `projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents`;
  }

  function _userDocName(uid) {
    return `${_dbPath()}/users/${uid}`;
  }

  function _chunkDocName(uid, i) {
    return `${_userDocName(uid)}/chunks/c${i}`;
  }

  function _docUrl(name, query = '') {
    // uid 등 경로 세그먼트 인코딩 ('/'는 유지)
    const path = name.split('/').map((s) => (s === '(default)' ? s : encodeURIComponent(s))).join('/');
    return `${API_BASE}${path}${query ? '?' + query : ''}`;
  }

  function _err(code, extra) {
    const e = new Error(code);
    e.code = code;
    if (extra) Object.assign(e, extra);
    return e;
  }

  function _storageGet(keys) {
    return chrome.storage.local.get(keys);
  }

  function _storageSet(data) {
    return chrome.storage.local.set(data);
  }

  function _stamp() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // ── 인증 ────────────────────────────────────────────────
  // 네트워크 오류로 토큰 갱신이 실패하면 로그아웃이 아니라 'auth_unavailable' 오류
  async function _auth() {
    const user = await FirebaseAuth.getCurrentUser();
    if (!user || !user.uid) throw _err('not_logged_in');
    const token = await FirebaseAuth.getValidToken();
    if (!token) {
      const still = await FirebaseAuth.getCurrentUser();
      throw _err(still ? 'auth_unavailable' : 'not_logged_in');
    }
    return { token, uid: user.uid };
  }

  // ── HTTP ────────────────────────────────────────────────
  async function _request(auth, url, opts = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT);
    let res;
    try {
      res = await fetch(url, {
        method: opts.method || 'GET',
        headers: {
          'Authorization': `Bearer ${auth.token}`,
          ...(opts.body ? { 'Content-Type': 'application/json' } : {})
        },
        body: opts.body,
        cache: 'no-store',
        signal: ctrl.signal
      });
    } catch (e) {
      throw _err(ctrl.signal.aborted ? 'timeout' : 'network');
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 404 && opts.allow404) return null;
    let body = null;
    try {
      body = await res.json();
    } catch (e) {
      body = null;
    }
    if (!res.ok) {
      const status = body && body.error && body.error.status;
      if (res.status === 409 || status === 'FAILED_PRECONDITION' || status === 'ABORTED' || status === 'ALREADY_EXISTS' ||
          (opts.notFoundIsConflict && res.status === 404)) {
        throw _err('conflict', { httpStatus: res.status });
      }
      if (res.status === 401 || res.status === 403) throw _err('permission_denied', { httpStatus: res.status });
      throw _err(`http_${res.status}`, { httpStatus: res.status, detail: body && body.error && body.error.message });
    }
    if (!body) throw _err('bad_response');
    return body;
  }

  function _int(field) {
    if (!field) return 0;
    const n = parseInt(field.integerValue ?? field.doubleValue ?? '0', 10);
    return Number.isFinite(n) ? n : 0;
  }

  function _str(field) {
    return field && typeof field.stringValue === 'string' ? field.stringValue : null;
  }

  function _parsePayload(text) {
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw _err('remote_corrupted');
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw _err('remote_corrupted');
    return {
      keywordDataArray: Array.isArray(data.keywordDataArray) ? data.keywordDataArray : [],
      groupData: data.groupData && typeof data.groupData === 'object' ? data.groupData : undefined,
      deletedItems: data.deletedItems && typeof data.deletedItems === 'object' && !Array.isArray(data.deletedItems)
        ? data.deletedItems
        : {}
    };
  }

  // 메인 문서 → 메타 ({ exists, updatedAt, updateTime, chunkCount, writeId, legacyData })
  function _readMeta(doc) {
    if (!doc) return { exists: false, updatedAt: 0, chunkCount: 0 };
    const f = doc.fields || {};
    return {
      exists: true,
      updateTime: doc.updateTime || null,
      updatedAt: _int(f.updatedAt),
      chunkCount: Math.max(0, _int(f.chunkCount)),
      writeId: _str(f.writeId),
      legacyData: _str(f.data)
    };
  }

  // 원격 읽기 → { meta, data | null }  (data null = 서버에 동기화 데이터 없음)
  async function _readRemote(auth, attempt = 0) {
    const doc = await _request(auth, _docUrl(_userDocName(auth.uid)), { allow404: true });
    const meta = _readMeta(doc);
    if (!meta.exists) return { meta, data: null };

    // 구버전(v2.0) 문서: data 필드에 전체 payload
    // (새 구조 쓰기는 문서 전체를 교체하므로 data가 남아 있으면 구버전 클라이언트가 더 나중에 쓴 것)
    if (meta.legacyData !== null) return { meta, data: _parsePayload(meta.legacyData) };
    if (!meta.chunkCount || !meta.writeId) return { meta, data: null };

    const chunks = await Promise.all(
      Array.from({ length: meta.chunkCount }, (_, i) =>
        _request(auth, _docUrl(_chunkDocName(auth.uid, i)), { allow404: true }))
    );
    const consistent = chunks.every((c) => c && c.fields && _str(c.fields.writeId) === meta.writeId && _str(c.fields.data) !== null);
    if (!consistent) {
      // 다른 기기가 쓰는 도중에 읽었을 수 있음 → 한 번 재시도
      if (attempt < 1) {
        await new Promise((r) => setTimeout(r, 500));
        return _readRemote(auth, attempt + 1);
      }
      throw _err('remote_inconsistent');
    }
    return { meta, data: _parsePayload(chunks.map((c) => c.fields.data.stringValue).join('')) };
  }

  // payload 분할 (서로게이트 쌍이 청크 경계에서 쪼개지지 않게)
  function _split(text) {
    const out = [];
    let i = 0;
    while (i < text.length) {
      let end = Math.min(i + CHUNK_SIZE, text.length);
      const code = text.charCodeAt(end - 1);
      if (end < text.length && code >= 0xd800 && code <= 0xdbff) end -= 1;
      out.push(text.slice(i, end));
      i = end;
    }
    if (!out.length) out.push('');
    return out;
  }

  // 원자적 쓰기 (documents:commit). meta: 읽을 때의 원격 메타 (precondition + 오래된 청크 삭제용)
  async function _writeRemote(auth, dataset, meta) {
    const payload = JSON.stringify({
      keywordDataArray: dataset.keywordDataArray,
      groupData: dataset.groupData,
      deletedItems: dataset.deletedItems || {}
    });
    const parts = _split(payload);
    const writeId = (crypto.randomUUID ? crypto.randomUUID() : _stamp() + _stamp());
    // 서버 updatedAt은 항상 증가 (기기 간 시계 차이 대비)
    const updatedAt = Math.max(Date.now(), (meta.updatedAt || 0) + 1);

    const writes = parts.map((data, i) => ({
      update: {
        name: _chunkDocName(auth.uid, i),
        fields: {
          data: { stringValue: data },
          writeId: { stringValue: writeId },
          index: { integerValue: String(i) }
        }
      }
    }));
    // 메인 문서는 updateMask 없이 전체 교체 → 구버전 data 필드 제거
    writes.push({
      update: {
        name: _userDocName(auth.uid),
        fields: {
          updatedAt: { integerValue: String(updatedAt) },
          version: { stringValue: chrome.runtime.getManifest().version },
          chunkCount: { integerValue: String(parts.length) },
          writeId: { stringValue: writeId }
        }
      },
      // 읽은 뒤 다른 기기가 썼으면 실패 → 호출 측이 다시 읽고 병합
      currentDocument: meta.exists && meta.updateTime ? { updateTime: meta.updateTime } : { exists: false }
    });
    for (let i = parts.length; i < (meta.chunkCount || 0); i++) {
      writes.push({ delete: _chunkDocName(auth.uid, i) });
    }

    const body = JSON.stringify({ writes });
    if (new TextEncoder().encode(body).length > MAX_COMMIT_BYTES || writes.length > 500) {
      throw _err('too_large');
    }
    await _request(auth, `${API_BASE}${_dbPath()}:commit`, { method: 'POST', body, notFoundIsConflict: true });
    return updatedAt;
  }

  function _localDataset(local) {
    return { keywordDataArray: local.keywordDataArray, groupData: local.groupData, deletedItems: local.deletedItems };
  }

  const _fp = (ds) => DataUtils.datasetFingerprint(ds);

  // 원격 정규화 데이터 (병합 함수의 만료 tombstone 정리 포함)
  function _normalizeRemote(data) {
    return DataUtils.mergeDatasets(data, {});
  }

  // id 없는 구버전 데이터는 읽을 때마다 새 id가 생기므로 한 번만 정규화해 고정
  function _stableRemote(data) {
    const ds = DataUtils.normalizeDataset(data.keywordDataArray, data.groupData);
    return {
      keywordDataArray: ds.keywordDataArray,
      groupData: data.groupData ? ds.groupData : undefined,
      deletedItems: data.deletedItems
    };
  }

  function _itemSignature(it) {
    return JSON.stringify([it.title, it.listKeywords, it.conditionKeywords]);
  }

  // 같은 리스트가 기기마다 다른 id를 가진 경우(구버전 → v2 마이그레이션, 기본 샘플 등)
  // 내용(제목+키워드)이 같고 서로 상대 쪽에 없는 id면 로컬 id를 원격 id로 맞춘다 → 중복 방지
  function _reconcileIds(localDs, remoteDs) {
    const L = DataUtils.normalizeDataset(localDs.keywordDataArray, localDs.groupData);
    const deleted = { ...(localDs.deletedItems || {}), ...(remoteDs.deletedItems || {}) };
    const localIds = new Set(L.keywordDataArray.map((it) => it.id));
    const remoteIds = new Set(remoteDs.keywordDataArray.map((it) => it.id));
    const candidates = new Map(); // signature → [remote id]
    remoteDs.keywordDataArray.forEach((it) => {
      if (localIds.has(it.id) || deleted[it.id]) return;
      const sig = _itemSignature(it);
      if (!candidates.has(sig)) candidates.set(sig, []);
      candidates.get(sig).push(it.id);
    });
    if (!candidates.size) return localDs;

    const idMap = new Map();
    L.keywordDataArray.forEach((it) => {
      if (remoteIds.has(it.id) || deleted[it.id]) return;
      const list = candidates.get(_itemSignature(it));
      if (list && list.length) idMap.set(it.id, list.shift());
    });
    if (!idMap.size) return localDs;

    const mapId = (id) => idMap.get(id) || id;
    return {
      keywordDataArray: L.keywordDataArray.map((it) => (idMap.has(it.id) ? { ...it, id: mapId(it.id) } : it)),
      groupData: localDs.groupData
        ? {
          ...L.groupData,
          groups: L.groupData.groups.map((g) => ({ ...g, itemIds: g.itemIds.map(mapId) })),
          ungroupedIds: L.groupData.ungroupedIds.map(mapId)
        }
        : undefined,
      deletedItems: localDs.deletedItems
    };
  }

  // ── 병합 동기화 ─────────────────────────────────────────
  // 반환: 'in_sync' | 'pending' (동기화 도중 로컬이 바뀐 경우)
  async function syncNow() {
    const auth = await _auth();
    for (let attempt = 0; attempt < 3; attempt++) {
      const remote = await _readRemote(auth);
      const local = await _storageGet(SYNC_KEYS);
      const localDs = _localDataset(local);
      const localFp = _fp(localDs);

      // 원격을 a로 둬서 순서/동률은 서버 쪽을 따름 → 기기 간 순서 차이로 업로드가 반복되지 않고 수렴
      const remoteDs = remote.data ? _stableRemote(remote.data) : null;
      const merged = DataUtils.mergeDatasets(remoteDs || {}, remoteDs ? _reconcileIds(localDs, remoteDs) : localDs);
      const mergedFp = _fp(merged);

      let syncedAt = remote.meta.updatedAt;
      if (!remote.data || mergedFp !== _fp(remote.data)) {
        try {
          syncedAt = await _writeRemote(auth, merged, remote.meta);
        } catch (e) {
          if (e.code === 'conflict' && attempt < 2) continue; // 다른 기기가 먼저 씀 → 다시 읽고 병합
          throw e;
        }
      }

      // 로컬 반영: 읽은 뒤 사용자가 편집했으면 덮어쓰지 않음 (dirty 유지 → 다음 동기화에서 병합)
      const now = await _storageGet(SYNC_KEYS);
      if (_fp(_localDataset(now)) !== localFp) {
        await _storageSet({ lastSyncTime: syncedAt, lastSyncStamp: _stamp(), localDirty: true });
        return 'pending';
      }
      const update = { lastSyncTime: syncedAt, lastSyncStamp: _stamp(), localDirty: false };
      if (mergedFp !== localFp) {
        update.keywordDataArray = merged.keywordDataArray;
        update.groupData = merged.groupData;
        update.deletedItems = merged.deletedItems;
      }
      await _storageSet(update);

      // set 이후에 끼어든 편집 확인
      const after = await _storageGet(SYNC_KEYS);
      if (_fp(_localDataset(after)) !== mergedFp) {
        await _storageSet({ localDirty: true });
        return 'pending';
      }
      return 'in_sync';
    }
    throw _err('conflict');
  }

  // ── 강제 업로드: 이 기기 데이터로 서버를 덮어씀 ─────────
  // 다른 기기에서도 결과가 그대로 반영되도록
  //  - 서버에만 있는 항목은 삭제 기록 추가
  //  - 서버 쪽이 같거나 더 최신인 항목/그룹은 updatedAt을 올려 이 기기 버전이 이기게 함
  async function forceUpload() {
    const auth = await _auth();
    for (let attempt = 0; attempt < 3; attempt++) {
      const remote = await _readRemote(auth);
      const local = await _storageGet(SYNC_KEYS);
      const localFp = _fp(_localDataset(local));
      const now = Date.now();

      const base = DataUtils.mergeDatasets(_localDataset(local), {}); // 로컬 정규화 + tombstone 정리
      const ds = {
        keywordDataArray: base.keywordDataArray,
        groupData: base.groupData,
        deletedItems: { ...base.deletedItems }
      };
      if (remote.data) {
        const r = _normalizeRemote(remote.data);
        const localIds = new Set(ds.keywordDataArray.map((it) => it.id));
        const remoteById = new Map(r.keywordDataArray.map((it) => [it.id, it]));
        r.keywordDataArray.forEach((it) => {
          if (!localIds.has(it.id)) ds.deletedItems[it.id] = Math.max(now, it.updatedAt + 1);
        });
        ds.keywordDataArray.forEach((it) => {
          const rv = remoteById.get(it.id);
          if (rv && rv.updatedAt >= it.updatedAt && JSON.stringify(rv) !== JSON.stringify(it)) {
            it.updatedAt = Math.max(now, rv.updatedAt + 1);
          }
        });
        // 로컬에 존재하는 항목의 오래된 삭제 기록은 제거
        localIds.forEach((id) => { delete ds.deletedItems[id]; });
        if (r.groupData && r.groupData.updatedAt >= ds.groupData.updatedAt) {
          ds.groupData.updatedAt = Math.max(now, r.groupData.updatedAt + 1);
        }
      }

      let syncedAt;
      try {
        syncedAt = await _writeRemote(auth, ds, remote.meta);
      } catch (e) {
        if (e.code === 'conflict' && attempt < 2) continue;
        throw e;
      }

      const cur = await _storageGet(SYNC_KEYS);
      if (_fp(_localDataset(cur)) !== localFp) {
        await _storageSet({ lastSyncTime: syncedAt, lastSyncStamp: _stamp(), localDirty: true });
        return 'pending';
      }
      await _storageSet({
        keywordDataArray: ds.keywordDataArray,
        groupData: ds.groupData,
        deletedItems: ds.deletedItems,
        lastSyncTime: syncedAt,
        lastSyncStamp: _stamp(),
        localDirty: false
      });
      return 'in_sync';
    }
    throw _err('conflict');
  }

  // ── 강제 다운로드: 서버 데이터로 이 기기를 덮어씀 ───────
  async function forceDownload() {
    const auth = await _auth();
    const remote = await _readRemote(auth);
    if (!remote.data) throw _err('no_remote');
    const ds = _normalizeRemote(remote.data);
    await _storageSet({
      keywordDataArray: ds.keywordDataArray,
      groupData: ds.groupData,
      deletedItems: ds.deletedItems,
      lastSyncTime: remote.meta.updatedAt,
      lastSyncStamp: _stamp(),
      localDirty: false
    });
    return 'in_sync';
  }

  // ── 상태 ────────────────────────────────────────────────
  // not_logged_in | no_remote | error | in_sync | pending
  async function getStatus() {
    let auth;
    try {
      auth = await _auth();
    } catch (e) {
      return e.code === 'not_logged_in' ? 'not_logged_in' : 'error';
    }
    try {
      const doc = await _request(auth, _docUrl(_userDocName(auth.uid), 'mask.fieldPaths=updatedAt&mask.fieldPaths=chunkCount&mask.fieldPaths=writeId'), { allow404: true });
      const meta = _readMeta(doc);
      // 구버전 문서는 data 필드를 마스크에서 뺐으므로 chunkCount 없음 → updatedAt으로 존재 판단
      if (!meta.exists || (!meta.chunkCount && !meta.updatedAt)) return 'no_remote';
      const { lastSyncTime = 0, localDirty = false } = await _storageGet(['lastSyncTime', 'localDirty']);
      if (localDirty || meta.updatedAt > lastSyncTime) return 'pending';
      return 'in_sync';
    } catch (e) {
      return 'error';
    }
  }

  // storage.onChanged 변경이 사용자 편집인지 판정 (동기화 기원 변경 제외)
  function isLocalEdit(changes) {
    if ('lastSyncTime' in changes || 'lastSyncStamp' in changes) return false;
    return SYNC_KEYS.some((key) => key in changes);
  }

  return {
    SYNC_KEYS, CHUNK_SIZE,
    syncNow, forceUpload, forceDownload, getStatus, isLocalEdit,
    // 하위 호환 (팝업 등 기존 호출부)
    checkSyncStatus: getStatus,
    // 테스트용
    _split
  };
})();

if (typeof module !== 'undefined') module.exports = Sync;
