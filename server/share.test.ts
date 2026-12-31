import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lanAddresses, shareGuide, sharedGuide, stopSharing } from './share.ts';

test('this computer\'s addresses on its networks, without the ones only it can reach', () => {
  assert.deepEqual(
    lanAddresses({
      lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true, netmask: '', mac: '', cidr: null }],
      wifi: [
        { address: '192.168.1.20', family: 'IPv4', internal: false, netmask: '', mac: '', cidr: null },
        { address: 'fe80::1', family: 'IPv6', internal: false, netmask: '', mac: '', cidr: null, scopeid: 0 },
      ],
      unplugged: [{ address: '169.254.10.2', family: 'IPv4', internal: false, netmask: '', mac: '', cidr: null }],
    }),
    ['192.168.1.20']
  );
});

test('a shared guide is served to the network under a long random name, and nothing else of the app is', async () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'brushwork-share-'));
  fs.writeFileSync(path.join(dist, 'index.html'), '<title>Brushwork Codex</title>');
  try {
    const first = await shareGuide({ title: 'Captain' }, dist, 0);
    const second = await shareGuide({ title: 'Sergeant' }, dist, 0);
    assert.match(first.token, /^[\w-]{24}$/);
    assert.notEqual(first.token, second.token);
    assert.ok(first.urls.every((url) => /^http:\/\/\d+\.\d+\.\d+\.\d+:\d+\/#\/shared\/[\w-]{24}$/.test(url)), first.urls.join(' '));
    assert.deepEqual(sharedGuide(first.token), { title: 'Captain' });

    // Asked for as a tablet would, over the network's side of the door.
    const port = Number(/:(\d+)\//.exec(first.urls[0] ?? `http://x:${0}/`)?.[1] ?? 0);
    if (port > 0) {
      const base = `http://127.0.0.1:${port}`;
      assert.deepEqual(await (await fetch(`${base}/api/shared/${second.token}`)).json(), { guide: { title: 'Sergeant' } });
      assert.equal((await fetch(`${base}/api/shared/not-a-share`)).status, 404);
      // The app's own doors are not here.
      for (const door of ['/api/health', '/api/analyze-uploaded-video', '/api/ask-library']) {
        assert.equal((await fetch(`${base}${door}`, { method: door === '/api/health' ? 'GET' : 'POST' })).status, 404, door);
      }
      assert.match(await (await fetch(`${base}/`)).text(), /Brushwork Codex/);
    }
    // A share is forgotten after half a day.
    assert.equal(sharedGuide(first.token, Date.now() + 13 * 3_600_000), null);
    assert.equal(sharedGuide(first.token), null);
  } finally {
    await stopSharing();
  }
});

test('the built app\'s files are kept by the browser when named after their contents, and the page is not', async () => {
  const { cacheControlFor } = await import('./staticApp.ts');
  assert.match(cacheControlFor(path.join('dist', 'assets', 'index-DJ3k9s_a.js')), /immutable/);
  assert.match(cacheControlFor(String.raw`C:\app\dist\assets\index-BkX02LmQ.css`), /immutable/);
  assert.equal(cacheControlFor(path.join('dist', 'index.html')), 'no-cache');
  assert.equal(cacheControlFor(path.join('dist', 'src', 'assets', 'images', 'logo.png')), 'no-cache');
});
