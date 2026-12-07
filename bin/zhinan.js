#!/usr/bin/env node
import { start } from '../src/cli/start.js';
import { packageOrigin } from '../src/infra/package-origin.js';

await start(packageOrigin);
