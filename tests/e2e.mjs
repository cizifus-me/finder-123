// tests/e2e.mjs — 확장을 Chromium에 실제로 로드해 주요 기능을 검증
// 실행: npm test  (사전 준비: npm install && npx playwright-core install chromium)
// 브랜드 Chrome은 --load-extension을 막으므로 Playwright Chromium(또는 CHROME 환경변수) 사용.
import { chromium } from 'playwright-core';
import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-e2e-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
function check(name, cond, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${!cond && detail ? '  → ' + detail : ''}`);
  if (!cond) failed++;
}

// ── 테스트 페이지 서버 (http) ─────────────────────────────
const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>kf test</title></head><body>
<p id="p1">AI 기술 개발 class 뉴스 C++ 개발자 R&amp;D amp said 한덕수가 말했다 대한덕수</p>
<textarea id="ta">AI 기술 class</textarea>
<div id="ce" contenteditable="true">AI in editor</div>
<div class="alert-box" id="hostAlert">host alert</div>
<svg><text id="svgt">AI svg</text></svg>
<kf-host id="shadowHost"></kf-host>
<iframe id="fr" srcdoc="<p id='inframe'>AI inside iframe</p>"></iframe>
<script>
customElements.define('kf-host', class extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }).innerHTML = '<p id="sh">AI in shadow</p>'; }
});
setTimeout(() => { const p = document.createElement('p'); p.id = 'dyn'; p.textContent = '블록체인 dynamic AI'; document.body.appendChild(p); }, 1500);
</script>
</body></html>`;
const pageServer = http.createServer((q, r) => {
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  r.end(PAGE);
}).listen(0);
const URL_PAGE = `http://127.0.0.1:${pageServer.address().port}/`;

// ── 구독용 https 서버 (자체 서명 인증서) ─────────────────
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1',
  '-keyout', path.join(TMP, 'key.pem'), '-out', path.join(TMP, 'cert.pem')], { stdio: 'ignore' });
let subVersion = 1;
const subServer = https.createServer({
  key: fs.readFileSync(path.join(TMP, 'key.pem')),
  cert: fs.readFileSync(path.join(TMP, 'cert.pem'))
}, (q, r) => {
  r.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  r.end(JSON.stringify([
    { title: 'Sub A', listKeywords: subVersion === 1 ? ['구독키워드'] : ['구독키워드', '추가'], conditionKeywords: [] },
    ...(subVersion === 1 ? [{ title: 'Sub B', listKeywords: ['b'], conditionKeywords: [] }] : [])
  ]));
}).listen(0);
const URL_SUB = `https://127.0.0.1:${subServer.address().port}/lists.json`;

// ── 브라우저 ─────────────────────────────────────────────
const ctx = await chromium.launchPersistentContext(path.join(TMP, 'profile'), {
  // headless shell은 확장을 지원하지 않으므로 full Chromium(channel 'chromium') 사용
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chromium' }),
  headless: true,
  ignoreHTTPSErrors: true,
  args: ['--headless=new', '--ignore-certificate-errors',
    `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`]
});
let [sw] = ctx.serviceWorkers();
if (!sw) sw = await ctx.waitForEvent('serviceworker');
const extId = sw.url().split('/')[2];
const errors = [];
sw.on('console', (m) => { if (m.type() === 'error') errors.push('SW: ' + m.text()); });
await wait(1000);

const store = (obj) => sw.evaluate((o) => chrome.storage.local.set(o), obj);
const read = (keys) => sw.evaluate((k) => chrome.storage.local.get(k), keys);
const now = Date.now();
const item = (id, extra) => ({
  id, conditionKeywords: [], highlightColor: '#E61E2B', enabled: true, updatedAt: now, ...extra
});

// ── 1. 하이라이트 기본 + 보안 ────────────────────────────
await sw.evaluate(() => chrome.storage.local.clear());
await store({
  schemaVersion: 2,
  alertEnabled: true,
  globalEnabled: true,
  excludedSites: [],
  keywordDataArray: [
    item('i_xss', { title: 'x" onmouseover="window.__pwned=1', description: 'd"><b>', listKeywords: ['AI', 'class', 'amp'],
      keywordNotes: { AI: '인공지능 메모' } }),
    item('i_cpp', { title: 'C', listKeywords: ['C++'], ignoreSpace: true }),
    item('i_cond', { title: 'Cond', conditionKeywords: ['기술', '개발'], conditionMode: 'all', listKeywords: ['블록체인'] }),
    item('i_word', { title: 'Word', listKeywords: ['said'], matchMode: 'word' }),
    item('i_prefix', { title: 'Prefix', listKeywords: ['한덕수'], matchMode: 'prefix' }),
    item('i_site', { title: 'OtherSite', listKeywords: ['뉴스'], sites: ['example.com'] }),
    item('i_cap', { title: 'Cap', listKeywords: ['ai'], ignoreCap: true, matchMode: 'word', enabled: false })
  ],
  groupData: { groups: [], ungroupedIds: [], updatedAt: now }
});

