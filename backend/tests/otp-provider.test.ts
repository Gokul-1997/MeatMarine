import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { before, test } from 'node:test';

// Isolate these tests from the developer's .env and never contact MSG91.
process.env.DOTENV_CONFIG_PATH = '/tmp/meat-marine-provider-tests-no-env';
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://test:test@localhost:5432/unused';
process.env.JWT_ACCESS_SECRET = 'test-access-secret';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret';
process.env.OTP_SECRET = 'test-otp-secret';
process.env.OTP_PROVIDER = 'console';
process.env.DEV_FIXED_OTP = '';
process.env.TEST_LOGIN_PHONES = '';

let createMsg91Provider: typeof import('../src/lib/otp-provider').createMsg91Provider;
before(async () => {
  ({ createMsg91Provider } = await import('../src/lib/otp-provider'));
});

const config = { authKey: 'private-auth-key', templateId: 'otp-template-id' };
const phone = '9876543210';
const code = '482916';
const failure = (err: unknown) => {
  assert.ok(err instanceof Error);
  assert.equal((err as Error & { code?: string }).code, 'OTP_SEND_FAILED');
  return true;
};

test('sends the backend code as six digits with five-minute expiry and auth in headers', async () => {
  let calls = 0;
  const provider = createMsg91Provider(config, {
    fetch: async (input, init) => {
      calls++;
      const url = new URL(String(input));
      assert.equal(url.origin, 'https://control.msg91.com');
      assert.equal(url.pathname, '/api/v5/otp');
      assert.equal(url.searchParams.get('template_id'), config.templateId);
      assert.equal(url.searchParams.get('mobile'), `91${phone}`);
      assert.equal(url.searchParams.get('otp'), code);
      assert.equal(url.searchParams.get('otp_expiry'), '5');
      assert.equal(url.searchParams.get('otp_length'), '6');
      assert.equal(url.searchParams.has('authkey'), false);
      assert.equal(init?.method, 'POST');
      assert.equal(new Headers(init?.headers).get('authkey'), config.authKey);
      assert.ok(init?.signal instanceof AbortSignal);
      return Response.json({ type: 'success', request_id: 'provider-request' });
    },
    logError: () => assert.fail('successful sends must not log failures'),
  });
  await provider.send(phone, code);
  assert.equal(calls, 1);
});

for (const body of ['', 'not-json', 'null', '[]', '{}', '"success"', '{"type":"pending"}', '{"type":"error","message":"private provider text"}']) {
  test(`rejects an HTTP 200 response without explicit success: ${body || '(empty)'}`, async () => {
    const logs: unknown[] = [];
    const provider = createMsg91Provider(config, {
      fetch: async () => new Response(body, { status: 200 }),
      logError: (details, message) => logs.push({ details, message }),
    });
    await assert.rejects(provider.send(phone, code), failure);
    assert.equal(logs.length, 1);
    assert.doesNotMatch(JSON.stringify(logs), /private provider text|482916|9876543210|private-auth-key/);
  });
}

test('rejects HTTP failure even if the body claims success', async () => {
  const logs: unknown[] = [];
  const provider = createMsg91Provider(config, {
    fetch: async () => Response.json({ type: 'success' }, { status: 401 }),
    logError: (details) => logs.push(details),
  });
  await assert.rejects(provider.send(phone, code), failure);
  assert.deepEqual(logs, [{ reason: 'provider_rejected', status: 401 }]);
});

test('converts network and timeout failures without leaking the request', async () => {
  for (const error of [new Error(`failed ${phone}/${code}/${config.authKey}`), new DOMException('timed out', 'TimeoutError')]) {
    const logs: unknown[] = [];
    const provider = createMsg91Provider(config, {
      fetch: async () => { throw error; },
      logError: (details, message) => logs.push({ details, message }),
    });
    await assert.rejects(provider.send(phone, code), failure);
    assert.doesNotMatch(JSON.stringify(logs), /482916|9876543210|private-auth-key/);
    assert.equal(logs.length, 1);
  }
});

test('converts errors reading the response body to a send failure', async () => {
  const logs: unknown[] = [];
  const response = new Response('{}');
  await response.text(); // A consumed body cannot be read again by the provider.
  const provider = createMsg91Provider(config, {
    fetch: async () => response,
    logError: (details) => logs.push(details),
  });
  await assert.rejects(provider.send(phone, code), failure);
  assert.deepEqual(logs, [{ reason: 'invalid_response', status: 200 }]);
});

function loadConfig(overrides: Record<string, string>) {
  return spawnSync(process.execPath, ['--import', 'tsx', '-e', 'import("./src/config/env.ts")'], {
    cwd: process.cwd(),
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      DOTENV_CONFIG_PATH: '/tmp/meat-marine-provider-tests-no-env',
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/unused',
      JWT_ACCESS_SECRET: 'test-access-secret',
      JWT_REFRESH_SECRET: 'test-refresh-secret',
      OTP_SECRET: 'test-otp-secret',
      ...overrides,
    },
  });
}

test('requires both MSG91 credentials in development/test, including whitespace values', () => {
  const cases: Record<string, string>[] = [
    {},
    { MSG91_AUTH_KEY: 'key' },
    { MSG91_AUTH_KEY: ' ', MSG91_TEMPLATE_ID: 'template' },
    { MSG91_AUTH_KEY: 'key', MSG91_TEMPLATE_ID: ' ' },
  ];
  for (const credentials of cases) {
    const result = loadConfig({ OTP_PROVIDER: 'msg91', ...credentials });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are required/);
  }
});

test('requires six-digit fixed development codes only when the console provider uses them', () => {
  const invalid = loadConfig({ OTP_PROVIDER: 'console', DEV_FIXED_OTP: '1234' });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /DEV_FIXED_OTP must be 6 digits/);
  assert.equal(loadConfig({ OTP_PROVIDER: 'console', DEV_FIXED_OTP: '' }).status, 0);
  assert.equal(loadConfig({ OTP_PROVIDER: 'console', DEV_FIXED_OTP: '123456' }).status, 0);
  assert.equal(loadConfig({ OTP_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'key', MSG91_TEMPLATE_ID: 'template', DEV_FIXED_OTP: '1234' }).status, 0);
});
