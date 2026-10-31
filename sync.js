// sync.js — Firestore 동기화 모듈 (REST API)
const Sync = (() => {
  const SYNC_KEYS = ['keywordDataArray', 'groupData'];
  let _autoSyncListener = null;
  let _debounceTimer = null;
  let _isPulling = false;

  function _firestoreUrl(uid, fieldMask) {
    const base = `https://firestore.googleapis.com/v1/projects/${FIREBASE_CONFIG.projectId}/databases/(default)/documents/users/${uid}`;
    if (fieldMask) {
      return `${base}?mask.fieldPaths=${fieldMask}`;
    }
    return base;
  }

  // local 데이터 → Firestore PATCH
  async function pushToCloud() {
    const token = await FirebaseAuth.getValidToken();
    if (!token) throw new Error('not_logged_in');

    const user = await FirebaseAuth.getCurrentUser();
    const localData = await _getLocalSyncData();
    const now = Date.now();

    const res = await fetch(`${_firestoreUrl(user.uid)}?updateMask.fieldPaths=data&updateMask.fieldPaths=updatedAt&updateMask.fieldPaths=version`, {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        fields: {
          data: { stringValue: JSON.stringify(localData) },
          updatedAt: { integerValue: String(now) },
          version: { stringValue: '2.0' }
        }
      })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || 'Push failed');
    }

    await chrome.storage.local.set({ lastSyncTime: now });
    return now;
  }

  // Firestore → local 다운로드
  async function pullFromCloud() {
    const token = await FirebaseAuth.getValidToken();
    if (!token) throw new Error('not_logged_in');

    const user = await FirebaseAuth.getCurrentUser();
    const res = await fetch(_firestoreUrl(user.uid), {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (res.status === 404) {
      throw new Error('no_remote');
    }

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || 'Pull failed');
    }

    const doc = await res.json();
    if (!doc.fields || !doc.fields.data) {
      throw new Error('no_remote');
    }

    const remoteData = JSON.parse(doc.fields.data.stringValue);
    const remoteTime = parseInt(doc.fields.updatedAt?.integerValue || '0', 10);

    _isPulling = true;
    await new Promise((resolve) => {
      const setData = {};
      SYNC_KEYS.forEach((key) => {
        if (remoteData[key] !== undefined) {
          setData[key] = remoteData[key];
        }
      });
      setData.lastSyncTime = remoteTime;
      chrome.storage.local.set(setData, resolve);
    });

    // 짧은 딜레이 후 플래그 해제 (onChanged 이벤트가 처리된 후)
    setTimeout(() => { _isPulling = false; }, 500);
    return remoteTime;
  }

  // remote updatedAt만 조회 (field mask)
  async function getRemoteStatus() {
    const token = await FirebaseAuth.getValidToken();
    if (!token) return { status: 'not_logged_in' };

    const user = await FirebaseAuth.getCurrentUser();
    const res = await fetch(_firestoreUrl(user.uid, 'updatedAt'), {
      headers: { 'Authorization': `Bearer ${token}` }
    });

    if (res.status === 404) {
      return { status: 'no_remote', remoteTime: 0 };
    }

    if (!res.ok) {
      return { status: 'error' };
    }

    const doc = await res.json();
    const remoteTime = parseInt(doc.fields?.updatedAt?.integerValue || '0', 10);
    return { status: 'ok', remoteTime };
  }

  // 동기화 상태 확인
  async function checkSyncStatus() {
    const user = await FirebaseAuth.getCurrentUser();
    if (!user) return 'not_logged_in';

    const remote = await getRemoteStatus();
    if (remote.status === 'not_logged_in') return 'not_logged_in';
    if (remote.status === 'no_remote') return 'no_remote';
    if (remote.status === 'error') return 'error';

    const localTime = await new Promise((resolve) => {
      chrome.storage.local.get('lastSyncTime', (res) => resolve(res.lastSyncTime || 0));
    });

    if (remote.remoteTime > localTime) return 'remote_newer';
    if (remote.remoteTime < localTime) return 'local_newer';
    return 'in_sync';
  }

  // 자동 동기화 시작
  function startAutoSync() {
    if (_autoSyncListener) return;

    _autoSyncListener = (changes) => {
      if (_isPulling) return;

      const hasSyncKey = SYNC_KEYS.some((key) => key in changes);
      if (!hasSyncKey) return;

      if (_debounceTimer) clearTimeout(_debounceTimer);
      _debounceTimer = setTimeout(async () => {
        try {
          await pushToCloud();
        } catch (e) {
          console.warn('Auto sync failed:', e.message);
        }
      }, 3000);
    };

    chrome.storage.onChanged.addListener(_autoSyncListener);
  }

  // 자동 동기화 중지
  function stopAutoSync() {
    if (_autoSyncListener) {
      chrome.storage.onChanged.removeListener(_autoSyncListener);
      _autoSyncListener = null;
    }
    if (_debounceTimer) {
      clearTimeout(_debounceTimer);
      _debounceTimer = null;
    }
  }

  // 로컬 동기화 대상 데이터 읽기
  function _getLocalSyncData() {
    return new Promise((resolve) => {
      chrome.storage.local.get(SYNC_KEYS, (res) => {
        const data = {};
        SYNC_KEYS.forEach((key) => {
          if (res[key] !== undefined) data[key] = res[key];
        });
        resolve(data);
      });
    });
  }

  return { pushToCloud, pullFromCloud, getRemoteStatus, checkSyncStatus, startAutoSync, stopAutoSync };
})();