const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push('page: ' + e.message));
await page.goto(URL_PAGE);
await page.waitForTimeout(3000);

const r1 = await page.evaluate(() => ({
  hl: [...document.querySelectorAll('.keyword-finder-highlight')].map((e) => e.textContent + '@' + e.parentElement.id),
  handlerAttr: document.querySelectorAll('[onmouseover]').length,
  ta: document.getElementById('ta').value,
  ce: document.getElementById('ce').innerHTML,
  svg: document.getElementById('svgt').textContent === 'AI svg' && !document.querySelector('#svgt span'),
  hostAlertPos: getComputedStyle(document.getElementById('hostAlert')).position,
  alerts: document.querySelectorAll('.kf-alert-box').length,
  shadow: !!document.getElementById('shadowHost').shadowRoot.querySelector('.keyword-finder-highlight'),
  iframe: !!document.getElementById('fr').contentDocument?.querySelector('.keyword-finder-highlight')
}));
const has = (s) => r1.hl.includes(s);
check('기본 하이라이트 (AI, class, amp, C++)', has('AI@p1') && has('class@p1') && has('amp@p1') && has('C++@p1'), JSON.stringify(r1.hl));
check('속성 주입 없음', r1.handlerAttr === 0);
check('textarea / contenteditable / SVG 보호', r1.ta === 'AI 기술 class' && r1.ce === 'AI in editor' && r1.svg);
check('사이트 CSS 충돌 없음', r1.hostAlertPos === 'static');
check('단어 단위: said 단독은 매칭', has('said@p1'));
check('앞부분 일치: 한덕수가 매칭, 대한덕수 제외', r1.hl.filter((h) => h === '한덕수@p1').length === 1, JSON.stringify(r1.hl));
check('사이트 제한 리스트는 다른 사이트에서 미적용', !has('뉴스@p1'));
check('조건 all + 동적 노드 하이라이트', has('블록체인@dyn') && has('AI@dyn'));
check('Shadow DOM 하이라이트', r1.shadow);
check('iframe 하이라이트', r1.iframe);
check('최초 알림 표시', r1.alerts > 0, String(r1.alerts));

await page.hover('#p1 .keyword-finder-highlight');
await page.waitForTimeout(500);
const bubble = await page.evaluate(() => document.querySelector('.keyword-finder-bubble')?.textContent || '');
check('XSS 미실행', (await page.evaluate(() => window.__pwned)) === undefined);
check('말풍선에 키워드 메모 표시', bubble.includes('인공지능 메모'), bubble);

// ── 2. 결과/이동/배지 (SW에서 탭으로 메시지) ──────────────
await page.bringToFront();
const tabInfo = await sw.evaluate(async () => {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const res = await chrome.tabs.sendMessage(tab.id, { action: 'kfGetResults' }, { frameId: 0 });
  const jump1 = await chrome.tabs.sendMessage(tab.id, { action: 'kfJump', direction: 'next', listId: 'i_xss', keyword: 'AI' }, { frameId: 0 });
  const jump2 = await chrome.tabs.sendMessage(tab.id, { action: 'kfJump', direction: 'next', listId: 'i_xss', keyword: 'AI' }, { frameId: 0 });
  const badge = await chrome.action.getBadgeText({ tabId: tab.id });
  return { res, jump1, jump2, badge };
});
const xssList = tabInfo.res?.lists?.find((l) => l.id === 'i_xss');
check('kfGetResults 응답', tabInfo.res && tabInfo.res.total > 0 && !!xssList, JSON.stringify(tabInfo.res));
check('키워드별 개수 + 메모', !!xssList?.keywords?.find((k) => k.keyword === 'AI' && k.count >= 2 && k.note === '인공지능 메모'), JSON.stringify(xssList));
check('kfJump 순환 이동', tabInfo.jump1?.index === 1 && tabInfo.jump2?.index === 2, JSON.stringify([tabInfo.jump1, tabInfo.jump2]));
check('kf-current 강조 (Shadow DOM 포함)', await page.evaluate(() =>
  !!(document.querySelector('.kf-current') || document.getElementById('shadowHost').shadowRoot.querySelector('.kf-current'))));
