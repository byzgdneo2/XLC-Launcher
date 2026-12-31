/* 100 项 + 10 遍审计（2026-10-28）F1~F8 修复冒烟
 * F1 配置原子写 / 坏文件备份 / 失败可见      F2 退出时等待在跑的自动备份
 * F3 启动提示按登录方式                      F4 启动前命令占位符防注入
 * F5 开服同步模组判定 + 失败提示              F6 删除 MOD 走回收站
 * F7 反馈页翻页 + 条数口径                    F8 模组清单截断提示
 * 另外校验本轮版本号 1.3-snapshot2 三处一致。
 * 运行：node qa/audit-f-fix-smoke.js
 */
const Module = require('module');
const handlers = {};
const trashed = [];
const electronStub = {
  app: {
    isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}),
    requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {},
    commandLine: { appendSwitch() {} }, on() {}, getVersion: () => '1.3'
  },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: { showOpenDialog: async () => ({ canceled: true }) },
  shell: {
    openPath: async () => '', openExternal: async () => '', showItemInFolder() {},
    trashItem: async (p) => { trashed.push(String(p)); }
  }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path'), os = require('os');

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

const ROOT = path.join(__dirname, '..');
const MAIN_SRC = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
const RENDER_SRC = fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8');
const MA = require(path.join(ROOT, 'src', 'modalign-core.js'));

/* 数据目录必须隔离：配置读写测试会真写 lmc.config.json（LMC_DATA_DIR 是唯一正道） */
const DATA = path.join(os.tmpdir(), 'xlc-auditf-data-' + Date.now());
const GAME = path.join(os.tmpdir(), 'xlc-auditf-game-' + Date.now());
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(path.join(GAME, 'mods'), { recursive: true });
process.env.LMC_DATA_DIR = DATA;

