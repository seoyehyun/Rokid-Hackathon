export function configureHostedEnvironment(env) {
  const required = ['AGORA_APP_ID', 'AGORA_APP_CERTIFICATE', 'FAMILIAR_STORE', 'CAPTION_CHROME_PATH'];
  for (const key of required) {
    if (!env[key]?.trim()) throw new Error(`Missing deployment setting: ${key}`);
  }
  const value = env.PUBLIC_BASE_URL || env.RENDER_EXTERNAL_URL;
  if (!value) throw new Error('Set PUBLIC_BASE_URL to the permanent HTTPS service URL.');
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('PUBLIC_BASE_URL must be an HTTPS origin without credentials or a path.');
  }
  env.HOST = '0.0.0.0';
  env.PORT ||= '8787';
  env.VOICE_TOOLS_PUBLIC_URL = url.origin;
  env.ALLOWED_ORIGINS = [...new Set([url.origin, ...(env.ALLOWED_ORIGINS || '').split(',').map(x => x.trim()).filter(Boolean)])].join(',');
  return url.origin;
}
