/***************************************
 * 1. 스타일 주입
 * (shadow root에는 문서 스타일시트가 닿지 않으므로 하이라이트의 핵심 모양은
 *  createHighlight()에서 인라인 !important로 지정. 여기서는 hover/말풍선/알림만)
 ***************************************/
(function injectStyles() {
  if (document.getElementById('kf-style')) return;
  const style = document.createElement('style');
  style.id = 'kf-style';
  style.textContent = `
    .keyword-finder-highlight {
      display: inline;
      font-weight: inherit !important;
      padding: 1px 2px;
      border-radius: 2px;
      text-shadow: none !important;
      box-shadow: none !important;
      box-decoration-break: clone;
      -webkit-box-decoration-break: clone;
      cursor: pointer;
      transition: background-color 0.15s ease, outline-color 0.15s ease;
    }

    .keyword-finder-highlight:hover {
      --kf-mix: 50%;
    }

    .keyword-finder-highlight.kf-current {
      --kf-mix: 60%;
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
      white-space: pre-wrap;
      word-break: break-word;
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

    .keyword-finder-bubble-note {
      margin-top: 6px;
      padding: 6px 8px;
      border-radius: 4px;
      background: #f3f4f6;
      color: #1f2937;
      font-size: 11px;
      line-height: 1.45;
    }

    .kf-alert-box {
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

    .kf-alert-box.show {
      opacity: 1;
      transform: translateX(0);
    }

    .kf-alert-accent {
      width: 4px;
      flex-shrink: 0;
    }

    .kf-alert-body {
      flex: 1;
      padding: 10px 12px;
      min-width: 0;
    }

    .kf-alert-title {
      font-size: 12px;
      font-weight: 600;
      color: #1f2937;
      margin-bottom: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .kf-alert-desc {
      font-size: 11px;
      color: #6b7280;
      line-height: 1.4;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .kf-alert-count {
      display: inline-block;
      margin-left: 6px;
      padding: 1px 6px;
      border-radius: 8px;
      font-size: 10px;
      font-weight: 600;
      color: #fff;
    }

    .kf-close-button {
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

    .kf-close-button:hover {
      background: #f9fafb;
      color: #6b7280;
    }

    .kf-alert-group-items {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 6px;
    }

    .kf-alert-group-item {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: #374151;
    }

    .kf-alert-group-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
    }

    .kf-alert-group-name {
      flex: 1;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .kf-alert-group-count {
      font-size: 10px;
      font-weight: 600;
      color: #fff;
      padding: 0 5px;
      border-radius: 6px;
      flex-shrink: 0;
    }
  `;
  (document.head || document.documentElement).appendChild(style);
})();

/***************************************
 * 2. 상수 / 유틸리티
 ***************************************/
const HL_CLASS = 'keyword-finder-highlight';
const HL_SELECTOR = '.' + HL_CLASS;
const KF_UI_CLASSES = [HL_CLASS, 'keyword-finder-bubble', 'kf-alert-box'];
const KF_UI_SELECTOR = '.keyword-finder-highlight, .keyword-finder-bubble, .kf-alert-box';
const KF_OVERLAY_CLASSES = ['keyword-finder-bubble', 'kf-alert-box'];
const XHTML_NS = 'http://www.w3.org/1999/xhtml';
// 텍스트를 건드리면 안 되는 요소 (입력 필드, 코드 실행/스타일 영역 등)
const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT',
  'SELECT', 'OPTION', 'OPTGROUP', 'IFRAME', 'OBJECT', 'TITLE'
]);
// 조건 키워드 검사용 페이지 텍스트에서 제외할 요소
const TEXT_SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
const WORD_CHAR = '[\\p{L}\\p{N}_]';
const INCREMENTAL_MAX_ROOTS = 300;
const NAV_DELAY = 800;
const MUTATION_DELAY = 500;
const STORAGE_DELAY = 150;
const STORAGE_KEYS = ['keywordDataArray', 'groupData', 'alertEnabled', 'globalEnabled', 'excludedSites'];
const RERUN_KEYS = ['keywordDataArray', 'groupData', 'globalEnabled', 'excludedSites'];
const IS_TOP = (() => {
  try {
    return window === window.top;
  } catch (e) {
    return false;
  }
})();
const sanitizeColor = DataUtils.sanitizeColor;

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function keywordString(kw) {
  if (typeof kw === 'string') return kw;
  if (typeof kw === 'number' && Number.isFinite(kw)) return String(kw);
  return '';
}

