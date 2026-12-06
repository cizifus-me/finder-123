// sync-page.js — 동기화 페이지 컨트롤러
// 실제 동기화는 모두 service worker가 수행 (chrome.runtime 메시지)
document.addEventListener('DOMContentLoaded', async () => {
  await window.i18nReady;

  // DOM 요소
  const loggedOutView = document.getElementById('loggedOutView');
  const loggedInView = document.getElementById('loggedInView');
  const signInBtn = document.getElementById('signInBtn');
  const logoutBtn = document.getElementById('logoutBtn');
  const syncNowBtn = document.getElementById('syncNowBtn');
  const uploadBtn = document.getElementById('uploadBtn');
  const downloadBtn = document.getElementById('downloadBtn');
  const autoSyncToggle = document.getElementById('autoSyncToggle');
  const autoSyncLabel = document.getElementById('autoSyncLabel');
  const userAvatar = document.getElementById('userAvatar');
  const userName = document.getElementById('userName');
  const userEmail = document.getElementById('userEmail');
  const syncStatusText = document.getElementById('syncStatusText');
  const syncStatusDot = document.querySelector('.sync-status-dot');
  const lastSyncTimeEl = document.getElementById('lastSyncTime');

  const actionButtons = [syncNowBtn, uploadBtn, downloadBtn];
  const { showToast, showConfirm } = UI;
  let busy = false;

  // SW 메시지 (SW 미응답/오류도 { ok: false }로 정규화)
  async function sendToSW(msg) {
    try {
      const res = await chrome.runtime.sendMessage(msg);
      return res || { ok: false, error: 'no_response' };
    } catch (e) {
      return { ok: false, error: 'no_response' };
    }
  }

  // 시간 포맷
  function formatTime(ts) {
    if (!ts) return '-';
    const d = new Date(ts);
    const diff = Date.now() - d.getTime();

    if (diff < 60000) return t('sync.time.justNow');
    if (diff < 3600000) return t('sync.time.minutesAgo', Math.floor(diff / 60000));
    if (diff < 86400000) return t('sync.time.hoursAgo', Math.floor(diff / 3600000));
    return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function iconEl(className) {
    const i = document.createElement('i');
    i.className = className;
    return i;
  }

  // 버튼 아이콘을 스피너로 교체 / 복원
  function setBusy(btn, on) {
    busy = on;
    actionButtons.forEach((b) => { b.disabled = on; });
    const icon = btn && btn.querySelector('i');
    if (!icon) return;
    if (on) {
      icon.dataset.origClass = icon.className;
      icon.className = 'fa-solid fa-spinner fa-spin';
    } else if (icon.dataset.origClass) {
      icon.className = icon.dataset.origClass;
      delete icon.dataset.origClass;
    }
  }

  function errorMessage(error, fallbackKey) {
    switch (error) {
      case 'no_remote': return t('sync.toast.noRemote');
      case 'not_logged_in': return t('sync.toast.notLoggedIn');
      case 'too_large': return t('sync.toast.tooLarge');
      case 'network':
      case 'timeout':
      case 'auth_unavailable':
        return t('sync.toast.network');
      default: return t(fallbackKey);
    }
  }

  // UI 업데이트 — 로그인/로그아웃 전환
  async function updateUI() {
    const user = await FirebaseAuth.getCurrentUser();

    if (user) {
      loggedOutView.style.display = 'none';
      loggedInView.style.display = 'block';

      userName.textContent = user.displayName || user.email;
      userEmail.textContent = user.email;

      userAvatar.replaceChildren();
      if (user.photoUrl && /^https:\/\//i.test(user.photoUrl)) {
        const img = document.createElement('img');
        img.src = user.photoUrl;
        img.alt = 'avatar';
        img.referrerPolicy = 'no-referrer';
        userAvatar.appendChild(img);
      } else {
        userAvatar.appendChild(iconEl('fa-solid fa-user'));
      }

      await Promise.all([updateSyncStatus(), updateLastSyncTime()]);
    } else {
      loggedOutView.style.display = 'block';
      loggedInView.style.display = 'none';
    }
  }

  // 동기화 상태 표시
  const STATUS_VIEW = {
    in_sync: ['sync.status.synced', 'synced'],
    pending: ['sync.status.pending', 'pending'],
    no_remote: ['sync.status.noRemote', 'pending'],
    not_logged_in: ['sync.status.notLoggedIn', 'error'],
    error: ['sync.status.error', 'error']
  };

  let statusSeq = 0;
  async function updateSyncStatus() {
    const seq = ++statusSeq;
    syncStatusText.textContent = t('sync.status.checking');
    syncStatusDot.className = 'sync-status-dot pending';

    const res = await sendToSW({ action: 'kfGetSyncStatus' });
    if (seq !== statusSeq) return; // 더 최근 요청이 있음
    const [key, cls] = STATUS_VIEW[res.status] || ['sync.status.unknown', 'error'];
    syncStatusText.textContent = t(key);
    syncStatusDot.className = 'sync-status-dot ' + cls;
  }

  // 마지막 동기화 시간 표시
  async function updateLastSyncTime() {
    const { lastSyncTime } = await chrome.storage.local.get('lastSyncTime');
    lastSyncTimeEl.textContent = formatTime(lastSyncTime);
  }

  async function refresh() {
    await Promise.all([updateSyncStatus(), updateLastSyncTime()]);
  }

  // 병합 동기화 실행 (반환: 성공 여부)
  async function runSyncNow(btn) {
    setBusy(btn, true);
    try {
      const res = await sendToSW({ action: 'kfSyncNow' });
      if (res.ok) showToast(t('sync.toast.synced'), 'success');
      else showToast(errorMessage(res.error, 'sync.toast.syncFailed'), 'error');
      return res.ok;
    } finally {
      setBusy(btn, false);
      refresh();
    }
  }

  function setSignInButton(signingIn) {
    signInBtn.disabled = signingIn;
    const label = document.createElement('span');
    label.textContent = t(signingIn ? 'sync.signingIn' : 'sync.signIn');
    if (signingIn) {
      const spinner = document.createElement('span');
      spinner.className = 'sync-spinner';
      signInBtn.replaceChildren(spinner, ' ', label);
    } else {
      signInBtn.replaceChildren(iconEl('fa-brands fa-google'), ' ', label);
    }
  }

  // 로그인 → 바로 병합 동기화 (병합이므로 어느 쪽 데이터도 잃지 않음)
  signInBtn.addEventListener('click', async () => {
    setSignInButton(true);
    let signedIn = false;
    try {
      await FirebaseAuth.signIn();
      signedIn = true;
      showToast(t('sync.toast.signedIn'), 'success');
    } catch (e) {
      showToast(t('sync.toast.signInFailed'), 'error');
    } finally {
      setSignInButton(false);
    }
    await updateUI();
    if (signedIn) await runSyncNow(syncNowBtn);
  });

  // 로그아웃
  logoutBtn.addEventListener('click', async () => {
    const confirmed = await showConfirm(t('sync.confirm.signOut'));
    if (!confirmed) return;

    try {
      await FirebaseAuth.signOut();
      showToast(t('sync.toast.signedOut'), 'success');
    } catch (e) {
      showToast(t('sync.status.error'), 'error');
    }
    updateUI();
  });

  // 지금 동기화 (병합)
  syncNowBtn.addEventListener('click', () => {
    if (!busy) runSyncNow(syncNowBtn);
  });

  // 강제 덮어쓰기
  async function runForce(btn, direction) {
    if (busy) return;
    const confirmed = await showConfirm(t(direction === 'upload' ? 'sync.confirm.forceUpload' : 'sync.confirm.forceDownload'));
    if (!confirmed) return;

    setBusy(btn, true);
    try {
      const res = await sendToSW({ action: 'kfSyncForce', direction });
      if (res.ok) {
        showToast(t(direction === 'upload' ? 'sync.toast.uploaded' : 'sync.toast.downloaded'), 'success');
      } else {
        showToast(errorMessage(res.error, direction === 'upload' ? 'sync.toast.uploadFailed' : 'sync.toast.downloadFailed'), 'error');
      }
    } finally {
      setBusy(btn, false);
      refresh();
    }
  }

  uploadBtn.addEventListener('click', () => runForce(uploadBtn, 'upload'));
  downloadBtn.addEventListener('click', () => runForce(downloadBtn, 'download'));

  // 자동 동기화 토글
  function renderAutoSync(enabled) {
    autoSyncToggle.checked = enabled;
    autoSyncLabel.textContent = enabled ? 'ON' : 'OFF';
    autoSyncLabel.classList.toggle('on', enabled);
  }

  chrome.storage.local.get('autoSyncEnabled').then((res) => renderAutoSync(res.autoSyncEnabled === true));

  autoSyncToggle.addEventListener('change', () => {
    const enabled = autoSyncToggle.checked;
    renderAutoSync(enabled);
    // 실제 자동 동기화는 service worker가 수행
    chrome.storage.local.set({ autoSyncEnabled: enabled });
  });

  // 다른 곳(팝업, service worker 자동 동기화)에서 상태가 바뀌면 화면 갱신
  let refreshTimer = null;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if ('firebaseUser' in changes && !!changes.firebaseUser.oldValue !== !!changes.firebaseUser.newValue) {
      updateUI();
      return;
    }
    if ('autoSyncEnabled' in changes) renderAutoSync(changes.autoSyncEnabled.newValue === true);
    if ('lastSyncTime' in changes || 'localDirty' in changes) {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        FirebaseAuth.getCurrentUser().then((user) => { if (user) refresh(); });
      }, 300);
    }
  });

  // 상대 시간 표시 갱신
  setInterval(() => { if (loggedInView.style.display !== 'none') updateLastSyncTime(); }, 60000);

  // 초기 렌더링
  updateUI();
});
