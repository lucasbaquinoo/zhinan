// Executável somente para testes em subprocesso: troca a origem por um repositório local (COD-024).
import { start } from '../../src/cli/start.js';

await start(() => ({ source: process.env.ZHINAN_TEST_SOURCE, ref: 'v1' }));