// 리스트의 키워드들을 하나의 정규식으로 합침 (긴 키워드 우선)
// matchMode: partial(부분) / word(앞뒤 경계) / prefix(앞 경계만 — 한국어 조사 대응)
function buildPattern(keywords, ignoreCap, ignoreSpace, matchMode) {
  const parts = new Map();
  (Array.isArray(keywords) ? keywords : []).forEach((raw) => {
    const kw = keywordString(raw);
    const k = ignoreSpace ? kw.replace(/\s+/g, '') : kw;
    if (!k) return;
    // ignoreSpace: 글자(코드 포인트) 단위로 이스케이프한 뒤 사이에 \s* 삽입
    const src = ignoreSpace ? Array.from(k).map(escapeRegExp).join('\\s*') : escapeRegExp(k);
    if (!parts.has(src)) parts.set(src, Array.from(k).length);
  });
  if (parts.size === 0) return null;
  const sorted = [...parts.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
  let source = '(?:' + sorted.join('|') + ')';
  if (matchMode === 'word') {
    source = `(?<!${WORD_CHAR})${source}(?!${WORD_CHAR})`;
  } else if (matchMode === 'prefix') {
    source = `(?<!${WORD_CHAR})${source}`;
  }
  try {
    return new RegExp(source, ignoreCap ? 'giu' : 'gu');
  } catch (e) {
    console.warn('[123 Finder] invalid keyword pattern', e);
    return null;
  }
}

// 정규화 키 → 원래 키워드 (먼저 정의된 키워드 우선)
function buildCanonMap(keywords, ignoreCap, ignoreSpace) {
  const map = new Map();
  (Array.isArray(keywords) ? keywords : []).forEach((raw) => {
    const kw = keywordString(raw);
    if (!kw) return;
    const key = DataUtils.canonicalKeyword(kw, ignoreCap, ignoreSpace);
    if (key && !map.has(key)) map.set(key, kw);
  });
  return map;
}

function resolveKeyword(list, matched) {
  const key = DataUtils.canonicalKeyword(matched, list.ignoreCap, list.ignoreSpace);
  return list.canon.get(key) ||
    (list.ignoreCap ? list.canon.get(key.toLocaleLowerCase()) : undefined) ||
    matched;
}

function hasAnyClass(el, classes) {
  const cl = el.classList;
  if (!cl || cl.length === 0) return false;
  for (const c of classes) if (cl.contains(c)) return true;
  return false;
}

// shadow 경계를 넘어 부모로 이동
function composedParent(node) {
  if (node.parentNode) {
    const p = node.parentNode;
    return p.nodeType === Node.DOCUMENT_FRAGMENT_NODE && p.host ? p.host : p;
  }
  return node.host || null;
}

// 하이라이트 대상에서 제외할 요소인지 (서브트리 전체 제외)
function isBlockedElement(el) {
  if (el.namespaceURI !== XHTML_NS) return true;        // SVG/MathML 내부 제외
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (hasAnyClass(el, KF_UI_CLASSES)) return true;       // 이미 하이라이트됨 / 확장 UI
  if (el.isContentEditable) return true;                 // 에디터 내용 보호
  return false;
}

// 증분 처리 루트가 제외 영역 안에 있는지 (조상 검사, shadow 경계 포함)
function isInsideBlocked(node) {
  let el = node.nodeType === Node.ELEMENT_NODE ? node : composedParent(node);
  while (el && el.nodeType === Node.ELEMENT_NODE) {
    if (isBlockedElement(el)) return true;
    el = composedParent(el);
  }
  return false;
}

/***************************************
 * 3. Shadow DOM 루트 추적
 ***************************************/
const shadowRoots = new Set();

function trackShadowRoot(sr) {
  if (shadowRoots.has(sr)) return;
  shadowRoots.add(sr);
  // 일시정지 중이 아니면 바로 관찰 시작 (일시정지 중이면 재연결 시 일괄 관찰)
  if (observerActive) {
    try { observer.observe(sr, OBSERVE_OPTS); } catch (e) { /* ignore */ }
  }
}

function isRootAlive(sr) {
  return !!(sr.host && sr.host.isConnected);
}

function pruneShadowRoots() {
  shadowRoots.forEach((sr) => { if (!isRootAlive(sr)) shadowRoots.delete(sr); });
}

// root 아래 텍스트 노드 순회 (open shadow root 재귀 포함)
// elementFilter(el) → true면 서브트리 제외
function walkText(root, elementFilter, onText) {
  if (root.nodeType === Node.TEXT_NODE) {
    onText(root);
    return;
  }
  if (root.nodeType === Node.ELEMENT_NODE && root.shadowRoot) {
    trackShadowRoot(root.shadowRoot);
    walkText(root.shadowRoot, elementFilter, onText);
  }
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.nodeType === Node.ELEMENT_NODE && elementFilter(n)
      ? NodeFilter.FILTER_REJECT
      : NodeFilter.FILTER_ACCEPT)
  });
  const hosts = [];
  while (walk.nextNode()) {
    const n = walk.currentNode;
    if (n.nodeType === Node.TEXT_NODE) {
      onText(n);
    } else if (n.shadowRoot) {
      hosts.push(n);
    }
  }
  hosts.forEach((h) => {
    trackShadowRoot(h.shadowRoot);
    walkText(h.shadowRoot, elementFilter, onText);
  });
}

function collectTextNodes(root) {
  const nodes = [];
  walkText(root, isBlockedElement, (n) => {
    if (n.nodeValue && n.nodeValue.trim()) nodes.push(n);
  });
  return nodes;
}

