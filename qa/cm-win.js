/* 社区（论坛 + 问题反馈）界面断言 —— 离屏窗口 + 桩，不联网
 * 由 qa/e2e-community.js 用 electron 拉起；本文件只跑界面、把结果打到 stdout。
 * 守的链路：
 *   ① 首次进入必须停在注册闸门，没注册不能看列表
 *   ② 邮箱验证码 → 演示模式提示条 → 注册后进入论坛
 *   ③ 论坛：统计、精华筛选、分类筛选、搜索、帖子卡字段
 *   ④ 「问题反馈」标签：三张类型卡 + 三张分类卡；提交后带着 type/subcat 变成一个帖子
 *   ⑤ 帖子详情整页：正文/回复渲染、点赞、回复都要打到主进程
 *   ⑥ 旧的「反馈」「新功能投票」侧栏入口已经不存在 */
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
const CALLS = [];   /* 主进程侧收到的写请求 */
const OPENED = [];  /* shell:open-external 收到的外链，验证社区按钮确实打开部署网页 */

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
  { id: 1, cat: 'notice', title: '欢迎来到 XLC 社区', body: '交流区与反馈入口。', author: { nick: 'XLC 团队', role: 'admin' },
    createdAt: NOW - 12 * DAY, ago: '12 天前', pinned: 1, featured: 1, locked: 0, replies: 3, likes: 6, views: 412,
    excerpt: '交流区与反馈入口。发帖前先搜一下，避免重复。' },
  { id: 2, cat: 'bug', title: '启动 1.20.1 Forge 时崩溃', body: '窗口闪一下就没了。', author: { nick: '苦力怕头子', role: 'user' },
    createdAt: NOW - 2 * DAY, ago: '2 天前', pinned: 0, featured: 0, locked: 0, replies: 4, likes: 3, views: 96,
    excerpt: '窗口闪一下就没了，日志最后一行是 NoClassDefFoundError。' },
  { id: 3, cat: 'idea', title: '希望记住上次选的加载器', body: '每次都要重选。', author: { nick: '红石工程师', role: 'user' },
    createdAt: NOW - 5 * DAY, ago: '5 天前', pinned: 0, featured: 0, locked: 0, replies: 1, likes: 5, views: 61,
    excerpt: '每次装新版本都要重新选一遍 Forge。' },
  { id: 4, cat: 'chat', title: '居然出启动器了', body: '下载速度挺稳。', author: { nick: '小麦', role: 'user' },
    createdAt: NOW - 8 * DAY, ago: '8 天前', pinned: 0, featured: 0, locked: 0, replies: 0, likes: 1, views: 14,
    excerpt: '用了一周，下载速度挺稳。' }
];
const catName = (k) => (META.cats.find(c => c.key === k) || {}).name || '其他';

let registered = false;
let nextId = 100;

