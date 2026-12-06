import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createFamiliarStore, createFamiliarHandler } from './familiar.js';
const root = fileURLToPath(new URL('../../', import.meta.url));
const handler = createFamiliarHandler(
  createFamiliarStore(process.env.FAMILIAR_STORE || root + '.local/familiar-test.json'),
  { root, mode: 'TEST' },
);
createServer(async (req, res) => {
  if (!(await handler(req, res))) {
    res.writeHead(503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'TEST mode: real voice is unavailable' }));
  }
}).listen(Number(process.env.PORT || 8788), '0.0.0.0', () =>
  console.log('FAMILIAR TEST mode on port ' + (process.env.PORT || 8788)),
);