function isTextSkipElement(el) {
  return TEXT_SKIP_TAGS.has(el.tagName) || hasAnyClass(el, KF_OVERLAY_CLASSES);
}

function getText(root) {
  const parts = [];
  walkText(root, isTextSkipElement, (n) => { parts.push(n.nodeValue); });
  return parts.join('');
}

// 모든 하이라이트 (document + 추적 중인 shadow root)
function forEachHighlight(fn) {
  document.querySelectorAll(HL_SELECTOR).forEach(fn);
  shadowRoots.forEach((sr) => {
    if (isRootAlive(sr)) sr.querySelectorAll(HL_SELECTOR).forEach(fn);
  });
}

function countHighlights() {
  let n = document.getElementsByClassName(HL_CLASS).length;
  shadowRoots.forEach((sr) => {
    if (isRootAlive(sr)) n += sr.querySelectorAll(HL_SELECTOR).length;
  });
  return n;
}

// 문서 순서대로 정렬된 하이라이트 (shadow root 내용은 host 위치에 삽입)
function orderedHighlights(root) {
  const own = Array.from(root.querySelectorAll(HL_SELECTOR));
  const children = [];
  shadowRoots.forEach((sr) => {
    if (isRootAlive(sr) && sr.host.getRootNode() === root) children.push(sr);
  });
  if (children.length === 0) return own;
  const entries = own.map((el) => ({ anchor: el, items: [el] }));
  children.forEach((sr) => {
    const items = orderedHighlights(sr);
    if (items.length) entries.push({ anchor: sr.host, items });
  });
  entries.sort((a, b) => {
    if (a.anchor === b.anchor) return 0;
    return a.anchor.compareDocumentPosition(b.anchor) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
  });
  const out = [];
  entries.forEach((e) => { for (const it of e.items) out.push(it); });
  return out;
}

/***************************************
 * 4. 하이라이트 처리 (DOM API만 사용, innerHTML 없음)
 ***************************************/
function createHighlight(text, list, keyword) {
  const span = document.createElement('span');
  const color = list.meta.color;
  span.className = HL_CLASS;
  span.dataset.kfList = list.key;
  span.dataset.kfKw = keyword;
  // shadow root 안에서도 보이도록 핵심 모양은 인라인 !important
  span.style.setProperty('--kf-color', color);
  span.style.setProperty('background-color',
    'color-mix(in srgb, var(--kf-color) var(--kf-mix, 30%), transparent)', 'important');
  span.style.setProperty('border-bottom', `2px solid ${color}`, 'important');
  span.style.setProperty('color', 'inherit', 'important');
  span.textContent = text;
  return span;
}

// rest: 넘기면 매칭되지 않고 남은 일반 텍스트 노드들을 모음 (다음 리스트 처리용)
function highlightTextNode(node, list, rest) {
  const pattern = list.pattern;
  const text = node.nodeValue;
  let frag = null;
  let last = 0;
  let count = 0;
  let m;
  pattern.lastIndex = 0;
  while ((m = pattern.exec(text)) !== null) {
    if (!m[0]) { pattern.lastIndex++; continue; }
    if (!frag) frag = document.createDocumentFragment();
    if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
    frag.appendChild(createHighlight(m[0], list, resolveKeyword(list, m[0])));
    last = m.index + m[0].length;
    count++;
  }
  if (!frag || !node.parentNode) {
    if (rest && node.parentNode) rest.push(node);
    return 0;
  }
  if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
  if (rest) {
    frag.childNodes.forEach((c) => { if (c.nodeType === Node.TEXT_NODE) rest.push(c); });
  }
  node.parentNode.replaceChild(frag, node);
  return count;
}

function highlightIn(root, list) {
  let count = 0;
  collectTextNodes(root).forEach((node) => {
    count += highlightTextNode(node, list);
  });
  return count;
}

function clearHighlights() {
  removeBubble();
  jumpState.clear();
  currentJumpEl = null;
  const parents = new Set();
  const spans = [];
  forEachHighlight((el) => spans.push(el));
  spans.forEach((el) => {
    const parent = el.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(el.textContent), el);
    parents.add(parent);
  });
  parents.forEach((p) => p.normalize());
}

/***************************************
 * 5. 설정 / 사이트 규칙 / 리스트 준비
 ***************************************/
function getFrameHost() {
  return location.hostname || '';
}

// 최상위 탭의 호스트 (iframe이면 ancestorOrigins 등으로 추정)
function getTopHost() {
  if (IS_TOP) return getFrameHost();
  try {
    const h = window.top.location.hostname;
    if (h) return h;
  } catch (e) { /* cross-origin */ }
  try {
    const ao = location.ancestorOrigins;
    if (ao && ao.length) return new URL(ao[ao.length - 1]).hostname;
  } catch (e) { /* ignore */ }
  return '';
}

function siteMatches(patterns) {
  if (DataUtils.hostMatches(getFrameHost(), patterns)) return true;
  if (IS_TOP) return false;
  const top = getTopHost();
  return !!top && DataUtils.hostMatches(top, patterns);
}

