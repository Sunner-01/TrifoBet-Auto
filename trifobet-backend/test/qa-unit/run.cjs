const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const out = path.join(__dirname, 'results');
fs.mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
// Un informe previo nunca debe confundirse con una ejecución que no arrancó.
const jsonPath = path.join(out, 'results.json');
if (fs.existsSync(jsonPath)) {
  fs.mkdirSync(path.join(out, 'history'), { recursive: true });
  fs.renameSync(jsonPath, path.join(out, 'history', stamp + '-previous.json'));
}
const run = spawnSync(
  process.execPath,
  [
    require.resolve('jest/bin/jest'),
    '--config',
    path.join(__dirname, 'jest.config.cjs'),
    '--runInBand',
    '--json',
    '--outputFile=' + jsonPath,
    ...args,
  ],
  { cwd: root, stdio: 'inherit', env: { ...process.env, FORCE_COLOR: '0' } },
);
if (fs.existsSync(jsonPath)) {
  require('./report.cjs')(jsonPath);
  console.log('\nInforme: ' + path.join(out, 'informe-unitarias.html'));
}
if (run.error) console.error(run.error.message);
process.exitCode = run.status ?? 1;
