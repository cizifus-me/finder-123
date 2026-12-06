// firebase-auth.js — Firebase 인증 모듈 (REST API)
const FirebaseAuth = (() => {
  const SCOPES = 'openid email profile';
  const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
  const TOKEN_EXCHANGE_URL = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=${FIREBASE_CONFIG.apiKey}`;
  const TOKEN_REFRESH_URL = `https://securetoken.googleapis.com/v1/token?key=${FIREBASE_CONFIG.apiKey}`;

  // Google OAuth access_token 획득
  function _getGoogleAccessToken() {
    return new Promise((resolve, reject) => {
      const redirectUri = chrome.identity.getRedirectURL();
      const state = crypto.randomUUID();
      const authUrl = `${AUTH_URL}?client_id=${encodeURIComponent(FIREBASE_CONFIG.clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=token&scope=${encodeURIComponent(SCOPES)}&state=${state}`;

      chrome.identity.launchWebAuthFlow(
        { url: authUrl, interactive: true },
        (responseUrl) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          if (!responseUrl) {
            reject(new Error('No response URL'));
            return;
          }
          const url = new URL(responseUrl);
          const params = new URLSearchParams(url.hash.substring(1));
          if (params.get('state') !== state) {
            reject(new Error('OAuth state mismatch'));
            return;
          }
          const accessToken = params.get('access_token');
          if (!accessToken) {
            reject(new Error('No access token in response'));
            return;
          }
          resolve(accessToken);
        }
      );
    });
  }

  // access_token → Firebase idToken 교환
  async function _exchangeForFirebaseToken(accessToken) {
    const res = await fetch(TOKEN_EXCHANGE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        postBody: `access_token=${encodeURIComponent(accessToken)}&providerId=google.com`,
        requestUri: chrome.identity.getRedirectURL(),
        returnIdpCredential: true,
        returnSecureToken: true
      })
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error?.message || 'Firebase auth failed');
    }

    return res.json();
  }

  // refreshToken으로 idToken 갱신
  async function _refreshIdToken(refreshToken) {
    const res = await fetch(TOKEN_REFRESH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`
    });

    if (!res.ok) {
      const err = new Error('Token refresh failed');
      // 400/401/403 = refresh token 무효 (네트워크/서버 오류와 구분)
      err.authInvalid = res.status === 400 || res.status === 401 || res.status === 403;
      throw err;
    }

    return res.json();
  }

  // 로그인
  async function signIn() {
    const accessToken = await _getGoogleAccessToken();
    const fbRes = await _exchangeForFirebaseToken(accessToken);

    const firebaseUser = {
      uid: fbRes.localId,
      email: fbRes.email || '',
      displayName: fbRes.displayName || fbRes.email || '',
      photoUrl: fbRes.photoUrl || '',
      idToken: fbRes.idToken,
      refreshToken: fbRes.refreshToken,
      expiresAt: Date.now() + (parseInt(fbRes.expiresIn, 10) || 3600) * 1000
    };

    await chrome.storage.local.set({ firebaseUser });
    return firebaseUser;
  }

  // 로그아웃
  async function signOut() {
    try {
      await chrome.identity.clearAllCachedAuthTokens();
    } catch (e) {
      // ignore
    }
    // lastSyncTime은 계정별 기준점이므로 함께 제거 (다른 계정 로그인 시 오판 방지)
    await chrome.storage.local.remove(['firebaseUser', 'lastSyncTime']);
  }

  // 현재 유저 가져오기
  function getCurrentUser() {
    return new Promise((resolve) => {
      chrome.storage.local.get('firebaseUser', (res) => {
        resolve(res.firebaseUser || null);
      });
    });
  }

  // 유효한 토큰 반환 (만료 시 자동 갱신, 동시 호출 시 갱신 1회로 합침)
  let _refreshing = null;

  async function getValidToken() {
    const user = await getCurrentUser();
    if (!user) return null;

    // 만료 5분 전까지는 기존 토큰 사용
    if (user.expiresAt && Date.now() < user.expiresAt - 5 * 60 * 1000) {
      return user.idToken;
    }

    if (!_refreshing) {
      _refreshing = (async () => {
        try {
          const refreshRes = await _refreshIdToken(user.refreshToken);
          const updated = {
            ...user,
            idToken: refreshRes.id_token,
            refreshToken: refreshRes.refresh_token,
            expiresAt: Date.now() + (parseInt(refreshRes.expires_in, 10) || 3600) * 1000
          };
          await chrome.storage.local.set({ firebaseUser: updated });
          return updated.idToken;
        } catch (e) {
          // refresh token이 무효일 때만 로그아웃 (일시적 네트워크 오류로 로그아웃되지 않게)
          if (e.authInvalid) await signOut();
          return null;
        } finally {
          _refreshing = null;
        }
      })();
    }
    return _refreshing;
  }

  // 인증 상태 변화 감지
  function onAuthStateChanged(callback) {
    const listener = (changes) => {
      if (changes.firebaseUser) {
        callback(changes.firebaseUser.newValue || null);
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  return { signIn, signOut, getCurrentUser, getValidToken, onAuthStateChanged };
})();