function readSettings(res) {
  const d = DataUtils.SETTINGS_DEFAULTS;
  return {
    dataArray: Array.isArray(res.keywordDataArray) ? res.keywordDataArray : [],
    groupData: res.groupData && typeof res.groupData === 'object' ? res.groupData : null,
    alertEnabled: typeof res.alertEnabled === 'boolean' ? res.alertEnabled : d.alertEnabled,
    globalEnabled: typeof res.globalEnabled === 'boolean' ? res.globalEnabled : d.globalEnabled,
    excludedSites: Array.isArray(res.excludedSites) ? res.excludedSites : d.excludedSites.slice()
  };
}

function listKey(item, idx) {
  return item && typeof item.id === 'string' && item.id ? item.id : `idx_${idx}`;
}

// 적용 가능한 리스트(활성 + 키워드 있음 + 사이트 조건) 준비. 조건 키워드는 아직 평가 안 함
function buildLists(dataArray) {
  const lists = [];
  dataArray.forEach((item, idx) => {
    if (!item || typeof item !== 'object' || item.enabled === false) return;
    if (Array.isArray(item.sites) && item.sites.length > 0 && !siteMatches(item.sites)) return;
    const ignoreCap = item.ignoreCap === true;
    const ignoreSpace = item.ignoreSpace === true;
    const pattern = buildPattern(item.listKeywords, ignoreCap, ignoreSpace, item.matchMode);
    if (!pattern) return;
    const condKws = (Array.isArray(item.conditionKeywords) ? item.conditionKeywords : [])
      .map(keywordString)
      .filter(Boolean);
    const notes = item.keywordNotes && typeof item.keywordNotes === 'object' ? item.keywordNotes : {};
    lists.push({
      key: listKey(item, idx),
      idx,
      item,
      pattern,
      ignoreCap,
      ignoreSpace,
      canon: buildCanonMap(item.listKeywords, ignoreCap, ignoreSpace),
      condKws,
      condNeedles: condKws.map((k) => (ignoreCap ? k.toLowerCase() : k)),
      condMatched: new Set(),
      active: false,
      meta: {
        title: typeof item.title === 'string' ? item.title : '',
        description: typeof item.description === 'string' ? item.description : '',
        color: sanitizeColor(item.highlightColor),
        notes
      }
    });
  });
  return lists;
}

// 텍스트로 조건 키워드 매칭 누적 → 조건 충족 여부 반환
function updateCondition(list, getHay) {
  if (list.condKws.length > 0 && list.condMatched.size < list.condKws.length) {
    const hay = getHay(list.ignoreCap);
    list.condNeedles.forEach((needle, i) => {
      if (!list.condMatched.has(i) && hay.includes(needle)) list.condMatched.add(i);
    });
  }
  return DataUtils.conditionMet(
    list.condMatched.size, list.condKws.length, list.item.conditionMode, list.item.conditionMin
  );
}

function makeHayGetter(textFn) {
  let text = null;
  let lower = null;
  return (ignoreCap) => {
    if (text === null) text = textFn();
    if (!ignoreCap) return text;
    if (lower === null) lower = text.toLowerCase();
    return lower;
  };
}

/***************************************
 * 6. 알림 표시
 ***************************************/
function _getNextAlertTop() {
  let top = 16;
  document.querySelectorAll('.kf-alert-box').forEach((el) => {
    const bottom = el.offsetTop + el.offsetHeight + 8;
    if (bottom > top) top = bottom;
  });
  return top;
}

function _mountAlert(accentColor, body) {
  if (!document.body) return;
  const alertEl = document.createElement('div');
  alertEl.className = 'kf-alert-box';
  alertEl.style.top = _getNextAlertTop() + 'px';

  const accent = document.createElement('div');
  accent.className = 'kf-alert-accent';
  accent.style.backgroundColor = accentColor;

  const dismiss = () => {
    alertEl.style.opacity = '0';
    alertEl.style.transform = 'translateX(20px)';
    setTimeout(() => alertEl.remove(), 200);
  };

  const closeButton = document.createElement('button');
  closeButton.className = 'kf-close-button';
  closeButton.textContent = '×';
  closeButton.addEventListener('click', dismiss);

  alertEl.appendChild(accent);
  alertEl.appendChild(body);
  alertEl.appendChild(closeButton);
  document.body.appendChild(alertEl);

  requestAnimationFrame(() => alertEl.classList.add('show'));
  setTimeout(() => { if (alertEl.parentElement) dismiss(); }, 5000);
}

function _badge(className, color, text) {
  const el = document.createElement('span');
  el.className = className;
  el.style.backgroundColor = color;
  el.textContent = text;
  return el;
}

