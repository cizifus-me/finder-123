/***************************************
 * 1. 스타일 주입
 ***************************************/
(function injectStyles() {
  const style = document.createElement('style');
  style.textContent = `
    .keyword-finder-highlight {
      display: inline;
      color: inherit !important;
      font-weight: inherit !important;
      background-color: color-mix(in srgb, var(--highlightColor, #ff0) 30%, transparent) !important;
      border-bottom: 2px solid var(--highlightColor, #ff0);
      padding: 1px 2px;
      border-radius: 2px;
      text-shadow: none !important;
      box-shadow: none !important;
      box-decoration-break: clone;
      -webkit-box-decoration-break: clone;
      cursor: pointer;
      transition: background-color 0.15s ease;
    }

    .keyword-finder-highlight:hover {
      background-color: color-mix(in srgb, var(--highlightColor, #ff0) 50%, transparent) !important;
    }

    .keyword-finder-bubble {
      position: fixed;
      z-index: 1000000;
      max-width: 320px;
      background: #fff;
      border-radius: 8px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.15), 0 0 0 1px rgba(0,0,0,0.05);
      padding: 0;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      opacity: 0;
      transform: translateY(4px);
      transition: opacity 0.15s ease, transform 0.15s ease;
      pointer-events: none;
      overflow: hidden;
    }

    .keyword-finder-bubble.show {
      opacity: 1;
      transform: translateY(0);
    }

    .keyword-finder-bubble-header {
      padding: 8px 12px;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.3px;
    }

    .keyword-finder-bubble-body {
      padding: 8px 12px;
      font-size: 12px;
      line-height: 1.5;
      color: #374151;
    }

    .keyword-finder-bubble-keyword {
      display: inline-block;
      margin-top: 4px;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 600;
      color: #fff;
    }

    .alert-box {
      position: fixed;
      top: 16px;
      right: 16px;
      max-width: 280px;
      background: #fff;
      border-radius: 10px;
      box-shadow: 0 4px 24px rgba(0,0,0,0.12), 0 0 0 1px rgba(0,0,0,0.04);
      z-index: 999999;
      display: flex;
      align-items: stretch;
      overflow: hidden;
      opacity: 0;
      transform: translateX(20px);
      transition: opacity 0.25s ease, transform 0.25s ease;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    }

    .alert-box.show {
      opacity: 1;
      transform: translateX(0);
    }

    .alert-accent {
      width: 4px;
      flex-shrink: 0;
    }

    .alert-body {
      flex: 1;
      padding: 10px 12px;
      min-width: 0;
    }

    .alert-title {
      font-size: 12px;
      font-weight: 600;
      color: #1f2937;
      margin-bottom: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .alert-desc {
      font-size: 11px;
      color: #6b7280;
      line-height: 1.4;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .alert-count {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 6px;
      border-radius: 8px;
      font-size: 10px;
      font-weight: 600;
      color: #fff;
    }

    .close-button {
      width: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      background: none;
      border: none;
      border-left: 1px solid #f3f4f6;
      color: #9ca3af;
      font-size: 11px;
      padding: 0;
      margin: 0;
      flex-shrink: 0;
      transition: background 0.15s, color 0.15s;
    }

    .close-button:hover {
      background: #f9fafb;
      color: #6b7280;
    }

    .alert-group-items {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 6px;
    }

    .alert-group-item {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: #374151;
    }

    .alert-group-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .alert-group-name {
      flex: 1;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .alert-group-count {
      font-size: 10px;
      font-weight: 600;
      color: #fff;
      padding: 0 5px;
      border-radius: 6px;
      flex-shrink: 0;
    }
  `;
  document.head.appendChild(style);
})();

/***************************************
 * 2. 유틸리티 함수
 ***************************************/
function escapeHtml(str) {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function sanitizeColor(color) {
  return /^#[0-9A-Fa-f]{3,6}$/.test(color) ? color : '#E61E2B';
}

function debounce(fn, delay) {
  let timer;
  return function (...args) {
    clearTimeout(timer);
    timer = setTimeout(() => fn.apply(this, args), delay);
  };
}

/***************************************
 * 3. 하이라이트 처리
 ***************************************/
function clearHighlights() {
  removeBubble();
  document.querySelectorAll('.keyword-finder-highlight').forEach((el) => {
    const parent = el.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(el.textContent), el);
    parent.normalize();
  });
}

