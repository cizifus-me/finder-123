chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    try {
      const response = await fetch(chrome.runtime.getURL('data.json'));
      const defaultData = await response.json();

      chrome.storage.local.get('keywordDataArray', (res) => {
        const arr = res.keywordDataArray || [];
        arr.push(defaultData);
        chrome.storage.local.set({ keywordDataArray: arr });
      });
    } catch (error) {
      console.error('Failed to load default data.json:', error);
    }
  }
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.keywordDataArray) {
    chrome.tabs.query({}, (tabs) => {
      tabs.forEach((tab) => {
        chrome.tabs.sendMessage(tab.id, { action: 'refreshHighlights' }).catch(() => {});
      });
    });
  }
});