function showAlert(title, description, color, count) {
  const safeColor = sanitizeColor(color);
  const body = document.createElement('div');
  body.className = 'kf-alert-body';

  const titleEl = document.createElement('div');
  titleEl.className = 'kf-alert-title';
  titleEl.textContent = title;

  const descEl = document.createElement('div');
  descEl.className = 'kf-alert-desc';
  descEl.textContent = description || '';
  if (count > 0) descEl.appendChild(_badge('kf-alert-count', safeColor, count));

  body.appendChild(titleEl);
  body.appendChild(descEl);
  _mountAlert(safeColor, body);
}

function showGroupAlert(groupName, items) {
  const accentColor = sanitizeColor(items[0].color);
  const body = document.createElement('div');
  body.className = 'kf-alert-body';

  const titleEl = document.createElement('div');
  titleEl.className = 'kf-alert-title';
  titleEl.textContent = groupName;
  titleEl.appendChild(_badge('kf-alert-count', accentColor, items.reduce((s, it) => s + it.count, 0)));
  body.appendChild(titleEl);

  const itemsEl = document.createElement('div');
  itemsEl.className = 'kf-alert-group-items';
  items.forEach((it) => {
    const color = sanitizeColor(it.color);
    const row = document.createElement('div');
    row.className = 'kf-alert-group-item';

    const dot = document.createElement('span');
    dot.className = 'kf-alert-group-dot';
    dot.style.backgroundColor = color;

    const name = document.createElement('span');
    name.className = 'kf-alert-group-name';
    name.textContent = it.title;

    row.appendChild(dot);
    row.appendChild(name);
    row.appendChild(_badge('kf-alert-group-count', color, it.count));
    itemsEl.appendChild(row);
  });
  body.appendChild(itemsEl);
  _mountAlert(accentColor, body);
}

// results: [{ list, count }]
function showResultAlerts(results, groupData) {
  const lookup = DataUtils.buildGroupLookup(groupData);
  const groupResults = new Map();
  const ungrouped = [];
  results.forEach(({ list, count }) => {
    if (count <= 0) return;
    const { meta } = list;
    const group = lookup.get(list.key);
    if (group) {
      if (!groupResults.has(group)) groupResults.set(group, { name: group.name, items: [] });
      groupResults.get(group).items.push({ title: meta.title, color: meta.color, count });
    } else {
      ungrouped.push({ title: meta.title, description: meta.description, color: meta.color, count });
    }
  });

  groupResults.forEach((gr) => {
    if (gr.items.length === 1) {
      showAlert(gr.items[0].title, '', gr.items[0].color, gr.items[0].count);
    } else {
      showGroupAlert(typeof gr.name === 'string' ? gr.name : '', gr.items);
    }
  });
  ungrouped.forEach((r) => showAlert(r.title, r.description, r.color, r.count));
}

/***************************************
 * 7. 상태 / 실행 큐 / observer
 ***************************************/
const OBSERVE_OPTS = { childList: true, subtree: true };
// 마지막 전체 실행 결과. disabled: 전체 꺼짐/제외 사이트
const state = {
  ready: false,
  disabled: true,
  excluded: false,
  globalEnabled: true,
  settings: null,
  lists: [],
  listByKey: new Map()
};
let dead = false;
let taskQueue = Promise.resolve();
let observerTimer = null;
let navTimer = null;
let storageTimer = null;
let pendingNodes = new Set();
let observerActive = false;
let lastHref = location.href;

function isContextValid() {
  try {
    return !!chrome.runtime.id;
  } catch (e) {
    return false;
  }
}

// 확장 컨텍스트 무효화(업데이트/제거) → 모든 작업 중단
function shutdown() {
  if (dead) return;
  dead = true;
  observerActive = false;
  try { observer.disconnect(); } catch (e) { /* ignore */ }
  clearTimeout(observerTimer);
  clearTimeout(navTimer);
  clearTimeout(storageTimer);
  pendingNodes = new Set();
}

// 작업 직렬화: 예외가 나도 다음 작업은 계속 실행됨
function enqueue(task) {
  taskQueue = taskQueue
    .then(() => (dead ? undefined : task()))
    .catch((e) => console.warn('[123 Finder]', e));
  return taskQueue;
}

function loadSettings() {
  return new Promise((resolve) => {
    if (!isContextValid()) {
      shutdown();
      resolve(null);
      return;
    }
    try {
      chrome.storage.local.get(STORAGE_KEYS, (res) => {
        resolve(chrome.runtime.lastError || !res ? null : res);
      });
    } catch (e) {
      shutdown();
      resolve(null);
    }
  });
}

function reportResults() {
  const total = state.disabled ? 0 : countHighlights();
  if (!isContextValid()) {
    shutdown();
    return;
  }
  try {
    chrome.runtime.sendMessage({ action: 'kfResults', total }, () => {
      void chrome.runtime.lastError;
    });
  } catch (e) {
    // context invalidated
  }
}

function addPendingFromRecords(records) {
  for (const m of records) {
    m.addedNodes.forEach((n) => {
      if (n.nodeType === Node.TEXT_NODE) {
        pendingNodes.add(n);
      } else if (n.nodeType === Node.ELEMENT_NODE) {
        if (n.id === 'kf-style' || hasAnyClass(n, KF_UI_CLASSES)) return;
        pendingNodes.add(n);
      }
    });
  }
}

