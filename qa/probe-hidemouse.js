/* 探针运行器：node qa/probe-hidemouse.js */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA_DIR = path.join(os.tmpdir(), 'xlc-hidemouse-probe-' + process.pid);
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'probe-hidemouse-ui.js'),
  LMC_SMOKE_DATA_DIR: DATA_DIR
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
const onData = (d) => process.stdout.write(d.toString());
child.stdout.on('data', onData);
child.stderr.on('data', onData);
const timer = setTimeout(() => { try { child.kill(); } catch (_) {} }, 120000);
child.on('exit', () => {
  clearTimeout(timer);
  try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
});