const scope = eval(MAIN_SRC + `
;({
  CONFIG_PATH, loadConfig, saveConfigNow, getWarn: () => CONFIG_LOAD_WARN, CHANGELOG,
  cmdVarUnsafe, launchModeLabel, setLaunchMode: (m) => { LAST_LAUNCH_MODE = m; },
  scheduleExitBackup, autoBackupSaves,
  getExitTimer: () => EXIT_BAK_TIMER, getBakInflight: () => BAK_INFLIGHT,
  setGameDir: (d) => { config.gameDir = d; },
  setCfg: (o) => Object.assign(config, o)
})`);

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  /* ================= 版本号 =================
     不写死具体版本：以前这里钉着 1.3-snapshot2，改一次版本号就整段假红。 */
  {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
    const VER = (MAIN_SRC.match(/const APP_VERSION = '([^']+)'/) || [])[1] || '';
    ok(!!VER, 'V1 APP_VERSION 存在', VER);
    ok(pkg.productName === 'Xero Lite Craft Launcher ' + VER &&
       pkg.build.productName === pkg.productName, 'V2 productName 两处一致且等于 APP_VERSION', pkg.productName);
    ok(pkg.build.portable.artifactName === 'XLC-Launcher-' + VER + '-portable.exe',
      'V3 产物名由 APP_VERSION 生成', pkg.build.portable.artifactName);
    const cl = scope.CHANGELOG || [];
    /* 内置更新日志只留当前版本一条；历史公告已归档到 docs/CHANGELOG-history.md */
    ok(cl.length === 1 && !cl[0].dev,
      'V4 内置更新日志只保留当前版本且已定稿（历史公告已归档）', cl.length + ' 条');
    ok(cl[0].version === VER && (cl[0].groups || []).length > 0,
      'V5 CHANGELOG 首条就是当前版本，且有公告正文', cl[0].version);
  }

  /* ================= F1 配置原子写 / 坏文件备份 ================= */
  {
    ok(/const tmp = CONFIG_PATH \+ '\.xlc-tmp'/.test(MAIN_SRC) && /renameSync\(tmp, CONFIG_PATH\)/.test(MAIN_SRC),
      'F1a 保存走 .xlc-tmp → renameSync（原子写）');
    ok(/fsyncSync\(fd\)/.test(MAIN_SRC), 'F1b 改名之前 fsync，尽量刷到盘上');

    scope.setCfg({ username: 'QA-原子写' });
    const saved = scope.saveConfigNow();
    const raw = fs.readFileSync(scope.CONFIG_PATH, 'utf8');
    let parsed = null;
    try { parsed = JSON.parse(raw); } catch (_) {}
    ok(saved === true && parsed && parsed.username === 'QA-原子写', 'F1c saveConfigNow 落盘内容正确且可解析');
    ok(!fs.existsSync(scope.CONFIG_PATH + '.xlc-tmp'), 'F1d 保存成功后没有残留 .xlc-tmp');

    /* 坏配置：改名留档 + 返回默认值 + 记录提示（而不是静默丢弃） */
    const BAD = '{ "username": "x", 这不是 JSON';
    fs.writeFileSync(scope.CONFIG_PATH, BAD);
    const cfg = scope.loadConfig();
    const bads = fs.readdirSync(DATA).filter(n => /^lmc\.config\.json\.bad-/.test(n));
    ok(bads.length === 1, 'F1e 解析失败时把坏文件改名成 .bad-<时间戳> 留档', bads[0] || '无');
    ok(bads.length === 1 && fs.readFileSync(path.join(DATA, bads[0]), 'utf8') === BAD, 'F1f 留档内容与原文件逐字节一致');
    ok(!fs.existsSync(scope.CONFIG_PATH), 'F1g 坏文件已被移走（不会挡住下一次保存 / 被直接覆盖）');
    ok(cfg && typeof cfg === 'object' && 'gameDir' in cfg, 'F1h 坏配置时仍返回一份可用的默认配置');
    ok(!!scope.getWarn() && /备份为/.test(scope.getWarn()), 'F1i 记录了待提示的说明（窗口就绪后会 toast）', scope.getWarn());
  }

  /* ================= F2 退出等待自动备份 ================= */
  {
    ok(/let EXIT_BAK_TIMER = null/.test(MAIN_SRC) && /let BAK_INFLIGHT = null/.test(MAIN_SRC), 'F2a 备份有「定时器 / 在跑任务」两个可观测状态');
    ok(/e\.preventDefault\(\)/.test(MAIN_SRC) && /QUIT_BAK_WAITED/.test(MAIN_SRC), 'F2b before-quit 会拦一次退出等待备份');
    ok(/setTimeout\(\(\) => r\('timeout'\), [35]000\)/.test(MAIN_SRC), 'F2c 退出等待有超时上限（3~5 秒），超时放弃（不会关不掉启动器）');
    ok(/退出等待超时/.test(MAIN_SRC), 'F2d 超时写日志，用户可追溯');

    scope.setCfg({ backup: { auto: false } });
    scope.scheduleExitBackup();
    const t1 = scope.getExitTimer();
    ok(!!t1, 'F2e 游戏退出后登记 2.5s 延迟备份定时器');
    scope.scheduleExitBackup();
    ok(scope.getExitTimer() === t1, 'F2f 重复调用不会叠第二个定时器');
    await sleep(2800);
    ok(scope.getExitTimer() === null && scope.getBakInflight() === null, 'F2g 定时器触发后自行清空（自动备份关闭时立即跳过）');
  }

  /* ================= F3 启动提示按登录方式 ================= */
  {
    scope.setLaunchMode('ms');
    const a = scope.launchModeLabel();
    scope.setLaunchMode('authlib');
    const b = scope.launchModeLabel();
    scope.setLaunchMode('offline');
    const c = scope.launchModeLabel();
    ok(a === '微软正版登录' && b === '外置登录' && c === '离线模式', 'F3a 三种登录方式映射正确', a + ' / ' + b + ' / ' + c);
    ok(!/toast\('游戏进程已启动（离线模式）'\)/.test(MAIN_SRC), 'F3b 启动提示不再硬编码「离线模式」');
    ok(/LAST_LAUNCH_MODE = launchAcc \? \(launchAcc\.type === 'ms' \? 'ms' : 'authlib'\) : 'offline'/.test(MAIN_SRC),
      'F3c runLaunch 里按实际账户写入模式');
  }

  /* ================= F4 启动前命令占位符防注入 ================= */
  {
    const bad = ['a&b', 'a|b', 'a<b', 'a>b', 'a^b', 'a%b', 'a"b', 'a\rb'];
    ok(bad.every(v => scope.cmdVarUnsafe(v)), 'F4a cmd 元字符全部判为不安全', bad.join(' '));
    const good = ['26.3', 'C:\\Games\\.minecraft', '我的 世界 (隔离)', '1.20.1-forge'];
    ok(good.every(v => !scope.cmdVarUnsafe(v)), 'F4b 正常实例名 / 路径不误伤', good.join(' | '));
    ok(/已跳过「启动前命令」/.test(MAIN_SRC) && /不阻断启动/.test(MAIN_SRC), 'F4c 不安全时跳过脚本并说明（不阻断启动）');
    ok(scope.cmdVarUnsafe(null) === false && scope.cmdVarUnsafe(undefined) === false, 'F4d null/undefined 不炸');
  }

  /* ================= F5 开服同步模组 ================= */
  {
    ok(/srcStat\.size !== b\.size \|\| Math\.abs\(srcStat\.mtimeMs - b\.mtimeMs\) > 1/.test(MAIN_SRC),
      'F5a 判定改「体积 + 毫秒 mtime」（同体积不同内容不会再被当成已同步）');
    ok(/utimesSync\(dst, srcStat\.atime, srcStat\.mtime\)/.test(MAIN_SRC),
      'F5b 拷贝后对齐目标 mtime（否则每次同步都判成有变化）');
    ok(/const added = \[\], updated = \[\], clientOnly = \[\], failed = \[\]/.test(MAIN_SRC) &&
       /failed\.push\(f \+ '（' \+ e\.message \+ '）'\)/.test(MAIN_SRC),
      'F5c 复制失败计入 failed 并返回');
    ok(/同步完成但有 ' \+ bad \+ ' 个失败/.test(RENDER_SRC), 'F5d 界面提示失败数量与文件名');
  }

  /* ================= F6 删除 MOD 走回收站 ================= */
  {
    ok(/ipcMain\.handle\('mods:delete'[\s\S]{0,400}?shell\.trashItem\(f\)[\s\S]{0,200}?fsp\.rm\(f, \{ force: true \}\)/.test(MAIN_SRC),
      'F6a mods:delete 先 trashItem，失败才回退 rm');
    const jar = path.join(GAME, 'mods', 'qa-delete-me.jar');
    fs.writeFileSync(jar, 'qa');
    scope.setGameDir(GAME);
    const r = await handlers['mods:delete']({}, { name: 'qa-delete-me.jar', instance: '' });
    ok(r && r.ok === true, 'F6b 删除接口返回成功');
    ok(trashed.some(p => p.endsWith('qa-delete-me.jar')), 'F6c 确实调用了系统回收站', trashed.join(','));
    ok(/移到回收站，可从系统回收站恢复/.test(RENDER_SRC), 'F6d 确认框文案已说明可恢复');
  }

  /* ================= F7 反馈入口（1.5 起并入社区） =================
     原来的「反馈」（读 GitHub Issues）与「新功能投票」（读 GitHub Discussions）两页
     已删除，问题反馈并进社区的一张表单、提交后直接变成论坛帖子。
     所以旧的 Issues 抓取分页断言作废，改成断言「旧两页确实没了 + 新的口径在」。 */
  {
    ok(!/FB_MAX_PAGES/.test(MAIN_SRC) && !/truncated: more/.test(MAIN_SRC),
      'F7a 旧的 GitHub Issues 抓取分页已移除（问题反馈并入社区）');
    ok(/cmPostPage/.test(RENDER_SRC), 'F7b 社区帖子列表有翻页控件');
    ok(/共 ' \+ total \+ ' 条，先显示最近的/.test(RENDER_SRC),
      'F7c 界面区分「共 N 条」与「先显示最近的 N 条」', '实际文案: ' +
      (/共 ' \+ total[^;]*/.exec(RENDER_SRC) || [''])[0]);
    ok(/问题反馈/.test(RENDER_SRC) && /反馈已提交/.test(RENDER_SRC),
      'F7d 问题反馈表单并入社区，提交后有明确回执');
  }

  /* ================= F8 清单截断提示 ================= */
  {
    const many = Array.from({ length: 610 }, (_, i) => ({ name: 'mod-' + String(i).padStart(4, '0') + '.jar', size: 100, sha1: 'a'.repeat(40) }));
    const txt = MA.buildManifest(many);
    ok(/# 清单已截断：目录里共 610 个模组/.test(txt), 'F8a 清单里写明截断（共 610 / 只列 600）');
    const p = MA.parseManifest(txt);
    ok(p.ok && p.mods.length === 600 && p.total === 610 && p.truncated === true, 'F8b 回读得到 truncated/total', 'mods=' + p.mods.length + ' total=' + p.total);
    const d = MA.diffManifests(txt, txt);
    ok(/已截断/.test(MA.diffSummary(d)), 'F8c 比对结论标注「清单已截断，之外的未比对」', MA.diffSummary(d));
    const few = many.slice(0, 600);
    ok(!/# 清单已截断/.test(MA.buildManifest(few)), 'F8d 正好 600 条不误报截断');
    ok(MA.diffSummary(MA.diffManifests(MA.buildManifest(few), MA.buildManifest(few))) === '完全一致（600 个模组）',
      'F8e 未截断时结论文案保持原样');
  }

  console.log('\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