check('아이콘 배지 숫자', /^\d+\+?$/.test(tabInfo.badge) && parseInt(tabInfo.badge, 10) >= tabInfo.res.total, tabInfo.badge);

// ── 3. 설정 변경: 알림 재표시 안 함, 누적 없음, 끄기/제외 ──
const countSpans = () => page.evaluate(() => [...document.querySelectorAll('span')].filter((s) => !s.closest('.kf-alert-box')).length);
await page.waitForTimeout(5500); // 최초 알림 사라질 때까지
const spansBefore = await countSpans();
for (let i = 0; i < 3; i++) {
  await sw.evaluate((i) => chrome.storage.local.get('keywordDataArray', (r) => {
    r.keywordDataArray[1].description = 'v' + i;
    chrome.storage.local.set(r);
  }), i);
  await page.waitForTimeout(700);
}
check('설정 변경 시 알림 재표시 안 함', (await page.evaluate(() => document.querySelectorAll('.kf-alert-box').length)) === 0);
check('재실행 반복해도 span 누적 없음', (await countSpans()) === spansBefore, `${spansBefore} → ${await countSpans()}`);

await store({ globalEnabled: false });
await page.waitForTimeout(800);
check('전체 끄기 → 하이라이트 제거', (await page.evaluate(() => document.querySelectorAll('.keyword-finder-highlight').length)) === 0);
await store({ globalEnabled: true, excludedSites: ['127.0.0.1'] });
await page.waitForTimeout(800);
check('제외 사이트 → 하이라이트 없음', (await page.evaluate(() => document.querySelectorAll('.keyword-finder-highlight').length)) === 0);
await store({ excludedSites: [] });
await page.waitForTimeout(800);
check('제외 해제 → 복구', (await page.evaluate(() => document.querySelectorAll('.keyword-finder-highlight').length)) > 0);

// SPA 이동 시 알림
await page.evaluate(() => {
  history.pushState({}, '', '/next');
  const p = document.createElement('p');
  p.textContent = 'AI after navigation';
  document.body.appendChild(p);
});
await page.waitForTimeout(1500);
check('SPA URL 변경 시 알림', (await page.evaluate(() => document.querySelectorAll('.kf-alert-box').length)) > 0);

// ── 4. 팝업: 마이그레이션, 백업 ──────────────────────────
await sw.evaluate(() => chrome.storage.local.clear());
await store({
  keywordDataArray: [
    { title: 'L0', listKeywords: ['a'], conditionKeywords: [], enabled: true, isDefault: true }, // 2.1부터 기본 샘플도 삭제 가능
    { title: 'L1', listKeywords: ['b'], conditionKeywords: [] },
    { title: 'L2', listKeywords: ['c'], conditionKeywords: [] }
  ],
  groupData: { groups: [{ id: 'g1', name: 'G', collapsed: false, itemIndices: [2] }], ungroupedIndices: [0, 1] },
  firebaseUser: { uid: 'u', idToken: 'SECRET', refreshToken: 'SECRET', expiresAt: 0 }
});
const pop = await ctx.newPage();
pop.on('pageerror', (e) => errors.push('popup: ' + e.message));
await pop.goto(`chrome-extension://${extId}/pages/popup.html`);
await pop.waitForTimeout(1500);
const mig = await read(['schemaVersion', 'keywordDataArray', 'groupData']);
const l2 = mig.keywordDataArray?.find((x) => x.title === 'L2');
check('구버전 데이터 마이그레이션', mig.schemaVersion === 2 && !!l2?.id && mig.groupData?.groups?.[0]?.itemIds?.[0] === l2?.id, JSON.stringify(mig.groupData));
check('팝업 카드 렌더링', (await pop.locator('.file-card').count()) === 3);

const [dl] = await Promise.all([pop.waitForEvent('download'), pop.locator('#backupBtn').click()]);
const backup = fs.readFileSync(await dl.path(), 'utf8');
check('백업에 토큰 없음', !backup.includes('SECRET'));

// 카드 삭제 → deletedItems 기록
const firstId = mig.keywordDataArray[0].id;
await pop.locator('.file-card .mini-btn.delete').first().click();
await pop.locator('.modal-btn-ok').click();
await pop.waitForTimeout(700);
const afterDel = await read(['keywordDataArray', 'deletedItems']);
check('기본 샘플 삭제 + deletedItems 기록', afterDel.keywordDataArray.length === 2 && !!afterDel.deletedItems?.[firstId], JSON.stringify(afterDel.deletedItems));

