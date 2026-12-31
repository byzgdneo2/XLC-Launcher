/* 好友系统冒烟测试：专属好友码生成/稳定性、添加校验（格式/自己/重复）、删除
 * 运行：env -u ELECTRON_RUN_AS_NODE -u NODE_OPTIONS node qa/friends-smoke.js
 */
const Module = require('module');
const handlers = {};
const electronStub = {
  app: { isPackaged: false, getPath: () => require('os').tmpdir(), whenReady: () => new Promise(() => {}), requestSingleInstanceLock: () => true, quit() {}, disableHardwareAcceleration() {}, commandLine: { appendSwitch() {} }, on() {} },
  BrowserWindow: class {},
  ipcMain: { handle: (n, f) => { handlers[n] = f; }, on() {} },
  dialog: {}, shell: {}
};
const origLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return electronStub;
  const p = String(request);
  if (p.startsWith('./')) return origLoad.call(this, require('path').join(__dirname, '..', p), this);
  return origLoad.apply(this, arguments);
};
const fs = require('fs'), path = require('path');

/* qa 目录即 DATA_DIR（eval 内 __dirname = qa），保留既有配置仅补字段 */
const cfgPath = path.join(__dirname, 'lmc.config.json');
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch (_) {}
cfg.friendCode = ''; cfg.friends = [];
fs.writeFileSync(cfgPath, JSON.stringify(cfg));

let pass = 0, fail = 0;
function ok(cond, name, detail) {
  console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : ''));
  cond ? pass++ : fail++;
}

const scope = eval(fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8') +
  '\n;({ presenceTopicOf, setFriendCode: (v) => { config.friendCode = v; saveConfigNow(); } })');

