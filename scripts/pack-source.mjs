import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const outZip = path.join(distDir, 'owners-diary-src.zip');
const stageDir = path.join(distDir, '_src_stage');

const EXCLUDE_DIRS = new Set([
  'node_modules',
  '.next',
  '.tools',
  'dist',
  'logs',
  'test-results',
  '.git',
  'storage',
  'uploads',
  'coverage',
  '.playwright',
]);

const EXCLUDE_FILES = new Set([
  '.env',
  '.seeded',
  '.db_seeded',
  '.start_lock_hash',
  'full_start_output.txt',
  'tsconfig.tsbuildinfo',
]);

function copyClean(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDE_DIRS.has(entry.name)) continue;
      copyClean(path.join(srcDir, entry.name), path.join(destDir, entry.name));
    } else {
      if (EXCLUDE_FILES.has(entry.name) || entry.name.endsWith('.log')) continue;
      fs.copyFileSync(path.join(srcDir, entry.name), path.join(destDir, entry.name));
    }
  }
}

fs.rmSync(stageDir, { recursive: true, force: true });
if (fs.existsSync(outZip)) fs.unlinkSync(outZip);
fs.mkdirSync(distDir, { recursive: true });

copyClean(root, stageDir);

if (process.platform === 'win32') {
  execSync(
    `powershell -NoProfile -Command "Compress-Archive -Path '${stageDir}\\*' -DestinationPath '${outZip}' -Force"`,
    { stdio: 'inherit' }
  );
} else {
  execSync(`cd "${stageDir}" && zip -rq "${outZip}" .`, { stdio: 'inherit' });
}

fs.rmSync(stageDir, { recursive: true, force: true });
const stats = fs.statSync(outZip);
const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
console.log(`Created ${outZip} (${stats.size} bytes / ${sizeMB} MB)`);
