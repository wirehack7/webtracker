/**
 * Runs the checks CI runs, in the same order, and sums them up at the end:
 *
 *   pnpm check            # everything: types, unit tests with coverage, build, smoke and end-to-end tests
 *   pnpm check --quick    # types and unit tests only
 *   pnpm check --no-build # everything, against the build already in packages/app/dist
 *
 * Every step runs even when an earlier one failed (except that browser checks need a
 * build), so one run shows all that is wrong. Made for the dev container, which has every
 * browser the smoke and end-to-end tests use; elsewhere install them first with
 * `pnpm exec playwright install chromium firefox webkit`.
 */
import { spawnSync } from 'node:child_process';

const args = new Set(process.argv.slice(2));
const quick = args.has('--quick');
const build = !args.has('--no-build');

const steps = [
  ['Type check', 'pnpm typecheck'],
  [quick ? 'Unit tests' : 'Unit tests with coverage', quick ? 'pnpm test' : 'pnpm test:coverage'],
];
if (!quick) {
  if (build) steps.push(['Build', 'pnpm build']);
  steps.push(
    ['Smoke test (Chromium)', 'pnpm smoke'],
    ['Smoke test (Firefox)', 'pnpm smoke --firefox'],
    ['Dialogs on phones', 'pnpm smoke:dialogs'],
    ['iPhone and iPad (WebKit)', 'pnpm smoke:ios'],
    ['End-to-end tests (Chromium, Firefox)', 'pnpm e2e'],
  );
}

const results = [];
for (const [name, command] of steps) {
  console.log(`\n=== ${name}: ${command}`);
  const started = Date.now();
  const { status } = spawnSync(command, { stdio: 'inherit', shell: true });
  results.push({ name, ok: status === 0, seconds: Math.round((Date.now() - started) / 1000) });
  if (name === 'Build' && status !== 0) {
    console.log('The build failed; the browser checks need it, so they are skipped.');
    break;
  }
}

console.log('\n=== Summary');
for (const { name, ok, seconds } of results) console.log(`${ok ? 'ok  ' : 'FAIL'}  ${name} (${seconds} s)`);
const failed = results.filter((r) => !r.ok).length;
console.log(failed ? `\n${failed} of ${steps.length} checks failed.` : `\nAll ${steps.length} checks passed.`);
process.exit(failed || results.length < steps.length ? 1 : 0);
