import { readFileSync } from 'node:fs';
import { officialOrigin } from '../domain/origin.js';

const PACKAGE = new URL('../../package.json', import.meta.url);

export const packageOrigin = () => officialOrigin(JSON.parse(readFileSync(PACKAGE, 'utf8')));
