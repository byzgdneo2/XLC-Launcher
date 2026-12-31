/* 检查确认框改造是否接通（只验证接口存在，不真的弹框）
 * 运行：LMC_SMOKE_UI_JS=qa/probe-confirm.js electron .
 */
const lines = [];
const ok = (c, m) => lines.push((c ? 'PASS ' : 'FAIL ') + m);

ok(typeof window.lmc.confirmBox === 'function', 'preload 暴露 confirmBox（非阻塞确认框）');
ok(typeof window.confirm === 'function', 'window.confirm 仍存在（未被破坏）');

/* 渲染层不应再直接调用 confirm —— 检查源码里已无裸 confirm 调用 */
const src = await fetch('renderer.js').then(r => r.text()).catch(() => '');
ok(!/[^.\w]confirm\(/.test(src), 'renderer.js 里已无裸 confirm() 调用');
ok(/function askConfirm/.test(src), 'renderer.js 已提供 askConfirm()');

/* 插件页照常可用（回归） */
gotoPage('plugins');
await new Promise(r => setTimeout(r, 500));
openPlugin('server');
await new Promise(r => setTimeout(r, 500));
const nameEl = document.getElementById('srvName');
nameEl.focus();
ok(document.activeElement === nameEl, '开服表单输入框仍可聚焦');

const pass = !lines.some(l => l.startsWith('FAIL'));
return { ok: pass, lines, summary: '确认框改造自检' };
