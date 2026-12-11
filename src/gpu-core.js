'use strict';
/* GPU 渲染策略的纯逻辑（单测 qa/gpu-unit.js）。
 *
 * 背景：main.js 曾用「虚拟机 / 远程桌面 GPU 进程可能崩溃」为理由，无条件给所有用户
 * 加上 --disable-gpu + disableHardwareAcceleration()。物理机（尤其轻薄本核显）因此
 * 全程走 SwiftShader 软件渲染：深空皮肤的毛玻璃 / 网格 / 循环动画全压在 CPU 上，
 * 首页卡而 GPU 占用连 50% 都不到 —— GPU 根本没被允许上场。
 *
 * 现在的规则：**默认硬件加速**，只有拿到明确证据才退回软件渲染：
 *   ① 自测进程（LMC_SMOKE_*）→ 软件渲染（测试脚本与 Electron 沙箱都依赖它，勿动）；
 *   ② 显式覆盖 XLC_GPU_MODE=software|hardware（legacy: XLC_FORCE_SOFTWARE_RENDER / XLC_FORCE_GPU）；
 *   ③ 远程会话：RDP（SESSIONNAME 以 RDP-Tcp 开头）或 SSH（SSH_CONNECTION / SSH_TTY）；
 *   ④ 虚拟机：BIOS / 系统型号 / CPU 型号里出现 VMWARE|VBOX|QEMU|KVM|Hyper-V 等特征串；
 *   ⑤ 其余一律物理机 → 硬件加速。拿不准时放行硬件，宁可少数 VM 崩，也不拖累全部物理机。
 *
 * 本文件不碰进程、不查注册表；探测在 main.js 里做，结果以文本喂进来。
 */
const VM_TOKEN_RE = /(vmware|virtualbox|vbox|qemu|\bkvm\b|hyper-?v|parallels|virtual machine|\bxen\b|amazon ec2)/i;
const RDP_SESSION_RE = /^RDP-Tcp/i;

/* reg query 的输出形如「  SystemBiosVersion  REG_MULTI_SZ  VMWARE-49 」，
   多行值会继续往下排。这里只做粗清洗：去掉 REG_* 类型标记，剩下的交给特征串匹配。 */
function regText(out) {
  return String(out == null ? '' : out).replace(/REG_[A-Z_]+/g, ' ');
}

/* 决策入口。输入全部是外部采集好的信号，函数本身无副作用。
   返回 { software, reason, detail }：software=是否强制软件渲染；reason 为稳定码，便于单测断言。 */
function decideRenderMode(input) {
  const i = input || {};
  const env = i.env || {};
  const smoke = !!i.smoke;
  const mode = String(env.XLC_GPU_MODE || '').trim().toLowerCase();
  const has = (k) => Object.prototype.hasOwnProperty.call(env, k) && env[k] !== '' && env[k] !== '0';

  if (smoke) return { software: true, reason: 'smoke', detail: '自测进程固定软件渲染' };
  if (mode === 'software' || has('XLC_FORCE_SOFTWARE_RENDER')) {
    return { software: true, reason: 'override-software', detail: 'XLC_GPU_MODE=software' };
  }
  if (mode === 'hardware' || has('XLC_FORCE_GPU')) {
    return { software: false, reason: 'override-hardware', detail: 'XLC_GPU_MODE=hardware' };
  }

  const session = String(env.SESSIONNAME || '');
  if (RDP_SESSION_RE.test(session)) {
    return { software: true, reason: 'remote-rdp', detail: 'SESSIONNAME=' + session };
  }
  if (has('SSH_CONNECTION') || has('SSH_TTY')) {
    return { software: true, reason: 'remote-ssh', detail: 'SSH 会话环境变量' };
  }

  const model = [i.cpuModel, regText(i.biosReg), regText(i.systemInfoReg)]
    .filter(Boolean).join(' ');
  const hit = model.match(VM_TOKEN_RE);
  if (hit) {
    return { software: true, reason: 'virtual-machine', detail: '命中特征串 ' + hit[0] };
  }

  /* 没有任何证据、也没给探测结果 —— 交给调用方查注册表后再判一次 */
  if (i.biosReg == null && i.systemInfoReg == null) {
    return { software: false, reason: 'undetermined', detail: '待探测固件信息' };
  }
  return { software: false, reason: 'physical', detail: '物理机，启用硬件加速' };
}

/* 是否需要调用方再跑一次注册表探测（仅在「还没探测」时为真） */
function needsProbe(decision) {
  return !!decision && decision.reason === 'undetermined';
}

module.exports = { decideRenderMode, needsProbe, regText, VM_TOKEN_RE, RDP_SESSION_RE };
