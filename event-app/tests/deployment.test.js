import test from 'node:test';
import assert from 'node:assert/strict';
import { configureHostedEnvironment } from '../deploy/config.mjs';
const settings = () => ({ AGORA_APP_ID: 'test-id', AGORA_APP_CERTIFICATE: 'test-certificate', FAMILIAR_STORE: '/data/familiar.json', CAPTION_CHROME_PATH: '/usr/bin/chromium' });

test('hosted callbacks and browser authorization use the permanent public origin', () => {
  const env = { ...settings(), RENDER_EXTERNAL_URL: 'https://companion.example.com', VOICE_TOOLS_PUBLIC_URL: 'https://old-tunnel.example.com', ALLOWED_ORIGINS: 'https://studio.example.com' };
  configureHostedEnvironment(env);
  assert.equal(env.VOICE_TOOLS_PUBLIC_URL, 'https://companion.example.com');
  assert.equal(env.HOST, '0.0.0.0');
  assert.equal(env.ALLOWED_ORIGINS, 'https://companion.example.com,https://studio.example.com');
});
test('deployment rejects missing secrets and invalid public URLs', () => {
  assert.throws(() => configureHostedEnvironment({}), /AGORA_APP_ID/);
  for (const value of ['http://localhost:8787', 'https://user:password@example.com', 'https://example.com/path', 'https://example.com?key=x']) {
    assert.throws(() => configureHostedEnvironment({ ...settings(), PUBLIC_BASE_URL: value }));
  }
});