(async () => {
  const RE = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

  /* T1 生成好友码 + 稳定性（每人只有一个，终身不变） */
  const r1 = await handlers['friends:get']({}, {});
  ok(r1.ok && RE.test(r1.code), 'T1 好友码生成且格式正确', r1.code);
  const r1b = await handlers['friends:get']({}, {});
  ok(r1b.code === r1.code, 'T2 好友码稳定不变', r1b.code);

  /* T3 格式校验 */
  const r3 = await handlers['friends:add']({}, { code: 'abcd' });
  ok(!r3.ok, 'T3 错误格式被拦截', r3.error);

  /* T4 不能添加自己 */
  const r4 = await handlers['friends:add']({}, { code: r1.code });
  ok(!r4.ok && /自己/.test(r4.error), 'T4 不能添加自己的码', r4.error);

  /* T5 正常添加 */
  const r5 = await handlers['friends:add']({}, { code: 'abcd-efgh-jklm', name: '小明' });
  ok(r5.ok && r5.friends.length === 1 && r5.friends[0].code === 'ABCD-EFGH-JKLM' && r5.friends[0].name === '小明', 'T5 添加好友（小写自动转大写）', JSON.stringify(r5.friends[0] || {}));

  /* T6 重复添加拦截 */
  const r6 = await handlers['friends:add']({}, { code: 'ABCD-EFGH-JKLM' });
  ok(!r6.ok, 'T6 重复好友被拦截', r6.error);

  /* T7 删除 */
  const r7 = await handlers['friends:remove']({}, { code: 'ABCD-EFGH-JKLM' });
  ok(r7.ok && r7.friends.length === 0, 'T7 删除好友');

  /* T8 批量生成唯一性（重置 friendCode 后重新生成） */
  const seen = new Set();
  for (let i = 0; i < 50; i++) {
    scope.setFriendCode(''); /* friendCode 已被 config:save 白名单保护，只能主进程内重置 */
    const r = await handlers['friends:get']({}, {});
    ok(RE.test(r.code), 'T8 格式', r.code);
    seen.add(r.code);
    if (fail) break;
  }
  ok(seen.size === 50, 'T8b 50 次生成无重复', '唯一=' + seen.size);

  /* T9 java:download handler 已注册（手动下载 Java） */
  ok(typeof handlers['java:download'] === 'function', 'T9 java:download handler 已注册');

  /* T10-T12 在线状态（MQTT 心跳实连测试，需联网；最长等 25 秒） */
  const r10 = await handlers['friends:add']({}, { code: 'ZZZZ-9999-8888', name: '在线测试' });
  ok(r10.ok, 'T10 添加在线状态测试好友');
  let pres = null;
  for (let i = 0; i < 25; i++) {
    await new Promise(res => setTimeout(res, 1000));
    pres = await handlers['friends:presence']({}, {});
    if (pres.connected) break;
  }
  ok(!!pres && pres.connected === true, 'T11 MQTT 心跳服务连上', pres && JSON.stringify(pres).slice(0, 120));
  ok(!!pres && pres.status && typeof pres.status['ZZZZ-9999-8888'] === 'object' && pres.status['ZZZZ-9999-8888'].online === false,
    'T12 无心跳好友判为离线', pres && JSON.stringify(pres.status));

  /* T13 模拟对方发心跳（原始 MQTT publish）→ 应判为在线（验证 PUBLISH 接收/解析链路） */
  const net = require('net');
  await new Promise((resolve) => {
    function mqttStr(s) { const b = Buffer.from(String(s)); const h = Buffer.alloc(2); h.writeUInt16BE(b.length); return Buffer.concat([h, b]); }
    function remLen(n) { const o = []; do { let x = n % 128; n = Math.floor(n / 128); if (n) x |= 0x80; o.push(x); } while (n); return Buffer.from(o); }
    const vh = Buffer.concat([mqttStr('MQTT'), Buffer.from([4, 0x02, 0, 60])]);
    const cl = mqttStr('smoke-pub-' + Date.now());
    const conn = Buffer.concat([Buffer.from([0x10]), remLen(vh.length + cl.length), vh, cl]);
    const topic = scope.presenceTopicOf('ZZZZ-9999-8888', 'hb'); /* 频道名为盐+好友码的哈希派生 */
    const body = Buffer.concat([mqttStr(topic), Buffer.from(JSON.stringify({ t: Date.now(), v: 1 }))]);
    const pub = Buffer.concat([Buffer.from([0x30]), remLen(body.length), body]);
    const s = net.connect({ host: 'broker.emqx.io', port: 1883 });
    s.on('connect', () => s.write(conn));
    let gotConnack = false;
    s.on('data', (d) => { if ((d[0] >> 4) === 2 && !gotConnack) { gotConnack = true; s.write(pub); setTimeout(() => { s.destroy(); resolve(); }, 1500); } });
    s.on('error', () => resolve());
    setTimeout(() => { try { s.destroy(); } catch (_) {} resolve(); }, 12000);
  });
  for (let i = 0; i < 10; i++) {
    await new Promise(res => setTimeout(res, 1000));
    pres = await handlers['friends:presence']({}, {});
    if (pres.status['ZZZZ-9999-8888'] && pres.status['ZZZZ-9999-8888'].online) break;
  }
  ok(!!pres && pres.status['ZZZZ-9999-8888'] && pres.status['ZZZZ-9999-8888'].online === true,
    'T13 收到心跳后判为在线', pres && JSON.stringify(pres.status['ZZZZ-9999-8888']));

  /* T14-T15 好友联机信令：发到自己频道 → 轮询收到（验证信令收发链路） */
  const me = await handlers['friends:get']({}, {});
  const sr = await handlers['friends:signal-send']({}, { to: me.code, payload: { type: 'invite', inviteId: 't14' } });
  ok(sr.ok === true, 'T14 信令发送成功', JSON.stringify(sr));
  let sig = null;
  for (let i = 0; i < 15; i++) {
    await new Promise(res => setTimeout(res, 1000));
    const poll = await handlers['friends:signal-poll']({}, {});
    if (poll.ok && poll.signals.length) { sig = poll.signals.find(s => s.type === 'invite' && s.inviteId === 't14'); if (sig) break; }
  }
  ok(!!sig && sig.from === me.code && typeof sig.name === 'string' && typeof sig.t === 'number',
    'T15 信令回环收到且自动附 from/name/t', sig && JSON.stringify(sig));

  console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('SMOKE ERROR', e); process.exit(1); });
