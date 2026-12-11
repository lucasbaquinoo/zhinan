// Executável somente para testes em subprocesso: troca o kit do pacote por um local (COD-024).
import { start } from '../../src/cli/start.js';

await start(process.env.ZHINAN_TEST_KIT);
