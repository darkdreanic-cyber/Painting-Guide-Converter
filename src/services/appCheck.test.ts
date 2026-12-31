import test from 'node:test';
import assert from 'node:assert/strict';
import type { FirebaseApp } from 'firebase/app';
import { appCheckPlan, startAppCheck } from './appCheck.ts';
import type { AppCheckParts } from './appCheck.ts';
import settings from '../../firebase-applet-config.json' with { type: 'json' };

const app = { name: 'test' } as FirebaseApp;

/** Stand-ins for Firebase's parts that write down what they were asked. */
function recording(): AppCheckParts & { calls: Array<string> } {
  const calls: Array<string> = [];
  return {
    calls,
    provider: (plan) => {
      calls.push(`provider ${plan.kind} ${plan.siteKey}`);
      return { plan };
    },
    initialize: (given, options) => {
      calls.push(`initialize ${given.name} refresh:${options.isTokenAutoRefreshEnabled}`);
    },
  };
}

test('with no site key App Check is not started, and the app is as it was', () => {
  const parts = recording();
  assert.equal(startAppCheck(app, {}, parts), false);
  assert.equal(startAppCheck(app, { recaptchaSiteKey: '' }, parts), false);
  assert.equal(startAppCheck(app, { recaptchaSiteKey: '   ' }, parts), false);
  assert.equal(startAppCheck(app, { recaptchaSiteKey: 42 }, parts), false);
  assert.deepEqual(parts.calls, []);
  // As the app is shipped: nothing is switched on until the owner puts a key in.
  assert.equal(appCheckPlan(settings), null);
});

test('with a site key App Check is started for the app, with reCAPTCHA Enterprise unless v3 is asked for', () => {
  const enterprise = recording();
  assert.equal(startAppCheck(app, { recaptchaSiteKey: ' 6Lsitekey ' }, enterprise), true);
  assert.deepEqual(enterprise.calls, ['provider enterprise 6Lsitekey', 'initialize test refresh:true']);

  const v3 = recording();
  assert.equal(startAppCheck(app, { recaptchaSiteKey: '6Lsitekey', recaptchaProvider: 'v3' }, v3), true);
  assert.deepEqual(v3.calls, ['provider v3 6Lsitekey', 'initialize test refresh:true']);
});

test('App Check failing to start does not stop the app', () => {
  const quiet = console.warn;
  console.warn = () => {};
  try {
    const broken: AppCheckParts = {
      provider: () => ({}),
      initialize: () => {
        throw new Error('already started');
      },
    };
    assert.equal(startAppCheck(app, { recaptchaSiteKey: '6Lsitekey' }, broken), false);
  } finally {
    console.warn = quiet;
  }
});