const stubs = {
  'config:get': () => ({
    username: 'Steve', mem: 8, memAuto: true, source: 'bmclapi', gameDir: 'D:\\.minecraft',
    defaultVersion: '1.21.8-Fabric', seenVersion: APP_VERSION,
    features: { downloadGame: true, modpack: true }, plugins: {}
  }),
  'personalize:get-bg': () => ({ ok: false }),
  'dir:scan': () => ({ ok: true, exists: true, gameDir: 'D:\\.minecraft', versions: [], broken: [], saves: [] }),
  'manifest:get': () => ({ ok: true, via: 'bmclapi', versions: [], latest: { release: '26.3', snapshot: '26.3' } }),
  'plugin:list': () => ({ ok: true, third: [], plugins: {} }),
  'shell:open-external': (e, p) => { OPENED.push(p); return { ok: true }; },

  'community:state': () => ({
    ok: true,
    account: registered ? { nick: '史蒂夫', role: 'user', email: 'steve@example.com' } : null,
    needsRegister: !registered, meta: META
  }),
  'community:send-code': (e, p) => {
    CALLS.push({ ch: 'send-code', p });
    if (!/^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$/.test(String((p && p.email) || ''))) {
      return { ok: false, error: '邮箱格式不对，检查一下 @ 前后' };
    }
    return { ok: true, demo: true, code: '418092', expireIn: 600 };
  },
  'community:register': (e, p) => {
    CALLS.push({ ch: 'register', p });
    registered = true;
    return { ok: true, account: { nick: (p && p.nick) || '史蒂夫', role: 'user', email: p && p.email } };
  },
  'community:logout': () => { registered = false; return { ok: true }; },
  'community:list': (e, p) => {
    CALLS.push({ ch: 'list', p });
    const q = String((p && p.q) || '').trim();
    let items = POSTS.map(x => Object.assign({ catName: catName(x.cat) }, x));
    if (p && p.cat && p.cat !== 'all') items = items.filter(x => x.cat === p.cat);
    if (p && p.featuredOnly) items = items.filter(x => x.featured);
    if (q) items = items.filter(x => (x.title + x.excerpt).indexOf(q) >= 0);
    items.sort((a, b) => b.pinned - a.pinned);
    return {
      ok: true,
      account: registered ? { nick: '史蒂夫', role: 'user', email: 'steve@example.com' } : null,
      stats: { posts: 4, replies: 8, today: 0, users: 4 },
      active: [{ nick: 'XLC 团队' }, { nick: '苦力怕头子' }, { nick: '红石工程师' }, { nick: '小麦' }],
      total: items.length, items
    };
  },
  'community:detail': (e, p) => {
    CALLS.push({ ch: 'detail', p });
    const base = POSTS.find(x => x.id === Number(p && p.id)) || POSTS[1];
    return {
      ok: true,
      post: Object.assign({}, base, {
        catName: catName(base.cat), typeName: base.cat === 'bug' ? '问题反馈' : '',
        subcatName: base.cat === 'bug' ? '启动问题' : '',
        bodyHtml: '<p>' + base.body + '</p><ol><li>下载 1.20.1</li><li>点开始游戏</li></ol>',
        liked: false, mine: false,
        replies: [
          { id: 1, floor: 1, nick: 'XLC 团队', body: '跑一次完整性检查。', ago: '2 天前', mine: false },
          { id: 2, floor: 2, nick: '苦力怕头子', body: '修好了。', ago: '1 天前', mine: false }
        ]
      })
    };
  },
  'community:create': (e, p) => { CALLS.push({ ch: 'create', p }); return { ok: true, id: ++nextId }; },
  'community:reply': (e, p) => { CALLS.push({ ch: 'reply', p }); return { ok: true }; },
  'community:like': (e, p) => { CALLS.push({ ch: 'like', p }); return { ok: true, liked: true, likes: 7 }; },
  'community:delete': (e, p) => { CALLS.push({ ch: 'delete', p }); return { ok: true }; }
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
  const waitFor = async (expr, ms) => {
    const t0 = Date.now();
    while (Date.now() - t0 < (ms || 6000)) {
      const r = await js('return !!(' + expr + ');');
      if (r === true) return true;
      await sleep(150);
    }
    return false;
  };

  await js("for (let i=0;i<60;i++){const m=document.getElementById('bootMask');if(!m||m.classList.contains('hide'))break;await new Promise(r=>setTimeout(r,150));} return 1;");

  /* ---- A1 侧栏入口：只剩「社区」，旧的两个已经删掉 ---- */
  const railInfo = JSON.parse(await js(
    "const has=(n)=>!!document.querySelector('#railNav .rail-btn[data-page='+n+']');" +
    "return JSON.stringify({ cm: has('community'), fb: has('feedback'), vote: has('vote')," +
    " pageFb: !!document.getElementById('page-feedback'), pageVote: !!document.getElementById('page-vote') });"));
  ok(railInfo.cm && !railInfo.fb && !railInfo.vote, 'A1 侧栏只有「社区」，反馈/投票入口已删除',
    'community=' + railInfo.cm + ' feedback=' + railInfo.fb + ' vote=' + railInfo.vote);
  ok(!railInfo.pageFb && !railInfo.pageVote, 'A2 旧的两个页面 DOM 已移除');

  /* ---- A2b 社区按钮：切到社区页，由主进程挂 BrowserView（桩里没有真视图），不跳浏览器、不弹独立窗口 ---- */
  const RENDERER_SRC = fs.readFileSync(path.join(ROOT, 'src', 'renderer.js'), 'utf8');
  const MAIN_SRC = fs.readFileSync(path.join(ROOT, 'main.js'), 'utf8');
  await js("document.getElementById('btnCommunity').click(); return 1;");
  await sleep(600);
  const webInfo = JSON.parse(await js(
    "return JSON.stringify({ active: document.getElementById('page-community').classList.contains('active')," +
    " wrap: !!document.getElementById('cmWebWrap') });"));
  ok(webInfo.active && webInfo.wrap,
    'A2b 点侧栏社区切到内嵌容器页', JSON.stringify(webInfo));
  const PRELOAD_SRC = fs.readFileSync(path.join(ROOT, 'preload.js'), 'utf8');
  ok(OPENED.length === 0 && /communityMount/.test(RENDERER_SRC) &&
     /community:mount/.test(PRELOAD_SRC) && /new BrowserView/.test(MAIN_SRC),
    'A2c 社区不弹浏览器 / 独立窗口，走主窗口 BrowserView', 'opened=' + OPENED.length);

  /* ---- A3 首次进入：注册闸门 ---- */
  await js("gotoPage('community'); return 1;");
  await waitFor("document.getElementById('cmGate').style.display !== 'none'", 6000);
  const gate = JSON.parse(await js(
    "return JSON.stringify({ gate: document.getElementById('cmGate').style.display," +
    " main: document.getElementById('cmMain').style.display," +
    " codeBtn: !!document.getElementById('cmSendCode'), nick: !!document.getElementById('cmNick') });"));
  ok(gate.gate === 'flex' && gate.main === 'none', 'A3 未注册时停在注册闸门，看不到论坛', gate.gate + '/' + gate.main);
  ok(gate.codeBtn && gate.nick, 'A4 注册表单有邮箱验证码与昵称输入');

  /* ---- A5 邮箱写错：主进程拒绝，提示条不出现 ---- */
  const badEmail = await js(
    "document.getElementById('cmEmail').value='not-an-email';" +
    "document.getElementById('cmSendCode').click();" +
    "await new Promise(r=>setTimeout(r,500));" +
    "return document.getElementById('cmDemo').style.display;");
  ok(badEmail === 'none', 'A5 邮箱格式不对时不显示验证码提示', 'demo=' + badEmail);

  /* ---- A6 正确邮箱：演示模式提示条给出验证码 ---- */
  await js("document.getElementById('cmEmail').value='steve@example.com'; document.getElementById('cmSendCode').click(); return 1;");
  await waitFor("document.getElementById('cmDemo').style.display === 'block'", 4000);
  const demo = await js("return document.getElementById('cmDemo').textContent;");
  ok(/418092/.test(demo), 'A6 发送验证码后提示条给出 6 位码（演示模式）', String(demo).slice(0, 34));

  /* ---- A7 注册 → 论坛 ---- */
  await js(
    "document.getElementById('cmCode').value='418092';" +
    "document.getElementById('cmNick').value='史蒂夫';" +
    "document.getElementById('cmJoin').click(); return 1;");
  await waitFor("document.querySelectorAll('#cmList .cm-card').length > 0", 8000);
  const forum = JSON.parse(await js(
    "const cards=Array.from(document.querySelectorAll('#cmList .cm-card'));" +
    "return JSON.stringify({ n: cards.length, main: document.getElementById('cmMain').style.display," +
    " stat: document.getElementById('cmStatPosts').textContent," +
    " first: (cards[0]||{}).textContent||''," +
    " me: (document.getElementById('cmMe').textContent||'').trim() });"));
  ok(forum.main !== 'none' && forum.n === 4, 'A7 注册后进入论坛，4 张帖子卡', 'n=' + forum.n);
  ok(forum.stat === '4', 'A8 社区统计跟列表一致', 'posts=' + forum.stat);
  ok(/置顶/.test(forum.first) && /欢迎来到 XLC 社区/.test(forum.first), 'A9 置顶帖排在最前并带「置顶」标');
  ok(/史蒂夫/.test(forum.me), 'A10 右上角显示当前账号昵称', forum.me);

  /* ---- A11 精华筛选 ---- */
  await js("document.querySelector('.cm-seg-b[data-feat=\"1\"]').click(); return 1;");
  await sleep(700);
  const feat = await js("return document.querySelectorAll('#cmList .cm-card').length;");
  ok(feat === 1, 'A11 「精华」只筛出精华帖', 'n=' + feat);
  await js("document.querySelector('.cm-seg-b[data-feat=\"0\"]').click(); return 1;");
  await sleep(700);

  /* ---- A12 分类筛选 ---- */
  await js("const s=document.getElementById('cmCat'); s.value='bug'; s.dispatchEvent(new Event('change')); return 1;");
  await sleep(700);
  const byCat = await js("return document.querySelectorAll('#cmList .cm-card').length;");
  ok(byCat === 1, 'A12 分类下拉按分类过滤', 'n=' + byCat);
  await js("const s=document.getElementById('cmCat'); s.value='all'; s.dispatchEvent(new Event('change')); return 1;");
  await sleep(700);

  /* ---- A13 搜索 ---- */
  await js(
    "const q=document.getElementById('cmQ'); q.value='NoClassDefFound'; q.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true})); return 1;");
  await sleep(800);
  const searched = JSON.parse(await js(
    "const c=document.querySelectorAll('#cmList .cm-card');" +
    "return JSON.stringify({ n:c.length, t:(c[0]||{}).textContent||'' });"));
  ok(searched.n === 1 && /NoClassDefFound/.test(searched.t), 'A13 搜索按标题/正文过滤（只有一条命中）', 'n=' + searched.n);
  const lastList = CALLS.filter(c => c.ch === 'list').pop();
  ok(!!lastList && lastQ(lastList.p) === 'NoClassDefFound', 'A14 搜索词真的传给了主进程', lastQ(lastList && lastList.p));
  await js("const q=document.getElementById('cmQ'); q.value=''; document.getElementById('cmSearchBtn').click(); return 1;");
  await sleep(800);

  /* ---- A15 问题反馈标签 ---- */
  await js("document.querySelector('.cm-tab[data-tab=\"feedback\"]').click(); return 1;");
  await sleep(500);
  const fb = JSON.parse(await js(
    "return JSON.stringify({ title: document.getElementById('cmTitle').textContent," +
    " pane: document.getElementById('cmFb').style.display," +
    " types: document.querySelectorAll('#fbTypes .cm-opt').length," +
    " subs: document.querySelectorAll('#fbSubcats .cm-opt').length," +
    " onType: (document.querySelector('#fbTypes .cm-opt.on')||{}).dataset," +
    " newBtn: document.getElementById('cmNew').style.display });"));
  ok(fb.title === '问题反馈' && fb.pane !== 'none', 'A15 切到「问题反馈」标签，标题与面板同步', fb.title);
  ok(fb.types === 3 && fb.subs === 3, 'A16 反馈类型 3 张卡 + 问题分类 3 张卡', fb.types + '/' + fb.subs);
  ok(!!fb.onType && fb.onType.k === 'bug', 'A17 默认选中「问题反馈」', fb.onType && fb.onType.k);
  ok(fb.newBtn === 'none', 'A18 反馈标签下隐藏「发帖」按钮（发帖在论坛）');

  /* ---- A19 标题太短：不提交 ---- */
  const before = CALLS.filter(c => c.ch === 'create').length;
  await js(
    "document.getElementById('fbTitle').value='短';" +
    "document.getElementById('fbBody').value='正文';" +
    "document.getElementById('fbSubmit').click(); return 1;");
  await sleep(600);
  ok(CALLS.filter(c => c.ch === 'create').length === before, 'A19 标题不足 4 个字时不提交');

  /* ---- A20 正常提交：带 type/subcat，回到论坛 ---- */
  await js(
    "document.getElementById('fbTitle').value='启动 1.21 时提示 Java 版本不对';" +
    "document.getElementById('fbBody').value='已经装了 Java 21，还是提示。';" +
    "document.querySelector('#fbSubcats .cm-opt[data-k=download]').click();" +
    "document.getElementById('fbSubmit').click(); return 1;");
  await waitFor("document.getElementById('cmPostPage').style.display !== 'none'", 6000);
  const created = CALLS.filter(c => c.ch === 'create').pop();
  ok(!!created && created.p.type === 'bug' && created.p.subcat === 'download' && created.p.cat === 'bug',
    'A20 反馈提交带 type/subcat/cat', created && JSON.stringify(created.p).slice(0, 60));
  ok(created && created.p.title.indexOf('Java 版本') >= 0, 'A21 标题如实传给主进程', created && created.p.title);

  /* ---- A22 帖子详情整页 ---- */
  const detail = JSON.parse(await js(
    "return JSON.stringify({ open: document.getElementById('cmPostPage').style.display !== 'none'," +
    " title: document.getElementById('cmPostTitle').textContent," +
    " body: (document.querySelector('#cmPostBody .cm-post-body')||{}).textContent||''," +
    " replies: document.querySelectorAll('#cmPostBody .cm-reply').length," +
    " like: (document.getElementById('cmLike')||{}).textContent||'' });"));
  ok(detail.open && detail.replies === 2, 'A22 帖子详情整页打开并渲染回复', 'replies=' + detail.replies);
  ok(String(detail.body).length > 0, 'A23 正文按 Markdown 渲染出内容');

  /* ---- A24 点赞 ---- */
  await js("document.getElementById('cmLike').click(); return 1;");
  await sleep(600);
  const liked = await js("return document.getElementById('cmLike').textContent;");
  const likeCall = CALLS.filter(c => c.ch === 'like').pop();
  ok(!!likeCall && /已赞/.test(liked), 'A24 点赞打到主进程并更新按钮', liked);

  /* ---- A25 回复 ---- */
  await js("document.getElementById('cmReplyBody').value='我也遇到了'; document.getElementById('cmReplySend').click(); return 1;");
  await sleep(800);
  const replyCall = CALLS.filter(c => c.ch === 'reply').pop();
  ok(!!replyCall && replyCall.p.body === '我也遇到了', 'A25 回复带正文打到主进程', replyCall && replyCall.p.body);

  /* ---- A26 发帖弹窗 ---- */
  await js("document.getElementById('cmPostClose').click(); return 1;");
  await sleep(400);
  await js("document.querySelector('.cm-tab[data-tab=\"forum\"]').click(); return 1;");
  await sleep(300);
  await js("document.getElementById('cmNew').click(); return 1;");
  await sleep(500);
  const compose = JSON.parse(await js(
    "return JSON.stringify({ open: !!document.getElementById('cmComposeTitle')," +
    " cats: document.querySelectorAll('#cmComposeCat option').length," +
    " mask: document.getElementById('modalMask').style.display });"));
  ok(compose.open && compose.cats === 5, 'A26 发帖弹窗打开，分类下拉 5 项', 'cats=' + compose.cats);

  await js("document.getElementById('cmComposeTitle').value='测试发帖标题'; document.getElementById('cmComposeBody').value='正文内容'; document.getElementById('cmComposeSend').click(); return 1;");
  await sleep(900);
  const postCall = CALLS.filter(c => c.ch === 'create').pop();
  ok(!!postCall && postCall.p.title === '测试发帖标题' && postCall.p.cat === 'chat',
    'A27 发帖把分类与正文传给主进程', postCall && postCall.p.cat);

  const bad = lines.filter(l => l.indexOf('FAIL') === 0);
  lines.forEach(l => console.log(l));
  console.log(bad.length
    ? '[UI-JS] FAIL ' + bad.length + '/' + lines.length
    : '[UI-JS] PASS ' + lines.length + '/' + lines.length);
  win.destroy();
  app.exit(bad.length ? 1 : 0);
});

function lastQ(p) { return String((p && p.q) || ''); }
