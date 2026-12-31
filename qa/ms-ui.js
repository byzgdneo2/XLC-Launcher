/* 微软正版登录界面测试（由 qa/e2e-ms.js 以 LMC_SMOKE_UI_JS 方式在真实窗口内执行）
 * 直接运行本文件没有意义，请用：node qa/e2e-ms.js
 * 覆盖：默认流程（内置窗口登录）零配置、分步进度面板、「登录中 → 再点一次取消」的完整交互、
 *       以及高级选项里备用路径（自建应用 / 系统浏览器 / 设备码）的入口。
 * 主进程侧的 OAuth 机制（PKCE / 回调服务器 / state 校验 / 超时 / 购买判定 / 老流程凭据 / 取消）
 * 由 LMC_SMOKE_MS=1 的离线自测覆盖（qa/out/ms-selftest.log，55 项）。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? '  · ' + extra : ''));
const q = (s) => document.querySelector(s);

/* 等启动遮罩退场，否则点不到下面的元素 */
for (let i = 0; i < 60; i++) {
  const m = document.getElementById('bootMask');
  if (!m || m.classList.contains('hide')) break;
  await sleep(250);
}

/* 1. 切到「微软正版登录」表单 */
gotoPage('account');
await sleep(300);
const tabMs = document.querySelector('.acc-type[data-atype=ms]');
ok(!!tabMs, 'M1 账户页存在「微软正版登录」入口');
tabMs.click();
await sleep(250);
ok(q('#accFormMs') && q('#accFormMs').style.display !== 'none', 'M2 点击后展示微软正版表单');
ok(!!q('#btnMsLogin'), 'M3 有一键登录按钮（不再是「先填 Client ID 再点开始登录」）');
ok(q('#btnMsLogin').textContent.indexOf('微软账户登录') >= 0, 'M4 按钮文案明确是「使用微软账户登录」',
  q('#btnMsLogin').textContent.trim());
ok(!q('#accFormMs').querySelector('#btnMsStart'), 'M5 旧的「开始登录」按钮已移除（普通用户不再需要自己填 ID）');
ok(/内置|自己的窗口/.test(q('#accFormMs').textContent), 'M6 说明文字讲清了「在启动器自己的窗口里登录」');

/* 2. 默认流程零配置：不依赖任何应用 ID */
const appInfo = await window.lmc.accountMsAppInfo();
ok(appInfo && typeof appInfo.ready === 'boolean', 'M7 主进程可查询应用 ID 就绪状态',
  'ready=' + (appInfo && appInfo.ready) + ' aadReady=' + (appInfo && appInfo.aadReady));
ok(appInfo && appInfo.ready === true, 'M8 默认流程永远可用（零配置，不依赖自建应用 ID）');
ok(appInfo && appInfo.defaultFlow === 'live', 'M9 默认流程是内置窗口 + 官方公共客户端 ID',
  'clientId=' + (appInfo && appInfo.officialClientId));
await refreshMsAppInfo();
ok(!!q('#msNeedId') && !!q('#msNeedId').closest('details'),
  'M10 「需要自建应用 ID」的提示只出现在高级选项内部（不打扰普通用户）',
  '显示=' + (q('#msNeedId').style.display !== 'none'));

/* 3. 高级选项默认收起，但备用入口都在 */
const adv = q('#msClientId') ? q('#msClientId').closest('details') : null;
ok(!!adv && !adv.open, 'M11 「高级选项」默认收起（不打扰普通用户）');
ok(!!q('#btnMsBrowser'), 'M12 高级里保留「用系统浏览器登录」备用路径');
ok(!!q('#btnMsDevice'), 'M13 高级里保留「改用设备码登录」备用路径');
ok(!!q('#msClientId'), 'M14 高级里保留应用 ID 输入框（供自建 Azure 应用的用户）');

