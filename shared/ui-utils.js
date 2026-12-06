// ui-utils.js — 확장 페이지 공용 UI 유틸 (popup / sync / coffee)
const UI = (() => {
  const DONATE_URL = 'https://www.trendfactory.kr/v5/123finder/coffee';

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

  function downloadJson(data, filename) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.replace(/[\\/:*?"<>|]/g, '_');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // 후원 금액 선택 + 버튼 (popup, coffee 공용)
  function initDonation() {
    const priceOptions = document.querySelectorAll('.price-option');
    const donateBtn = document.querySelector('.donate-btn');
    if (!priceOptions.length || !donateBtn) return;

    let selectedAmount = 3000;
    priceOptions.forEach((option) => {
      option.addEventListener('click', () => {
        document.querySelector('.price-option.selected')?.classList.remove('selected');
        option.classList.add('selected');
        const n = parseInt(option.textContent.replace(/[^0-9]/g, ''), 10);
        if (Number.isFinite(n)) selectedAmount = n;
      });
    });
    donateBtn.addEventListener('click', (e) => {
      e.preventDefault();
      window.open(`${DONATE_URL}?tip=${encodeURIComponent(selectedAmount)}`, '_blank', 'noopener');
    });
  }

  return { showToast, showConfirm, downloadJson, initDonation };
})();
