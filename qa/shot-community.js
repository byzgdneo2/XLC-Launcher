/* 社区页截图（论坛 + 问题反馈）—— 供人工查验视觉，不进回归清单
 * 运行：node qa/run-shot.js qa/shot-community.js → qa/out/cm-*.png
 * 离屏 + 桩：账号与帖子都是本地假数据，不联网。 */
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
const OUT = path.join(__dirname, 'out');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const META = {
  cats: [
    { key: 'chat', name: '闲聊讨论' },
    { key: 'bug', name: '问题反馈' },
    { key: 'idea', name: '意见建议' },
    { key: 'help', name: '求助' },
    { key: 'notice', name: '公告' }
  ],
  types: [
    { key: 'bug', name: '问题反馈', desc: '崩溃、报错、功能异常', icon: '#i-feedback', cat: 'bug' },
    { key: 'idea', name: '功能建议', desc: '希望增加或改进的功能', icon: '#i-vote', cat: 'idea' },
    { key: 'other', name: '其他', desc: '使用体验、咨询等', icon: '#i-feedback', cat: 'chat' }
  ],
  subcats: [
    { key: 'boot', name: '启动问题', desc: '启动失败、崩溃、闪退', icon: '#i-zap' },
    { key: 'download', name: '下载问题', desc: '资源下载慢、卡住、校验失败', icon: '#i-download' },
    { key: 'other', name: '其他', desc: '功能建议、体验优化等', icon: '#i-warn' }
  ]
};

const NOW = Date.now();
const DAY = 86400000;
const POSTS = [
  {
    id: 1, cat: 'notice', title: '欢迎来到 XLC 社区',
    body: '这里是玩家之间的交流区，也是反馈的入口。',
    author: { nick: 'XLC 团队', role: 'admin' }, createdAt: NOW - 12 * DAY,
    ago: '12 天前', pinned: 1, featured: 1, locked: 0, replies: 3, likes: 6, views: 412,
    excerpt: '这里是玩家之间的交流区，也是反馈的入口。发帖前先在右上角搜一下，避免重复。'
  },
  {
    id: 2, cat: 'bug', title: '启动 1.20.1 Forge 时崩溃，提示找不到主类',
    body: '点了开始游戏之后窗口闪一下就没了。',
    author: { nick: '苦力怕头子', role: 'user' }, createdAt: NOW - 2 * DAY,
    ago: '2 天前', pinned: 0, featured: 0, locked: 0, replies: 4, likes: 3, views: 96,
    excerpt: '点了开始游戏之后窗口闪一下就没了。日志里最后一行是 NoClassDefFoundError: net/minecraft/client/main/Main，Forge 版本 47.2.0，Java 17。'
  },
  {
    id: 3, cat: 'idea', title: '希望下载页能记住上次选的加载器',
    body: '每次装新版本都要重新选一遍。',
    author: { nick: '红石工程师', role: 'user' }, createdAt: NOW - 5 * DAY,
    ago: '5 天前', pinned: 0, featured: 0, locked: 0, replies: 1, likes: 5, views: 61,
    excerpt: '每次装新版本都要重新选一遍 Forge，能不能按实例记住上次的选择？'
  },
  {
    id: 4, cat: 'chat', title: '居然出启动器了，界面比想象中好看',
    body: '用了一周，下载速度挺稳。',
    author: { nick: '爱发电用户_w6hH', role: 'user' }, createdAt: NOW - 8 * DAY,
    ago: '8 天前', pinned: 0, featured: 0, locked: 0, replies: 0, likes: 1, views: 14,
    excerpt: '用了一周，下载速度挺稳，就是社区这边还空着。'
  },
  {
    id: 5, cat: 'help', title: '光影包装上了但游戏里看不到，是缺 Iris 吗',
    body: '光影包已经进了 shaderpacks 目录。',
    author: { nick: '小麦', role: 'user' }, createdAt: NOW - 9 * DAY,
    ago: '9 天前', pinned: 0, featured: 0, locked: 0, replies: 2, likes: 0, views: 38,
    excerpt: '光影包已经进了 shaderpacks 目录，但游戏里没有这个选项，是不是还要装 Iris？'
  }
];

