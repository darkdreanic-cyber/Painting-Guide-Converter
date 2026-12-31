import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allowedHosts, hostName, refusal } from './requestGuard.ts';

const allowed = allowedHosts('');

test('the name in a Host header, without its port', () => {
  assert.equal(hostName('localhost:3000'), 'localhost');
  assert.equal(hostName('127.0.0.1'), '127.0.0.1');
  assert.equal(hostName('[::1]:3000'), '::1');
  assert.equal(hostName('LocalHost.:3000'), 'localhost');
  assert.equal(hostName(undefined), null);
  assert.equal(hostName('evil.example/@localhost'), null);
});

test('the app\'s own pages may read and send', () => {
  for (const host of ['localhost:3000', '127.0.0.1:3000', '[::1]:3000']) {
    assert.equal(refusal({ method: 'GET', host }, allowed), null);
    assert.equal(refusal({ method: 'POST', host, origin: `http://${host}`, fetchSite: 'same-origin' }, allowed), null);
  }
});

test('a tool on this computer, which sends no Origin, may send', () => {
  assert.equal(refusal({ method: 'POST', host: '127.0.0.1:3000' }, allowed), null);
});

test('a name pointed at this computer from outside is turned away, even to read', () => {
  assert.ok(refusal({ method: 'GET', host: 'rebound.example:3000' }, allowed));
  assert.ok(refusal({ method: 'POST', host: 'rebound.example:3000', origin: 'http://rebound.example:3000' }, allowed));
  assert.ok(refusal({ method: 'GET' }, allowed));
});

test('another website cannot send through the browser', () => {
  const host = 'localhost:3000';
  assert.ok(refusal({ method: 'POST', host, origin: 'https://elsewhere.example' }, allowed));
  assert.ok(refusal({ method: 'POST', host, origin: 'null' }, allowed));
  // Another program's page on this computer, on its own port.
  assert.ok(refusal({ method: 'POST', host, origin: 'http://localhost:5173' }, allowed));
  assert.ok(refusal({ method: 'POST', host, fetchSite: 'cross-site' }, allowed));
  assert.ok(refusal({ method: 'DELETE', host, fetchSite: 'same-site' }, allowed));
  // Reading is left alone: nothing there costs, and a link from elsewhere must still open the app.
  assert.equal(refusal({ method: 'GET', host, fetchSite: 'cross-site' }, allowed), null);
});

test('ALLOWED_HOSTS adds names, for a tunnel or a name of your own', () => {
  const more = allowedHosts('bench.tailnet.example, Studio-PC:3000');
  assert.equal(refusal({ method: 'GET', host: 'bench.tailnet.example' }, more), null);
  assert.equal(refusal({ method: 'POST', host: 'studio-pc:3000', origin: 'http://studio-pc:3000' }, more), null);
  assert.ok(refusal({ method: 'GET', host: 'other.example' }, more));
});

test('a failure that will pass is said to be so to the browser, apart from its words', async () => {
  const { failureBody } = await import('./replies.ts');
  const { PassingFailure } = await import('../src/services/guideExtraction.ts');
  assert.deepEqual(failureBody(new PassingFailure('Gemini is taking a while.'), 'x'), { error: 'Gemini is taking a while.', retryable: true });
  assert.deepEqual(failureBody(new Error('The video could not be read.'), 'x'), { error: 'The video could not be read.' });
  assert.deepEqual(failureBody('nothing', 'It failed.'), { error: 'It failed.' });
});
