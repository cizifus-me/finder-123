document.addEventListener('DOMContentLoaded', async () => {
  await window.i18nReady;

  const versionSpan = document.getElementById('aboutVersion');
  const versionText = document.querySelector('.version-text');
  const manifest = chrome.runtime.getManifest();

  if (versionSpan) {
    versionSpan.textContent = manifest.version;
  }

  if (versionText) {
    versionText.addEventListener('click', async () => {
      try {
        if (!confirm(t('guide.confirmLoadSample'))) {
          return;
        }

        const response = await fetch('123-data.json');
        const sourceData = await response.json();
        const colorMap = {
          red: '#E61E2B', orange: '#FF9F1C', yellow: '#FCC419',
          blue: '#339AF0', purple: '#8B5CF6', pink: '#F06595',
          gray: '#71717A', teal: '#087F5B'
        };
        const conditionKeywords = [
          '정부','국회','의회','정당','여당','야당','보수','진보',
          '정책','선거','투표','국민의힘','민주당','탄핵','내란',
          '대통령','총선','반란'
        ];
        const defaultDataArray = sourceData.categories.map((cat) => {
          let names = [];
          if (cat.persons) {
            names = cat.persons.map((p) => p.name);
          }
          if (cat.subcategories) {
            cat.subcategories.forEach((sub) => {
              names.push(...sub.persons.map((p) => p.name));
            });
          }
          return {
            title: cat.name,
            description: cat.description,
            conditionKeywords,
            listKeywords: names,
            highlightColor: colorMap[cat.color] || '#E61E2B',
            enabled: true
          };
        });

        chrome.storage.local.get(['keywordDataArray', 'groupData'], (res) => {
          const existingArr = res.keywordDataArray || [];
          let groupData = res.groupData || {
            groups: [],
            ungroupedIndices: Array.from({ length: existingArr.length }, (_, i) => i)
          };
          let addedCount = 0;
          const addedIndices = [];

          defaultDataArray.forEach((defaultData) => {
            const isDuplicate = existingArr.some((item) => item.title === defaultData.title);
            if (!isDuplicate) {
              defaultData.enabled = true;
              addedIndices.push(existingArr.length);
              existingArr.push(defaultData);
              addedCount++;
            }
          });

          if (addedCount === 0) {
            alert(t('guide.alertAllDuplicate'));
            return;
          }

          // "12.3 내란" 그룹이 이미 있으면 거기에 추가, 없으면 새로 생성
          let targetGroup = groupData.groups.find((g) => g.name === '12.3 내란');
          if (!targetGroup) {
            targetGroup = {
              id: 'g_123_' + Date.now(),
              name: '12.3 내란',
              collapsed: false,
              itemIndices: []
            };
            groupData.groups.push(targetGroup);
          }
          targetGroup.itemIndices.push(...addedIndices);

          chrome.storage.local.set({ keywordDataArray: existingArr, groupData }, () => {
            alert(t('guide.alertAddedToGroup', addedCount));
            chrome.runtime.sendMessage({ action: 'reloadPopup' });
          });
        });
      } catch (error) {
        console.error('Failed to load default data:', error);
        alert(t('guide.alertLoadError'));
      }
    });
  }
});
