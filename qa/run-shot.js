/* 用 node 拉起 electron 执行截图脚本（直接从 bash 调 electron 会被 SIGTERM） */
const { spawn } = require('child_process');
const path = require('path');
const electron = require('electron');
const script = process.argv[2];
if (!script) { console.error('usage: node qa/run-shot.js <script>'); process.exit(1); }
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;
const p = spawn(electron, [path.resolve(script)], { stdio: 'inherit', env });
p.on('exit', (c) => process.exit(c == null ? 1 : c));
