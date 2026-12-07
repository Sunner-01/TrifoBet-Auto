const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const categories = {
  unit: '**/test/unit/**/*.spec.ts',
  integration: '**/test/integration/**/*.spec.ts',
  e2e: '**/test/e2e/**/*.e2e-spec.ts',
  functional: '**/test/functional/**/*.spec.ts',
  nonfunctional: '**/test/nonfunctional/**/*.spec.ts',
  smoke: '**/test/smoke/**/*.spec.ts',
};
const category = process.argv[2];
if (!categories[category]) throw Error('Categoría inválida');
const file = `${category}-results.json`;
if (fs.existsSync(file)) fs.unlinkSync(file);
const result = spawnSync(process.execPath, [require.resolve('jest/bin/jest'), '--config', 'test/jest.config.js', '--testMatch', categories[category], '--runInBand', '--json', `--outputFile=${file}`], { stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status || 1);
const report = JSON.parse(fs.readFileSync(file, 'utf8'));
const minimum = category === 'unit' ? 15 : 30;
console.log(`${category}: ${report.numPassedTests}/${report.numTotalTests}`);
if (!report.success || report.numPendingTests || report.numPassedTests < minimum) process.exit(1);
