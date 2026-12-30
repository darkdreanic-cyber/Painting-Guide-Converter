// The workbench's hands-free tools: reading aloud, a timer, and spoken commands. The
// browser is given a stand-in microphone that makes a sound every second, and the app a
// stand-in for Whisper that hears "Next step." in whatever it is sent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { SMALL_VIDEO } from './globalSetup';
import { agreeableGemini, fakeGeminiServer, finishedRow, makeGuidesFrom, openLocalApp, portsFor, startLocalApp } from './support';

test.use({
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

declare global {
  interface Window {
    /** What the page asked the speaker to say, written down by the test. */
    saidAloud?: Array<string>;
  }
}

const stops: Array<() => Promise<void>> = [];
test.afterEach(async () => {
  for (const stop of stops.splice(0).reverse()) {await stop();}
});

test('a step is read aloud, a timer counts down, and a spoken "next" turns the page', async ({ page }, testInfo) => {
  test.skip(process.platform === 'win32', 'the stand-in for Whisper is a shell script');
  const ports = portsFor(testInfo);
  const gemini = await fakeGeminiServer(ports.gemini);
  stops.push(gemini.close);
  gemini.respond = agreeableGemini();

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork_e2e_voice_'));
  const whisper = path.join(dir, 'whisper-cli');
  const sent = path.join(dir, 'clip.wav');
  fs.writeFileSync(
    whisper,
    `#!/bin/sh\nif [ "$1" = "--help" ]; then exit 0; fi\nwhile [ $# -gt 0 ]; do if [ "$1" = "-of" ]; then out="$2"; fi; if [ "$1" = "-f" ]; then cp "$2" "${sent}"; fi; shift; done\nprintf ' Next step.\\n' > "$out.txt"\n`
  );
  fs.chmodSync(whisper, 0o755);
  fs.writeFileSync(path.join(dir, 'model.bin'), 'model');
  const app = await startLocalApp(ports, { env: { WHISPER_CLI: whisper, WHISPER_MODEL: path.join(dir, 'model.bin') } });
  stops.push(app.stop);

  // What the page asks the speaker to say is written down instead.
  await page.addInitScript(() => {
    const said: Array<string> = [];
    window.saidAloud = said;
    window.speechSynthesis.speak = (utterance: SpeechSynthesisUtterance) => {
      said.push(utterance.text);
    };
  });
  const saidAloud = () => page.evaluate(() => window.saidAloud ?? []);

  await openLocalApp(page, app);
  await makeGuidesFrom(page, SMALL_VIDEO);
  await finishedRow(page);
  await page.getByRole('button', { name: /Guide Library/ }).first().click();
  await page.getByText('Primaris Captain in blue and gold').first().click();
  await page.getByRole('button', { name: 'Start painting' }).click();
  const bench = page.getByRole('dialog');
  await expect(bench).toContainText('Step 1 of 2');

  // Read aloud: the step on show, and each step as it arrives.
  await bench.getByRole('button', { name: 'Read aloud' }).click();
  await expect.poll(saidAloud).toEqual(['Step 1 of 2. Basecoat. On: Armour. Two thin coats. Paints: Macragge Blue.']);

  // A timer: set, counting, and stopped by pressing it.
  await bench.getByRole('button', { name: 'Timer' }).click();
  await bench.getByRole('group', { name: 'Set a timer' }).getByRole('button', { name: '2 minutes' }).click();
  await expect(bench.getByRole('button', { name: /^Timer: 1:5\d left\. Stop it$/ })).toBeVisible();
  await bench.getByRole('button', { name: /^Timer: .* left\. Stop it$/ }).click();
  await expect(bench.getByRole('button', { name: 'Timer' })).toBeVisible();

  // Voice: the microphone's sound goes to the app as a WAV, is heard as "Next step.", and the page turns.
  await bench.getByRole('button', { name: 'Voice' }).click();
  await expect(bench).toContainText('Step 2 of 2', { timeout: 30_000 });
  await bench.getByRole('button', { name: 'Listening' }).click();
  const wav = fs.readFileSync(sent);
  expect(wav.subarray(0, 4).toString()).toBe('RIFF');
  expect(wav.readUInt32LE(24)).toBe(16_000);
  expect(wav.length).toBeGreaterThan(4000);
  // The new step was read out as it arrived.
  expect(await saidAloud()).toContain('Step 2 of 2. Shade. On: Recesses. Wash the recesses. Paints: Nuln Oil.');
});
