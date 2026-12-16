import { simReport } from '../src/core/simReport';

const DEFAULT_SEED = 1;
const DEFAULT_COUNT = 2000;

const [seed = DEFAULT_SEED, count = DEFAULT_COUNT] = process.argv
  .slice(2)
  .filter((arg) => arg !== '--')
  .map(Number);

if (!Number.isInteger(seed) || !Number.isInteger(count) || count < 1) {
  process.stderr.write('usage: pnpm sim:report [seed] [count]\n');
  process.exit(1);
}

process.stdout.write(simReport({ seed, count }));
