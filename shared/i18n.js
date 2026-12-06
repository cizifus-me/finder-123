// i18n.js — 다국어 지원 모듈
(function () {
  let _translations = {};
  let _ready = false;

  window.currentLang = 'ko';

  // t(key, arg0, arg1, ...) — 번역 함수
  window.t = function (key) {
    let str = _translations[key] || key;
    for (let i = 1; i < arguments.length; i++) {
      str = str.replace('{' + (i - 1) + '}', arguments[i]);
    }
    return str;
  };

  // DOM 요소에 번역 적용
  window.applyI18n = function () {
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function (el) {
      el.placeholder = t(el.dataset.i18nPlaceholder);
    });
    document.querySelectorAll('[data-i18n-title]').forEach(function (el) {
      el.title = t(el.dataset.i18nTitle);
    });
  };

  // 언어 변경
  window.setLanguage = function (lang) {
    chrome.storage.local.set({ lang: lang }, function () {
      location.reload();
    });
  };

  // footer 버전 표시 (manifest 기준)
  function applyVersion() {
    var version = chrome.runtime.getManifest().version;
    document.querySelectorAll('[data-version]').forEach(function (el) {
      el.textContent = '12.3 Finder v' + version;
    });
  }

  // 언어 스위처 초기화 (footer)
  function initLangSwitch() {
    document.querySelectorAll('.lang-btn').forEach(function (btn) {
      if (btn.dataset.lang === window.currentLang) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
      btn.addEventListener('click', function () {
        setLanguage(btn.dataset.lang);
      });
    });
  }

  // 번역 로드
  window.i18nReady = new Promise(function (resolve) {
    chrome.storage.local.get('lang', function (res) {
      var lang = res.lang || 'ko';
      window.currentLang = lang;

      fetch('/lang/' + lang + '.json')
        .then(function (r) { return r.json(); })
        .then(function (data) {
          _translations = data;
          _ready = true;
        })
        .catch(function () {
          console.warn('i18n: failed to load lang/' + lang + '.json, using keys as fallback');
          _ready = true;
        })
        .finally(function () {
          if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', function () {
              applyI18n();
              applyVersion();
              initLangSwitch();
              resolve();
            });
          } else {
            applyI18n();
            applyVersion();
            initLangSwitch();
            resolve();
          }
        });
    });
  });
})();
