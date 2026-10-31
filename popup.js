document.addEventListener('DOMContentLoaded', async () => {
  // i18n 로드 대기
  await window.i18nReady;

  // -------------------------
  // 변수 선언
  // -------------------------
  const jsonInput = document.getElementById('jsonInput');
  const importBtn = document.getElementById('importBtn');
  const fileListDiv = document.getElementById('fileList');
  const newListBtn = document.getElementById('newListBtn');
  const newGroupBtn = document.getElementById('newGroupBtn');
  const editForm = document.getElementById('editForm');
  const editTitle = document.getElementById('editTitle');
  const editDescription = document.getElementById('editDescription');
  const editCondition = document.getElementById('editCondition');
  const editList = document.getElementById('editList');
  const saveEditBtn = document.getElementById('saveEditBtn');
  const cancelEditBtn = document.getElementById('cancelEditBtn');
  const downloadEditBtn = document.getElementById('downloadEditBtn');
  const alertToggle = document.getElementById('alertToggle');
  const backupBtn = document.getElementById('backupBtn');
  const restoreBtn = document.getElementById('restoreBtn');
  const restoreInput = document.getElementById('restoreInput');
  const storageInfo = document.getElementById('storageInfo');
  const storageBarFill = document.getElementById('storageBarFill');
  const activeCountEl = document.getElementById('activeCount');

  let currentEditIndex = -1;
  let selectedColor = '#E61E2B';
  let dragData = null;

  // -------------------------
  // 유틸리티: 토스트 메시지
  // -------------------------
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

  // -------------------------
  // 유틸리티: 태그 데이터 팝업
  // -------------------------
  function showTagPopup(title, icon, items) {
    const existing = document.querySelector('.tag-popup-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.className = 'tag-popup-overlay';
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.remove();
    });

    const popup = document.createElement('div');
    popup.className = 'tag-popup';

    const header = document.createElement('div');
    header.className = 'tag-popup-header';

    const h4 = document.createElement('h4');
    h4.innerHTML = `<i class="${icon}"></i> ${title}`;

    const countSpan = document.createElement('span');
    countSpan.className = 'tag-popup-count';
    countSpan.textContent = t('tagPopup.count', items.length);
    h4.appendChild(countSpan);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'tag-popup-close';
    closeBtn.innerHTML = '<i class="fa-solid fa-xmark"></i>';
    closeBtn.addEventListener('click', () => overlay.remove());

    header.appendChild(h4);
    header.appendChild(closeBtn);

    const body = document.createElement('div');
    body.className = 'tag-popup-body';

    const list = document.createElement('div');
    list.className = 'tag-popup-list';

    items.forEach((text) => {
      const chip = document.createElement('span');
      chip.className = 'tag-popup-item';
      chip.textContent = text;
      list.appendChild(chip);
    });

    body.appendChild(list);
    popup.appendChild(header);
    popup.appendChild(body);
    overlay.appendChild(popup);
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('show'));
  }

  // -------------------------
  // 유틸리티: 확인 모달
  // -------------------------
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

  // -------------------------
  // 유틸리티: 색상 검증
  // -------------------------
  function sanitizeColor(color) {
    return /^#[0-9A-Fa-f]{3,6}$/.test(color) ? color : '#E61E2B';
  }

  // -------------------------
  // 유틸리티: 그라디언트 색상 생성
  // -------------------------
  function lightenColor(hex, amount) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex[0]+hex[0]+hex[1]+hex[1]+hex[2]+hex[2];
    const r = Math.min(255, parseInt(hex.substring(0, 2), 16) + amount);
    const g = Math.min(255, parseInt(hex.substring(2, 4), 16) + amount);
    const b = Math.min(255, parseInt(hex.substring(4, 6), 16) + amount);
    return `#${r.toString(16).padStart(2,'0')}${g.toString(16).padStart(2,'0')}${b.toString(16).padStart(2,'0')}`;
  }

  // -------------------------
  // 스토리지 사용량 표시
  // -------------------------
  function updateStorageInfo() {
    chrome.storage.local.getBytesInUse(null, (bytes) => {
      const kb = (bytes / 1024).toFixed(1);
      const mb = (bytes / 1024 / 1024).toFixed(2);
      const maxMB = 10;
      const percent = ((bytes / (maxMB * 1024 * 1024)) * 100).toFixed(1);
      if (storageInfo) {
        storageInfo.textContent = `${kb > 1024 ? mb + 'MB' : kb + 'KB'} / ${maxMB}MB`;
      }
      if (storageBarFill) {
        storageBarFill.style.width = `${Math.min(parseFloat(percent), 100)}%`;
      }
    });
  }

  // -------------------------
  // 활성 리스트 수 업데이트
  // -------------------------
  function updateActiveCount(arr) {
    if (!activeCountEl) return;
    const enabledCount = arr.filter((x) => x.enabled).length;
    activeCountEl.textContent = t('active.count', enabledCount);
  }

  // -------------------------
  // groupData 유틸리티
  // -------------------------
  function buildDefaultGroupData(arrLength) {
    return {
      groups: [],
      ungroupedIndices: Array.from({ length: arrLength }, (_, i) => i)
    };
  }

  function removeIndexFromGroupData(groupData, deletedIndex) {
    groupData.groups.forEach((g) => {
      g.itemIndices = g.itemIndices
        .filter((i) => i !== deletedIndex)
        .map((i) => (i > deletedIndex ? i - 1 : i));
    });
    groupData.ungroupedIndices = groupData.ungroupedIndices
      .filter((i) => i !== deletedIndex)
      .map((i) => (i > deletedIndex ? i - 1 : i));
  }

  function saveGroupData(groupData, callback) {
    chrome.storage.local.set({ groupData }, callback);
  }

  // -------------------------
  // 1) 스토리지에서 데이터 불러오고 목록 표시
  // -------------------------
  function loadAndRenderList() {
    if (!fileListDiv) return;
    chrome.storage.local.get(['keywordDataArray', 'groupData'], (res) => {
      const arr = res.keywordDataArray || [];
      let groupData = res.groupData;

      if (!groupData) {
        groupData = buildDefaultGroupData(arr.length);
      } else {
        const allTracked = new Set();
        groupData.groups.forEach((g) => g.itemIndices.forEach((i) => allTracked.add(i)));
        (groupData.ungroupedIndices || []).forEach((i) => allTracked.add(i));
        for (let i = 0; i < arr.length; i++) {
          if (!allTracked.has(i)) {
            groupData.ungroupedIndices.push(i);
          }
        }
        const maxIdx = arr.length - 1;
        groupData.groups.forEach((g) => {
          g.itemIndices = g.itemIndices.filter((i) => i >= 0 && i <= maxIdx);
        });
        groupData.ungroupedIndices = (groupData.ungroupedIndices || [])
          .filter((i) => i >= 0 && i <= maxIdx);
      }

      renderList(arr, groupData);
      updateActiveCount(arr);
    });
    updateStorageInfo();
  }

  // -------------------------
  // 카드 생성 (추출된 함수)
  // -------------------------
  function createFileCard(arr, index, groupId) {
    const item = arr[index];
    if (!item) return null;

    const card = document.createElement('div');
    card.className = 'file-card';
    card.draggable = true;
    card.dataset.index = index;
    if (groupId) card.dataset.groupId = groupId;

    card.addEventListener('dragstart', (e) => {
      dragData = { type: 'item', flatIndex: index, sourceGroupId: groupId || null };
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', JSON.stringify(dragData));
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
      dragData = null;
      document.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      card.classList.add('drag-over');
    });
    card.addEventListener('dragleave', (e) => {
      e.stopPropagation();
      card.classList.remove('drag-over');
    });
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      card.classList.remove('drag-over');
      handleItemDrop(arr, index, groupId || null);
    });

    // 액센트 바
    const accent = document.createElement('div');
    accent.className = 'file-card-accent';
    const baseColor = sanitizeColor(item.highlightColor);
    const lightColor = lightenColor(baseColor, 60);
    accent.style.background = `linear-gradient(90deg, ${baseColor}, ${lightColor})`;

    // 카드 바디
    const body = document.createElement('div');
    body.className = 'file-card-body';

    // 상단
    const top = document.createElement('div');
    top.className = 'file-card-top';

    const titleArea = document.createElement('div');

    const titleEl = document.createElement('div');
    titleEl.className = 'file-card-title';
    titleEl.textContent = item.title;
    titleEl.addEventListener('click', () => openEditForm(index, arr));

    const descEl = document.createElement('div');
    descEl.className = 'file-card-desc';
    descEl.textContent = item.description;

    titleArea.appendChild(titleEl);
    titleArea.appendChild(descEl);

    // 토글
    const togglePill = document.createElement('div');
    togglePill.className = 'toggle-pill';

    const toggleLabel = document.createElement('span');
    toggleLabel.className = 'label' + (item.enabled ? ' on' : '');
    toggleLabel.textContent = item.enabled ? 'ON' : 'OFF';

    const toggleWrap = document.createElement('label');
    toggleWrap.className = 'toggle';

    const toggleInput = document.createElement('input');
    toggleInput.type = 'checkbox';
    toggleInput.checked = item.enabled === true;

    const toggleTrack = document.createElement('span');
    toggleTrack.className = 'track';

    const toggleThumb = document.createElement('span');
    toggleThumb.className = 'thumb';

    toggleInput.addEventListener('change', () => {
      item.enabled = toggleInput.checked;
      if (toggleInput.checked) {
        toggleLabel.textContent = 'ON';
        toggleLabel.classList.add('on');
      } else {
        toggleLabel.textContent = 'OFF';
        toggleLabel.classList.remove('on');
      }
      chrome.storage.local.set({ keywordDataArray: arr });
      updateActiveCount(arr);
    });

    toggleWrap.appendChild(toggleInput);
    toggleWrap.appendChild(toggleTrack);
    toggleWrap.appendChild(toggleThumb);

    togglePill.appendChild(toggleLabel);
    togglePill.appendChild(toggleWrap);

    top.appendChild(titleArea);
    top.appendChild(togglePill);

    // 하단
    const bottom = document.createElement('div');
    bottom.className = 'file-card-bottom';

    const tags = document.createElement('div');
    tags.className = 'file-card-tags';

    const kwList = item.listKeywords || [];
    const kwTag = document.createElement('span');
    kwTag.className = 'tag keywords clickable';
    kwTag.innerHTML = `<i class="fa-solid fa-key"></i> ${kwList.length}`;
    kwTag.title = t('tagPopup.keywords');
    kwTag.addEventListener('click', (e) => {
      e.stopPropagation();
      showTagPopup(item.title + ' - ' + t('tagPopup.keywords'), 'fa-solid fa-key', kwList);
    });
    tags.appendChild(kwTag);

    const condList = item.conditionKeywords || [];
    if (condList.length > 0) {
      const condTag = document.createElement('span');
      condTag.className = 'tag conditions clickable';
      condTag.innerHTML = `<i class="fa-solid fa-filter"></i> ${condList.length}`;
      condTag.title = t('tagPopup.conditions');
      condTag.addEventListener('click', (e) => {
        e.stopPropagation();
        showTagPopup(item.title + ' - ' + t('tagPopup.conditions'), 'fa-solid fa-filter', condList);
      });
      tags.appendChild(condTag);
    }

    if (item.ignoreCap) {
      const capTag = document.createElement('span');
      capTag.className = 'tag cap';
      capTag.innerHTML = `<i class="fa-solid fa-font"></i> CAP`;
      tags.appendChild(capTag);
    }

    if (item.ignoreSpace) {
      const spaceTag = document.createElement('span');
      spaceTag.className = 'tag space';
      spaceTag.innerHTML = `<i class="fa-solid fa-arrows-left-right"></i> SPACE`;
      tags.appendChild(spaceTag);
    }

    // 액션 버튼
    const actions = document.createElement('div');
    actions.className = 'file-card-actions';

    const editBtn = document.createElement('button');
    editBtn.className = 'mini-btn';
    editBtn.title = 'Edit';
    editBtn.innerHTML = '<i class="fa-solid fa-pen"></i>';
    editBtn.addEventListener('click', () => openEditForm(index, arr));
    actions.appendChild(editBtn);

    const dlBtn = document.createElement('button');
    dlBtn.className = 'mini-btn';
    dlBtn.title = 'Download';
    dlBtn.innerHTML = '<i class="fa-solid fa-download"></i>';
    dlBtn.addEventListener('click', () => {
      const { enabled, ...downloadItem } = item;
      const jsonData = JSON.stringify(downloadItem, null, 2);
      const blob = new Blob([jsonData], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${item.title || 'keyword-list'}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(t('toast.downloaded'), 'success');
    });
    actions.appendChild(dlBtn);

    if (!item.isDefault) {
      const removeBtn = document.createElement('button');
      removeBtn.className = 'mini-btn delete';
      removeBtn.title = 'Delete';
      removeBtn.innerHTML = '<i class="fa-solid fa-trash"></i>';
      removeBtn.addEventListener('click', async () => {
        const confirmed = await showConfirm(t('confirm.deleteList', item.title));
        if (confirmed) {
          chrome.storage.local.get('groupData', (gRes) => {
            let groupData = gRes.groupData || buildDefaultGroupData(arr.length);
            removeIndexFromGroupData(groupData, index);
            arr.splice(index, 1);
            chrome.storage.local.set({ keywordDataArray: arr, groupData }, () => {
              showToast(t('toast.listDeleted'), 'success');
              loadAndRenderList();
            });
          });
        }
      });
      actions.appendChild(removeBtn);
    }

    bottom.appendChild(tags);
    bottom.appendChild(actions);

    body.appendChild(top);
    body.appendChild(bottom);

    card.appendChild(accent);
    card.appendChild(body);
    return card;
  }

  // -------------------------
  // 그룹 엘리먼트 생성
  // -------------------------
  function createGroupElement(arr, group, groupData) {
    const wrapper = document.createElement('div');
    wrapper.className = 'tree-group';
    wrapper.dataset.groupId = group.id;
    wrapper.draggable = true;

    wrapper.addEventListener('dragstart', (e) => {
      if (e.target !== wrapper) return;
      dragData = { type: 'group', groupId: group.id };
      wrapper.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', JSON.stringify(dragData));
    });
    wrapper.addEventListener('dragend', () => {
      wrapper.classList.remove('dragging');
      dragData = null;
      document.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    });

    const header = document.createElement('div');
    header.className = 'tree-group-header';

    header.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      header.classList.add('drag-over');
    });
    header.addEventListener('dragleave', (e) => {
      e.stopPropagation();
      header.classList.remove('drag-over');
    });
    header.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      header.classList.remove('drag-over');
      if (!dragData) return;

      if (dragData.type === 'item') {
        const flatIdx = dragData.flatIndex;
        const srcGroupId = dragData.sourceGroupId;
        if (srcGroupId) {
          const srcGroup = groupData.groups.find((g) => g.id === srcGroupId);
          if (srcGroup) srcGroup.itemIndices = srcGroup.itemIndices.filter((i) => i !== flatIdx);
        } else {
          groupData.ungroupedIndices = groupData.ungroupedIndices.filter((i) => i !== flatIdx);
        }
        if (!group.itemIndices.includes(flatIdx)) {
          group.itemIndices.push(flatIdx);
        }
        saveGroupData(groupData, () => loadAndRenderList());
      } else if (dragData.type === 'group') {
        const srcGroupId = dragData.groupId;
        if (srcGroupId === group.id) return;
        const srcIdx = groupData.groups.findIndex((g) => g.id === srcGroupId);
        const tgtIdx = groupData.groups.findIndex((g) => g.id === group.id);
        if (srcIdx === -1 || tgtIdx === -1) return;
        const [moved] = groupData.groups.splice(srcIdx, 1);
        groupData.groups.splice(tgtIdx, 0, moved);
        saveGroupData(groupData, () => loadAndRenderList());
      }
    });

    // 화살표
    const arrow = document.createElement('i');
    arrow.className = 'fa-solid fa-chevron-down tree-arrow' + (group.collapsed ? ' collapsed' : '');

    // 헤더 클릭으로 접기/펼치기
    header.addEventListener('click', (e) => {
      if (e.target.closest('.tree-group-actions') || e.target.closest('.toggle-pill') || e.target.closest('input')) return;
      group.collapsed = !group.collapsed;
      saveGroupData(groupData, () => loadAndRenderList());
    });

    // 그룹명
    const nameEl = document.createElement('span');
    nameEl.className = 'tree-group-name';
    nameEl.textContent = group.name;
    nameEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      startRenameGroup(group, nameEl, groupData);
    });

    // 카운트
    const countEl = document.createElement('span');
    countEl.className = 'tree-group-count';
    countEl.textContent = group.itemIndices.length;

    // 그룹 일괄 토글
    const groupItems = group.itemIndices.map((i) => arr[i]).filter(Boolean);
    const allEnabled = groupItems.length > 0 && groupItems.every((it) => it.enabled);

    const groupTogglePill = document.createElement('div');
    groupTogglePill.className = 'toggle-pill';

    const groupToggleLabel = document.createElement('span');
    groupToggleLabel.className = 'label' + (allEnabled ? ' on' : '');
    groupToggleLabel.textContent = allEnabled ? 'ON' : 'OFF';

    const groupToggleWrap = document.createElement('label');
    groupToggleWrap.className = 'toggle';

    const groupToggleInput = document.createElement('input');
    groupToggleInput.type = 'checkbox';
    groupToggleInput.checked = allEnabled;

    const groupToggleTrack = document.createElement('span');
    groupToggleTrack.className = 'track';

    const groupToggleThumb = document.createElement('span');
    groupToggleThumb.className = 'thumb';

    groupToggleInput.addEventListener('change', (e) => {
      e.stopPropagation();
      const turnOn = groupToggleInput.checked;
      if (turnOn) {
        groupItems.forEach((it) => { it.enabled = true; });
        groupToggleLabel.textContent = 'ON';
        groupToggleLabel.classList.add('on');
      } else {
        groupItems.forEach((it) => { it.enabled = false; });
        groupToggleLabel.textContent = 'OFF';
        groupToggleLabel.classList.remove('on');
      }
      chrome.storage.local.set({ keywordDataArray: arr }, () => {
        updateActiveCount(arr);
        loadAndRenderList();
      });
    });

    groupToggleWrap.appendChild(groupToggleInput);
    groupToggleWrap.appendChild(groupToggleTrack);
    groupToggleWrap.appendChild(groupToggleThumb);
    groupTogglePill.appendChild(groupToggleLabel);
    groupTogglePill.appendChild(groupToggleWrap);

    // 액션 버튼
    const actionsEl = document.createElement('div');
    actionsEl.className = 'tree-group-actions';

    const renameBtn = document.createElement('button');
    renameBtn.className = 'mini-btn';
    renameBtn.title = 'Rename';
    renameBtn.innerHTML = '<i class="fa-solid fa-pen"></i>';
    renameBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      startRenameGroup(group, nameEl, groupData);
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'mini-btn delete';
    deleteBtn.title = 'Delete Group';
    deleteBtn.innerHTML = '<i class="fa-solid fa-trash"></i>';
    deleteBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const confirmed = await showConfirm(t('confirm.deleteGroup', group.name));
      if (confirmed) {
        groupData.ungroupedIndices.push(...group.itemIndices);
        groupData.groups = groupData.groups.filter((g) => g.id !== group.id);
        saveGroupData(groupData, () => {
          showToast(t('toast.groupDeleted'), 'success');
          loadAndRenderList();
        });
      }
    });

    actionsEl.appendChild(renameBtn);
    actionsEl.appendChild(deleteBtn);

    header.appendChild(arrow);
    header.appendChild(nameEl);
    header.appendChild(countEl);
    header.appendChild(groupTogglePill);
    header.appendChild(actionsEl);

    wrapper.appendChild(header);

    const childrenEl = document.createElement('div');
    childrenEl.className = 'tree-group-children' + (group.collapsed ? ' collapsed' : '');

    group.itemIndices.forEach((idx) => {
      const card = createFileCard(arr, idx, group.id);
      if (card) childrenEl.appendChild(card);
    });

    wrapper.appendChild(childrenEl);
    return wrapper;
  }

  // -------------------------
  // 렌더 리스트
  // -------------------------
  function renderList(arr, groupData) {
    if (!fileListDiv) return;
    fileListDiv.innerHTML = '';

    if (arr.length === 0 && groupData.groups.length === 0) {
      fileListDiv.textContent = t('list.empty');
      return;
    }

    groupData.ungroupedIndices.forEach((idx) => {
      const card = createFileCard(arr, idx, null);
      if (card) fileListDiv.appendChild(card);
    });

    groupData.groups.forEach((group) => {
      const groupEl = createGroupElement(arr, group, groupData);
      fileListDiv.appendChild(groupEl);
    });

    fileListDiv.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });
    fileListDiv.addEventListener('drop', (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      if (!dragData || dragData.type !== 'item') return;
      const flatIdx = dragData.flatIndex;
      const srcGroupId = dragData.sourceGroupId;
      if (!srcGroupId) return;
      const srcGroup = groupData.groups.find((g) => g.id === srcGroupId);
      if (srcGroup) {
        srcGroup.itemIndices = srcGroup.itemIndices.filter((i) => i !== flatIdx);
      }
      if (!groupData.ungroupedIndices.includes(flatIdx)) {
        groupData.ungroupedIndices.push(flatIdx);
      }
      saveGroupData(groupData, () => loadAndRenderList());
    });
  }

  // -------------------------
  // 드래그 앤 드롭
  // -------------------------
  function handleItemDrop(arr, targetIndex, targetGroupId) {
    if (!dragData || dragData.type !== 'item') return;
    const srcIndex = dragData.flatIndex;
    const srcGroupId = dragData.sourceGroupId;
    if (srcIndex === targetIndex && srcGroupId === targetGroupId) return;

    chrome.storage.local.get('groupData', (res) => {
      let groupData = res.groupData || buildDefaultGroupData(arr.length);
      if (srcGroupId === targetGroupId) {
        const list = srcGroupId
          ? groupData.groups.find((g) => g.id === srcGroupId)?.itemIndices
          : groupData.ungroupedIndices;
        if (!list) return;
        const srcPos = list.indexOf(srcIndex);
        const tgtPos = list.indexOf(targetIndex);
        if (srcPos === -1 || tgtPos === -1) return;
        list.splice(srcPos, 1);
        list.splice(tgtPos, 0, srcIndex);
      } else {
        if (srcGroupId) {
          const srcGroup = groupData.groups.find((g) => g.id === srcGroupId);
          if (srcGroup) srcGroup.itemIndices = srcGroup.itemIndices.filter((i) => i !== srcIndex);
        } else {
          groupData.ungroupedIndices = groupData.ungroupedIndices.filter((i) => i !== srcIndex);
        }
        if (targetGroupId) {
          const tgtGroup = groupData.groups.find((g) => g.id === targetGroupId);
          if (tgtGroup) {
            const tgtPos = tgtGroup.itemIndices.indexOf(targetIndex);
            tgtGroup.itemIndices.splice(tgtPos + 1, 0, srcIndex);
          }
        } else {
          const tgtPos = groupData.ungroupedIndices.indexOf(targetIndex);
          groupData.ungroupedIndices.splice(tgtPos + 1, 0, srcIndex);
        }
      }
      saveGroupData(groupData, () => loadAndRenderList());
    });
  }

  // -------------------------
  // 그룹 이름 인라인 편집
  // -------------------------
  function startRenameGroup(group, nameEl, groupData) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'tree-group-name editing';
    input.value = group.name;
    input.maxLength = 30;

    nameEl.replaceWith(input);
    input.focus();
    input.select();

    const save = () => {
      const newName = input.value.trim() || group.name;
      group.name = newName;
      const span = document.createElement('span');
      span.className = 'tree-group-name';
      span.textContent = newName;
      span.addEventListener('dblclick', () => startRenameGroup(group, span, groupData));
      input.replaceWith(span);
      saveGroupData(groupData);
    };

    input.addEventListener('blur', save);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      if (e.key === 'Escape') { input.value = group.name; input.blur(); }
    });
  }

  // -------------------------
  // 2) Import
  // -------------------------
  if (importBtn && jsonInput) {
    importBtn.addEventListener('click', () => jsonInput.click());

    jsonInput.addEventListener('change', () => {
      const files = jsonInput.files;
      if (!files || files.length === 0) return;

      chrome.storage.local.get(['keywordDataArray', 'groupData'], (res) => {
        const storedArray = res.keywordDataArray || [];
        let groupData = res.groupData || buildDefaultGroupData(storedArray.length);
        const startIndex = storedArray.length;
        const promises = [];

        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          const p = new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
              try {
                const content = e.target.result;
                const parsedData = JSON.parse(content);
                const dataArray = Array.isArray(parsedData) ? parsedData : [parsedData];

                dataArray.forEach((jsonData, idx) => {
                  if (!jsonData.title || typeof jsonData.title !== 'string') {
                    throw new Error(t('import.errorTitle', file.name, idx + 1));
                  }
                  if (!Array.isArray(jsonData.conditionKeywords) || !Array.isArray(jsonData.listKeywords)) {
                    throw new Error(t('import.errorKeywords', file.name, idx + 1));
                  }
                  if (jsonData.title.length > 50) {
                    throw new Error(t('import.errorTitleLength', file.name));
                  }
                  if (jsonData.listKeywords.length > 500) {
                    throw new Error(t('import.errorKeywordsLength', file.name));
                  }

                  jsonData.title = jsonData.title.trim() || '나의 키워드';
                  jsonData.description = typeof jsonData.description === 'string' ? jsonData.description : '';
                  jsonData.highlightColor = sanitizeColor(jsonData.highlightColor);
                  jsonData.enabled = jsonData.enabled || false;
                  jsonData.ignoreCap = jsonData.ignoreCap || false;
                  jsonData.ignoreSpace = jsonData.ignoreSpace || false;

                  storedArray.push(jsonData);
                });
                resolve();
              } catch (err) {
                reject(err.message || `파싱 오류 ${file.name}`);
              }
            };
            reader.readAsText(file);
          });
          promises.push(p);
        }

        Promise.all(promises)
          .then(() => {
            for (let i = startIndex; i < storedArray.length; i++) {
              groupData.ungroupedIndices.push(i);
            }
            chrome.storage.local.set({ keywordDataArray: storedArray, groupData }, () => {
              showToast(t('toast.listSaved'), 'success');
              loadAndRenderList();
              jsonInput.value = '';
            });
          })
          .catch((err) => {
            console.error(err);
            showToast(String(err), 'error');
          });
      });
    });
  }

  // -------------------------
  // 3) Edit Form
  // -------------------------
  function openEditForm(index, arr) {
    if (!editForm || !editTitle || !editDescription || !editCondition || !editList) return;

    if (currentEditIndex === index && editForm.style.display === 'block') {
      closeEditForm();
      return;
    }

    currentEditIndex = index;
    const item = arr[index];

    editTitle.value = item.title;
    editDescription.value = item.description;
    editCondition.value = item.conditionKeywords.join(', ');
    editList.value = item.listKeywords.join(', ');
    selectedColor = sanitizeColor(item.highlightColor);

    document.getElementById('capSetting').checked = item.ignoreCap || false;
    document.getElementById('spaceSetting').checked = item.ignoreSpace || false;

    const colorChips = document.querySelectorAll('.color-chip');
    colorChips.forEach((chip) => {
      if (chip.dataset.color === selectedColor) {
        chip.classList.add('selected');
      } else {
        chip.classList.remove('selected');
      }
    });

    const targetCard = fileListDiv.querySelector(`.file-card[data-index="${index}"]`);
    if (targetCard) {
      targetCard.insertAdjacentElement('afterend', editForm);
      editForm.style.display = 'block';
    }
  }

  function closeEditForm() {
    if (!editForm) return;
    currentEditIndex = -1;
    editForm.style.display = 'none';
    document.body.appendChild(editForm);
  }

  if (downloadEditBtn) {
    downloadEditBtn.addEventListener('click', () => {
      chrome.storage.local.get('keywordDataArray', (res) => {
        const arr = res.keywordDataArray || [];
        const item = arr[currentEditIndex];
        if (!item) {
          showToast(t('toast.noDownloadData'), 'error');
          return;
        }
        const { enabled, ...downloadItem } = item;
        const jsonData = JSON.stringify(downloadItem, null, 2);
        const blob = new Blob([jsonData], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${item.title || 'keyword-list'}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast(t('toast.downloaded'), 'success');
      });
    });
  }

  const colorChips = document.querySelectorAll('.color-chip');
  colorChips.forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelector('.color-chip.selected')?.classList.remove('selected');
      chip.classList.add('selected');
      selectedColor = chip.dataset.color;
    });
  });

  if (cancelEditBtn) {
    cancelEditBtn.addEventListener('click', closeEditForm);
  }

  // -------------------------
  // 4) Save Edit
  // -------------------------
  if (saveEditBtn) {
    saveEditBtn.addEventListener('click', () => {
      if (currentEditIndex < 0) {
        closeEditForm();
        return;
      }

      chrome.storage.local.get('keywordDataArray', (res) => {
        const arr = res.keywordDataArray || [];
        if (!arr[currentEditIndex]) {
          closeEditForm();
          return;
        }

        const item = arr[currentEditIndex];
        const newTitle = editTitle.value.trim();
        if (newTitle.length > 50) {
          showToast(t('toast.titleTooLong'), 'error');
          return;
        }

        item.title = newTitle || '나의 키워드';
        item.description = editDescription.value;
        item.conditionKeywords = editCondition.value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        item.listKeywords = editList.value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

        if (item.listKeywords.length > 500) {
          showToast(t('toast.keywordsTooMany'), 'error');
          return;
        }

        item.highlightColor = selectedColor;
        item.ignoreCap = document.getElementById('capSetting').checked;
        item.ignoreSpace = document.getElementById('spaceSetting').checked;

        chrome.storage.local.set({ keywordDataArray: arr }, () => {
          showToast(t('toast.saved'), 'success');
          closeEditForm();
          loadAndRenderList();
        });
      });
    });
  }

  // -------------------------
  // 5) 새 리스트
  // -------------------------
  if (newListBtn) {
    newListBtn.addEventListener('click', () => {
      fetch('blank.json')
        .then((response) => {
          if (!response.ok) throw new Error('blank.json not found');
          return response.json();
        })
        .then((blankData) => {
          chrome.storage.local.get(['keywordDataArray', 'groupData'], (res) => {
            const storedArray = res.keywordDataArray || [];
            let groupData = res.groupData || buildDefaultGroupData(storedArray.length);
            const newIndex = storedArray.length;

            blankData.enabled = false;
            blankData.highlightColor = sanitizeColor(blankData.highlightColor);
            blankData.title = blankData.title?.trim() || '새 리스트';
            blankData.ignoreCap = false;
            blankData.ignoreSpace = false;
            storedArray.push(blankData);

            groupData.ungroupedIndices.push(newIndex);

            chrome.storage.local.set({ keywordDataArray: storedArray, groupData }, () => {
              showToast(t('toast.newListAdded'), 'success');
              loadAndRenderList();
            });
          });
        })
        .catch((err) => {
          console.error(err);
          showToast(t('toast.newListError'), 'error');
        });
    });
  }

  // -------------------------
  // 5b) 새 그룹
  // -------------------------
  if (newGroupBtn) {
    newGroupBtn.addEventListener('click', () => {
      chrome.storage.local.get('groupData', (res) => {
        let groupData = res.groupData;
        if (!groupData) {
          chrome.storage.local.get('keywordDataArray', (kRes) => {
            const arr = kRes.keywordDataArray || [];
            groupData = buildDefaultGroupData(arr.length);
            addNewGroup(groupData);
          });
          return;
        }
        addNewGroup(groupData);
      });
    });
  }

  function addNewGroup(groupData) {
    const newGroup = {
      id: 'g_' + Date.now(),
      name: t('group.new'),
      collapsed: false,
      itemIndices: []
    };
    groupData.groups.push(newGroup);
    saveGroupData(groupData, () => {
      showToast(t('toast.newGroupAdded'), 'success');
      loadAndRenderList();
    });
  }

  // -------------------------
  // 6) 후원하기
  // -------------------------
  const priceOptions = document.querySelectorAll('.price-option');
  const donateBtn = document.querySelector('.donate-btn');
  let selectedAmount = 3000;

  if (priceOptions && donateBtn) {
    priceOptions.forEach((option) => {
      option.addEventListener('click', () => {
        document.querySelector('.price-option.selected')?.classList.remove('selected');
        option.classList.add('selected');
        selectedAmount = parseInt(option.textContent.replace(',', '').replace('원', ''));
      });
    });
    donateBtn.addEventListener('click', (e) => {
      e.preventDefault();
      window.open(`http://www.trendfactory.kr/v5/123finder/coffee?tip=${selectedAmount}`, '_blank');
    });
  }

  // -------------------------
  // 7) 알림창 설정
  // -------------------------
  if (alertToggle) {
    chrome.storage.local.get('alertEnabled', (res) => {
      alertToggle.checked = res.alertEnabled ?? true;
    });
    alertToggle.addEventListener('change', () => {
      chrome.storage.local.set({ alertEnabled: alertToggle.checked });
    });
  }

  // -------------------------
  // 8) 백업/복원
  // -------------------------
  if (backupBtn) {
    backupBtn.addEventListener('click', () => {
      chrome.storage.local.get(null, (data) => {
        const jsonStr = JSON.stringify(data, null, 2);
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `123finder-backup-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast(t('toast.backupDownloaded'), 'success');
      });
    });
  }

  if (restoreBtn && restoreInput) {
    restoreBtn.addEventListener('click', () => restoreInput.click());
    restoreInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const confirmed = await showConfirm(t('confirm.restore'));
      if (!confirmed) { restoreInput.value = ''; return; }

      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const data = JSON.parse(ev.target.result);
          if (!data.keywordDataArray || !Array.isArray(data.keywordDataArray)) {
            throw new Error(t('backup.invalidFile'));
          }
          chrome.storage.local.set(data, () => {
            showToast(t('toast.restored'), 'success');
            loadAndRenderList();
          });
        } catch (err) {
          showToast(t('toast.restoreFailed') + err.message, 'error');
        }
        restoreInput.value = '';
      };
      reader.readAsText(file);
    });
  }

  // -------------------------
  // 클라우드 동기화 초기화
  // -------------------------
  (async () => {
    try {
      // 자동 동기화 설정 확인 및 시작
      const { autoSyncEnabled } = await new Promise((resolve) => {
        chrome.storage.local.get('autoSyncEnabled', resolve);
      });
      if (autoSyncEnabled) {
        Sync.startAutoSync();
      }

      // 로그인 상태면 remote 최신 여부 확인
      const user = await FirebaseAuth.getCurrentUser();
      if (user) {
        const status = await Sync.checkSyncStatus();
        if (status === 'remote_newer') {
          showToast(t('sync.toast.remoteNewer'), 'info');
        }
      }
    } catch (e) {
      // 동기화 초기화 실패 시 무시 (기존 기능에 영향 없음)
    }
  })();

  // 초기 로딩
  loadAndRenderList();
});
