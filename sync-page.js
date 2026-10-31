// sync-page.js — 동기화 페이지 컨트롤러
document.addEventListener('DOMContentLoaded', async () => {
  await window.i18nReady;

  // DOM 요소
  const loggedOutView = document.getElementById('loggedOutView');
  const loggedInView = document.getElementById('loggedInView');
  const signInBtn = document.getElementById('signInBtn');
  const logoutBtn = document.getElementById('logoutBtn');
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

  // 토스트 메시지
  function showToast(message, type = 'info') {
    const existing = document.querySelector('.toast-message');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = `toast-message toast-${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  }

  // 확인 모달
  function showConfirm(message) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay';

      const modal = document.createElement('div');
      modal.className = 'modal-box';

      const msg = document.createElement('p');
      msg.className = 'modal-message';
      msg.textContent = message;

      const btnWrap = document.createElement('div');
      btnWrap.className = 'modal-buttons';

      const okBtn = document.createElement('button');
      okBtn.className = 'modal-btn modal-btn-ok';
      okBtn.textContent = t('confirm.ok');
      okBtn.addEventListener('click', () => { overlay.remove(); resolve(true); });

      const cancelBtn = document.createElement('button');
      cancelBtn.className = 'modal-btn modal-btn-cancel';
      cancelBtn.textContent = t('confirm.cancel');
      cancelBtn.addEventListener('click', () => { overlay.remove(); resolve(false); });

      btnWrap.appendChild(okBtn);
      btnWrap.appendChild(cancelBtn);
      modal.appendChild(msg);
      modal.appendChild(btnWrap);
      overlay.appendChild(modal);
      document.body.appendChild(overlay);
      requestAnimationFrame(() => overlay.classList.add('show'));
    });
  }

  // 시간 포맷
  function formatTime(ts) {
    if (!ts) return '-';
    const d = new Date(ts);
    const now = new Date();
    const diff = now - d;

    if (diff < 60000) return t('sync.time.justNow');
    if (diff < 3600000) return t('sync.time.minutesAgo', Math.floor(diff / 60000));
    if (diff < 86400000) return t('sync.time.hoursAgo', Math.floor(diff / 3600000));
    return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  // UI 업데이트 — 로그인/로그아웃 전환
  async function updateUI() {
    const user = await FirebaseAuth.getCurrentUser();

    if (user) {
      loggedOutView.style.display = 'none';
      loggedInView.style.display = 'block';

      userName.textContent = user.displayName || user.email;
      userEmail.textContent = user.email;

      if (user.photoUrl) {
        userAvatar.innerHTML = '';
        const img = document.createElement('img');
        img.src = user.photoUrl;
        img.alt = 'avatar';
        img.referrerPolicy = 'no-referrer';
        userAvatar.appendChild(img);
      } else {
        userAvatar.innerHTML = '<i class="fa-solid fa-user"></i>';
      }

      await updateSyncStatus();
      await updateLastSyncTime();
    } else {
      loggedOutView.style.display = 'block';
      loggedInView.style.display = 'none';
    }
  }

  // 동기화 상태 표시
  async function updateSyncStatus() {
    syncStatusText.textContent = t('sync.status.checking');
    syncStatusDot.className = 'sync-status-dot pending';

    try {
      const status = await Sync.checkSyncStatus();
      switch (status) {
        case 'in_sync':
          syncStatusText.textContent = t('sync.status.synced');
          syncStatusDot.className = 'sync-status-dot synced';
          break;
        case 'remote_newer':
          syncStatusText.textContent = t('sync.status.remoteNewer');
          syncStatusDot.className = 'sync-status-dot pending';
          break;
        case 'local_newer':
          syncStatusText.textContent = t('sync.status.localNewer');
          syncStatusDot.className = 'sync-status-dot pending';
          break;
        case 'no_remote':
          syncStatusText.textContent = t('sync.status.noRemote');
          syncStatusDot.className = 'sync-status-dot pending';
          break;
        default:
          syncStatusText.textContent = t('sync.status.unknown');
          syncStatusDot.className = 'sync-status-dot error';
      }
    } catch (e) {
      syncStatusText.textContent = t('sync.status.error');
      syncStatusDot.className = 'sync-status-dot error';
    }
  }

  // 마지막 동기화 시간 표시
  async function updateLastSyncTime() {
    return new Promise((resolve) => {
      chrome.storage.local.get('lastSyncTime', (res) => {
        lastSyncTimeEl.textContent = formatTime(res.lastSyncTime);
        resolve();
      });
    });
  }

  // 로그인
  signInBtn.addEventListener('click', async () => {
    signInBtn.disabled = true;
    signInBtn.innerHTML = '<span class="sync-spinner"></span> <span>' + t('sync.signingIn') + '</span>';

    try {
      await FirebaseAuth.signIn();
      showToast(t('sync.toast.signedIn'), 'success');

      // 로그인 직후 remote 상태 확인
      await updateUI();
      const status = await Sync.checkSyncStatus();

      if (status === 'remote_newer') {
        const confirmed = await showConfirm(t('sync.confirm.remoteNewer'));
        if (confirmed) {
          await Sync.pullFromCloud();
          showToast(t('sync.toast.downloaded'), 'success');
          await updateSyncStatus();
          await updateLastSyncTime();
        }
      }
    } catch (e) {
      showToast(t('sync.toast.signInFailed'), 'error');
    } finally {
      signInBtn.disabled = false;
      signInBtn.innerHTML = '<i class="fa-brands fa-google"></i> <span>' + t('sync.signIn') + '</span>';
    }
  });

  // 로그아웃
  logoutBtn.addEventListener('click', async () => {
    const confirmed = await showConfirm(t('sync.confirm.signOut'));
    if (!confirmed) return;

    Sync.stopAutoSync();
    await FirebaseAuth.signOut();
    showToast(t('sync.toast.signedOut'), 'success');
    updateUI();
  });

  // 업로드
  uploadBtn.addEventListener('click', async () => {
    uploadBtn.disabled = true;
    const origHtml = uploadBtn.innerHTML;
    uploadBtn.innerHTML = '<span class="sync-spinner"></span>';

    try {
      await Sync.pushToCloud();
      showToast(t('sync.toast.uploaded'), 'success');
      await updateSyncStatus();
      await updateLastSyncTime();
    } catch (e) {
      showToast(t('sync.toast.uploadFailed'), 'error');
    } finally {
      uploadBtn.disabled = false;
      uploadBtn.innerHTML = origHtml;
    }
  });

  // 다운로드
  downloadBtn.addEventListener('click', async () => {
    const confirmed = await showConfirm(t('sync.confirm.download'));
    if (!confirmed) return;

    downloadBtn.disabled = true;
    const origHtml = downloadBtn.innerHTML;
    downloadBtn.innerHTML = '<span class="sync-spinner"></span>';

    try {
      await Sync.pullFromCloud();
      showToast(t('sync.toast.downloaded'), 'success');
      await updateSyncStatus();
      await updateLastSyncTime();
    } catch (e) {
      if (e.message === 'no_remote') {
        showToast(t('sync.toast.noRemote'), 'error');
      } else {
        showToast(t('sync.toast.downloadFailed'), 'error');
      }
    } finally {
      downloadBtn.disabled = false;
      downloadBtn.innerHTML = origHtml;
    }
  });

  // 자동 동기화 토글
  chrome.storage.local.get('autoSyncEnabled', (res) => {
    const enabled = res.autoSyncEnabled || false;
    autoSyncToggle.checked = enabled;
    autoSyncLabel.textContent = enabled ? 'ON' : 'OFF';
    autoSyncLabel.classList.toggle('on', enabled);
    if (enabled) Sync.startAutoSync();
  });

  autoSyncToggle.addEventListener('change', () => {
    const enabled = autoSyncToggle.checked;
    autoSyncLabel.textContent = enabled ? 'ON' : 'OFF';
    autoSyncLabel.classList.toggle('on', enabled);
    chrome.storage.local.set({ autoSyncEnabled: enabled });

    if (enabled) {
      Sync.startAutoSync();
    } else {
      Sync.stopAutoSync();
    }
  });

  // 초기 렌더링
  updateUI();
});
