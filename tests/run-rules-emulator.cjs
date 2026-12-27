const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const env = { ...process.env };

// Windows'ta PATH üzerinde java yoksa Android Studio JBR'yi otomatik ekle
if (process.platform === 'win32') {
  const jbrBin = 'C:\\Program Files\\Android\\Android Studio\\jbr\\bin';
  if (fs.existsSync(path.join(jbrBin, 'java.exe')) && !(env.PATH || '').toLowerCase().includes(jbrBin.toLowerCase())) {
    env.PATH = jbrBin + ';' + (env.PATH || '');
  }
}

const localFbBin = path.join(rootDir, 'node_modules', '.bin', process.platform === 'win32' ? 'firebase.cmd' : 'firebase');
const testCmd = process.platform === 'win32' ? '"node tests/emulator-rules-test.cjs"' : 'node tests/emulator-rules-test.cjs';
const cmd = fs.existsSync(localFbBin) ? localFbBin : (process.platform === 'win32' ? 'npx.cmd' : 'npx');
const args = fs.existsSync(localFbBin)
  ? ['emulators:exec', '--only', 'database', '--project', 'demo-patilingo-rules', testCmd]
  : ['--yes', 'firebase-tools', 'emulators:exec', '--only', 'database', '--project', 'demo-patilingo-rules', testCmd];

const res = spawnSync(cmd, args, {
  cwd: rootDir,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32'
});

process.exit(res.status == null ? 1 : res.status);
