/* 用 node 拉起 electron 跑逐帧渲染（直接从 bash 调 electron 会被 SIGTERM） */
const { spawn } = require('child_process');
const path = require('path');
const electron = require('electron');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;
const p = spawn(electron, [path.join(__dirname, 'render-main.js'), ...process.argv.slice(2)], {
  stdio: 'inherit', env
});
p.on('exit', c => process.exit(c == null ? 1 : c));
