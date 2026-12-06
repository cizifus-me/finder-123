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

        const response = await fetch('/assets/123-data.json');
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
        // 인물별 역할/태그는 키워드 메모로 보존
        const defaultDataArray = sourceData.categories.map((cat) => {
          const persons = [...(cat.persons || [])];
          (cat.subcategories || []).forEach((sub) => persons.push(...(sub.persons || [])));
          const keywordNotes = {};
          persons.forEach((p) => {
            const info = [p.role, (p.tags || []).join(', ')].filter(Boolean).join(' · ');
            // 재판 현황이 있으면 기준일과 함께 덧붙임 (메모는 한 줄 형식이라 줄바꿈 없이)
            const trial = p.status ? `⚖ ${p.status}${p.asOf ? ` (${p.asOf} 기준)` : ''}` : '';
            const note = [info, trial].filter(Boolean).join(' — ');
            if (p.name && note) keywordNotes[p.name] = note;
          });
          return DataUtils.normalizeItem({
            title: cat.name,
            description: cat.description,
            conditionKeywords,
            listKeywords: persons.map((p) => p.name),
            keywordNotes,
            matchMode: 'prefix',
            highlightColor: colorMap[cat.color] || '#E61E2B',
            enabled: true
          }).item;
        }).filter(Boolean);

        chrome.storage.local.get(null, (res) => {
          // 구버전 데이터면 먼저 v2 스키마로 변환
          const migrated = DataUtils.migrateStorage(res) || {};
          const existingArr = migrated.keywordDataArray || res.keywordDataArray || [];
          const groupData = DataUtils.normalizeGroupData(migrated.groupData || res.groupData, existingArr);

          const existingTitles = new Set(existingArr.map((item) => item.title));
          const added = defaultDataArray.filter((item) => !existingTitles.has(item.title));
          if (added.length === 0) {
            alert(t('guide.alertAllDuplicate'));
            return;
          }
          existingArr.push(...added);

          // "12.3 내란" 그룹이 이미 있으면 거기에 추가, 없으면 새로 생성
          let targetGroup = groupData.groups.find((g) => g.name === '12.3 내란');
          if (!targetGroup) {
            targetGroup = { id: 'g_123_' + Date.now(), name: '12.3 내란', collapsed: false, itemIds: [] };
            groupData.groups.push(targetGroup);
          }
          targetGroup.itemIds.push(...added.map((item) => item.id));
          const finalGroupData = DataUtils.normalizeGroupData(groupData, existingArr);
          finalGroupData.updatedAt = Date.now();

          chrome.storage.local.set({ ...migrated, keywordDataArray: existingArr, groupData: finalGroupData }, () => {
            alert(t('guide.alertAddedToGroup', added.length));
          });
        });
      } catch (error) {
        console.error('Failed to load default data:', error);
        alert(t('guide.alertLoadError'));
      }
    });
  }
});
