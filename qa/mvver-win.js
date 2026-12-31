/* 版本选择页（数据包 / 资源包 / 光影 / 整合包）界面断言 —— 离屏窗口 + 桩，不联网
 * 由 qa/e2e-mvver.js 用 electron 拉起；本文件只跑界面、把结果打到 stdout。
 * 守的是「这四类资源点安装必须先进入独立版本页」这条链路：
 *   ① 页面按 MC 版本折叠（26.3 → 26.2 → …，默认全收起，和 PCL 一致）
 *   ② 数据包页多一条提示条，按钮文案是「装入存档」
 *   ③ 点版本行真的把 fileRef / versionId 传给主进程（不是「装最新」）
 *   ④ 关掉页面后类型复位，MOD 页仍按加载器分组（没被这四类带歪） */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const APP_VERSION = (() => {
  try {
    const m = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8').match(/const APP_VERSION = '([^']+)'/);
    return m ? m[1] : '';
  } catch (_) { return ''; }
})();

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => {
  lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
};
const CALLS = [];   /* 主进程侧收到的安装请求 */

/* ---- 桩数据 ---- */
const HITS = {
  datapack: [{ id: 'dp1', title: 'VeinMiner', titleZh: '', icon: '', src: 'modrinth', desc: '数据包', downloads: 103000000 }],
  resourcepack: [{ id: 'rp1', title: 'Fresh Animations', titleZh: '', icon: '', src: 'modrinth', desc: '资源包', downloads: 105000000 }],
  shader: [{ id: 'sp1', title: 'Complementary', titleZh: '', icon: '', src: 'modrinth', desc: '光影', downloads: 185000000 }],
  modpack: [{ id: 'mp1', title: 'Fabulously Optimized', titleZh: '', icon: '', src: 'modrinth', desc: '整合包', downloads: 19270000 }],
  mod: [{ id: 'md1', title: 'Sodium', titleZh: '', icon: '', src: 'modrinth', desc: 'MOD', downloads: 9000000 }]
};
const TAGS = { dp1: ['datapack'], rp1: ['16x'], sp1: ['shader'], mp1: ['optimization'], md1: ['optimization'] };
const TITLES = { dp1: 'VeinMiner', rp1: 'Fresh Animations', sp1: 'Complementary', mp1: 'Fabulously Optimized', md1: 'Sodium' };
const LOADERS = { md1: [['fabric', '26.3'], ['neoforge', '26.3'], ['fabric', '26.2']] };
const GVS = ['26.3', '26.2', '26.1.2', '26.1.1', '1.21.1', '1.20.1'];
function versionsFor(pid) {
  const out = [];
  let n = 0;
  for (const gv of GVS) {
    const cnt = gv === '26.3' ? 3 : gv === '26.2' ? 2 : 1;
    for (let i = 0; i < cnt; i++) {
      n++;
      out.push({
        ref: pid + '@' + gv + '#' + i, name: 'v' + n + '.0',
        date: '2026-11-' + String(13 - Math.min(12, n)).padStart(2, '0') + 'T06:30:00Z',
        filename: pid + '-' + gv + (i ? '-b' + i : '') + '.zip',
        size: 200000, loaders: [], gv: [gv], downloads: 100 * n, deps: []
      });
    }
  }
  return out;
}
function modVersions(pid) {
  return LOADERS[pid].map(([ld, gv], i) => ({
    ref: pid + '@' + ld + i, name: 'v' + (3 - i) + '.0', date: '2026-11-1' + (3 - i) + 'T00:00:00Z',
    filename: pid + '-' + ld + '.jar', size: 100000, loaders: [ld], gv: [gv], downloads: 500, deps: []
  }));
}

const stubs = {
  'config:get': () => ({
    username: 'QA', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft',
    defaultVersion: '1.21.8-Fabric', seenVersion: APP_VERSION,
    features: { downloadGame: true, modpack: true },
    plugins: {}
  }),
  'config:save': (e, p) => Object.assign({ ok: true }, p),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({
    ok: true, exists: true, gameDir: 'D:\\.minecraft',
    versions: [{ id: '1.21.8-Fabric', loader: 'Fabric', mcVersion: '1.21.8' }], broken: [],
    saves: [{ name: '世界A', path: 'D:\\.minecraft\\saves\\世界A', instance: '', mcVersion: '26.3' }]
  }),
  'manifest:get': () => ({
    ok: true, via: 'bmclapi',
    versions: [{ id: '26.3', type: 'release', releaseTime: new Date('2026-09-15T00:00:00Z').toISOString() }],
    latest: { release: '26.3', snapshot: '26.3' }
  }),
  'plugin:list': () => ({ ok: true, third: [], plugins: {} }),
  'mods:list': () => ({ ok: true, mods: [] }),
  'saves:list': () => ({ ok: true, saves: [] }),
  'saves:preview': () => ({ ok: false }),
  'clipboard:write': () => ({ ok: true }),
  'shell:open-external': () => ({ ok: true }),
  'friends:signal-poll': () => ({ ok: true, signals: [] }),
  'modrinth:search': (e, p) => {
    const hits = HITS[p && p.type] || HITS.mod;
    return { ok: true, hits, total: hits.length };
  },
  'modrinth:mod-page': (e, p) => {
    const pid = String((p && p.projectId) || 'dp1');
    const isMod = pid === 'md1';
    return {
      ok: true, source: 'modrinth',
      project: {
        id: pid, title: (TITLES[pid] || 'QA 桩项目'), slug: pid, icon: '',
        tags: TAGS[pid] || [], desc: 'QA 桩项目', downloads: 100000,
        updated: '2026-11-13T00:00:00Z', url: 'https://modrinth.com/project/' + pid
      },
      versions: isMod ? modVersions(pid) : versionsFor(pid),
      depProjects: {}, depsKnown: true
    };
  },
  'modrinth:install-pack': (e, p) => { CALLS.push({ ch: 'pack', p }); return { ok: true, file: 'qa.zip' }; },
  'modrinth:install-modpack': (e, p) => { CALLS.push({ ch: 'modpack', p }); return { ok: true, versionId: 'qa-mp' }; },
  'modrinth:install-mod': (e, p) => { CALLS.push({ ch: 'mod', p }); return { ok: true, file: 'qa.jar' }; },
  'download:cancel': () => ({ ok: true })
};
for (const ch of Object.keys(stubs)) ipcMain.handle(ch, (e, p) => stubs[ch](e, p));

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false, width: 1280, height: 900, webPreferences: {
      preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true
    }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1500);
  const js = (code) => win.webContents.executeJavaScript('(async () => {' + code + '})()', true)
    .catch(e => 'JS-ERR: ' + String((e && e.message) || e));

  /* 打开某下载分类 → 搜 → 点该行安装 → 返回进入版本页后的快照 */
  const openPicker = (cat, searchSel, listSel) => js(
    "for (let i=0;i<60;i++){const m=document.getElementById('bootMask');if(!m||m.classList.contains('hide'))break;await new Promise(r=>setTimeout(r,120));}" +
    "gotoPage('download'); await new Promise(r=>setTimeout(r,350));" +
    "const t=Array.from(document.querySelectorAll('#dlTabs .tab')).find(x=>x.dataset.cat='" + cat + "'); if(t) t.click();" +
    "await new Promise(r=>setTimeout(r,450));" +
    "const inp=document.querySelector('" + searchSel + "'); if(inp){inp.value='qa'; inp.dispatchEvent(new Event('input',{bubbles:true}));}" +
    "for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,150)); if(document.querySelectorAll('" + listSel + " .res-row').length) break;}" +
    "const row=document.querySelectorAll('" + listSel + " .res-row')[0];" +
    "const ins=row?Array.from(row.querySelectorAll('button')).find(b=>/安装|装入/.test(b.textContent)):null; if(ins) ins.click();" +
    "for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,150)); if(document.querySelector('#mvPage').style.display!=='none') break;}" +
    "await new Promise(r=>setTimeout(r,500));" +
    "return JSON.stringify({ title:(document.querySelector('#mvTitle')||{}).textContent||''," +
    " sub:(document.querySelector('#mvSub')||{}).textContent||''," +
    " open:document.querySelector('#mvPage').style.display!=='none'," +
    " tabs:document.querySelectorAll('.mvp-tab').length," +
    " groups:document.querySelectorAll('.mvp-group').length," +
    " gvg:document.querySelectorAll('.mvp-gvg').length," +
    " loaderGroups:Array.from(document.querySelectorAll('.mvp-group:not(.mvp-gvg) .mvp-gh-l')).map(x=>x.textContent).join('/')," +
    " collapsed:document.querySelectorAll('.mvp-gvg.collapsed').length," +
    " heads:Array.from(document.querySelectorAll('.mvp-gvg .mvp-gh-l')).map(x=>x.textContent).join(',')," +
    " note:!!document.querySelector('.mvp-note')," +
    " cta:(document.querySelector('.mvp-inst')||{}).textContent||'' })");

  /* 版本行可能在收起的组里：非 MOD 先点开组头；MOD 的加载器组默认就是展开的，
     直接找「没被收起的那一组」里的第一个安装按钮 */
  const clickRow = () => js(
    "const g=document.querySelector('.mvp-gvg'); if(g){const h=g.querySelector('.mvp-gh'); if(h) h.click();}" +
    "await new Promise(r=>setTimeout(r,400));" +
    "const b=document.querySelector('.mvp-group:not(.collapsed) .mvp-inst')||document.querySelector('.mvp-inst');" +
    "if(b) b.click();" +
    "await new Promise(r=>setTimeout(r,900));" +
    "return 'closed=' + (document.querySelector('#mvPage').style.display==='none');");

  /* ---- D1~D5 数据包 ---- */
  const dp = JSON.parse(await openPicker('datapack', '#dpSearch', '#dpList'));
  ok(dp.open && dp.title === 'VeinMiner', 'D1 数据包点「装入存档」先进入独立版本页', dp.title);
  ok(dp.sub.indexOf('数据包') >= 0, 'D2 副标题说清这是数据包版本', dp.sub);
  ok(dp.note, 'D3 数据包页有「以下是该项目的数据包版本」提示条');
  ok(dp.tabs === 7 && dp.gvg === 6, 'D4 版本标签条 + 按 MC 版本分成 6 组', 'tabs=' + dp.tabs + ' groups=' + dp.gvg);
  ok(dp.collapsed === 6, 'D4b 进来时 6 组全部收起（PCL 那样先看版本列表）', 'collapsed=' + dp.collapsed);
  ok(dp.heads.split(',')[0] === '26.3' && dp.heads.split(',')[1] === '26.2',
    'D5 组头按版本号从新到旧', dp.heads);
  ok(dp.cta === '装入存档', 'D6 版本行按钮写「装入存档」', dp.cta);
  await clickRow();
  const dpCall = CALLS.filter(c => c.ch === 'pack').pop();
  ok(!!dpCall && dpCall.p.type === 'datapack', 'D7 点行真的发出 datapack 安装请求', dpCall && dpCall.p.type);
  ok(!!dpCall && /@26\.3#/.test(String(dpCall.p.fileRef)), 'D8 装的是点中的那个版本（fileRef 透传）', dpCall && dpCall.p.fileRef);
  ok(!!dpCall && dpCall.p.world === '世界A', 'D9 装进上一页选好的存档', dpCall && dpCall.p.world);

  /* ---- R1 资源包 ---- */
  const rp = JSON.parse(await openPicker('resourcepack', '#rpSearch', '#rpList'));
  ok(rp.open && rp.gvg === 6 && rp.cta === '安装资源包', 'R1 资源包也走同一版本页（按 MC 版本分组）',
    'groups=' + rp.gvg + ' cta=' + rp.cta);
  await clickRow();
  const rpCall = CALLS.filter(c => c.ch === 'pack').pop();
  ok(!!rpCall && rpCall.p.type === 'resourcepack' && !!rpCall.p.fileRef,
    'R2 资源包安装带 fileRef', rpCall && (rpCall.p.type + ' ' + rpCall.p.fileRef));

  /* ---- S1 光影 ---- */
  const sp = JSON.parse(await openPicker('shader', '#spSearch', '#spList'));
  ok(sp.open && sp.gvg === 6 && sp.cta === '安装光影', 'S1 光影同样先选版本', 'cta=' + sp.cta);
  await clickRow();
  const spCall = CALLS.filter(c => c.ch === 'pack').pop();
  ok(!!spCall && spCall.p.type === 'shader' && spCall.p.instance === '',
    'S2 光影「全部」→ 装到游戏根目录（instance 为空）', spCall && String(spCall.p.instance));

  /* ---- M1~M2 整合包 ---- */
  const mp = JSON.parse(await openPicker('modpack', '#mpSearch', '#mpList'));
  ok(mp.open && mp.gvg === 6 && mp.cta === '安装整合包', 'M1 整合包也要先选版本', 'cta=' + mp.cta);
  await clickRow();
  const mpCall = CALLS.filter(c => c.ch === 'modpack').pop();
  ok(!!mpCall && /@26\.3#/.test(String(mpCall.p.versionId)),
    'M2 整合包装的是选中的那个版本（versionId 而不是「最新」）', mpCall && mpCall.p.versionId);

  /* ---- X1 回归：MOD 页仍按加载器分组，没被这四类带歪 ---- */
  const md = JSON.parse(await openPicker('mod', '#resSearch', '#resList'));
  ok(md.open && md.gvg === 0 && /Fabric|NeoForge/.test(md.loaderGroups),
    'X1 MOD 页分组方式没变（仍按加载器）', 'loaderGroups=' + md.loaderGroups);
  ok(md.cta === '安装', 'X2 MOD 行按钮仍是「安装」', md.cta);
  await clickRow();
  const mdCall = CALLS.filter(c => c.ch === 'mod').pop();
  ok(!!mdCall && !!mdCall.p.fileRef, 'X3 MOD 安装链路未受影响', mdCall && mdCall.p.fileRef);

  const bad = lines.filter(l => l.indexOf('FAIL') === 0);
  lines.forEach(l => console.log(l));
  console.log(bad.length
    ? '[UI-JS] FAIL ' + bad.length + '/' + lines.length
    : '[UI-JS] PASS ' + lines.length + '/' + lines.length);
  win.destroy();
  app.exit(bad.length ? 1 : 0);
});
