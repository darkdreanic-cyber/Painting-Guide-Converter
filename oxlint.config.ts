import cloudflare from '@cloudflare/oxlint-config';
import { defineConfig } from 'oxlint';

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, 'dist/**'],
  rules: {
    // Temporarily disabled while migrating; evaluated one rule per commit.
    'quality/no-chained-type-assertions': 'off',
    'quality/no-unsafe-dictionary-type': 'off',
    'typescript/no-unsafe-argument': 'off',
    'typescript/no-unsafe-assignment': 'off',
    'typescript/no-unsafe-call': 'off',
    'typescript/no-unsafe-member-access': 'off',
    'typescript/no-unsafe-type-assertion': 'off',
  },
  overrides: [
    {
      files: [
        // Resets Drive state and starts a scope check whenever the access token changes.
        'src/components/DriveVideosView.tsx',
        // Mirrors the browser's external wake lock state into React.
        'src/hooks/useScreenWakeLock.ts',
      ],
      rules: {
        'react/set-state-in-effect': 'off',
      },
    },
    {
      files: ['src/services/firestoreGuides.ts'],
      rules: {
        // Firestore returns Timestamp class instances; instanceof is how to detect them.
        '@nkzw/no-instanceof': 'off',
      },
    },
    {
      files: ['**/*.tsx'],
      rules: {
        // Async event handlers are fine in JSX; they must catch their own rejections.
        'typescript/no-misused-promises': [
          'error',
          { checksVoidReturn: { attributes: false } },
        ],
      },
    },
    {
      files: ['**/*.test.ts'],
      rules: {
        // node:test tracks the promises returned by test() itself.
        'typescript/no-floating-promises': [
          'error',
          {
            allowForKnownSafeCalls: [
              { from: 'package', name: 'test', package: 'node:test' },
            ],
          },
        ],
      },
    },
  ],
});
