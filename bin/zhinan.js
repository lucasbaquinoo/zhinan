#!/usr/bin/env node
import { fileURLToPath } from 'node:url';
import { start } from '../src/cli/start.js';

// O kit vem dentro do próprio pacote.
await start(fileURLToPath(new URL('..', import.meta.url)));