function connectObserver() {
  if (dead || !isContextValid()) {
    shutdown();
    return;
  }
  pruneShadowRoots();
  observer.observe(document.documentElement, OBSERVE_OPTS);
  shadowRoots.forEach((sr) => {
    try { observer.observe(sr, OBSERVE_OPTS); } catch (e) { /* ignore */ }
  });
  observerActive = true;
}

// 자체 DOM 변경이 observer에 잡히지 않도록 일시 정지 (대기 중인 페이지 변경은 보존)
function withObserverPaused(fn) {
  addPendingFromRecords(observer.takeRecords());
  observer.disconnect();
  observerActive = false;
  try {
    return fn();
  } finally {
    connectObserver();
  }
}

function scheduleIncremental() {
  if (pendingNodes.size === 0) return;
  clearTimeout(observerTimer);
  observerTimer = setTimeout(() => {
    const nodes = pendingNodes;
    pendingNodes = new Set();
    enqueue(() => incrementalRun(nodes));
  }, MUTATION_DELAY);
}

// SPA 이동 감지 (hash만 바뀐 경우는 해시 라우팅(#/, #!)일 때만 이동으로 간주)
function hrefChanged() {
  const href = location.href;
  if (href === lastHref) return false;
  const [a, ha = ''] = lastHref.split('#');
  const [b, hb = ''] = href.split('#');
  lastHref = href;
  if (a !== b) return true;
  const isRoute = (h) => h.startsWith('/') || h.startsWith('!');
  return ha !== hb && (isRoute(ha) || isRoute(hb));
}

function checkNavigation() {
  if (dead || !state.ready) return;
  if (!hrefChanged()) return;
  clearTimeout(navTimer);
  navTimer = setTimeout(() => {
    enqueue(() => fullRun({ alerts: true }));
  }, NAV_DELAY);
}

async function fullRun({ alerts }) {
  const res = await loadSettings();
  if (!res || dead) return;
  const settings = readSettings(res);
  state.settings = settings;
  state.globalEnabled = settings.globalEnabled;
  state.excluded = siteMatches(settings.excludedSites);
  state.disabled = !settings.globalEnabled || state.excluded;
  state.ready = true;

  if (!document.body) {
    reportResults();
    return;
  }

  withObserverPaused(() => {
    pendingNodes = new Set();
    clearTimeout(observerTimer);
    clearHighlights();
    pruneShadowRoots();
    if (state.disabled) {
      state.lists = [];
      state.listByKey = new Map();
      return;
    }

    const lists = buildLists(settings.dataArray);
    const getHay = makeHayGetter(() => getText(document.body));
    lists.forEach((list) => { list.active = updateCondition(list, getHay); });
    state.lists = lists;
    state.listByKey = new Map(lists.map((l) => [l.key, l]));

    const results = lists
      .filter((list) => list.active)
      .map((list) => ({ list, count: highlightIn(document.body, list) }));

    if (alerts && IS_TOP && settings.alertEnabled) {
      showResultAlerts(results, settings.groupData);
    }
  });
  reportResults();
}

// 추가된 노드 중 다른 추가 노드의 자손이 아닌 것만 (조상 체인 검사, O(n·depth))
function topLevelRoots(nodes) {
  const set = new Set();
  nodes.forEach((n) => { if (n.isConnected) set.add(n); });
  const roots = [];
  set.forEach((n) => {
    let p = composedParent(n);
    while (p) {
      if (set.has(p)) return;
      p = composedParent(p);
    }
    roots.push(n);
  });
  return roots;
}

// 동적으로 추가된 노드만 처리 (전체 재처리 X)
async function incrementalRun(nodes) {
  if (dead || !state.ready || state.disabled || !document.body) return;
  if (!isContextValid()) {
    shutdown();
    return;
  }

  let roots = topLevelRoots(nodes).filter((n) => !isInsideBlocked(n));
  if (roots.length === 0) return;
  if (roots.length > INCREMENTAL_MAX_ROOTS) roots = [document.body];

  withObserverPaused(() => {
    // 아직 조건 미충족 리스트: 새 노드의 텍스트로 조건 재평가 → 충족되면 페이지 전체에 적용
    const getHay = makeHayGetter(() => roots.map(getText).join('\n'));
    // 텍스트 노드 루트는 앞 리스트가 분할하면 교체되므로 남은 조각을 따라감
    const entries = roots.map((root) => (root.nodeType === Node.TEXT_NODE
      ? { texts: [root] }
      : { el: root }));
    state.lists.forEach((list) => {
      if (list.active) {
        entries.forEach((entry) => {
          if (entry.el) {
            if (entry.el.isConnected) highlightIn(entry.el, list);
            return;
          }
          const next = [];
          entry.texts.forEach((t) => { if (t.isConnected) highlightTextNode(t, list, next); });
          entry.texts = next;
        });
      } else if (updateCondition(list, getHay)) {
        list.active = true;
        highlightIn(document.body, list);
      }
    });
  });
  reportResults();
}

