// ================================
// Google Sheets Apps Script URL
// 배포 후 아래 URL을 교체하세요
// ================================
const NOTICE_API_URL = 'https://script.google.com/macros/s/AKfycby-0V1dHsjvzpbqoUPbihbmH_Jn_1NxCqHsbhNucGfnBk9jXJIf4JCnUxtSW5PtfuNcrg/exec';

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
      noticeList.innerHTML = '<div class="error">' + t('notice.error') + '</div>';
    }
  }
}

function updateNoticeList(posts) {
  const noticeList = document.getElementById('noticeList');

  if (!posts || posts.length === 0) {
    noticeList.innerHTML = '<div class="error">' + t('notice.empty') + '</div>';
    return;
  }

  noticeList.innerHTML = '';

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
    const titleText = document.createTextNode(' ' + post.title);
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
    content.innerHTML = post.content;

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
