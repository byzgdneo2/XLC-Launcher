/* 一次性验证：主进程启动锁、config:save 白名单、shell:open-external */
const Module = require('module');
const handlers = {};
const opened = [];
const electronStub = {
  app: { isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}), requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} }, on() {} },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: {}, shell: { openExternal: (u) => opened.push(u) }
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join('D:', 'LMC启动器', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path');

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

const scope = eval(fs.readFileSync(path.join('D:', 'LMC启动器', 'main.js'), 'utf8') +
  '\n;({ getCfg: () => JSON.stringify({ friends: config.friends, fc: config.friendCode, acc: config.accounts, gd: config.gameDir }),' +
  ' presenceHandleData, presenceTopicOf, PRESENCE, TC_DIR,' +
  ' injectAcc: (a) => { config.accounts.push(a); saveConfigNow(); }, popAcc: () => { config.accounts.pop(); saveConfigNow(); },' +
  ' getRealKey: () => (config.aiApi && config.aiApi.key) || "" })');

(async () => {
  /* T1 config:save 白名单：普通字段可改 */
  const r1 = await handlers['config:save']({}, { username: 'Alex', mem: 6 });
  ok(r1.username === 'Alex' && r1.mem === 6, 'T1 白名单内字段可保存', r1.username + '/' + r1.mem);

  /* T2 受保护字段被拒绝（friends/friendCode/accounts 不在白名单；gameDir 是设置页合法字段，允许改） */
  const before = scope.getCfg();
  const r2 = await handlers['config:save']({}, { friends: [{ code: 'HACK-HACK-HACK', name: 'x' }], friendCode: 'AAAA-BBBB-CCCC', accounts: [{ name: 'x' }] });
  const after = scope.getCfg();
  ok(before === after, 'T2 friends/friendCode/accounts 无法被 config:save 覆盖', before === after ? '保持原值' : before + ' => ' + after);

  /* T3 shell:open-external */
  const r3 = await handlers['shell:open-external']({}, 'http://example.com/page');
  ok(r3.ok === false && /https/.test(r3.error), 'T3 http 链接被拒且有提示', JSON.stringify(r3));
  const r3b = await handlers['shell:open-external']({}, 'https://modrinth.com');
  ok(r3b.ok === true && opened.includes('https://modrinth.com'), 'T3b https 正常打开', JSON.stringify(opened));
  const r3c = await handlers['shell:open-external']({}, 'ftp://x');
  ok(r3c.ok === false, 'T3c 其他协议被拒');

  /* T4 启动锁：同一时刻第二次 launch:start 被拒绝 */
  const l1 = handlers['launch:start']({}, {}); // 同步返回，runLaunch 异步执行
  const l2 = handlers['launch:start']({}, { versionId: 'X' });
  ok(l1.started === true && l2.started === false && /正在启动/.test(l2.error), 'T4 启动中重复请求被主进程锁拦截', JSON.stringify(l2));
  await new Promise(r => setTimeout(r, 300)); // 等第一次启动失败（无版本）释放锁
  const l3 = handlers['launch:start']({}, {});
  ok(l3.started === true, 'T4b 失败后锁已释放');
  await new Promise(r => setTimeout(r, 300));

  /* T5 （下载 tmp 逻辑由 feat-smoke T2 内容一致性覆盖） */
  ok(true, 'T5 （下载 tmp 逻辑由 feat-smoke T2 内容一致性覆盖）');

  /* T6 #2 令牌脱敏：注入含全种类令牌的账户，config:get 与 account:list 均不得含明文 */
  scope.injectAcc({ name: 'MsUser', type: 'ms', uuid: 'u1', msRefresh: 'SECRET_REFRESH', mcToken: 'SECRET_MC', accessToken: 'SECRET_AT', password: 'SECRET_PW' });
  const g0 = await handlers['config:get']({}, {});
  const al0 = await handlers['account:list']({}, {});
  const leakFree = !/SECRET_REFRESH|SECRET_MC|SECRET_AT|SECRET_PW/.test(JSON.stringify(g0) + JSON.stringify(al0));
  scope.popAcc();
  ok(leakFree, 'T6 config:get / account:list 不含账户令牌/密码明文');

  /* T6b aiApi.key 掩码：写入真 key 后 config:get 回掩码，且 saveConfig 提交掩码不覆盖真 key */
  await handlers['config:save']({}, { aiApi: { base: 'https://x', key: 'sk-realsecretkey', model: 'm' } });
  const g1 = await handlers['config:get']({}, {});
  ok(g1.aiApi.key.startsWith('••••') && !g1.aiApi.key.includes('sk-realsecretkey'), 'T6b aiApi.key 掩码输出', g1.aiApi.key);
  await handlers['config:save']({}, { aiApi: g1.aiApi });
  ok(scope.getRealKey() === 'sk-realsecretkey', 'T6c 掩码哨兵提交不覆盖真 key', scope.getRealKey().slice(0, 6) + '…');

  /* T7 #5 loader-change：路径穿越 id 直接拒绝 */
  const lc = await handlers['version:loader-change']({}, { id: '../evil', loader: 'Fabric' });
  ok(lc.ok === false && /实例名无效/.test(lc.error), 'T7 loader-change 拒绝非法实例名', lc.error);

  /* T8 #7 mp:download 已安装直接成功（.ok 标记 + exe 存在） */
  fs.mkdirSync(scope.TC_DIR, { recursive: true });
  const tcExeP = path.join(scope.TC_DIR, 'terracotta.exe');
  const tcPkgOk = path.join(scope.TC_DIR, 'tc-pkg.tar.gz.ok');
  const tcMeta = path.join(scope.TC_DIR, 'meta.json');
  const tcExeExisted = fs.existsSync(tcExeP);
  fs.writeFileSync(tcExeP, 'MZ'); fs.writeFileSync(tcPkgOk, 'ok'); fs.writeFileSync(tcMeta, JSON.stringify({ version: '9.9.9', exePath: tcExeP }));
  const mp = await handlers['mp:download']({}, {});
  ok(mp.ok === true && mp.already === true && mp.version === '9.9.9', 'T8 联机组件已安装时重复下载返回成功', JSON.stringify(mp));
  /* 清理：恢复测试前状态 */
  try { fs.rmSync(tcPkgOk, { force: true }); fs.rmSync(tcMeta, { force: true }); if (!tcExeExisted) fs.rmSync(tcExeP, { force: true }); } catch (_) {}

  /* T9 #11 信令时效：过期信令入队被丢弃 */
  const sigTopic = scope.presenceTopicOf('TEST-CODE-0000', 'sig');
  function mqttPubFrame(topic, payload) {
    const mqttStr = (s) => { const b = Buffer.from(String(s), 'utf8'); const h = Buffer.alloc(2); h.writeUInt16BE(b.length); return Buffer.concat([h, b]); };
    const body = Buffer.concat([mqttStr(topic), Buffer.from(JSON.stringify(payload), 'utf8')]);
    const rem = (n) => { const o = []; do { let x = n % 128; n = Math.floor(n / 128); if (n) x |= 0x80; o.push(x); } while (n); return Buffer.from(o); };
    return Buffer.concat([Buffer.from([0x30]), rem(body.length), body]);
  }
  const before9 = scope.PRESENCE.signals.length;
  scope.presenceHandleData(mqttPubFrame(sigTopic, { type: 'invite', from: 'TEST-CODE-0000', t: Date.now() - 3600 * 1000 })); /* 1 小时前 */
  const after9 = scope.PRESENCE.signals.length;
  ok(after9 === before9, 'T9 过期信令被丢弃', '队列 ' + before9 + '→' + after9);

  console.log('\nRESULT: ' + pass + ' pass, ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR', e); process.exit(1); });
