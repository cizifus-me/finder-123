document.addEventListener('DOMContentLoaded', async () => {
  // i18n 로드 대기
  await window.i18nReady;

  // -------------------------
  // 변수 선언
  // -------------------------
  const $ = (id) => document.getElementById(id);
  const jsonInput = $('jsonInput');
  const importBtn = $('importBtn');
  const fileListDiv = $('fileList');
  const newListBtn = $('newListBtn');
  const newGroupBtn = $('newGroupBtn');
  const editForm = $('editForm');
  const editTitle = $('editTitle');
  const editDescription = $('editDescription');
  const editCondition = $('editCondition');
  const editList = $('editList');
  const editMatchMode = $('editMatchMode');
  const editConditionMode = $('editConditionMode');
  const editConditionMin = $('editConditionMin');
  const conditionMinWrap = $('conditionMinWrap');
  const editNotes = $('editNotes');
  const editSites = $('editSites');
  const subNotice = $('subNotice');
  const subNoticeUrl = $('subNoticeUrl');
  const unsubscribeBtn = $('unsubscribeBtn');
  const saveEditBtn = $('saveEditBtn');
  const cancelEditBtn = $('cancelEditBtn');
  const downloadEditBtn = $('downloadEditBtn');
  const alertToggle = $('alertToggle');
  const backupBtn = $('backupBtn');
  const restoreBtn = $('restoreBtn');
  const restoreInput = $('restoreInput');
  const subscribeBtn = $('subscribeBtn');
  const refreshSubsBtn = $('refreshSubsBtn');
  const storageInfo = $('storageInfo');
  const storageBarFill = $('storageBarFill');
  const activeCountEl = $('activeCount');
  const conditionInfoIcon = $('conditionInfoIcon');
  const globalToggle = $('globalToggle');
  // 현재 페이지 패널
  const pageHost = $('pageHost');
  const pageTotal = $('pageTotal');
  const pageNav = $('pageNav');
  const pageJumpInfo = $('pageJumpInfo');
  const jumpPrevBtn = $('jumpPrevBtn');
  const jumpNextBtn = $('jumpNextBtn');
  const pageStatus = $('pageStatus');
  const pageLists = $('pageLists');
  const siteOffWrap = $('siteOffWrap');
  const siteOffToggle = $('siteOffToggle');
  const shortcutLink = $('shortcutLink');

  const { showToast, showConfirm, downloadJson } = UI;
  const { sanitizeColor } = DataUtils;

  let currentEditId = null;
  let selectedColor = DataUtils.DEFAULT_COLOR;
  let dragData = null;

  // 버전 표시
  try {
    const version = chrome.runtime.getManifest().version;
    const footerVersion = $('footerVersion');
    if (footerVersion) footerVersion.textContent = `12.3 Finder v${version}`;
  } catch (e) {
    // 무시
  }

  // -------------------------
  // 유틸리티: 태그 데이터 팝업
  // -------------------------
  function iconEl(className) {
    const i = document.createElement('i');
    i.className = className;
    return i;
  }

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
    h4.appendChild(iconEl(icon));
    h4.appendChild(document.createTextNode(' ' + title));

    const countSpan = document.createElement('span');
    countSpan.className = 'tag-popup-count';
    countSpan.textContent = t('tagPopup.count', items.length);
    h4.appendChild(countSpan);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'tag-popup-close';
    closeBtn.appendChild(iconEl('fa-solid fa-xmark'));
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
  // 유틸리티: 그라디언트 색상 생성
  // -------------------------
  function lightenColor(hex, amount) {
    hex = sanitizeColor(hex).replace('#', '');
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    const ch = (i) => Math.min(255, parseInt(hex.substring(i, i + 2), 16) + amount)
      .toString(16).padStart(2, '0');
    return `#${ch(0)}${ch(2)}${ch(4)}`;
  }

  function iconTag(className, iconClass, text) {
    const tag = document.createElement('span');
    tag.className = className;
    tag.appendChild(iconEl(iconClass));
    tag.appendChild(document.createTextNode(' ' + text));
    return tag;
  }

  function miniButton(title, iconClass, extraClass = '') {
    const btn = document.createElement('button');
    btn.className = 'mini-btn' + (extraClass ? ' ' + extraClass : '');
    btn.title = title;
    btn.appendChild(iconEl(iconClass));
    return btn;
  }

  // 토글 스위치 (pill 라벨 포함)
  function createTogglePill(checked, onChange) {
    const pill = document.createElement('div');
    pill.className = 'toggle-pill';

    const label = document.createElement('span');
    const wrap = document.createElement('label');
    wrap.className = 'toggle';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    const track = document.createElement('span');
    track.className = 'track';
    const thumb = document.createElement('span');
    thumb.className = 'thumb';

    const setLabel = (on) => {
      label.className = 'label' + (on ? ' on' : '');
      label.textContent = on ? 'ON' : 'OFF';
    };
    setLabel(checked);

    input.addEventListener('change', (e) => {
      e.stopPropagation();
      setLabel(input.checked);
      onChange(input.checked);
    });

    wrap.appendChild(input);
    wrap.appendChild(track);
    wrap.appendChild(thumb);
    pill.appendChild(label);
    pill.appendChild(wrap);
    return pill;
  }

  // 파일로 내보낼 때는 내부 관리용 필드 제외
  function downloadItem(item) {
    const { enabled, id, updatedAt, isDefault, source, ...data } = item;
    downloadJson(data, `${item.title || 'keyword-list'}.json`);
    showToast(t('toast.downloaded'), 'success');
  }

  function sendRuntime(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (resp) => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(resp || null);
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  // -------------------------
  // 스토리지 사용량 표시
  // -------------------------
  function updateStorageInfo() {
    chrome.storage.local.getBytesInUse(null, (bytes) => {
      const maxMB = 10;
      const kb = bytes / 1024;
      const percent = (bytes / (maxMB * 1024 * 1024)) * 100;
      if (storageInfo) {
        storageInfo.textContent = `${kb > 1024 ? (kb / 1024).toFixed(2) + 'MB' : kb.toFixed(1) + 'KB'} / ${maxMB}MB`;
      }
      if (storageBarFill) {
        storageBarFill.style.width = `${Math.min(percent, 100).toFixed(1)}%`;
      }
    });
  }

  // -------------------------
  // 활성 리스트 수 / 구독 갱신 버튼
  // -------------------------
  function updateActiveCount(arr) {
    if (!activeCountEl) return;
    const enabledCount = arr.filter((x) => x && x.enabled).length;
    activeCountEl.textContent = t('active.count', enabledCount);
  }

  function updateSubsButton(arr) {
    if (refreshSubsBtn) refreshSubsBtn.hidden = !arr.some((it) => it && it.source);
  }

  // -------------------------
  // 데이터 읽기: 항상 최신 스키마(v2)로 맞춘 값을 돌려줌
  // migrated: 저장이 필요한 마이그레이션 결과 (없으면 null)
  // -------------------------
  const DATA_KEYS = ['keywordDataArray', 'groupData', 'deletedItems', 'schemaVersion', 'excludedSites'];

  function readData(cb) {
    chrome.storage.local.get(DATA_KEYS, (res) => {
      const migrated = DataUtils.migrateStorage(res);
      const src = migrated ? { ...res, ...migrated } : res;
      const arr = Array.isArray(src.keywordDataArray) ? src.keywordDataArray : [];
      const groupData = DataUtils.normalizeGroupData(src.groupData, arr);
      const deletedItems = src.deletedItems && typeof src.deletedItems === 'object' && !Array.isArray(src.deletedItems)
        ? { ...src.deletedItems }
        : {};
      cb({ arr, groupData, deletedItems, migrated });
    });
  }

  // -------------------------
  // 데이터 변경: 항상 스토리지에서 최신값을 읽고 수정 후 저장
  // (렌더 시점의 오래된 배열로 다른 곳의 변경을 덮어쓰지 않도록)
  // mutator(arr, groupData, deletedItems) → 저장할 키 배열 | false(변경 없음)
  // -------------------------
  function mutateData(mutator, done) {
    readData(({ arr, groupData, deletedItems, migrated }) => {
      const keys = mutator(arr, groupData, deletedItems);
      if (!keys || keys.length === 0) return;
      const toSave = migrated ? { ...migrated } : {};
      if (keys.includes('keywordDataArray')) toSave.keywordDataArray = arr;
      if (keys.includes('groupData')) {
        const gd = DataUtils.normalizeGroupData(groupData, arr);
        gd.updatedAt = Date.now();
        toSave.groupData = gd;
      }
      if (keys.includes('deletedItems')) toSave.deletedItems = deletedItems;
      chrome.storage.local.set(toSave, () => {
        if (done) done(arr, toSave.groupData || groupData);
        else loadAndRenderList();
      });
    });
  }

  const BOTH = ['keywordDataArray', 'groupData'];

  function findIndexById(arr, id) {
    return arr.findIndex((it) => it && it.id === id);
  }

  // 모든 그룹/미분류 목록에서 id 제거
  function detachId(groupData, id) {
    groupData.groups.forEach((g) => {
      g.itemIds = g.itemIds.filter((x) => x !== id);
    });
    groupData.ungroupedIds = groupData.ungroupedIds.filter((x) => x !== id);
  }

  function findCard(id) {
    if (!fileListDiv || !id) return null;
    return fileListDiv.querySelector(`.file-card[data-id="${CSS.escape(id)}"]`);
  }

  // -------------------------
  // 1) 스토리지에서 데이터 불러오고 목록 표시 (필요 시 마이그레이션 저장 먼저)
  // -------------------------
  function loadAndRenderList() {
    if (!fileListDiv) return;
    readData(({ arr, groupData, migrated }) => {
      const render = () => {
        renderList(arr, groupData);
        updateActiveCount(arr);
        updateSubsButton(arr);
        updateStorageInfo();
      };
      if (migrated) chrome.storage.local.set(migrated, render);
      else render();
    });
  }

  // -------------------------
  // 카드 생성
  // -------------------------
  function createFileCard(item, groupId) {
    if (!item) return null;
    const itemId = item.id;

    const card = document.createElement('div');
    card.className = 'file-card';
    card.draggable = true;
    card.dataset.id = itemId;
    if (groupId) card.dataset.groupId = groupId;

    card.addEventListener('dragstart', (e) => {
      dragData = { type: 'item', id: itemId, sourceGroupId: groupId || null };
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
      handleItemDrop(itemId, groupId || null);
    });

    // 액센트 바
    const accent = document.createElement('div');
    accent.className = 'file-card-accent';
    const baseColor = sanitizeColor(item.highlightColor);
    accent.style.background = `linear-gradient(90deg, ${baseColor}, ${lightenColor(baseColor, 60)})`;

    // 카드 바디
    const body = document.createElement('div');
    body.className = 'file-card-body';

    // 상단
    const top = document.createElement('div');
    top.className = 'file-card-top';

    const titleArea = document.createElement('div');
    titleArea.className = 'file-card-title-area';

    const titleEl = document.createElement('div');
    titleEl.className = 'file-card-title';
    titleEl.textContent = item.title;
    titleEl.addEventListener('click', () => openEditForm(item));

    const descEl = document.createElement('div');
    descEl.className = 'file-card-desc';
    descEl.textContent = item.description || '';

    titleArea.appendChild(titleEl);
    titleArea.appendChild(descEl);

    // 토글
    const togglePill = createTogglePill(item.enabled === true, (checked) => {
      mutateData((fresh) => {
        const idx = findIndexById(fresh, itemId);
        if (idx === -1 || fresh[idx].enabled === checked) return false;
        fresh[idx].enabled = checked;
        DataUtils.touch(fresh[idx]);
        return ['keywordDataArray'];
      }, (fresh) => updateActiveCount(fresh));
    });

    top.appendChild(titleArea);
    top.appendChild(togglePill);

    // 하단
    const bottom = document.createElement('div');
    bottom.className = 'file-card-bottom';

    const tags = document.createElement('div');
    tags.className = 'file-card-tags';

    const kwList = item.listKeywords || [];
    const kwTag = iconTag('tag keywords clickable', 'fa-solid fa-key', kwList.length);
    kwTag.title = t('tagPopup.keywords');
    kwTag.addEventListener('click', (e) => {
      e.stopPropagation();
      showTagPopup(item.title + ' - ' + t('tagPopup.keywords'), 'fa-solid fa-key', kwList);
    });
    tags.appendChild(kwTag);

    const condList = item.conditionKeywords || [];
    if (condList.length > 0) {
      const condTag = iconTag('tag conditions clickable', 'fa-solid fa-filter', condList.length);
      condTag.title = t('tagPopup.conditions');
      condTag.addEventListener('click', (e) => {
        e.stopPropagation();
        showTagPopup(item.title + ' - ' + t('tagPopup.conditions'), 'fa-solid fa-filter', condList);
      });
      tags.appendChild(condTag);
    }

    if (item.ignoreCap) tags.appendChild(iconTag('tag cap', 'fa-solid fa-font', 'CAP'));
    if (item.ignoreSpace) tags.appendChild(iconTag('tag space', 'fa-solid fa-arrows-left-right', 'SPACE'));

    if (item.matchMode === 'word' || item.matchMode === 'prefix') {
      const label = item.matchMode === 'word' ? t('tag.matchWord') : t('tag.matchPrefix');
      const matchTag = iconTag('tag match', 'fa-solid fa-spell-check', label);
      matchTag.title = t('edit.labelMatchMode');
      tags.appendChild(matchTag);
    }

    const sites = Array.isArray(item.sites) ? item.sites : [];
    if (sites.length > 0) {
      const sitesTag = iconTag('tag sites clickable', 'fa-solid fa-globe',
        sites.length === 1 ? sites[0] : t('tag.sites', sites.length));
      sitesTag.title = sites.join(', ');
      sitesTag.addEventListener('click', (e) => {
        e.stopPropagation();
        showTagPopup(item.title + ' - ' + t('edit.labelSites'), 'fa-solid fa-globe', sites);
      });
      tags.appendChild(sitesTag);
    }

    const notes = item.keywordNotes && typeof item.keywordNotes === 'object' ? item.keywordNotes : {};
    const noteEntries = Object.entries(notes);
    if (noteEntries.length > 0) {
      const notesTag = iconTag('tag notes clickable', 'fa-solid fa-note-sticky', noteEntries.length);
      notesTag.title = t('edit.labelNotes');
      notesTag.addEventListener('click', (e) => {
        e.stopPropagation();
        showTagPopup(item.title + ' - ' + t('edit.labelNotes'), 'fa-solid fa-note-sticky',
          noteEntries.map(([k, v]) => `${k} | ${v}`));
      });
      tags.appendChild(notesTag);
    }

    if (item.source) {
      const subTag = iconTag('tag sub', 'fa-solid fa-rss', t('tag.subscribed'));
      subTag.title = item.source.url || '';
      tags.appendChild(subTag);
    }

    // 액션 버튼
    const actions = document.createElement('div');
    actions.className = 'file-card-actions';

    const editBtn = miniButton(t('card.edit'), 'fa-solid fa-pen');
    editBtn.addEventListener('click', () => openEditForm(item));
    actions.appendChild(editBtn);

    const dlBtn = miniButton(t('card.download'), 'fa-solid fa-download');
    dlBtn.addEventListener('click', () => downloadItem(item));
    actions.appendChild(dlBtn);

    // 2.1부터 기본 샘플 리스트도 삭제 가능
    {
      const removeBtn = miniButton(t('card.delete'), 'fa-solid fa-trash', 'delete');
      removeBtn.addEventListener('click', async () => {
        const confirmed = await showConfirm(t('confirm.deleteList', item.title));
        if (!confirmed) return;
        mutateData((fresh, groupData, deletedItems) => {
          const idx = findIndexById(fresh, itemId);
          if (idx === -1) {
            loadAndRenderList();
            return false;
          }
          fresh.splice(idx, 1);
          detachId(groupData, itemId);
          deletedItems[itemId] = Date.now();
          return ['keywordDataArray', 'groupData', 'deletedItems'];
        }, () => {
          if (currentEditId === itemId) closeEditForm();
          showToast(t('toast.listDeleted'), 'success');
          loadAndRenderList();
        });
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
  function mutateGroup(groupId, fn, done) {
    mutateData((arr, groupData) => {
      const group = groupData.groups.find((g) => g.id === groupId);
      if (!group) return false;
      return fn(group, groupData, arr);
    }, done);
  }

  function createGroupElement(byId, group) {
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
      const drag = dragData;

      if (drag.type === 'item') {
        mutateGroup(group.id, (target, groupData) => {
          detachId(groupData, drag.id);
          target.itemIds.push(drag.id);
          return ['groupData'];
        });
      } else if (drag.type === 'group' && drag.groupId !== group.id) {
        mutateData((_, groupData) => {
          const srcIdx = groupData.groups.findIndex((g) => g.id === drag.groupId);
          const tgtIdx = groupData.groups.findIndex((g) => g.id === group.id);
          if (srcIdx === -1 || tgtIdx === -1) return false;
          const [moved] = groupData.groups.splice(srcIdx, 1);
          groupData.groups.splice(tgtIdx, 0, moved);
          return ['groupData'];
        });
      }
    });

    // 화살표
    const arrow = iconEl('fa-solid fa-chevron-down tree-arrow' + (group.collapsed ? ' collapsed' : ''));

    // 헤더 클릭으로 접기/펼치기
    header.addEventListener('click', (e) => {
      if (e.target.closest('.tree-group-actions') || e.target.closest('.toggle-pill') || e.target.closest('input')) return;
      mutateGroup(group.id, (g) => {
        g.collapsed = !g.collapsed;
        return ['groupData'];
      });
    });

    // 그룹명
    const nameEl = document.createElement('span');
    nameEl.className = 'tree-group-name';
    nameEl.textContent = group.name;
    nameEl.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      startRenameGroup(group, nameEl);
    });

    // 카운트
    const countEl = document.createElement('span');
    countEl.className = 'tree-group-count';
    countEl.textContent = group.itemIds.length;

    // 그룹 일괄 토글
    const groupItems = group.itemIds.map((id) => byId.get(id)).filter(Boolean);
    const allEnabled = groupItems.length > 0 && groupItems.every((it) => it.enabled);

    const groupTogglePill = createTogglePill(allEnabled, (turnOn) => {
      mutateGroup(group.id, (g, _, fresh) => {
        let changed = false;
        fresh.forEach((it) => {
          if (g.itemIds.includes(it.id) && it.enabled !== turnOn) {
            it.enabled = turnOn;
            DataUtils.touch(it);
            changed = true;
          }
        });
        return changed ? ['keywordDataArray'] : false;
      });
    });

    // 액션 버튼
    const actionsEl = document.createElement('div');
    actionsEl.className = 'tree-group-actions';

    const renameBtn = miniButton(t('group.rename'), 'fa-solid fa-pen');
    renameBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      startRenameGroup(group, nameEl);
    });

    const deleteBtn = miniButton(t('group.delete'), 'fa-solid fa-trash', 'delete');
    deleteBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const confirmed = await showConfirm(t('confirm.deleteGroup', group.name));
      if (!confirmed) return;
      mutateGroup(group.id, (g, groupData) => {
        groupData.ungroupedIds.push(...g.itemIds);
        groupData.groups = groupData.groups.filter((x) => x.id !== g.id);
        return ['groupData'];
      }, () => {
        showToast(t('toast.groupDeleted'), 'success');
        loadAndRenderList();
      });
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

    group.itemIds.forEach((id) => {
      const card = createFileCard(byId.get(id), group.id);
      if (card) childrenEl.appendChild(card);
    });

    wrapper.appendChild(childrenEl);
    return wrapper;
  }

  // -------------------------
  // 렌더 리스트 (열린 편집 폼은 해당 카드 아래에 유지)
  // -------------------------
  function renderList(arr, groupData) {
    if (!fileListDiv) return;
    const keepEditId = editForm && editForm.style.display === 'block' ? currentEditId : null;
    if (editForm && fileListDiv.contains(editForm)) document.body.appendChild(editForm);
    fileListDiv.textContent = '';

    if (arr.length === 0 && groupData.groups.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'list-empty';
      empty.textContent = t('list.empty');
      fileListDiv.appendChild(empty);
      if (keepEditId) closeEditForm();
      return;
    }

    const byId = new Map(arr.map((it) => [it.id, it]));

    groupData.ungroupedIds.forEach((id) => {
      const card = createFileCard(byId.get(id), null);
      if (card) fileListDiv.appendChild(card);
    });

    groupData.groups.forEach((group) => {
      fileListDiv.appendChild(createGroupElement(byId, group));
    });

    if (keepEditId) {
      const card = findCard(keepEditId);
      if (card) card.insertAdjacentElement('afterend', editForm);
      else closeEditForm();
    }
  }

  // 목록 빈 영역에 드롭 → 그룹에서 빼기 (리스너는 한 번만 등록)
  if (fileListDiv) {
    fileListDiv.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    });
    fileListDiv.addEventListener('drop', (e) => {
      if (e.defaultPrevented) return;
      e.preventDefault();
      if (!dragData || dragData.type !== 'item' || !dragData.sourceGroupId) return;
      const id = dragData.id;
      mutateData((_, groupData) => {
        detachId(groupData, id);
        groupData.ungroupedIds.push(id);
        return ['groupData'];
      });
    });
  }

  // -------------------------
  // 드래그 앤 드롭 (카드 위에 드롭)
  // -------------------------
  function handleItemDrop(targetId, targetGroupId) {
    if (!dragData || dragData.type !== 'item') return;
    const srcId = dragData.id;
    if (srcId === targetId) return;

    mutateData((_, groupData) => {
      detachId(groupData, srcId);
      const list = targetGroupId
        ? groupData.groups.find((g) => g.id === targetGroupId)?.itemIds
        : groupData.ungroupedIds;
      if (!list) return false;
      const tgtPos = list.indexOf(targetId);
      list.splice(tgtPos === -1 ? list.length : tgtPos, 0, srcId);
      return ['groupData'];
    });
  }

  // -------------------------
  // 그룹 이름 인라인 편집
  // -------------------------
  function startRenameGroup(group, nameEl) {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'tree-group-name editing';
    input.value = group.name;
    input.maxLength = 30;

    nameEl.replaceWith(input);
    input.focus();
    input.select();

    let done = false;
    const save = () => {
      if (done) return;
      done = true;
      const newName = input.value.trim() || group.name;
      const changed = newName !== group.name;
      group.name = newName;
      const span = document.createElement('span');
      span.className = 'tree-group-name';
      span.textContent = newName;
      span.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        startRenameGroup(group, span);
      });
      input.replaceWith(span);
      if (!changed) return;
      mutateGroup(group.id, (g) => {
        g.name = newName;
        return ['groupData'];
      }, () => {});
    };

    input.addEventListener('blur', save);
    input.addEventListener('click', (e) => e.stopPropagation());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); input.blur(); }
      if (e.key === 'Escape') { input.value = group.name; input.blur(); }
    });
  }

  // -------------------------
  // 2) Import
  // -------------------------
  function readFileText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = () => reject(new Error(file.name));
      reader.readAsText(file);
    });
  }

  function importErrorMessage(code, fileName, idx) {
    switch (code) {
      case 'titleLength': return t('import.errorTitleLength', fileName);
      case 'keywordsLength': return t('import.errorKeywordsLength', fileName);
      case 'keywords': return t('import.errorKeywords', fileName, idx + 1);
      default: return t('import.errorTitle', fileName, idx + 1);
    }
  }

  if (importBtn && jsonInput) {
    importBtn.addEventListener('click', () => jsonInput.click());

    jsonInput.addEventListener('change', async () => {
      const files = [...(jsonInput.files || [])];
      if (files.length === 0) return;

      try {
        const newItems = [];
        for (const file of files) {
          let parsed;
          try {
            parsed = JSON.parse(await readFileText(file));
          } catch (e) {
            throw new Error(importErrorMessage('invalid', file.name, 0));
          }
          const list = Array.isArray(parsed) ? parsed : [parsed];
          list.forEach((raw, idx) => {
            const { item, error } = DataUtils.normalizeItem(raw);
            if (error) throw new Error(importErrorMessage(error, file.name, idx));
            newItems.push(item);
          });
        }

        mutateData((arr, groupData) => {
          newItems.forEach((item) => {
            arr.push(item);
            groupData.ungroupedIds.push(item.id);
          });
          return BOTH;
        }, () => {
          showToast(t('toast.listSaved'), 'success');
          loadAndRenderList();
        });
      } catch (err) {
        console.error(err);
        showToast(err.message || String(err), 'error');
      } finally {
        jsonInput.value = '';
      }
    });
  }

  // -------------------------
  // 3) Edit Form
  // -------------------------
  function updateConditionMinVisibility() {
    if (conditionMinWrap && editConditionMode) {
      conditionMinWrap.hidden = editConditionMode.value !== 'min';
    }
  }

  if (editConditionMode) editConditionMode.addEventListener('change', updateConditionMinVisibility);

  function fillSubNotice(item) {
    if (!subNotice) return;
    subNotice.hidden = !item.source;
    if (subNoticeUrl) {
      subNoticeUrl.textContent = item.source ? item.source.url : '';
      subNoticeUrl.title = item.source ? item.source.url : '';
    }
  }

  function openEditForm(item) {
    if (!editForm || !editTitle || !editDescription || !editCondition || !editList) return;
    if (!item) return;

    if (currentEditId === item.id && editForm.style.display === 'block') {
      closeEditForm();
      return;
    }

    // 렌더 이후 바뀌었을 수 있으므로 최신 데이터로 채움
    readData(({ arr }) => {
      const fresh = arr[findIndexById(arr, item.id)];
      if (!fresh) {
        loadAndRenderList();
        return;
      }
      currentEditId = fresh.id;

      editTitle.value = fresh.title;
      editDescription.value = fresh.description || '';
      editCondition.value = (fresh.conditionKeywords || []).join(', ');
      editList.value = (fresh.listKeywords || []).join(', ');
      selectedColor = sanitizeColor(fresh.highlightColor);

      if (editMatchMode) {
        editMatchMode.value = DataUtils.MATCH_MODES.includes(fresh.matchMode) ? fresh.matchMode : 'partial';
      }
      if (editConditionMode) {
        editConditionMode.value = DataUtils.CONDITION_MODES.includes(fresh.conditionMode) ? fresh.conditionMode : 'auto';
      }
      if (editConditionMin) editConditionMin.value = String(fresh.conditionMin || 1);
      updateConditionMinVisibility();
      if (editNotes) editNotes.value = DataUtils.formatNotes(fresh.keywordNotes);
      if (editSites) editSites.value = (fresh.sites || []).join(', ');
      fillSubNotice(fresh);

      $('capSetting').checked = fresh.ignoreCap || false;
      $('spaceSetting').checked = fresh.ignoreSpace || false;

      document.querySelectorAll('.color-chip').forEach((chip) => {
        chip.classList.toggle('selected', chip.dataset.color === selectedColor);
      });

      const targetCard = findCard(fresh.id);
      if (targetCard) {
        targetCard.insertAdjacentElement('afterend', editForm);
        editForm.style.display = 'block';
        editForm.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    });
  }

  function closeEditForm() {
    if (!editForm) return;
    currentEditId = null;
    editForm.style.display = 'none';
    document.body.appendChild(editForm);
  }

  if (downloadEditBtn) {
    downloadEditBtn.addEventListener('click', () => {
      readData(({ arr }) => {
        const item = arr[findIndexById(arr, currentEditId)];
        if (!item) {
          showToast(t('toast.noDownloadData'), 'error');
          return;
        }
        downloadItem(item);
      });
    });
  }

  document.querySelectorAll('.color-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelector('.color-chip.selected')?.classList.remove('selected');
      chip.classList.add('selected');
      selectedColor = sanitizeColor(chip.dataset.color);
    });
  });

  if (cancelEditBtn) {
    cancelEditBtn.addEventListener('click', closeEditForm);
  }

  // 구독 해제: source 제거 (폼의 다른 편집 내용은 저장 버튼으로 따로 저장)
  if (unsubscribeBtn) {
    unsubscribeBtn.addEventListener('click', async () => {
      const id = currentEditId;
      if (!id) return;
      const confirmed = await showConfirm(t('confirm.unsubscribe'));
      if (!confirmed) return;
      mutateData((arr) => {
        const idx = findIndexById(arr, id);
        if (idx === -1 || !arr[idx].source) return false;
        delete arr[idx].source;
        DataUtils.touch(arr[idx]);
        return ['keywordDataArray'];
      }, () => {
        if (subNotice) subNotice.hidden = true;
        showToast(t('toast.unsubscribed'), 'success');
        loadAndRenderList();
      });
    });
  }

  // -------------------------
  // 4) Save Edit
  // -------------------------
  if (saveEditBtn) {
    saveEditBtn.addEventListener('click', () => {
      if (!currentEditId) {
        closeEditForm();
        return;
      }

      const splitKeywords = (value) => value.split(',').map((s) => s.trim()).filter(Boolean);
      const id = currentEditId;

      const raw = {
        title: editTitle.value.trim() || t('edit.defaultTitle'),
        description: editDescription.value,
        conditionKeywords: splitKeywords(editCondition.value),
        conditionMode: editConditionMode ? editConditionMode.value : 'auto',
        conditionMin: editConditionMin ? editConditionMin.value : 1,
        listKeywords: splitKeywords(editList.value),
        keywordNotes: editNotes ? DataUtils.parseNotes(editNotes.value) : {},
        highlightColor: selectedColor,
        ignoreCap: $('capSetting').checked,
        ignoreSpace: $('spaceSetting').checked,
        matchMode: editMatchMode ? editMatchMode.value : 'partial',
        sites: editSites ? editSites.value : ''
      };

      mutateData((arr) => {
        const idx = findIndexById(arr, id);
        if (idx === -1) {
          closeEditForm();
          loadAndRenderList();
          return false;
        }
        const prev = arr[idx];

        const { item, error } = DataUtils.normalizeItem({ ...raw, enabled: prev.enabled === true });
        if (error === 'titleLength') { showToast(t('toast.titleTooLong'), 'error'); return false; }
        if (error === 'keywordsLength') { showToast(t('toast.keywordsTooMany'), 'error'); return false; }
        if (error) return false;

        item.id = prev.id;
        if (prev.isDefault) item.isDefault = true;
        if (prev.source) item.source = prev.source;
        DataUtils.touch(item);
        arr[idx] = item;
        return ['keywordDataArray'];
      }, () => {
        showToast(t('toast.saved'), 'success');
        closeEditForm();
        loadAndRenderList();
      });
    });
  }

  // -------------------------
  // 5) 새 리스트
  // -------------------------
  if (newListBtn) {
    newListBtn.addEventListener('click', async () => {
      try {
        // 2.1과 동일하게 기본값을 코드에 내장 (blank.json fetch 제거)
        const blankData = {
          title: '새 키워드 리스트',
          description: '',
          conditionKeywords: [],
          listKeywords: [],
          highlightColor: '#E61E2B'
        };
        const { item } = DataUtils.normalizeItem(blankData);
        if (!item) throw new Error('invalid default list');
        item.enabled = false;

        mutateData((arr, groupData) => {
          arr.push(item);
          groupData.ungroupedIds.push(item.id);
          return BOTH;
        }, () => {
          showToast(t('toast.newListAdded'), 'success');
          loadAndRenderList();
        });
      } catch (err) {
        console.error(err);
        showToast(t('toast.newListError'), 'error');
      }
    });
  }

  // -------------------------
  // 5b) 새 그룹
  // -------------------------
  if (newGroupBtn) {
    newGroupBtn.addEventListener('click', () => {
      mutateData((_, groupData) => {
        groupData.groups.push({
          id: 'g_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
          name: t('group.new'),
          collapsed: false,
          itemIds: []
        });
        return ['groupData'];
      }, () => {
        showToast(t('toast.newGroupAdded'), 'success');
        loadAndRenderList();
      });
    });
  }

  // -------------------------
  // 5c) URL 구독
  // -------------------------
  function parseSubscribeUrl(value) {
    try {
      const u = new URL(String(value || '').trim());
      return u.protocol === 'https:' ? u : null;
    } catch (e) {
      return null;
    }
  }

  function openSubscribeModal() {
    document.querySelector('.sub-modal-overlay')?.remove();

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay sub-modal-overlay';

    const modal = document.createElement('div');
    modal.className = 'modal-box sub-modal';

    const title = document.createElement('h4');
    title.className = 'sub-modal-title';
    title.appendChild(iconEl('fa-solid fa-rss'));
    title.appendChild(document.createTextNode(' ' + t('subscribe.title')));

    const desc = document.createElement('p');
    desc.className = 'sub-modal-desc';
    desc.textContent = t('subscribe.desc');

    const input = document.createElement('input');
    input.type = 'url';
    input.id = 'subscribeUrlInput';
    input.className = 'sub-modal-input';
    input.placeholder = 'https://example.com/keywords.json';
    input.spellcheck = false;

    const errorEl = document.createElement('p');
    errorEl.className = 'sub-modal-error';

    const btnWrap = document.createElement('div');
    btnWrap.className = 'modal-buttons';

    const okBtn = document.createElement('button');
    okBtn.className = 'modal-btn modal-btn-ok';
    okBtn.textContent = t('subscribe.ok');

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'modal-btn modal-btn-cancel';
    cancelBtn.textContent = t('confirm.cancel');

    const close = () => overlay.remove();
    cancelBtn.addEventListener('click', close);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });

    // 권한 요청은 사용자 제스처 안에서 바로 호출해야 함 (앞에서 await 금지)
    okBtn.addEventListener('click', () => {
      const parsed = parseSubscribeUrl(input.value);
      if (!parsed) {
        errorEl.textContent = t('subscribe.invalidUrl');
        input.focus();
        return;
      }
      const url = parsed.href;
      // 권한 창이 뜨면서 팝업이 닫혀도 service worker가 이어서 구독하도록 기록 (permissions.onAdded)
      chrome.storage.local.set({ pendingSubscription: { url, at: Date.now() } });
      chrome.permissions.request({ origins: [parsed.origin + '/*'] }, (granted) => {
        chrome.storage.local.remove('pendingSubscription');
        if (chrome.runtime.lastError || !granted) {
          errorEl.textContent = t('subscribe.permissionDenied');
          return;
        }
        close();
        showToast(t('subscribe.inProgress'), 'info');
        sendRuntime({ action: 'kfSubscribe', url }).then((resp) => {
          if (resp && resp.ok) {
            showToast(t('toast.subscribed', resp.count ?? 0), 'success');
          } else {
            showToast(t('toast.subscribeFailed', (resp && resp.error) || t('subscribe.noResponse')), 'error');
          }
          loadAndRenderList();
        });
      });
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); okBtn.click(); }
      if (e.key === 'Escape') close();
    });

    btnWrap.appendChild(okBtn);
    btnWrap.appendChild(cancelBtn);
    modal.appendChild(title);
    modal.appendChild(desc);
    modal.appendChild(input);
    modal.appendChild(errorEl);
    modal.appendChild(btnWrap);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('show'));
    input.focus();
  }

  if (subscribeBtn) subscribeBtn.addEventListener('click', openSubscribeModal);

  if (refreshSubsBtn) {
    refreshSubsBtn.addEventListener('click', async () => {
      refreshSubsBtn.disabled = true;
      refreshSubsBtn.classList.add('busy');
      const resp = await sendRuntime({ action: 'kfRefreshSubscriptions' });
      refreshSubsBtn.disabled = false;
      refreshSubsBtn.classList.remove('busy');
      if (resp && resp.ok) {
        const errors = Array.isArray(resp.errors) ? resp.errors : [];
        if (errors.length > 0) {
          showToast(t('toast.subsRefreshedWithErrors', resp.updated ?? 0, errors.length), 'error');
        } else {
          showToast(t('toast.subsRefreshed', resp.updated ?? 0), 'success');
        }
      } else {
        showToast(t('toast.subscribeFailed', (resp && resp.error) || t('subscribe.noResponse')), 'error');
      }
      loadAndRenderList();
    });
  }

  // -------------------------
  // 6) 후원하기
  // -------------------------
  UI.initDonation();

  // -------------------------
  // 7) 알림창 설정 / 전체 켜기 / 도움말 링크
  // -------------------------
  if (alertToggle) {
    chrome.storage.local.get('alertEnabled', (res) => {
      alertToggle.checked = res.alertEnabled ?? DataUtils.SETTINGS_DEFAULTS.alertEnabled;
    });
    alertToggle.addEventListener('change', () => {
      chrome.storage.local.set({ alertEnabled: alertToggle.checked });
    });
  }

  function applyGlobalState(enabled) {
    if (globalToggle) globalToggle.checked = enabled;
    document.body.classList.toggle('global-off', !enabled);
  }

  if (globalToggle) {
    chrome.storage.local.get('globalEnabled', (res) => {
      applyGlobalState(typeof res.globalEnabled === 'boolean' ? res.globalEnabled : DataUtils.SETTINGS_DEFAULTS.globalEnabled);
    });
    globalToggle.addEventListener('change', () => {
      const enabled = globalToggle.checked;
      applyGlobalState(enabled);
      chrome.storage.local.set({ globalEnabled: enabled }, () => {
        showToast(enabled ? t('toast.globalOn') : t('toast.globalOff'), 'info');
      });
    });
  }

  if (conditionInfoIcon) {
    conditionInfoIcon.addEventListener('click', () => {
      window.location.href = 'howtouse.html#condition-keywords';
    });
  }

  if (shortcutLink) {
    shortcutLink.addEventListener('click', () => {
      chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
    });
  }

  // -------------------------
  // 8) 백업/복원 (허용된 키만: 로그인 토큰 등은 제외)
  // -------------------------
  if (backupBtn) {
    backupBtn.addEventListener('click', () => {
      chrome.storage.local.get(DataUtils.BACKUP_KEYS, (data) => {
        data.schemaVersion = DataUtils.SCHEMA_VERSION;
        downloadJson(data, `123finder-backup-${new Date().toISOString().slice(0, 10)}.json`);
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

      try {
        let data;
        try {
          data = JSON.parse(await readFileText(file));
        } catch (err) {
          throw new Error(t('backup.invalidFile'));
        }
        if (!data || typeof data !== 'object' || !Array.isArray(data.keywordDataArray)) {
          throw new Error(t('backup.invalidFile'));
        }
        const restored = DataUtils.normalizeDataset(data.keywordDataArray, data.groupData);
        restored.groupData.updatedAt = Date.now();
        restored.schemaVersion = DataUtils.SCHEMA_VERSION;
        ['alertEnabled', 'globalEnabled', 'autoSyncEnabled'].forEach((key) => {
          if (typeof data[key] === 'boolean') restored[key] = data[key];
        });
        if (Array.isArray(data.excludedSites)) {
          restored.excludedSites = [...new Set(data.excludedSites.map(DataUtils.normalizeHost).filter(Boolean))];
        }
        if (data.lang === 'ko' || data.lang === 'en') restored.lang = data.lang;

        chrome.storage.local.set(restored, () => {
          showToast(t('toast.restored'), 'success');
          if (restored.lang && restored.lang !== window.currentLang) {
            location.reload();
            return;
          }
          if (alertToggle && 'alertEnabled' in restored) alertToggle.checked = restored.alertEnabled;
          if ('globalEnabled' in restored) applyGlobalState(restored.globalEnabled);
          closeEditForm();
          loadAndRenderList();
        });
      } catch (err) {
        showToast(t('toast.restoreFailed') + err.message, 'error');
      } finally {
        restoreInput.value = '';
      }
    });
  }

  // -------------------------
  // 9) 현재 페이지 패널 (하이라이트 결과 / 이동 / 사이트 끄기)
  // -------------------------
  const pageState = { tabId: null, host: '', available: false };

  function setPanelStatus(text) {
    if (!pageStatus) return;
    pageStatus.textContent = text || '';
    pageStatus.hidden = !text;
  }

  function showPanelUnavailable() {
    pageState.available = false;
    if (pageHost) pageHost.textContent = t('panel.title');
    if (pageTotal) pageTotal.hidden = true;
    if (pageNav) pageNav.hidden = true;
    if (siteOffWrap) siteOffWrap.hidden = true;
    if (pageLists) pageLists.textContent = '';
    setPanelStatus(t('panel.unavailable'));
  }

  function sendToTab(msg) {
    return new Promise((resolve) => {
      if (pageState.tabId == null) { resolve(null); return; }
      try {
        chrome.tabs.sendMessage(pageState.tabId, msg, { frameId: 0 }, (resp) => {
          if (chrome.runtime.lastError) resolve(null);
          else resolve(resp || null);
        });
      } catch (e) {
        resolve(null);
      }
    });
  }

  async function jump(direction, listId, keyword) {
    const msg = { action: 'kfJump', direction };
    if (listId) msg.listId = listId;
    if (keyword) msg.keyword = keyword;
    const resp = await sendToTab(msg);
    if (!pageJumpInfo) return;
    if (resp && resp.total > 0 && resp.index > 0) {
      pageJumpInfo.textContent = `${resp.index}/${resp.total}`;
    } else {
      pageJumpInfo.textContent = '';
    }
  }

  function renderPanel(resp) {
    pageState.available = true;
    pageState.host = typeof resp.host === 'string' ? resp.host : '';
    const host = DataUtils.normalizeHost(pageState.host);

    if (pageHost) {
      pageHost.textContent = pageState.host || t('panel.title');
      pageHost.title = pageState.host || '';
    }

    const total = Number.isFinite(resp.total) ? resp.total : 0;
    if (pageTotal) {
      pageTotal.textContent = t('panel.total', total);
      pageTotal.hidden = false;
      pageTotal.classList.toggle('zero', total === 0);
    }
    if (pageNav) pageNav.hidden = total === 0;
    if (total === 0 && pageJumpInfo) pageJumpInfo.textContent = '';

    if (siteOffWrap) siteOffWrap.hidden = !host;
    if (siteOffToggle) siteOffToggle.checked = resp.excluded === true;

    if (resp.globalEnabled === false) setPanelStatus(t('panel.globalOff'));
    else if (resp.excluded === true) setPanelStatus(t('panel.siteExcluded'));
    else if (total === 0) setPanelStatus(t('panel.noMatches'));
    else setPanelStatus('');

    if (!pageLists) return;
    pageLists.textContent = '';
    const lists = Array.isArray(resp.lists) ? resp.lists : [];
    lists.filter((l) => l && l.total > 0).forEach((list) => {
      const row = document.createElement('div');
      row.className = 'page-list-row';

      const head = document.createElement('div');
      head.className = 'page-list-head';

      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.background = sanitizeColor(list.color);

      const name = document.createElement('span');
      name.className = 'page-list-title';
      name.textContent = list.title || '';

      const count = document.createElement('span');
      count.className = 'page-list-count';
      count.textContent = t('panel.total', list.total);

      head.appendChild(dot);
      head.appendChild(name);
      head.appendChild(count);
      head.title = t('panel.jumpList');
      head.addEventListener('click', () => jump('next', list.id));

      const chips = document.createElement('div');
      chips.className = 'kw-chips';
      (Array.isArray(list.keywords) ? list.keywords : [])
        .filter((k) => k && k.count > 0)
        .forEach((k) => {
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'kw-chip';
          chip.style.setProperty('--chip-color', sanitizeColor(list.color));
          const kwText = document.createElement('span');
          kwText.textContent = String(k.keyword);
          const kwCount = document.createElement('span');
          kwCount.className = 'kw-count';
          kwCount.textContent = `(${k.count})`;
          chip.appendChild(kwText);
          chip.appendChild(kwCount);
          if (k.note) {
            chip.classList.add('has-note');
            chip.title = String(k.note);
          }
          chip.addEventListener('click', () => jump('next', list.id, String(k.keyword)));
          chips.appendChild(chip);
        });

      row.appendChild(head);
      if (chips.childNodes.length > 0) row.appendChild(chips);
      pageLists.appendChild(row);
    });
  }

  async function refreshPagePanel() {
    if (!pageStatus) return;
    if (pageState.tabId == null) {
      const tabs = await new Promise((resolve) => {
        try {
          chrome.tabs.query({ active: true, currentWindow: true }, (r) => resolve(chrome.runtime.lastError ? [] : r || []));
        } catch (e) {
          resolve([]);
        }
      });
      if (!tabs[0] || tabs[0].id == null) {
        showPanelUnavailable();
        return;
      }
      pageState.tabId = tabs[0].id;
    }
    const resp = await sendToTab({ action: 'kfGetResults' });
    if (!resp || typeof resp !== 'object') {
      showPanelUnavailable();
      return;
    }
    renderPanel(resp);
  }

  if (jumpPrevBtn) jumpPrevBtn.addEventListener('click', () => jump('prev'));
  if (jumpNextBtn) jumpNextBtn.addEventListener('click', () => jump('next'));

  if (siteOffToggle) {
    siteOffToggle.addEventListener('change', () => {
      const off = siteOffToggle.checked;
      const host = DataUtils.normalizeHost(pageState.host);
      if (!host) return;
      chrome.storage.local.get('excludedSites', (res) => {
        let list = Array.isArray(res.excludedSites)
          ? res.excludedSites.slice()
          : DataUtils.SETTINGS_DEFAULTS.excludedSites.slice();
        if (off) {
          if (!DataUtils.hostMatches(host, list)) list.push(host);
        } else {
          // 이 호스트에 걸리는 패턴(상위 도메인 포함) 모두 제거
          list = list.filter((p) => !DataUtils.hostMatches(host, [p]));
        }
        chrome.storage.local.set({ excludedSites: list }, () => {
          showToast(off ? t('toast.siteOff', host) : t('toast.siteOn', host), 'info');
        });
      });
    });
  }

  // 스토리지 변경 → 하이라이트가 다시 실행되므로 패널/목록 갱신 (디바운스)
  let refreshTimer = null;
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    if (changes.globalEnabled) {
      const v = changes.globalEnabled.newValue;
      applyGlobalState(typeof v === 'boolean' ? v : DataUtils.SETTINGS_DEFAULTS.globalEnabled);
    }
    const dataChanged = changes.keywordDataArray || changes.groupData;
    if (!dataChanged && !changes.globalEnabled && !changes.excludedSites) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => {
      refreshPagePanel();
      if (dataChanged) loadAndRenderList();
    }, 700);
  });

  // -------------------------
  // 클라우드 동기화 상태 안내 (동기화 자체는 service worker가 담당)
  // -------------------------
  chrome.storage.local.get('firebaseUser', async (res) => {
    if (!res.firebaseUser) return;
    const resp = await sendRuntime({ action: 'kfGetSyncStatus' });
    if (resp && resp.status === 'pending') showToast(t('toast.syncPending'), 'info');
  });

  // 초기 로딩
  loadAndRenderList();
  refreshPagePanel();
});
