'use strict';
/* GPU 渲染策略纯逻辑单测：node qa/gpu-unit.js
 * 守一条：物理机（含轻薄本核显）默认硬件加速；只有明确证据才退回软件渲染。
 * 自测进程固定软件渲染，绝不因为本模块改动而破坏 QA 的截图 / 渲染链路。 */
const G = require('../src/gpu-core');
const ok = (c, m, x) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && x !== '' ? '  [' + x + ']' : ''));
  if (!c) process.exitCode = 1;
};
const dec = (o) => G.decideRenderMode(o);

/* ---- ① 物理机：默认硬件加速，这是本次修复的核心 ---- */
let d = dec({ env: { SESSIONNAME: 'Console' }, cpuModel: 'Intel(R) Core(TM) i5-1340P',
  biosReg: 'AMI BIOS', systemInfoReg: 'LENOVO  Yoga Slim' });
ok(d.software === false && d.reason === 'physical', 'G1 物理轻薄本 → 硬件加速（GPU 不再被踢出局）', d.reason);

d = dec({ env: {}, cpuModel: 'AMD Ryzen 7 8840U', biosReg: '', systemInfoReg: '' });
ok(d.software === false, 'G2 信号全空但已探测 → 仍走硬件（拿不准不拖累物理机）', d.reason);

d = dec({ env: {} });
ok(d.reason === 'undetermined' && G.needsProbe(d), 'G3 未探测 → 标记为待探测，交给主进程查注册表');

/* ---- ② 远程桌面 / SSH ---- */
ok(dec({ env: { SESSIONNAME: 'RDP-Tcp#3' } }).reason === 'remote-rdp', 'G4 RDP 会话 → 软件渲染');
ok(dec({ env: { SESSIONNAME: 'RDP-Tcp' } }).software === true, 'G5 SESSIONNAME=RDP-Tcp 精确匹配');
ok(dec({ env: { SESSIONNAME: 'console' } }).software === false, 'G6 小写 console 不是 RDP（不误伤）');
ok(dec({ env: { SSH_CONNECTION: '1.2.3.4 51234 1.2.3.4 22' } }).reason === 'remote-ssh', 'G7 SSH 连接 → 软件渲染');
ok(dec({ env: { SSH_TTY: '/dev/pts/0' } }).software === true, 'G8 SSH_TTY → 软件渲染');
ok(dec({ env: { SSH_CONNECTION: '' } }).software === false, 'G9 空 SSH_CONNECTION 不算远程');

/* ---- ③ 虚拟机特征串（BIOS / 型号 / CPU 三路）---- */
const vms = [
  ['VMWARE-49', 'biosReg', 'VMware'],
  ['VirtualBox', 'systemInfoReg', 'innotek GmbH'],
  ['QEMU Virtual CPU version 2.5+', 'cpuModel', ''],
  ['Microsoft Corporation Virtual Machine', 'systemInfoReg', 'Hyper-V'],
  ['KVM', 'biosReg', 'Red Hat'],
  ['Parallels Virtual Platform', 'systemInfoReg', ''],
  ['Amazon EC2', 'systemInfoReg', '']
];
vms.forEach(([text, field, other], idx) => {
  const input = { env: {}, cpuModel: '', biosReg: '', systemInfoReg: '', smoke: false };
  input[field] = text;
  if (other) input.systemInfoReg = input.systemInfoReg ? input.systemInfoReg + ' ' + other : other;
  d = dec(input);
  ok(d.software === true && d.reason === 'virtual-machine', 'G' + (10 + idx) + ' 虚拟特征「' + text + '」→ 软件渲染', d.detail);
});

/* ---- ④ 显式覆盖（优先级高于远程 / 虚拟机）---- */
d = dec({ env: { SESSIONNAME: 'RDP-Tcp#1', XLC_GPU_MODE: 'hardware' } });
ok(d.software === false && d.reason === 'override-hardware', 'G17 XLC_GPU_MODE=hardware 覆盖 RDP 判定');
d = dec({ env: { XLC_GPU_MODE: 'software' }, cpuModel: 'Intel i7', biosReg: '', systemInfoReg: '' });
ok(d.software === true && d.reason === 'override-software', 'G18 XLC_GPU_MODE=software 强制软件渲染');
ok(dec({ env: { XLC_FORCE_SOFTWARE_RENDER: '1' } }).software === true, 'G19 legacy XLC_FORCE_SOFTWARE_RENDER 生效');
ok(dec({ env: { XLC_FORCE_GPU: '1' } }).software === false, 'G20 legacy XLC_FORCE_GPU 生效');
ok(dec({ env: { XLC_FORCE_SOFTWARE_RENDER: '0' } }).software === false, 'G21 覆盖开关=0 不生效');
ok(dec({ env: { XLC_GPU_MODE: 'auto' } }).reason === 'undetermined', 'G22 XLC_GPU_MODE=auto → 走正常探测');

/* ---- ⑤ 自测专线：最高优先级，连覆盖开关都压不过 ---- */
d = dec({ smoke: true, env: { XLC_GPU_MODE: 'hardware' } });
ok(d.software === true && d.reason === 'smoke', 'G23 自测进程强制软件渲染，覆盖开关也无效', d.reason);
ok(dec({ smoke: true, env: {} }).software === true, 'G24 无环境变量的自测进程同样软件渲染');

/* ---- ⑥ reg 输出清洗 ---- */
ok(G.regText('  SystemBiosVersion REG_MULTI_SZ VMWARE-49').indexOf('REG_') === -1, 'G25 reg query 类型标记被清洗');
ok(G.regText('    Model REG_SZ VirtualBox').indexOf('VirtualBox') >= 0, 'G26 reg query 值文本保留');

console.log('\nGPU 策略单测结束（' + (process.exitCode ? '有失败' : '全部通过') + '）');
