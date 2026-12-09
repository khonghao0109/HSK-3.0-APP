/**
 * A copy of the build scripts in a throwaway git repository, for tests that let a script reach prebuild: the stub
 * `npx` then writes android/ or ios/ there, never in the real mobile/ (where a stray native folder is what B1
 * removes, and what R19's introspect, running in parallel, must not see). Review of M7.7d Pha B.
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const realScripts = path.resolve(__dirname, '../scripts');

/** @returns {{ repo: string, mobile: string, script: string }} */
function scriptSandbox(scriptName) {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'hsk-script-sandbox-'));
  execFileSync('git', ['init', '-q', repo]);
  const mobile = path.join(repo, 'mobile');
  fs.mkdirSync(path.join(mobile, 'scripts'), { recursive: true });
  for (const file of ['build-common.sh', scriptName]) fs.copyFileSync(path.join(realScripts, file), path.join(mobile, 'scripts', file));
  fs.writeFileSync(path.join(mobile, 'package.json'), '{ "name": "sandbox" }\n');
  return { repo, mobile, script: path.join(mobile, 'scripts', scriptName) };
}

module.exports = { scriptSandbox };