const observer = new MutationObserver((mutations) => {
  if (dead) return;
  addPendingFromRecords(mutations);
  checkNavigation();
  scheduleIncremental();
});

/***************************************
 * 8. 버블 툴팁
 ***************************************/
let activeBubble = null;
let bubbleTimeout = null;
let currentHighlight = null;

function showBubble(target) {
  removeBubble();
  if (!target.isConnected || !document.body) return;

  const list = state.listByKey.get(target.dataset.kfList);
  const meta = list ? list.meta : null;
  const title = meta ? meta.title : '';
  const desc = meta ? meta.description : '';
  const color = meta ? meta.color : sanitizeColor(target.style.getPropertyValue('--kf-color').trim());
  const keyword = target.dataset.kfKw || target.textContent;
  const note = meta && Object.prototype.hasOwnProperty.call(meta.notes, keyword) &&
    typeof meta.notes[keyword] === 'string' ? meta.notes[keyword] : '';
  if (!title && !desc && !note) return;

  const bubble = document.createElement('div');
  bubble.className = 'keyword-finder-bubble';

  if (title) {
    const header = document.createElement('div');
    header.className = 'keyword-finder-bubble-header';
    header.style.backgroundColor = color;
    header.textContent = title;
    bubble.appendChild(header);
  }

  const body = document.createElement('div');
  body.className = 'keyword-finder-bubble-body';
  if (desc) {
    body.appendChild(document.createTextNode(desc));
    body.appendChild(document.createElement('br'));
  }

  const kwBadge = document.createElement('span');
  kwBadge.className = 'keyword-finder-bubble-keyword';
  kwBadge.style.backgroundColor = color;
  kwBadge.textContent = keyword;
  body.appendChild(kwBadge);

  if (note) {
    const noteEl = document.createElement('div');
    noteEl.className = 'keyword-finder-bubble-note';
    noteEl.textContent = note;
    body.appendChild(noteEl);
  }

  bubble.appendChild(body);
  document.body.appendChild(bubble);
  activeBubble = bubble;
  currentHighlight = target;

  const rect = target.getBoundingClientRect();
  const bubbleRect = bubble.getBoundingClientRect();

  let top = rect.top - bubbleRect.height - 8;
  let left = rect.left + (rect.width / 2) - (bubbleRect.width / 2);
  if (top < 8) top = rect.bottom + 8;
  if (left < 8) left = 8;
  if (left + bubbleRect.width > window.innerWidth - 8) {
    left = window.innerWidth - bubbleRect.width - 8;
  }

  bubble.style.top = top + 'px';
  bubble.style.left = left + 'px';
  requestAnimationFrame(() => bubble.classList.add('show'));
}

function removeBubble() {
  clearTimeout(bubbleTimeout);
  if (activeBubble) {
    activeBubble.remove();
    activeBubble = null;
  }
  currentHighlight = null;
}

// shadow root 내부 하이라이트도 찾도록 composedPath()[0] 사용
function highlightFromEvent(e) {
  let t = typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target;
  if (t && t.nodeType === Node.TEXT_NODE) t = t.parentElement;
  return t instanceof Element ? t.closest(HL_SELECTOR) : null;
}

document.addEventListener('mousemove', (e) => {
  if (dead) return;
  const target = highlightFromEvent(e);
  if (target === currentHighlight) return;

  clearTimeout(bubbleTimeout);
  if (target) {
    currentHighlight = target;
    bubbleTimeout = setTimeout(() => showBubble(target), 200);
  } else if (currentHighlight) {
    currentHighlight = null;
    bubbleTimeout = setTimeout(removeBubble, 150);
  }
}, true);

document.addEventListener('scroll', () => { if (activeBubble) removeBubble(); }, true);

/***************************************
 * 9. 결과 조회 / 이동 (팝업·단축키, 최상위 프레임 전용)
 ***************************************/
const jumpState = new Map();   // filterKey → { el, index }
let currentJumpEl = null;
let currentJumpTimer = null;

function getResults() {
  const base = {
    host: getFrameHost(),
    excluded: state.excluded,
    globalEnabled: state.globalEnabled,
    total: 0,
    lists: []
  };
  if (state.disabled) return base;

  const counts = new Map();   // listKey → Map(keyword → count)
  forEachHighlight((el) => {
    const key = el.dataset.kfList;
    const kw = el.dataset.kfKw;
    if (!key || kw === undefined) return;
    if (!counts.has(key)) counts.set(key, new Map());
    const m = counts.get(key);
    m.set(kw, (m.get(kw) || 0) + 1);
    base.total++;
  });

  state.lists.forEach((list) => {
    const m = counts.get(list.key);
    if (!m) return;
    const keywords = [];
    let total = 0;
    // 리스트에 정의된 키워드 순서 유지
    const seen = new Set();
    (Array.isArray(list.item.listKeywords) ? list.item.listKeywords : []).forEach((raw) => {
      const kw = keywordString(raw);
      if (!kw || seen.has(kw) || !m.has(kw)) return;
      seen.add(kw);
      const count = m.get(kw);
      const note = typeof list.meta.notes[kw] === 'string' ? list.meta.notes[kw] : '';
      keywords.push({ keyword: kw, count, note });
      total += count;
    });
    // 원래 키워드로 해석되지 않은 매칭 (폴백)
    m.forEach((count, kw) => {
      if (seen.has(kw)) return;
      keywords.push({ keyword: kw, count, note: '' });
      total += count;
    });
    if (total > 0) {
      base.lists.push({ id: list.key, title: list.meta.title, color: list.meta.color, total, keywords });
    }
  });
  return base;
}

