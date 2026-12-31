/* 插件页截图（供人工查验视觉效果）
 * 运行：node qa/shot-plugins.js   → qa/out/plugins-*.png
 * 说明：不启动真实主进程，用最小 IPC stub 提供插件页所需数据 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const ROOT = path.join(__dirname, '..');
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

/* ---- 最小 IPC stub ---- */
const stub = {
  'config:get': () => ({ username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\PCL\\.minecraft' }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, versions: [], broken: [] }),
  'java:detect': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }], major: 21 }),
  'manifest:get': () => ({ ok: true, versions: [] }),
  'friends:get': () => ({ ok: true, code: 'ABCD-EFGH-JKLM', friends: [] }),
  'friends:presence': () => ({ ok: true, online: [] }),
  'friends:signal-poll': () => ({ ok: true, items: [] }),
  'mp:status': () => ({ ok: true, installed: false }),
  /* 内置插件 + 一个假的社区插件：截图里要能看到社区插件卡片**下方**那一行
     （「打开目录 / 删除插件」），不然插件页截图只反映得出一半 */
  'plugin:list': () => ({
    ok: true,
    plugins: { seedmap: true, server: true, gamepad: true },
    third: [{
      id: 'demo-shop', name: '示例 · 小卖部', version: '1.2.0', author: '@某某',
      description: '在启动器里查看服务器商店的物价与库存，支持按物品名搜索',
      entry: 'panel.html', iconUrl: '',
      permissions: ['notify', 'storage', 'http'], granted: ['notify', 'storage']
    }]
  }),
  'plugin:seedmap-platforms': () => ({
    ok: true,
    platforms: [
      ...[['java_26_3', '26.3'], ['java_26_2', '26.2'], ['java_26_1', '26.1'],
        ['java_1_21_9', '1.21.9 – 1.21.11'], ['java_1_21_6', '1.21.6 – 1.21.8'], ['java_1_21_5', '1.21.5']]
        .map(([code, label]) => ({ group: 'Java 版', code, label })),
      ...[['bedrock_26_50', '26.50 – 26.52'], ['bedrock_26_30', '26.30 – 26.45'], ['bedrock_26_0', '26.0 – 26.23']]
        .map(([code, label]) => ({ group: '基岩版', code, label }))
    ]
  }),
  'saves:list': () => ({
    ok: true,
    saves: [{
      name: '新的世界', levelName: '新的世界', instance: '', seed: '-4138082396455449359',
      path: 'D:\\PCL\\.minecraft\\saves\\新的世界', lastPlayed: Date.now(), mcVersion: '1.21.8',
      size: 1024 * 1024 * 12, hasRegion: true, regions: 12, dims: [], icon: null
    }]
  }),
  'server:cores': () => ({
    ok: true, cores: [
      { id: 'paper', name: 'Paper', desc: '高性能服务端，支持 Bukkit/Spigot 插件（推荐）' },
      { id: 'purpur', name: 'Purpur', desc: 'Paper 分支，可玩性设置更多' },
      { id: 'vanilla', name: '原版', desc: 'Mojang 官方服务端，纯净无插件' },
      { id: 'fabric', name: 'Fabric', desc: '轻量模组服务端，支持 Fabric 模组' }
    ]
  }),
  'server:versions': () => ({ ok: true, core: 'paper', versions: ['26.3', '26.2', '26.1.2', '1.21.8', '1.21.1', '1.20.6', '1.20.1', '1.19.4', '1.18.2'] }),
  'server:list': () => ({
    ok: true,
    lan: [{ ip: '192.168.1.7', iface: 'Wi-Fi' }],
    servers: [
      { name: '生存服务器', dir: 'D:\\LMC启动器\\servers\\生存服务器', core: 'paper', ver: '1.20.1', port: 25565, memMB: 4096, onlineMode: true, running: true,
        addr: { port: 25565, local: '127.0.0.1:25565', lan: ['192.168.1.7:25565'], lanIps: ['192.168.1.7'], lanIfaces: ['Wi-Fi'] },
        files: { jar: true, eula: true, props: true, bat: true } },
      { name: '朋友联机服', dir: 'D:\\LMC启动器\\servers\\朋友联机服', core: 'fabric', ver: '1.21.8', port: 25566, memMB: 2048, onlineMode: false, running: false,
        addr: { port: 25566, local: '127.0.0.1:25566', lan: ['192.168.1.7:25566'], lanIps: ['192.168.1.7'], lanIfaces: ['Wi-Fi'] },
        files: { jar: true, eula: true, props: true, bat: true } }
    ]
  }),
  'server:javas': () => ({ ok: true, javas: [{ path: 'E:\\jdk21\\bin\\javaw.exe', major: 21 }] })
};
for (const ch of Object.keys(stub)) ipcMain.handle(ch, () => stub[ch]());

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: true, width: 1280, height: 860,
    webPreferences: { preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1500);

  const shots = [
    ['plugins-list', "gotoPage('plugins'); closePlugin(); 'ok'", 1800],
    ['plugins-seedmap', "gotoPage('plugins'); openPlugin('seedmap'); 'ok'", 2200],
    ['plugins-server', "gotoPage('plugins'); openPlugin('server'); 'ok'", 2600],
    /* 一键开服：选中服务器后的「连接地址」面板（新增功能） */
    ['server-addr', "gotoPage('plugins'); openPlugin('server'); await new Promise(r=>setTimeout(r,1600));" +
      " SRV.sel='生存服务器'; SRV.ready['生存服务器']=true; renderServerList(); showServerConsole('生存服务器');" +
      " await new Promise(r=>setTimeout(r,600)); 'ok'", 1500]
  ];
  for (const [name, js, wait] of shots) {
    await win.webContents.executeJavaScript('(async () => { ' + js + ' })()', true);
    await sleep(wait);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f);
  }
  app.exit(0);
});
