// ================================
// Google Sheets Apps Script URL
// 배포 후 아래 URL을 교체하세요
// ================================
const NOTICE_API_URL = 'https://script.google.com/macros/s/AKfycby-0V1dHsjvzpbqoUPbihbmH_Jn_1NxCqHsbhNucGfnBk9jXJIf4JCnUxtSW5PtfuNcrg/exec';

// 원격 공지 HTML 정화: 허용 태그만 남기고 속성 제거 (링크는 http/https만)
const NOTICE_ALLOWED_TAGS = new Set([
  'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'UL', 'OL', 'LI', 'A',
  'SPAN', 'DIV', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'HR', 'CODE', 'PRE'
]);

function sanitizeNoticeHtml(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  const clean = (node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) return;
      if (child.nodeType !== Node.ELEMENT_NODE || !NOTICE_ALLOWED_TAGS.has(child.tagName)) {
        // 허용되지 않은 요소: SCRIPT/STYLE 등은 통째로 제거, 나머지는 텍스트만 유지
        if (child.nodeType === Node.ELEMENT_NODE && !['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'TEMPLATE'].includes(child.tagName)) {
          clean(child);
          child.replaceWith(...child.childNodes);
        } else {
          child.remove();
        }
        return;
      }
      const href = child.tagName === 'A' ? child.getAttribute('href') : null;
      [...child.attributes].forEach((attr) => child.removeAttribute(attr.name));
      if (href && /^https?:\/\//i.test(href.trim())) {
        child.setAttribute('href', href.trim());
        child.setAttribute('target', '_blank');
        child.setAttribute('rel', 'noopener noreferrer');
      }
      clean(child);
    });
  };
  clean(doc.body);
  const frag = document.createDocumentFragment();
  frag.append(...doc.body.childNodes);
  return frag;
}

async function fetchNotices() {
  const noticeList = document.getElementById('noticeList');

  try {
    const response = await fetch(NOTICE_API_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    updateNoticeList(data.posts);
  } catch (error) {
    console.error('공지사항 업데이트 중 오류:', error);
    if (!noticeList.querySelector('.error')) {
      showNoticeMessage(t('notice.error'));
    }
  }
}

function showNoticeMessage(message) {
  const noticeList = document.getElementById('noticeList');
  const el = document.createElement('div');
  el.className = 'error';
  el.textContent = message;
  noticeList.replaceChildren(el);
}

function updateNoticeList(posts) {
  const noticeList = document.getElementById('noticeList');

  if (!posts || posts.length === 0) {
    showNoticeMessage(t('notice.empty'));
    return;
  }

  noticeList.textContent = '';

  posts.forEach((post) => {
    if (post.status !== 'public') return;
    if (post.lang && post.lang !== window.currentLang) return;

    const date = new Date(post.created_at);
    const formattedDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

    const noticeItem = document.createElement('div');
    noticeItem.className = 'notice-item';

    // 헤더
    const header = document.createElement('div');
    header.className = 'notice-header';

    const titleDiv = document.createElement('div');
    titleDiv.className = 'notice-title';
    const titleIcon = document.createElement('i');
    titleIcon.className = 'fa-solid fa-circle-info';
    const titleText = document.createTextNode(' ' + String(post.title ?? ''));
    titleDiv.appendChild(titleIcon);
    titleDiv.appendChild(titleText);

    const metaDiv = document.createElement('div');
    metaDiv.className = 'notice-meta';
    const dateDiv = document.createElement('div');
    dateDiv.className = 'notice-date';
    const dateIcon = document.createElement('i');
    dateIcon.className = 'fa-regular fa-calendar';
    const dateText = document.createTextNode(' ' + formattedDate);
    dateDiv.appendChild(dateIcon);
    dateDiv.appendChild(dateText);
    metaDiv.appendChild(dateDiv);

    header.appendChild(titleDiv);
    header.appendChild(metaDiv);

    // 콘텐츠
    const content = document.createElement('div');
    content.className = 'notice-content';
    content.appendChild(sanitizeNoticeHtml(post.content));

    // 클릭 토글
    header.addEventListener('click', () => {
      document.querySelectorAll('.notice-content.active').forEach((el) => {
        if (el !== content) el.classList.remove('active');
      });
      content.classList.toggle('active');
    });

    noticeItem.appendChild(header);
    noticeItem.appendChild(content);
    noticeList.appendChild(noticeItem);
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  await window.i18nReady;
  fetchNotices();
});
