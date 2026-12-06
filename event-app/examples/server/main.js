import { createFamiliarStore, createFamiliarHandler } from './familiar.js';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { createAgoraAgentFactory } from './agora.js';
import { createVoiceHandler } from './http.js';
import { createSegmenter } from './segment.js';
import { createSessionService } from './sessions.js';
import { createDiagnosticLogger } from './logging.js';

const log = createDiagnosticLogger();
const familiar = createFamiliarStore(
  process.env.FAMILIAR_STORE ||
    fileURLToPath(new URL('../../.local/familiar.json', import.meta.url)),
);
const familiarHandler = createFamiliarHandler(familiar, {
  root: fileURLToPath(new URL('../../', import.meta.url)),
});
const appId = process.env.AGORA_APP_ID;
const certificate = process.env.AGORA_APP_CERTIFICATE;
const area = process.env.AGORA_AREA || 'AP';
const profile =
  process.env.AGORA_AGENT_PROFILE || (process.env.AGORA_PIPELINE_ID ? 'pipeline' : 'seoul-guide');
if (!['seoul-guide', 'pipeline'].includes(profile))
  throw new Error('Set AGORA_AGENT_PROFILE to seoul-guide or pipeline.');
const seoulGuide = profile === 'seoul-guide';
const captionBrowser = seoulGuide
  ? (await import('./caption-browser.js')).createCaptionBrowser({
      executablePath: process.env.CAPTION_CHROME_PATH,
    })
  : undefined;
const whipBaseURL =
  process.env.AGORA_WHIP_BASE_URL ||
  (area === 'CN' ? undefined : 'https://ap-webrtc-whip.ap.sd-rtn.com');
if (!whipBaseURL) throw new Error('Set AGORA_WHIP_BASE_URL to the enabled China WHIP endpoint.');
const createAgent = createAgoraAgentFactory({
  appId,
  certificate,
  profileForOwner: (owner) => familiar.profile(owner),
  pipelineId: process.env.AGORA_PIPELINE_ID,
  seoulGuide,
  area,
  enableRtm: seoulGuide,
  enableInterruption: true,
  asrLanguage: process.env.AGORA_ASR_LANGUAGE || undefined,
  log,
});
// Optional: set SEGMENT_ENCODER_PATH and SEGMENT_DECODER_PATH (MobileSAM ONNX) to outline objects.
const segmenter = await createSegmenter({
  encoderPath: process.env.SEGMENT_ENCODER_PATH,
  decoderPath: process.env.SEGMENT_DECODER_PATH,
  log,
});
const service = createSessionService({
  segmenter,
  appId,
  certificate,
  createAgent,
  captionBrowser,
  baseURL: whipBaseURL,
  toolsPublicURL: process.env.VOICE_TOOLS_PUBLIC_URL,
  log,
});
const voiceHandler = createVoiceHandler({
  service,
  log,
  authorize: (request) =>
    familiar.owner((request.headers.authorization || '').replace(/^Bearer /, '')),
  allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
});
const server = createServer(async (req, res) => {
  if (!(await familiarHandler(req, res))) await voiceHandler(req, res);
});
server.requestTimeout = 20_000;
server.headersTimeout = 10_000;
const sweeper = setInterval(() => {
  void service.sweep();
}, 10_000);
sweeper.unref();
server.listen(Number(process.env.PORT || 8787), process.env.HOST || '127.0.0.1', () => {
  log('server.listening', {
    host: process.env.HOST || '127.0.0.1',
    port: Number(process.env.PORT || 8787),
    area,
    pipelineId: process.env.AGORA_PIPELINE_ID,
  });
});
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => {
    log('server.stopping', { signal });
    clearInterval(sweeper);
    server.close();
    const deadline = setTimeout(() => process.exit(1), 20_000);
    try {
      await service.close();
      await captionBrowser?.close();
      log('server.stopped');
      clearTimeout(deadline);
      process.exitCode = 0;
    } catch {
      console.error('Cloud cleanup is unconfirmed; reconcile active sessions before restarting.');
      process.exitCode = 1;
    }
  });
}
