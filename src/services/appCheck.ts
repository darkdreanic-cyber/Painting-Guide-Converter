// App Check: Google's proof, sent with each request, that it comes from this app in a
// real browser and not from a script. Anyone may sign in to the cloud, so this is what
// keeps the database from being filled by something that is not the app.
//
// It does nothing until a site key is put in firebase-applet-config.json
// ("recaptchaSiteKey"): with none the app is exactly as it was. And with one, nothing
// is refused until the owner switches enforcement on in the Firebase console. The
// README has the steps.
import { initializeAppCheck, ReCaptchaEnterpriseProvider, ReCaptchaV3Provider } from 'firebase/app-check';
import type { FirebaseApp } from 'firebase/app';

export interface AppCheckPlan {
  siteKey: string;
  /** Which of Google's two checks the key is for: reCAPTCHA Enterprise unless the settings say v3. */
  kind: 'enterprise' | 'v3';
}

/** What App Check is to be started with, from the app's Firebase settings. Null when no site key is set. */
export function appCheckPlan(config: { recaptchaSiteKey?: unknown; recaptchaProvider?: unknown }): AppCheckPlan | null {
  const siteKey = typeof config.recaptchaSiteKey === 'string' ? config.recaptchaSiteKey.trim() : '';
  if (!siteKey) {return null;}
  return { siteKey, kind: config.recaptchaProvider === 'v3' ? 'v3' : 'enterprise' };
}

const DEBUG_TOKEN_KEY = 'brushwork_codex_appcheck_debug_token';

/**
 * A debug token for this browser, if one has been put in its storage: for a computer
 * the reCAPTCHA key does not list, such as the local app before "localhost" is added
 * to the key. "new" asks Firebase to make one and print it in the browser's console,
 * to be registered in the Firebase console.
 */
function debugToken(): string | true | null {
  try {
    const kept = window.localStorage.getItem(DEBUG_TOKEN_KEY)?.trim();
    return kept ? (kept === 'new' ? true : kept) : null;
  } catch {
    return null;
  }
}

/** The parts of Firebase this uses, replaceable in tests. */
export interface AppCheckParts {
  initialize: (app: FirebaseApp, options: { provider: object; isTokenAutoRefreshEnabled: boolean }) => void;
  provider: (plan: AppCheckPlan) => object;
}

const firebaseParts: AppCheckParts = {
  initialize: (app, options) => {
    initializeAppCheck(app, options as Parameters<typeof initializeAppCheck>[1]);
  },
  provider: (plan) => (plan.kind === 'v3' ? new ReCaptchaV3Provider(plan.siteKey) : new ReCaptchaEnterpriseProvider(plan.siteKey)),
};

/**
 * Starts App Check for `app` if a site key is set. Must be called before the cloud is
 * first used, so that every request carries its proof. Returns whether it was started.
 * Never throws: an app that cannot prove itself still works for as long as the owner
 * has not switched enforcement on, and failing here would stop it working at all.
 */
export function startAppCheck(
  app: FirebaseApp,
  config: { recaptchaSiteKey?: unknown; recaptchaProvider?: unknown },
  parts: AppCheckParts = firebaseParts
): boolean {
  const plan = appCheckPlan(config);
  if (!plan) {return false;}
  try {
    const debug = typeof window === 'undefined' ? null : debugToken();
    if (debug !== null) {(globalThis as { FIREBASE_APPCHECK_DEBUG_TOKEN?: string | true }).FIREBASE_APPCHECK_DEBUG_TOKEN = debug;}
    parts.initialize(app, { provider: parts.provider(plan), isTokenAutoRefreshEnabled: true });
    return true;
  } catch (error) {
    console.warn('App Check could not be started; the app carries on without it.', error);
    return false;
  }
}