function markCurrent(el, color) {
  if (currentJumpEl && currentJumpEl !== el) {
    currentJumpEl.classList.remove('kf-current');
    currentJumpEl.style.removeProperty('outline');
    currentJumpEl.style.removeProperty('outline-offset');
  }
  clearTimeout(currentJumpTimer);
  currentJumpEl = el;
  el.classList.add('kf-current');
  // shadow root 안에서도 보이도록 인라인 지정
  el.style.setProperty('outline', `3px solid ${color}`, 'important');
  el.style.setProperty('outline-offset', '2px', 'important');
  currentJumpTimer = setTimeout(() => {
    el.classList.remove('kf-current');
    el.style.removeProperty('outline');
    el.style.removeProperty('outline-offset');
    if (currentJumpEl === el) currentJumpEl = null;
  }, 2000);
}

function jump(direction, listId, keyword) {
  if (state.disabled) return { index: 0, total: 0 };
  const hasList = typeof listId === 'string' && listId !== '';
  const hasKw = typeof keyword === 'string' && keyword !== '';
  const items = orderedHighlights(document).filter((el) =>
    (!hasList || el.dataset.kfList === listId) && (!hasKw || el.dataset.kfKw === keyword));
  const n = items.length;
  if (n === 0) return { index: 0, total: 0 };

  const filterKey = (hasList ? listId : '') + '\u0000' + (hasKw ? keyword : '');
  const st = jumpState.get(filterKey);
  let cur = st && st.el ? items.indexOf(st.el) : -1;
  if (cur < 0 && st) cur = Math.min(Math.max(st.index, 0), n - 1);   // 이전 대상이 사라짐 → 위치 유지

  let i;
  if (direction === 'prev') {
    i = cur < 0 ? n - 1 : (cur - 1 + n) % n;
  } else {
    i = cur < 0 ? 0 : (cur + 1) % n;
  }
  const el = items[i];
  jumpState.set(filterKey, { el, index: i });

  removeBubble();
  try {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch (e) {
    el.scrollIntoView();
  }
  const list = state.listByKey.get(el.dataset.kfList);
  markCurrent(el, list ? list.meta.color : DataUtils.DEFAULT_COLOR);
  return { index: i + 1, total: n };
}

/***************************************
 * 10. 실행 트리거
 ***************************************/
function startInitialRun() {
  lastHref = location.href;
  enqueue(() => fullRun({ alerts: true }));
}

// document_idle 시점에 load가 이미 끝났을 수 있음
if (document.readyState === 'complete') {
  startInitialRun();
} else {
  window.addEventListener('load', startInitialRun, { once: true });
}

window.addEventListener('popstate', checkNavigation);
window.addEventListener('hashchange', checkNavigation);

// 설정 변경 → 알림 없이 전체 재실행
try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (dead || area !== 'local') return;
    if (!RERUN_KEYS.some((k) => Object.prototype.hasOwnProperty.call(changes, k))) return;
    if (!isContextValid()) {
      shutdown();
      return;
    }
    clearTimeout(storageTimer);
    storageTimer = setTimeout(() => enqueue(() => fullRun({ alerts: false })), STORAGE_DELAY);
  });
} catch (e) {
  // Extension context already invalidated
}

try {
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (dead || !msg || typeof msg.action !== 'string') return false;
    switch (msg.action) {
      case 'refreshHighlights':
        // 구버전 SW 호환: 알림 없이 재실행
        enqueue(() => fullRun({ alerts: false }));
        return false;
      case 'kfGetResults':
        if (!IS_TOP) return false;
        enqueue(() => {
          if (!state.ready) return fullRun({ alerts: false });
          return undefined;
        }).then(() => {
          try { sendResponse(getResults()); } catch (e) { /* ignore */ }
        });
        return true;
      case 'kfJump':
        if (!IS_TOP) return false;
        enqueue(() => undefined).then(() => {
          let res = { index: 0, total: 0 };
          try {
            res = jump(msg.direction === 'prev' ? 'prev' : 'next', msg.listId, msg.keyword);
          } catch (e) {
            console.warn('[123 Finder]', e);
          }
          try { sendResponse(res); } catch (e) { /* ignore */ }
        });
        return true;
      default:
        return false;
    }
  });
} catch (e) {
  // Extension context already invalidated
}
