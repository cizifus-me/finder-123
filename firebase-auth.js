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
      const authUrl = `${AUTH_URL}?client_id=${encodeURIComponent(FIREBASE_CONFIG.clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=token&scope=${encodeURIComponent(SCOPES)}`;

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
        postBody: `access_token=${accessToken}&providerId=google.com`,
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
      throw new Error('Token refresh failed');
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
    const user = await getCurrentUser();
    if (user) {
      // cached auth token 제거 시도 (Google OAuth 토큰)
      try {
        const redirectUri = chrome.identity.getRedirectURL();
        await chrome.identity.clearAllCachedAuthTokens();
      } catch (e) {
        // ignore
      }
    }
    await chrome.storage.local.remove(['firebaseUser']);
  }

  // 현재 유저 가져오기
  function getCurrentUser() {
    return new Promise((resolve) => {
      chrome.storage.local.get('firebaseUser', (res) => {
        resolve(res.firebaseUser || null);
      });
    });
  }

  // 유효한 토큰 반환 (만료 시 자동 갱신)
  async function getValidToken() {
    const user = await getCurrentUser();
    if (!user) return null;

    // 만료 5분 전이면 갱신
    if (user.expiresAt && Date.now() < user.expiresAt - 5 * 60 * 1000) {
      return user.idToken;
    }

    try {
      const refreshRes = await _refreshIdToken(user.refreshToken);
      user.idToken = refreshRes.id_token;
      user.refreshToken = refreshRes.refresh_token;
      user.expiresAt = Date.now() + (parseInt(refreshRes.expires_in, 10) || 3600) * 1000;
      await chrome.storage.local.set({ firebaseUser: user });
      return user.idToken;
    } catch (e) {
      // refresh 실패 시 로그아웃
      await signOut();
      return null;
    }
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
