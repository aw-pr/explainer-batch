// Report-only chart evidence sweep: npx ts-node scripts/chart-gate-sweep.ts --articles DIR --pdf-dir DIR
import { runSweep } from '../src/chart-gate';

process.exitCode = runSweep(process.argv.slice(2));