function highlightKeywords(container, keywords, color, ignoreCap, ignoreSpace, title, description) {
  const safeColor = sanitizeColor(color);
  const textNodes = [];
  const walk = document.createTreeWalker(
    container,
    NodeFilter.SHOW_TEXT,
    {
      acceptNode: (node) => {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        const tag = parent.tagName;
        if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(tag)) {
          return NodeFilter.FILTER_REJECT;
        }
        if (parent.closest('.keyword-finder-highlight')) {
          return NodeFilter.FILTER_REJECT;
        }
        if (!node.textContent.trim()) {
          return NodeFilter.FILTER_REJECT;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    }
  );

  while (walk.nextNode()) {
    textNodes.push(walk.currentNode);
  }

  let matchCount = 0;
  textNodes.forEach((node) => {
    let text = escapeHtml(node.textContent);
    let replaced = false;

    keywords.forEach((kw) => {
      if (!kw) return;

      let searchKw = kw;

      if (ignoreSpace) {
        searchKw = searchKw.replace(/\s+/g, '');
      }

      searchKw = searchKw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

      if (ignoreSpace) {
        searchKw = searchKw.split('').join('\\s*');
      }

      const pattern = new RegExp(searchKw, ignoreCap ? 'gi' : 'g');
      const matches = text.match(pattern);

      if (matches) {
        replaced = true;
        matchCount += matches.length;
        text = text.replace(
          pattern,
          (match) => `<span class="keyword-finder-highlight" style="--highlightColor: ${safeColor}" data-kf-title="${escapeHtml(title || '')}" data-kf-desc="${escapeHtml(description || '')}" data-kf-color="${safeColor}">${match}</span>`
        );
      }
    });

    if (replaced) {
      const wrapper = document.createElement('span');
      wrapper.innerHTML = text;
      node.parentElement.replaceChild(wrapper, node);
    }
  });

  return matchCount;
}

/***************************************
 * 4. 알림 표시
 ***************************************/
function _getNextAlertTop() {
  let top = 16;
  document.querySelectorAll('.alert-box').forEach((el) => {
    const bottom = el.offsetTop + el.offsetHeight + 8;
    if (bottom > top) top = bottom;
  });
  return top;
}

function showAlert(title, description, bgColor, count) {
  const safeColor = sanitizeColor(bgColor);
  const alertEl = document.createElement('div');
  alertEl.className = 'alert-box';
  alertEl.style.top = _getNextAlertTop() + 'px';

  // 왼쪽 컬러 액센트 바
  const accent = document.createElement('div');
  accent.className = 'alert-accent';
  accent.style.backgroundColor = safeColor;

  // 본문
  const body = document.createElement('div');
  body.className = 'alert-body';

  const titleEl = document.createElement('div');
  titleEl.className = 'alert-title';
  titleEl.textContent = title;

  const descEl = document.createElement('div');
  descEl.className = 'alert-desc';
  descEl.textContent = description || '';

  if (count > 0) {
    const countBadge = document.createElement('span');
    countBadge.className = 'alert-count';
    countBadge.style.backgroundColor = safeColor;
    countBadge.textContent = count;
    descEl.appendChild(countBadge);
  }

  body.appendChild(titleEl);
  body.appendChild(descEl);

  // 닫기 버튼
  const closeButton = document.createElement('button');
  closeButton.className = 'close-button';
  closeButton.textContent = '\u00D7';
  closeButton.onclick = () => {
    alertEl.style.opacity = '0';
    alertEl.style.transform = 'translateX(20px)';
    setTimeout(() => alertEl.remove(), 200);
  };

  alertEl.appendChild(accent);
  alertEl.appendChild(body);
  alertEl.appendChild(closeButton);
  document.body.appendChild(alertEl);

  requestAnimationFrame(() => {
    alertEl.classList.add('show');
  });

  setTimeout(() => {
    if (alertEl.parentElement) {
      alertEl.style.opacity = '0';
      alertEl.style.transform = 'translateX(20px)';
      setTimeout(() => alertEl.remove(), 200);
    }
  }, 5000);
}

function showGroupAlert(groupName, items) {
  const alertEl = document.createElement('div');
  alertEl.className = 'alert-box';
  alertEl.style.top = _getNextAlertTop() + 'px';

  // 첫 번째 아이템 색상을 액센트로 사용
  const accentColor = sanitizeColor(items[0].color);

  const accent = document.createElement('div');
  accent.className = 'alert-accent';
  accent.style.backgroundColor = accentColor;

  const body = document.createElement('div');
  body.className = 'alert-body';

  const titleEl = document.createElement('div');
  titleEl.className = 'alert-title';
  const totalCount = items.reduce((sum, it) => sum + it.count, 0);
  titleEl.textContent = groupName;

  const totalBadge = document.createElement('span');
  totalBadge.className = 'alert-count';
  totalBadge.style.backgroundColor = accentColor;
  totalBadge.style.marginLeft = '6px';
  totalBadge.textContent = totalCount;
  titleEl.appendChild(totalBadge);

  body.appendChild(titleEl);

  const itemsEl = document.createElement('div');
  itemsEl.className = 'alert-group-items';

  items.forEach((it) => {
    const row = document.createElement('div');
    row.className = 'alert-group-item';

    const dot = document.createElement('span');
    dot.className = 'alert-group-dot';
    dot.style.backgroundColor = sanitizeColor(it.color);

    const name = document.createElement('span');
    name.className = 'alert-group-name';
    name.textContent = it.title;

    const cnt = document.createElement('span');
    cnt.className = 'alert-group-count';
    cnt.style.backgroundColor = sanitizeColor(it.color);
    cnt.textContent = it.count;

    row.appendChild(dot);
    row.appendChild(name);
    row.appendChild(cnt);
    itemsEl.appendChild(row);
  });

  body.appendChild(itemsEl);

  const closeButton = document.createElement('button');
  closeButton.className = 'close-button';
  closeButton.textContent = '\u00D7';
  closeButton.onclick = () => {
    alertEl.style.opacity = '0';
    alertEl.style.transform = 'translateX(20px)';
    setTimeout(() => alertEl.remove(), 200);
  };

  alertEl.appendChild(accent);
  alertEl.appendChild(body);
  alertEl.appendChild(closeButton);
  document.body.appendChild(alertEl);

  // 그룹 아이템 수에 따라 높이가 달라지므로 다음 알림 위치 보정
  requestAnimationFrame(() => {
    alertEl.classList.add('show');
  });

  setTimeout(() => {
    if (alertEl.parentElement) {
      alertEl.style.opacity = '0';
      alertEl.style.transform = 'translateX(20px)';
      setTimeout(() => alertEl.remove(), 200);
    }
  }, 5000);
}

/***************************************
 * 5. 조건 키워드 검사
 ***************************************/
function meetsCondition(pageText, conditionKeywords) {
  if (!conditionKeywords || conditionKeywords.length === 0) return true;
  if (conditionKeywords.length === 1) {
    return conditionKeywords[0] && pageText.includes(conditionKeywords[0]);
  }
  const matchCount = conditionKeywords.filter((kw) => kw && pageText.includes(kw)).length;
  return matchCount >= 2;
}

/***************************************
 * 6. 메인 실행
 ***************************************/
let isProcessing = false;
let hasShownAlerts = false;

function isContextValid() {
  try {
    return !!chrome.runtime.id;
  } catch (e) {
    return false;
  }
}

function main(showAlerts) {
  if (isProcessing) return;
  if (!isContextValid()) {
    observer.disconnect();
    return;
  }
  isProcessing = true;
  observer.disconnect();

  clearHighlights();

  try {
    chrome.storage.local.get(['keywordDataArray', 'alertEnabled', 'groupData'], (res) => {
    const dataArray = res.keywordDataArray || [];
    const alertEnabled = res.alertEnabled ?? true;
    const groupData = res.groupData || null;

    if (dataArray.length > 0) {
      const pageText = document.body.textContent;

      // 인덱스 → 그룹 매핑
      const indexToGroup = {};
      if (groupData && groupData.groups) {
        groupData.groups.forEach((g) => {
          g.itemIndices.forEach((idx) => {
            indexToGroup[idx] = g;
          });
        });
      }

      // 그룹별 결과 수집
      const groupResults = {};  // groupId → { name, items: [{title, color, count}] }
      const ungroupedResults = [];

      dataArray.forEach((dataObj, idx) => {
        if (dataObj.enabled === false) return;

        if (meetsCondition(pageText, dataObj.conditionKeywords)) {
          const count = highlightKeywords(
            document.body,
            dataObj.listKeywords,
            dataObj.highlightColor,
            dataObj.ignoreCap,
            dataObj.ignoreSpace,
            dataObj.title,
            dataObj.description
          );

          if (count > 0 && alertEnabled && showAlerts && !hasShownAlerts) {
            const group = indexToGroup[idx];
            if (group) {
              if (!groupResults[group.id]) {
                groupResults[group.id] = { name: group.name, items: [] };
              }
              groupResults[group.id].items.push({
                title: dataObj.title,
                color: dataObj.highlightColor,
                count
              });
            } else {
              ungroupedResults.push({
                title: dataObj.title,
                description: dataObj.description,
                color: dataObj.highlightColor,
                count
              });
            }
          }
        }
      });

      // 알림 표시
      if (alertEnabled && showAlerts && !hasShownAlerts) {
        // 그룹 알림
        Object.values(groupResults).forEach((gr) => {
          if (gr.items.length === 1) {
            showAlert(gr.items[0].title, '', gr.items[0].color, gr.items[0].count);
          } else {
            showGroupAlert(gr.name, gr.items);
          }
        });
        // 비그룹 알림
        ungroupedResults.forEach((r) => {
          showAlert(r.title, r.description, r.color, r.count);
        });
      }

      if (showAlerts) hasShownAlerts = true;
    }

    isProcessing = false;
    observer.observe(document.documentElement, { childList: true, subtree: true });
  });
  } catch (e) {
    isProcessing = false;
    observer.disconnect();
  }
}

/***************************************
 * 7. 버블 툴팁
 ***************************************/
let activeBubble = null;
let bubbleTimeout = null;
let currentHighlight = null;

function showBubble(target) {
  removeBubble();

  const title = target.dataset.kfTitle;
  const desc = target.dataset.kfDesc;
  const color = target.dataset.kfColor;
  if (!title && !desc) return;

  const bubble = document.createElement('div');
  bubble.className = 'keyword-finder-bubble';

  const header = document.createElement('div');
  header.className = 'keyword-finder-bubble-header';
  header.style.backgroundColor = color || '#333';
  header.textContent = title;
  bubble.appendChild(header);

  const body = document.createElement('div');
  body.className = 'keyword-finder-bubble-body';
  body.textContent = desc;

  const kwBadge = document.createElement('span');
  kwBadge.className = 'keyword-finder-bubble-keyword';
  kwBadge.style.backgroundColor = color || '#333';
  kwBadge.textContent = target.textContent;
  body.appendChild(document.createElement('br'));
  body.appendChild(kwBadge);

  bubble.appendChild(body);
  document.body.appendChild(bubble);
  activeBubble = bubble;
  currentHighlight = target;

  const rect = target.getBoundingClientRect();
  const bubbleRect = bubble.getBoundingClientRect();

  let top = rect.top - bubbleRect.height - 8;
  let left = rect.left + (rect.width / 2) - (bubbleRect.width / 2);

  if (top < 8) {
    top = rect.bottom + 8;
  }
  if (left < 8) left = 8;
  if (left + bubbleRect.width > window.innerWidth - 8) {
    left = window.innerWidth - bubbleRect.width - 8;
  }

  bubble.style.top = top + 'px';
  bubble.style.left = left + 'px';

  requestAnimationFrame(() => {
    bubble.classList.add('show');
  });
}

function removeBubble() {
  clearTimeout(bubbleTimeout);
  if (activeBubble) {
    activeBubble.remove();
    activeBubble = null;
  }
  currentHighlight = null;
}

document.addEventListener('mousemove', (e) => {
  const target = e.target.closest('.keyword-finder-highlight');

  if (target === currentHighlight) return;

  clearTimeout(bubbleTimeout);

  if (target) {
    currentHighlight = target;
    bubbleTimeout = setTimeout(() => showBubble(target), 200);
  } else if (currentHighlight) {
    currentHighlight = null;
    bubbleTimeout = setTimeout(removeBubble, 150);
  }
});

document.addEventListener('scroll', removeBubble, true);

/***************************************
 * 8. 실행 트리거
 ***************************************/
let observerTimer = null;
const observer = new MutationObserver((mutations) => {
  const isBubbleOnly = mutations.every((m) => {
    const nodes = [...m.addedNodes, ...m.removedNodes];
    return nodes.length > 0 && nodes.every((n) =>
      n.nodeType === 1 && n.classList?.contains('keyword-finder-bubble')
    );
  });
  if (isBubbleOnly) return;

  clearTimeout(observerTimer);
  observerTimer = setTimeout(() => main(false), 500);
});

window.addEventListener('load', () => main(true));

try {
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.action === 'refreshHighlights') {
      hasShownAlerts = false;
      main(true);
    }
  });
} catch (e) {
  // Extension context already invalidated
}