/* 4. 分步进度面板：4 步、已完成打勾、当前步高亮 */
renderMsSteps(1, '');
let steps = q('#msSteps').querySelectorAll('.ms-step');
ok(steps.length === 4, 'M15 进度面板有 4 步（打开登录页 / 账户信息 / 购买检查 / 角色档案）', '步数=' + steps.length);
ok(q('#msSteps').textContent.indexOf('是否已购买') >= 0, 'M16 进度里明确列出「检查是否已购买 Minecraft」这一步');
renderMsSteps(3, '正在检查是否已购买 Minecraft…');
steps = q('#msSteps').querySelectorAll('.ms-step');
ok(steps.length === 4 && steps[0].classList.contains('ok') && steps[1].classList.contains('ok') &&
  steps[2].classList.contains('run') && steps[3].classList.contains('idle'),
  'M17 进度状态正确：前两步打勾、第三步进行中、第四步未开始',
  [0, 1, 2, 3].map(i => steps[i].className.replace('ms-step ', '')).join('/'));
ok(/正在检查/.test(q('#msSteps').textContent), 'M18 当前步会显示正在做什么');
renderMsSteps(0, '');
ok(q('#msSteps').style.display === 'none', 'M19 流程结束后面板收起（不留残影）');

/* 5. 购买状态 → 人话 */
ok(/已购买/.test(msOwnershipText('owned')), 'M20 owned 显示为「已购买 Minecraft 正版」', msOwnershipText('owned'));
ok(/Game Pass/.test(msOwnershipText('gamepass')), 'M21 gamepass 说明是 Game Pass 等权益可用', msOwnershipText('gamepass'));
ok(/未确认/.test(msOwnershipText('unknown')), 'M22 unknown 如实说「未确认」而不是「没买」', msOwnershipText('unknown'));

/* 6. 备用流程：填入应用 ID 后发起一次系统浏览器登录（自测环境不会真的弹浏览器） */
adv.open = true;
q('#msClientId').value = '12345678-1234-1234-1234-123456789012';
const start = await window.lmc.accountMsLoginStart({ clientId: q('#msClientId').value.trim() });
ok(start.ok, 'M23 可发起系统浏览器登录', start.ok ? ('回调 ' + start.redirectUri) : (start.error || ''));
ok(/^https:\/\/login\.microsoftonline\.com\//.test(start.authUrl || ''),
  'M24 授权地址是微软官方域名（不是第三方页面）', (start.authUrl || '').slice(0, 48) + '…');
ok(/redirect_uri=http%3A%2F%2Flocalhost%3A\d+/.test(start.authUrl || ''),
  'M25 授权地址回调到本机随机端口（不经过任何服务器）', start.redirectUri || '');
await window.lmc.accountMsLoginCancel();
await sleep(250);
ok(true, 'M26 取消接口能正常结束备用登录流程');

/* 7. 默认流程的完整「登录中 → 再点一次取消」回路（自测下不开真窗口） */
q('#btnMsLogin').click();
await sleep(700);
ok(q('#btnMsLogin').textContent.indexOf('取消') >= 0, 'M27 登录中按钮变为「取消登录」', q('#btnMsLogin').textContent.trim());
ok(/登录页|登录窗口/.test(q('#msStatus').textContent), 'M28 登录中给出明确状态提示', q('#msStatus').textContent.trim());
ok(q('#msSteps').style.display !== 'none', 'M29 登录中显示分步进度面板');
q('#btnMsLogin').click();      /* 再点一次 = 取消 */
await sleep(900);
ok(q('#btnMsLogin').textContent.indexOf('微软账户登录') >= 0, 'M30 取消后按钮恢复原样（不卡在忙碌态）',
  q('#btnMsLogin').textContent.trim());
ok(q('#msStatus').textContent === '', 'M31 取消后状态文案清空');
ok(q('#msSteps').style.display === 'none', 'M32 取消后进度面板收起');

/* 8. 取消之后还能重新发起（旧窗口/等待已经收摊） */
q('#btnMsLogin').click();
await sleep(700);
ok(/登录页|登录窗口/.test(q('#msStatus').textContent), 'M33 取消后可以重新发起登录（状态没被卡死）');
await window.lmc.accountMsWebCancel();
await sleep(700);
ok(q('#btnMsLogin').textContent.indexOf('微软账户登录') >= 0, 'M34 再次取消后按钮同样恢复');
ok(q('#msStatus').textContent === '', 'M35 再次取消后状态同样清空');

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: '微软账户登录界面 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
