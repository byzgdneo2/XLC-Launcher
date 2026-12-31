/* 游戏设置「资源包 / 光影包」页 · 端到端运行器
 * 运行：node qa/e2e-res.js
 *
 * 夹具（不需要真实 .minecraft）：versions/QA-Res 是一个隔离实例（有 mods/），
 *   resourcepacks/：Faithful-64x.zip（带 pack.mcmeta + pack.png）/ Broken.zip（没有 pack.mcmeta）
 *                  / Dupe-A.zip + Dupe-B.zip（内容相同 → 重复）/ FolderPack/（文件夹形式）/ KeepMe.zip
 *   shaderpacks/ ：BSL-v8.zip（有 shaders/ 目录）/ NotShader.zip（没有 shaders/）
 *   incoming/：Extra-Pack.zip（模拟「从文件安装」的源文件）
 * 删除 / 安装是否真的落盘由本进程在子进程退出后核对（K1~K3）。 */
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const { buildZip } = require(path.join(ROOT, 'zipio'));

const DATA = path.join(__dirname, 'fixture-resdata');
const GAME = path.join(__dirname, 'fixture-resgame');
const INST = path.join(GAME, 'versions', 'QA-Res');
const RP = path.join(INST, 'resourcepacks');
const SP = path.join(INST, 'shaderpacks');
const INCOMING = path.join(__dirname, 'fixture-resincoming');
fs.rmSync(GAME, { recursive: true, force: true });
fs.rmSync(DATA, { recursive: true, force: true });
fs.rmSync(INCOMING, { recursive: true, force: true });
fs.mkdirSync(path.join(INST, 'mods'), { recursive: true });
fs.mkdirSync(RP, { recursive: true });
fs.mkdirSync(SP, { recursive: true });
fs.mkdirSync(INCOMING, { recursive: true });

/* 16 字节的 PNG 头就够了（bufToDataUri 只按魔数判类型） */
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const packMeta = (fmt, desc) => JSON.stringify({ pack: { pack_format: fmt, description: desc } }, null, 2);

/* 资源包：正常包（描述里带 § 颜色码，验证会被清掉） */
const faithful = buildZip([
  { name: 'pack.mcmeta', data: packMeta(15, '§a64x 高清原版风') },
  { name: 'pack.png', data: PNG },
  { name: 'assets/minecraft/textures/pack.png', data: PNG }
]);
fs.writeFileSync(path.join(RP, 'Faithful-64x.zip'), faithful);
/* 错误包：没有 pack.mcmeta */
fs.writeFileSync(path.join(RP, 'Broken.zip'), buildZip([{ name: 'assets/x.txt', data: 'x' }]));
/* 重复包：两份完全相同的 zip（内容与 Faithful 不同，避免把正常包也算进重复） */
const dupe = buildZip([
  { name: 'pack.mcmeta', data: packMeta(15, '重复演示包') },
  { name: 'pack.png', data: PNG }
]);
fs.writeFileSync(path.join(RP, 'Dupe-A.zip'), dupe);
fs.writeFileSync(path.join(RP, 'Dupe-B.zip'), dupe);
/* 文件夹形式的包 */
fs.mkdirSync(path.join(RP, 'FolderPack'), { recursive: true });
fs.writeFileSync(path.join(RP, 'FolderPack', 'pack.mcmeta'), packMeta(22, '文件夹资源包'));
fs.writeFileSync(path.join(RP, 'FolderPack', 'pack.png'), PNG);
/* 待删除的包 */
fs.writeFileSync(path.join(RP, 'KeepMe.zip'), buildZip([{ name: 'pack.mcmeta', data: packMeta(15, '待删除') }]));
/* 光影包：正常（有 shaders/） + 不是光影包 */
fs.writeFileSync(path.join(SP, 'BSL-v8.zip'), buildZip([
  { name: 'pack.mcmeta', data: packMeta(15, '') },
  { name: 'shaders/shaders.properties', data: 'screen=BSL Shaders\nshadowMapResolution=2048\n' },
  { name: 'shaders/lang/en.lang', data: 'screen=BSL Shaders\n' }
]));
fs.writeFileSync(path.join(SP, 'NotShader.zip'), buildZip([{ name: 'assets/x.txt', data: 'x' }]));
/* 从文件安装的源 */
fs.writeFileSync(path.join(INCOMING, 'Extra-Pack.zip'), buildZip([
  { name: 'pack.mcmeta', data: packMeta(15, '后装的包') },
  { name: 'pack.png', data: PNG }
]));

/* 实例 json：clientVersion 决定「可更新」检查用的 MC 版本 */
fs.writeFileSync(path.join(INST, 'QA-Res.json'), JSON.stringify({
  id: 'QA-Res', clientVersion: '1.21.1', mainClass: 'net.minecraft.client.main.Main',
  libraries: [], arguments: { jvm: [], game: [] }, type: 'release'
}, null, 2));
fs.writeFileSync(path.join(INST, 'QA-Res.jar'), 'not-a-real-jar');
fs.writeFileSync(path.join(GAME, 'options.txt'), 'lang:zh_cn');

const appVersion = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();
fs.mkdirSync(DATA, { recursive: true });
fs.writeFileSync(path.join(DATA, 'lmc.config.json'), JSON.stringify({
  source: 'bmclapi', gameDir: GAME, username: 'QA', defaultVersion: 'QA-Res',
  accounts: [{ name: 'QA', type: 'offline', uuid: '00000000000000000000000000000001' }],
  activeAccount: 'QA', seenVersion: appVersion, plugins: {}, friends: [], recent: []
}, null, 2));
console.log('[setup] appVersion=' + appVersion + ' · gameDir=' + GAME + '（实例 QA-Res）');

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'res-ui.js'),
  LMC_SMOKE_TIMEOUT: '300',
  LMC_SMOKE_DATA_DIR: DATA,
  LMC_SMOKE_GAME_DIR: GAME
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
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
  console.log('\n---- 产物核对 ----');
  const gone = !fs.existsSync(path.join(RP, 'KeepMe.zip'));
  const added = fs.existsSync(path.join(RP, 'Extra-Pack.zip'));
  const spIntact = fs.existsSync(path.join(SP, 'BSL-v8.zip')) && fs.existsSync(path.join(SP, 'NotShader.zip'));
  console.log('  ' + (gone ? 'PASS' : 'FAIL') + ' K1 KeepMe.zip 已从实例 resourcepacks 删除');
  console.log('  ' + (added ? 'PASS' : 'FAIL') + ' K2 Extra-Pack.zip 已复制进实例 resourcepacks');
  console.log('  ' + (spIntact ? 'PASS' : 'FAIL') + ' K3 光影包目录未被误删');
  let res = buf;
  try { res = fs.readFileSync(path.join(__dirname, 'out', 'ui-js-result-' + child.pid + '.log'), 'utf8') || buf; } catch (_) {}
  const pass = gone && added && spIntact && /\[UI-JS\] PASS/.test(res) && !/\[UI-JS\] FAIL/.test(res);
  const rows = res.split('\n').filter(l => /^(PASS|FAIL|DBG) /.test(l));
  console.log('\n---- 断言明细 ----');
  rows.forEach(l => console.log('  ' + l));
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + ' (exit ' + code + ') ====');
  try { fs.rmSync(INCOMING, { recursive: true, force: true }); } catch (_) {}
  process.exit(pass ? 0 : 1);
}
child.on('close', (c) => finish(c));
