/* 模组翻译器端到端测试（真实主进程 + 真实 JAR + 真实在线翻译）
 * 运行：node qa/e2e-translator.js
 *
 * 为什么要在真实窗口里跑：这条链路的每一段都容易「看起来对、实际不通」——
 *   · JAR 是 zip，语言文件要从 assets/<ns>/lang/ 里抠出来（路径写错就什么都找不到）
 *   · 翻译要联网、要保护占位符（%s / %1$d），还要把原有 zh_cn 保留下来
 *   · 产物是资源包（不是改 JAR），必须真的落到 <gameDir>/resourcepacks 里
 * 所以：运行器造一个假模组 JAR，UI 脚本走真实 IPC 调 translator:inspect / translator:run，
 * 跑完由**运行器跨进程读产物 zip** 逐条核对（渲染层看不见文件，只能这样验）。
 *
 * 翻译依赖外网；如果这台机器连不上翻译服务，会打 SKIP（不判红），但基础链路照测。 */
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const ELECTRON = require(path.join(ROOT, 'node_modules', 'electron'));
const { buildZip, findZipEntries } = require(path.join(ROOT, 'zipio'));

const DATA_DIR = path.join(os.tmpdir(), 'xlc-translator-' + process.pid);
const GAME_DIR = path.join(DATA_DIR, 'minecraft');
const JAR = path.join(DATA_DIR, 'qa-mod.jar');
const RP_DIR = path.join(GAME_DIR, 'resourcepacks');
try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {}
fs.mkdirSync(GAME_DIR, { recursive: true });

/* ---- 假模组：Fabric 清单 + 两个语言文件（含已汉化、纯数字这些「不该动」的样本） ---- */
const EN = {
  'item.qa.sword': 'Diamond Sword',
  'item.qa.shield': 'Shield',
  'item.qa.pickaxe': '钻石镐',
  'item.qa.num': '12345',
  'tooltip.qa.hit': 'Deals %s damage to %1$d mobs'
};
fs.writeFileSync(JAR, buildZip([
  { name: 'fabric.mod.json', data: JSON.stringify({ id: 'qa-mod', name: 'QA Mod', version: '1.0.0', depends: { minecraft: '1.20.1' } }, null, 2) },
  { name: 'assets/qa-mod/lang/en_us.json', data: JSON.stringify(EN, null, 2) },
  { name: 'assets/qa-mod/lang/zh_cn.json', data: JSON.stringify({ 'item.qa.shield': '盾牌（原有）' }, null, 2) }
]));

function cleanup() { try { fs.rmSync(DATA_DIR, { recursive: true, force: true }); } catch (_) {} }

const env = Object.assign({}, process.env, {
  LMC_SMOKE_UI_JS: path.join(__dirname, 'translator-ui.js'),
  LMC_SMOKE_DATA_DIR: DATA_DIR,
  LMC_SMOKE_GAME_DIR: GAME_DIR,
  LMC_SMOKE_TIMEOUT: '600'
});
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;

const child = spawn(ELECTRON, ['.'], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] });
require('./kill-tree')(child);
let buf = '';
const onData = (d) => { const s = d.toString(); buf += s; process.stdout.write(s); };
child.stdout.on('data', onData);
child.stderr.on('data', onData);

/* ---- 产物核对：跨进程读资源包 ---- */
function checkPack() {
  const R = [];
  const ok = (c, msg, extra) => R.push((c ? 'PASS ' : 'FAIL ') + msg +
    (extra !== undefined && extra !== '' ? '  [' + extra + ']' : ''));
  const file = path.join(RP_DIR, 'XLC模组汉化-qa-mod.zip');
  const exists = fs.existsSync(file);
  ok(exists, 'K1 资源包落在 <gameDir>/resourcepacks 里', exists ? file : '缺少产物');
  if (!exists) return R;
  let entries = [];
  try { entries = findZipEntries(fs.readFileSync(file), () => true); } catch (e) { ok(false, 'K2 产物是合法 zip', e.message); return R; }
  const byName = new Map(entries.map(e => [e.name, e.data]));
  ok(byName.has('pack.mcmeta'), 'K2 资源包带 pack.mcmeta');
  let meta = null;
  try { meta = JSON.parse(byName.get('pack.mcmeta').toString('utf8')); } catch (_) {}
  ok(!!meta && meta.pack.pack_format === 15, 'K3 pack_format 按模组声明的 1.20.1 推出 15',
    meta ? String(meta.pack.pack_format) : '解析失败');
  const zhName = 'assets/qa-mod/lang/zh_cn.json';
  ok(byName.has(zhName), 'K4 语言文件放在 assets/<命名空间>/lang/zh_cn.json');
  let zh = null;
  try { zh = JSON.parse(byName.get(zhName).toString('utf8')); } catch (_) {}
  if (!zh) { ok(false, 'K5 zh_cn.json 能解析'); return R; }
  ok(zh['item.qa.shield'] === '盾牌（原有）', 'K5 模组自带的汉化没有被覆盖', zh['item.qa.shield']);
  const sword = String(zh['item.qa.sword'] || '');
  ok(/[\u4e00-\u9fff]/.test(sword) && sword !== 'Diamond Sword', 'K6 英文条目被翻成中文', sword);
  const tip = String(zh['tooltip.qa.hit'] || '');
  ok(/%s/.test(tip) && /%1\$d/.test(tip), 'K7 占位符 %s / %1$d 原样保留', tip);
  ok(!('item.qa.pickaxe' in zh), 'K8 原本就是中文的条目不写进资源包（不重复翻）');
  ok(!('item.qa.num' in zh), 'K9 纯数字不写进资源包');
  return R;
}

const timer = setTimeout(() => {
  console.error('\n[FAIL] 测试超时（300 秒），强制结束');
  try { child.kill(); } catch (_) {}
  cleanup();
  process.exit(3);
}, 300000);

child.on('exit', (code) => {
  clearTimeout(timer);
  const skipped = /\[UI-JS\] SKIP 在线翻译/.test(buf);
  const uiPass = /\[UI-JS\] PASS/.test(buf);
  let packLines = [];
  let packOk = true;
  if (!skipped) {
    packLines = checkPack();
    packOk = packLines.every(l => l.startsWith('PASS'));
    console.log('\n---- 产物核对 ----');
    packLines.forEach(l => console.log('  ' + l));
  }
  cleanup();
  const pass = uiPass && packOk;
  console.log('\n==== 结果: ' + (pass ? 'PASS' : 'FAIL') + (skipped ? '（在线翻译不可用，已 SKIP 产物核对）' : '') + ' (exit ' + code + ') ====');
  process.exit(pass ? 0 : (code || 1));
});
