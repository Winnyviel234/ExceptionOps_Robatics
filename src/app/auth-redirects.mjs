const ANDROID_LOGIN_REDIRECT = 'com.exceptionops.robotics://login';
const LOCAL_WEB_SIGNUP_REDIRECT = 'http://localhost:4200/login';

/** Resolve Auth email destinations without baking a future production hostname into the app. */
export function authRedirectUrl({ native = false, origin = '', purpose = 'signup' } = {}) {
  if (native) return ANDROID_LOGIN_REDIRECT;
  if (purpose === 'signup') {
    try {
      const current = new URL(origin);
      if (current.hostname === 'localhost' || current.hostname === '127.0.0.1' || current.hostname === '[::1]') {
        return LOCAL_WEB_SIGNUP_REDIRECT;
      }
      return new URL('/login', current.origin).toString();
    } catch {
      return LOCAL_WEB_SIGNUP_REDIRECT;
    }
  }
  try { return new URL('/', origin).toString(); }
  catch { return 'http://localhost:4200/'; }
}

/** Parse Supabase Auth callbacks from query and fragment without persisting credentials. */
export function parseAuthRedirect(link) {
  let url;
  try { url = new URL(link); } catch { return null; }
  const params = new URLSearchParams(url.search);
  const fragment = url.hash.replace(/^#/, '');
  for (const [key, value] of new URLSearchParams(fragment)) {
    if (!params.has(key)) params.set(key, value);
  }
  const code = params.get('code') || '';
  const tokenHash = params.get('token_hash') || '';
  const accessToken = params.get('access_token') || '';
  const refreshToken = params.get('refresh_token') || '';
  const type = params.get('type') || '';
  const errorDescription = params.get('error_description') || params.get('error') || '';
  const hasSessionTokens = !!accessToken && !!refreshToken;
  const hasAuthPayload = !!code || !!tokenHash || hasSessionTokens;
  return {
    url,
    code,
    tokenHash,
    accessToken,
    refreshToken,
    type,
    errorDescription,
    hasAuthPayload,
    isRecovery: type === 'recovery',
    isSignupConfirmation: hasAuthPayload && (type === 'signup' || type === 'email' || type === ''),
    key: stableLinkKey(url.toString()),
  };
}

/** Keep only the status distinction needed by the confirmation UX. */
export function emailConfirmationStatus(profileIsActive) {
  if (profileIsActive === true) return 'approved';
  if (profileIsActive === false) return 'pending';
  return 'unverified';
}

function stableLinkKey(value) {
  // A short in-memory deduplication key; the original callback URL is never stored.
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}
