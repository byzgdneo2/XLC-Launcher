/* 「更改加载器」弹窗展示语义 · 端到端运行器
 * 运行：node qa/e2e-loaderchange.js
 *
 * 与 e2e-vsel 的区别：本用例**不需要真实的 .minecraft**（探针自带实例信息、探测通道走桩），
 * 所以 gameDir 指向一个空夹具目录，做到「不看、不碰用户任何真实数据」。
 * 数据目录同样隔离（LMC_SMOKE_DATA_DIR），并预置离线账户：
 * 没有账户时启动会弹「还没有玩家账户」引导窗盖住界面，那测的就不是弹窗了。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));

const DATA = path.join(__dirname, 'fixture-lcdata');
const GAME = path.join(__dirname, 'fixture-lcgame');
fs.mkdirSync(DATA, { recursive: true });
/* versions/ 每次清空重建：LC31 会把 QA-Ren 重命名成 QA-Ren2，不清的话第二次跑会「名称已存在」 */
fs.rmSync(path.join(GAME, 'versions'), { recursive: true, force: true });
fs.mkdirSync(path.join(GAME, 'versions'), { recursive: true });
/* 重命名用例（LC31）的夹具实例：必须在启动前建好 —— 实例列表是启动时 scanDir 扫出来的，
   事后往 versions/ 里丢目录不会被发现。目录名与 json 名必须一致（跟真实实例同规矩）。 */
const REN = path.join(GAME, 'versions', 'QA-Ren');
fs.mkdirSync(REN, { recursive: true });
fs.writeFileSync(path.join(REN, 'QA-Ren.json'), JSON.stringify({
  id: 'QA-Ren', mainClass: 'net.minecraft.client.main.Main',
  libraries: [], arguments: { jvm: [], game: [] }, type: 'release'
}, null, 2));
fs.writeFileSync(path.join(REN, 'QA-Ren.jar'), 'not-a-real-jar');

/* 「导出整合包」选项用例（LC13）的夹具内容：全局 mods / options.txt / 资源包 / 存档 / 协议文件。
   有了它们，弹窗才能算出真实清单（一个文件都命不中的项本来就不该列出来）。每次重建，保证可重复。 */
for (const p of ['mods', 'config', 'saves', 'resourcepacks', 'texturepacks', 'shaderpacks']) {
  fs.rmSync(path.join(GAME, p), { recursive: true, force: true });
}
fs.mkdirSync(path.join(GAME, 'mods'), { recursive: true });
fs.writeFileSync(path.join(GAME, 'mods', 'qa-mod.jar'), 'fixture mod');
/* 被禁用的 Mod：默认不跟着「Mod」走，勾「已禁用的 Mod」才进来（导出的规则表语义） */
fs.writeFileSync(path.join(GAME, 'mods', 'qa-off.jar.disabled'), 'fixture disabled mod');
/* Mod 设置（config/ 规则）—— 让「Mod」的子项在界面上真的出现（命中不了的项目不该列出来） */
fs.mkdirSync(path.join(GAME, 'config'), { recursive: true });
fs.writeFileSync(path.join(GAME, 'config', 'qa.cfg'), 'fixture config');
fs.mkdirSync(path.join(GAME, 'resourcepacks'), { recursive: true });
fs.writeFileSync(path.join(GAME, 'resourcepacks', 'QA-RP.zip'), 'fixture resourcepack');
fs.mkdirSync(path.join(GAME, 'saves', 'QAWorld'), { recursive: true });
fs.writeFileSync(path.join(GAME, 'saves', 'QAWorld', 'level.dat'), 'fixture level');
fs.writeFileSync(path.join(GAME, 'options.txt'), 'lang:zh_cn');
fs.writeFileSync(path.join(GAME, 'LICENSE'), 'fixture licence');

/* 预置最小配置：离线账户（免引导窗）+ seenVersion 取当前版本（免公告弹窗） */
const appVersion = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  source: 'bmclapi', gameDir: GAME, username: 'QA',
  accounts: [{ name: 'QA', type: 'offline', uuid: '00000000000000000000000000000001' }],
  activeAccount: 'QA', seenVersion: appVersion, plugins: {}, friends: [], recent: []
}, null, 2));
console.log('[setup] appVersion=' + appVersion + ' · gameDir=' + GAME + '（空夹具，只读不到任何真实实例）');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'loaderchange-ui.js'),
  LMC_SMOKE_TIMEOUT: '300',
  LMC_SMOKE_DATA_DIR: DATA,
  LMC_SMOKE_GAME_DIR: GAME
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { buf += d.toString(); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

const timer = setTimeout(() => {
  console.log('\n[FAIL] 测试超时（320 秒），强制结束');
  try { child.kill(); } catch (_) {}
  finish(3);
}, 320000);

let finished = false;
function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  /* 结果只认「本进程 pid 的那份落盘文件」：读固定名会读到并发实例的 PASS，形成假通过 */
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  const pass = /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  const rows = res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l));
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  const summary = (res.match(/\[UI-JS\] \w+ · \d+\/\d+ PASS/) || [''])[0];
  /* 注意：下面这个 exit 只是子进程退出码，**判定看的是上面的 [UI-JS] 行** ——
     自测进程是「无窗口 + 硬退出」，退出码不可靠（见 CLAUDE 记忆里的测试约定）。 */
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' ====');
  if (summary) console.log('  ' + summary);
  process.exit(pass ? 0 : (code || 1));
}

child.on('exit', (code) => finish(code));