// ── 5. URL 구독 (SW 메시지) ──────────────────────────────
const sub1 = await pop.evaluate((url) => chrome.runtime.sendMessage({ action: 'kfSubscribe', url }), URL_SUB);
let subItems = (await read('keywordDataArray')).keywordDataArray.filter((x) => x.source?.url === URL_SUB);
check('구독 추가', sub1?.ok === true && subItems.length === 2, JSON.stringify(sub1));
const subAId = subItems.find((x) => x.title === 'Sub A')?.id;
// 사용자가 색 변경 후 원격 변경 → 갱신
await sw.evaluate((id) => chrome.storage.local.get('keywordDataArray', (r) => {
  r.keywordDataArray.find((x) => x.id === id).highlightColor = '#339AF0';
  chrome.storage.local.set(r);
}), subAId);
subVersion = 2;
const ref = await pop.evaluate(() => chrome.runtime.sendMessage({ action: 'kfRefreshSubscriptions' }));
subItems = (await read('keywordDataArray')).keywordDataArray.filter((x) => x.source?.url === URL_SUB);
const subA = subItems.find((x) => x.title === 'Sub A');
check('구독 갱신: 내용 반영 + 사라진 항목 제거', ref?.ok === true && subItems.length === 1 && subA?.listKeywords?.includes('추가'), JSON.stringify(ref));
check('구독 갱신: id/색상 유지', subA?.id === subAId && subA?.highlightColor === '#339AF0');
const httpSub = await pop.evaluate(() => chrome.runtime.sendMessage({ action: 'kfSubscribe', url: 'http://example.com/x.json' }));
check('http 구독 거부', httpSub?.ok === false);

// ── 6. 동기화 상태 (미로그인) ────────────────────────────
const st = await pop.evaluate(() => chrome.runtime.sendMessage({ action: 'kfGetSyncStatus' }));
check('동기화 상태 조회 (미로그인)', st?.status === 'not_logged_in', JSON.stringify(st));

// ── 7. 다른 페이지 로드 ──────────────────────────────────
for (const p of ['pages/sync.html', 'pages/howtouse.html', 'pages/notice.html', 'pages/coffee.html']) {
  const pg = await ctx.newPage();
  pg.on('pageerror', (e) => errors.push(p + ': ' + e.message));
  pg.on('requestfailed', (r) => { if (r.url().startsWith('chrome-extension://')) errors.push(p + ': 로드 실패 ' + r.url()); });
  pg.on('response', (r) => { if (r.url().startsWith('chrome-extension://') && r.status() >= 400) errors.push(p + ': ' + r.status() + ' ' + r.url()); });
  await pg.goto(`chrome-extension://${extId}/${p}`);
  await pg.waitForTimeout(800);
  const untranslated = await pg.evaluate(() => [...document.querySelectorAll('[data-i18n]')]
    .filter((el) => el.textContent === el.dataset.i18n).map((el) => el.dataset.i18n));
  check(`${p} 번역 키 누락 없음`, untranslated.length === 0, untranslated.join(', '));
  const footer = await pg.evaluate(() => document.querySelector('[data-version]')?.textContent || '');
  const ver = await pg.evaluate(() => chrome.runtime.getManifest().version);
  check(`${p} footer 버전 (v${ver})`, footer.endsWith('v' + ver), footer);
  await pg.close();
}

// ── 8. 코드에서 fetch/다운로드로 쓰는 리소스 경로 확인 ─────────
const assetPage = await ctx.newPage();
await assetPage.goto(`chrome-extension://${extId}/pages/howtouse.html`);
for (const a of ['/assets/123-data.json', '/assets/123-finder-sample.json', '/assets/qr.png', '/icons/icon-128.png', '/lang/ko.json', '/lang/en.json']) {
  const ok = await assetPage.evaluate((u) => fetch(u).then((r) => r.ok).catch(() => false), a);
  check(`리소스 ${a}`, ok);
}
await assetPage.close();

check('JS 에러 없음', errors.length === 0, errors.join(' | '));

await ctx.close();
pageServer.close();
subServer.close();
fs.rmSync(TMP, { recursive: true, force: true });
console.log(failed ? `\n${failed}개 실패` : '\n모두 통과');
process.exit(failed ? 1 : 0);
