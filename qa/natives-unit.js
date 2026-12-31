'use strict';
/* 新版 natives 子目录纯逻辑单测：node qa/natives-unit.js
 * 守一条：26.x / 1.21.9+ 实例的 arguments.jvm 把 java.library.path 等
 * 指到 ${natives_directory}/<sub> 子目录，dll 必须同步过去，否则
 * UnsatisfiedLinkError: Failed to locate library: lwjgl.dll。 */
const N = require('../src/natives-core');
const ok = (c, m, x) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && x !== '' ? '  [' + x + ']' : ''));
  if (!c) process.exitCode = 1;
};

/* ---- 真实 26.3 实例的参数形态（来自用户 PCL 实例的 version json）---- */
const j26 = { arguments: { jvm: [
  { rules: [{ action: 'allow', os: { name: 'osx' } }], value: ['-XstartOnFirstThread'] },
  { rules: [{ action: 'allow', os: { name: 'windows' } }], value: '-XX:HeapDumpPath=...' },
  '-Djava.library.path=${natives_directory}/java',
  '-Djna.tmpdir=${natives_directory}/jna',
  '-Dorg.lwjgl.system.SharedLibraryExtractPath=${natives_directory}/lwjgl',
  '-Dio.netty.native.workdir=${natives_directory}/netty',
  '-Dminecraft.launcher.brand=${launcher_name}',
  '-cp', '${classpath}'
] } };
const subs = N.nativesSubdirsFromJson(j26);
ok(subs.join(',') === 'java,jna,lwjgl,netty', 'N1 26.3 的四个 natives 子目录全部解析出来（含 java）', subs.join(','));
ok(subs.indexOf('java') >= 0, 'N2 java.library.path 的 java 子目录在列 —— 这是 lwjgl.dll 的死穴');

/* ---- 老版本：没有 jvm 参数 / 指向根目录，不能凭空建子目录 ---- */
ok(N.nativesSubdirsFromJson({}).length === 0, 'N3 老版本 json 无 arguments → 不建子目录');
ok(N.nativesSubdirsFromJson({ arguments: { jvm: ['-Djava.library.path=${natives_directory}', '-cp', '${classpath}'] } }).length === 0,
  'N4 java.library.path 直接指 natives 根目录 → 保持旧行为');
ok(N.nativesSubdirsFromJson({ arguments: { jvm: ['-Djava.library.path=${natives_directory}/'] } }).length === 0,
  'N5 尾部斜杠后面没有子目录名 → 不建');
ok(N.nativesSubdirsFromJson({ arguments: { jvm: [{ rules: [{ action: 'allow', os: { name: 'osx' } }], value: '-Djava.library.path=${natives_directory}/macos' }] } }).length === 0,
  'N6 osx 规则指的子目录不算（当前平台 windows）');

/* ---- 安全：json 是外部数据，路径穿越必须挡 ---- */
ok(N.nativesSubdirsFromJson({ arguments: { jvm: ['-Djava.library.path=${natives_directory}/../../evil'] } }).length === 0,
  'N7 ../ 目录穿越被拒');
ok(N.nativesSubdirsFromJson({ arguments: { jvm: ['-Djava.library.path=${natives_directory}/C:evil'] } }).length === 0,
  'N8 盘符字符被拒');
ok(N.nativesSubdirsFromJson({ arguments: { jvm: ['-Djava.library.path=${natives_directory}\\java'] } }).join(',') === 'java',
  'N9 反斜杠分隔也认（单层子目录统一成 java）');
ok(N.nativesSubdirsFromJson({ arguments: { jvm: ['-Djava.library.path=${natives_directory}/ok\\sub'] } }).length === 0,
  'N9b 多层子目录拒绝（真实声明都是单层，防乱建）');
ok(N.nativesSubdirsFromJson({ arguments: { jvm: [
  '-Djava.library.path=${natives_directory}/java', '-Djava.library.path=${natives_directory}/java'
] } }).join(',') === 'java', 'N10 重复声明去重');

/* ---- 同步决策：老版本根布局 + 新版本子目录 ---- */
ok(N.needSyncSubdirs(subs) === true && N.needSyncSubdirs([]) === false, 'N11 只有声明了子目录才需要同步');
console.log('natives-unit DONE');
