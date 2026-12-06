import { access, mkdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';
import { configureHostedEnvironment } from './config.mjs';

configureHostedEnvironment(process.env);
await access(process.env.CAPTION_CHROME_PATH, constants.X_OK);
const directory = path.dirname(process.env.FAMILIAR_STORE);
await mkdir(directory, { recursive: true });
await access(directory, constants.W_OK);
await import('../examples/server/main.js');
