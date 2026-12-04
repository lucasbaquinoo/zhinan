import { createHash } from 'node:crypto';

export const hashOf = (content) => `sha256-${createHash('sha256').update(content).digest('hex')}`;
export const HASH_FORMAT = /^sha256-[0-9a-f]{64}$/;