let registered = false;
let createdId = 100;

const stubs = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft',
    defaultVersion: '1.21.8-Fabric', seenVersion: APP_VERSION,
    features: { downloadGame: true, modpack: true },
    plugins: {}
  }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, exists: true, gameDir: 'D:\\.minecraft', versions: [{ id: '1.21.8-Fabric', loader: 'Fabric', mcVersion: '1.21.8' }], broken: [], saves: [] }),
  'manifest:get': () => ({ ok: true, via: 'bmclapi', versions: [], latest: { release: '26.3', snapshot: '26.3' } }),
  'plugin:list': () => ({ ok: true, third: [], plugins: {} }),
  'shell:open-external': () => ({ ok: true }),
  'clipboard:write': () => ({ ok: true }),

  'community:state': () => ({
    ok: true,
    account: registered ? { nick: '史蒂夫', role: 'user', email: 'steve@example.com' } : null,
    needsRegister: !registered,
    meta: META
  }),
  'community:send-code': () => ({ ok: true, demo: true, code: '418092', expireIn: 600 }),
  'community:register': () => { registered = true; return { ok: true, account: { nick: '史蒂夫', role: 'user', email: 'steve@example.com' } }; },
  'community:logout': () => { registered = false; return { ok: true }; },
  'community:list': (e, p) => {
    const q = String((p && p.q) || '').trim();
    const catName = (k) => (META.cats.find(c => c.key === k) || {}).name || '其他';
    let items = POSTS.map(x => Object.assign({ catName: catName(x.cat) }, x));
    if (p && p.cat && p.cat !== 'all') items = items.filter(x => x.cat === p.cat);
    if (p && p.featuredOnly) items = items.filter(x => x.featured);
    if (q) items = items.filter(x => (x.title + x.excerpt).indexOf(q) >= 0);
    items.sort((a, b) => (b.pinned - a.pinned));
    return {
      ok: true,
      account: registered ? { nick: '史蒂夫', role: 'user', email: 'steve@example.com' } : null,
      stats: { posts: 5, replies: 10, today: 0, users: 5 },
      active: [
        { nick: 'XLC 团队' }, { nick: '苦力怕头子' }, { nick: '红石工程师' },
        { nick: '爱发电用户_w6hH' }, { nick: '小麦' }, { nick: '史蒂夫' }
      ],
      total: items.length, items
    };
  },
  'community:detail': (e, p) => {
    const base = POSTS.find(x => x.id === Number(p && p.id)) || POSTS[1];
    return {
      ok: true,
      post: Object.assign({}, base, {
        catName: (META.cats.find(c => c.key === base.cat) || {}).name || '其他',
        typeName: base.cat === 'bug' ? '问题反馈' : '',
        subcatName: base.cat === 'bug' ? '启动问题' : '',
        bodyHtml: '<p>' + base.body + '</p><p><strong>复现步骤：</strong></p><ol><li>下载 1.20.1 并添加 Forge 47.2.0</li><li>点「开始游戏」</li><li>窗口闪退</li></ol><pre><code>NoClassDefFoundError: net/minecraft/client/main/Main</code></pre>',
        likes: base.likes, liked: false, mine: false,
        replies: [
          { id: 1, floor: 1, nick: 'XLC 团队', body: '看着像 Forge 的库没下载全。到「诊断 → 实例」里跑一次完整性检查，再启动试试。', ago: '2 天前', mine: false },
          { id: 2, floor: 2, nick: '苦力怕头子', body: '修好了，确实是 libraries 里缺了文件，重新装了一遍 Forge 就好了。', ago: '1 天前', mine: false }
        ]
      })
    };
  },
  'community:create': () => ({ ok: true, id: ++createdId }),
  'community:reply': () => ({ ok: true }),
  'community:like': () => ({ ok: true, liked: true, likes: 4 }),
  'community:delete': () => ({ ok: true })
};
for (const ch of Object.keys(stubs)) ipcMain.handle(ch, (e, p) => stubs[ch](e, p));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 1280, height: 900, webPreferences: {
      preload: path.join(ROOT, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, offscreen: true
    }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));
  await sleep(1600);
  const run = (code) => win.webContents.executeJavaScript('(async () => {' + code + '})()', true)
    .catch(e => 'JS-ERR: ' + String((e && e.message) || e));
  const shot = async (name, code) => {
    const r = await run(code);
    await sleep(800);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', f, img.isEmpty() ? '(EMPTY!)' : '', '| probe =', r);
  };
  const boot = "for (let i=0;i<60;i++){const m=document.getElementById('bootMask');if(!m||m.classList.contains('hide'))break;await new Promise(r=>setTimeout(r,150));}";

  /* ① 未注册：闸门 */
  await shot('cm-gate',
    boot +
    "gotoPage('community');" +
    "for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,150)); if(document.getElementById('cmGate').style.display!=='none') break;}" +
    "await new Promise(r=>setTimeout(r,400));" +
    "return 'gate=' + (document.getElementById('cmGate').style.display) + ' main=' + document.getElementById('cmMain').style.display;");

  /* ② 填写邮箱 → 发验证码（演示模式的黄色提示条） */
  await shot('cm-gate-code',
    "document.getElementById('cmEmail').value='steve@example.com';" +
    "document.getElementById('cmSendCode').click();" +
    "await new Promise(r=>setTimeout(r,700));" +
    "document.getElementById('cmCode').value='418092';" +
    "document.getElementById('cmNick').value='史蒂夫';" +
    "return 'demo=' + document.getElementById('cmDemo').textContent.slice(0,40);");

  /* ③ 注册后：论坛列表 */
  await shot('cm-forum',
    "document.getElementById('cmJoin').click();" +
    "for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,200)); if(document.getElementById('cmMain').style.display!=='none' && document.querySelectorAll('#cmList .cm-card').length) break;}" +
    "await new Promise(r=>setTimeout(r,500));" +
    "return 'cards=' + document.querySelectorAll('#cmList .cm-card').length" +
    " + ' stats=' + document.getElementById('cmStatPosts').textContent" +
    " + ' me=' + document.getElementById('cmMe').textContent.trim();");

  /* ④ 问题反馈表单 */
  await shot('cm-feedback',
    "document.querySelector('.cm-tab[data-tab=feedback]').click();" +
    "await new Promise(r=>setTimeout(r,500));" +
    "return 'opts=' + document.querySelectorAll('#fbTypes .cm-opt').length + '/' + document.querySelectorAll('#fbSubcats .cm-opt').length" +
    " + ' title=' + document.getElementById('cmTitle').textContent;");

  /* ⑤ 帖子详情（整页） */
  await shot('cm-post',
    "document.querySelector('.cm-tab[data-tab=forum]').click(); await new Promise(r=>setTimeout(r,300));" +
    "document.querySelectorAll('#cmList .cm-card')[1].click();" +
    "for(let i=0;i<40;i++){await new Promise(r=>setTimeout(r,200)); if(document.querySelector('#cmPostBody .cm-post')) break;}" +
    "await new Promise(r=>setTimeout(r,400));" +
    "return 'title=' + document.getElementById('cmPostTitle').textContent" +
    " + ' replies=' + document.querySelectorAll('#cmPostBody .cm-reply').length;");

  /* ⑥ 发帖弹窗 */
  await shot('cm-compose',
    "document.getElementById('cmPostClose').click(); await new Promise(r=>setTimeout(r,300));" +
    "document.getElementById('cmNew').click(); await new Promise(r=>setTimeout(r,500));" +
    "return 'compose=' + !!document.getElementById('cmComposeTitle');");

  app.quit();
});
