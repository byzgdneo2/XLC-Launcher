'use strict';
/* 社区纯逻辑单测（离线，不联网）：node qa/community-unit.js
 *
 * 守的是列表/校验这层：分类名映射、摘要去 Markdown、时间友好化、邮箱/昵称/标题校验、
 * 统计与活跃用户、筛选排序（置顶永远在最前）、列表项的字段形状。 */
const C = require('../src/community-core');
const ok = (c, m, extra) => {
  console.log((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
  if (!c) process.exitCode = 1;
};

/* ---------- C1~C3 分类 ---------- */
ok(C.catName('bug') === '问题反馈' && C.catName('notice') === '公告', 'C1 分类 key → 中文名');
ok(C.catName('nope') === '其他' && C.catName(undefined) === '其他', 'C2 认不出来的分类落到「其他」，不炸');
ok(C.typeName('idea') === '功能建议' && C.subcatName('download') === '下载问题',
  'C3 反馈类型 / 问题分类的名字');
ok(C.FB_TYPES.length === 3 && C.FB_SUBCATS.length === 3, 'C4 反馈类型 3 种、问题分类 3 种',
  C.FB_TYPES.length + '/' + C.FB_SUBCATS.length);
ok(C.FB_TYPES.find(t => t.key === 'idea').cat === 'idea' &&
  C.FB_TYPES.find(t => t.key === 'other').cat === 'chat',
  'C5 反馈类型映射到讨论分类（功能建议 → idea，其他 → 闲聊）');

/* ---------- C6~C8 摘要 ---------- */
const md = '# 标题\n\n这是**粗体**和`代码`，还有[链接](https://x.y)。\n\n- 列表一\n- 列表二\n\n```\ncode block\n```\n\n![图](a.png)';
const ex = C.excerpt(md, 120);
ok(!/[#*`\[\]]/.test(ex) && !/code block/.test(ex) && !/a\.png/.test(ex),
  'C6 摘要去掉 Markdown 标记、代码块和图片', ex.slice(0, 40));
ok(/链接/.test(ex) && /列表一/.test(ex), 'C7 链接留文字、列表内容保留');
const long = C.excerpt('啊'.repeat(200), 20);
ok(long.length === 21 && /…$/.test(long), 'C8 超长截断成 20 字 + 省略号', long.length);

/* ---------- C9~C11 时间 ---------- */
const T = 1763000000000;
ok(C.ago(T + 30000, T) === '刚刚', 'C9 30 秒内显示「刚刚」');
ok(C.ago(T - 5 * 60000, T) === '5 分钟前' && C.ago(T - 3 * 3600000, T) === '3 小时前',
  'C10 分钟 / 小时');
ok(C.ago(T - 11 * 86400000, T) === '11 天前', 'C11 天');
ok(C.ago(0) === '' , 'C12 没时间戳时返回空串');

/* ---------- C13~C16 校验 ---------- */
ok(C.validEmail('a@b.cn') && !C.validEmail('a@b') && !C.validEmail('a b@c.com') && !C.validEmail(''),
  'C13 邮箱校验');
ok(C.validNick('史蒂夫') && C.validNick('Steve_01') && !C.validNick('A') && !C.validNick('  ')
  && !C.validNick('很长的名字很长的名字很长的名字') && !C.validNick('<script>'),
  'C14 昵称 2~12 字，允许中英文数字下划线');
ok(C.validTitle('启动就崩') && !C.validTitle('短') && !C.validTitle('  ') &&
  !C.validTitle('长'.repeat(61)), 'C15 标题 4~60 字');
ok(C.validBody('一句话') && !C.validBody('   ') && !C.validBody('x'.repeat(8001)) &&
  C.validBody('x'.repeat(8000), 8000), 'C16 正文非空且不超上限');
ok(C.validCode('123456') && !C.validCode('12345') && !C.validCode('12345a'), 'C17 验证码是 6 位数字');

/* ---------- C18 验证码生成 ---------- */
const code = C.makeCode(() => 0.7);
ok(/^\d{6}$/.test(code) && code === '777777', 'C18 验证码 6 位且可注入随机源', code);
ok(/^\d{6}$/.test(C.makeCode()), 'C19 默认随机源也能出 6 位');

/* ---------- C20~C22 统计 ---------- */
const NOW = T;
const posts = [
  { id: 1, cat: 'notice', title: '欢迎', body: 'hi', author: { nick: '团队' }, createdAt: NOW, lastActive: NOW, pinned: 1, featured: 1, replyCount: 1, likes: ['a'], replies: [{ nick: '小明', body: '你好', createdAt: NOW }] },
  { id: 2, cat: 'bug', title: '崩溃', body: '崩了', author: { nick: '小明' }, createdAt: NOW - 2 * 86400000, lastActive: NOW - 86400000, replyCount: 0, likes: [], replies: [] },
  { id: 3, cat: 'chat', title: '已删除', body: 'x', author: { nick: '小明' }, createdAt: NOW, deletedAt: NOW, replyCount: 0, likes: [], replies: [] }
];
const st = C.summarize(posts, NOW);
ok(st.posts === 2 && st.replies === 1 && st.today === 1,
  'C20 统计排除已删除，今日按当天算', JSON.stringify(st));
ok(st.users === 2, 'C21 成员数按作者与回复人去重', st.users);
const act = C.activeUsers(posts, 5);
ok(act.length === 2 && act[0].nick === '小明' && act[0].score === 2,
  'C22 活跃用户按发帖+回复排序', act.map(x => x.nick + ':' + x.score).join(','));

/* ---------- C23~C27 筛选排序 ---------- */
ok(C.filterPosts(posts, { cat: 'all' }).map(p => p.id).join() === '1,2',
  'C23 默认按最近活跃排序，且置顶在最前');
ok(C.filterPosts(posts, { cat: 'bug' }).map(p => p.id).join() === '2', 'C24 按分类筛选');
ok(C.filterPosts(posts, { featuredOnly: true }).map(p => p.id).join() === '1', 'C25 只看精华');
ok(C.filterPosts(posts, { q: '你好' }).map(p => p.id).join() === '1',
  'C26 搜索会翻回复内容', 'q=你好');
ok(C.filterPosts(posts, { sort: 'new' }).map(p => p.id).join() === '1,2' &&
  C.filterPosts([posts[1], posts[0]], { sort: 'new' })[0].id === 1,
  'C27 最新发布排序（置顶仍优先）');

/* ---------- C28 列表项形状 ---------- */
const li = C.toListItem(posts[1], NOW);
ok(li.id === 2 && li.catName === '问题反馈' && li.excerpt === '崩了' && li.ago === '2 天前' &&
  li.replies === 0 && li.likes === 0, 'C28 列表项带分类名/摘要/时间/计数', JSON.stringify(li).slice(0, 80));
ok(li.body === undefined, 'C29 列表项不带正文（省 IPC 体积）');

/* ---------- C30~C32 GitHub 议题桥接 ---------- */
ok(C.issueTitle('bug', '  启动就崩  ') === '[问题反馈] 启动就崩' &&
  C.issueTitle('idea', '加个皮肤站') === '[意见建议] 加个皮肤站',
  'C30 议题标题带分类前缀并去首尾空白', C.issueTitle('bug', '  启动就崩  '));
const ib = C.issueBody({ type: 'bug', subcat: 'boot', version: '1.5-snapshot3', os: 'win32 10.0.19045', nick: '小明', body: '打开就闪退\n日志已传' });
ok(ib.indexOf('**反馈类型**：问题反馈') >= 0 &&
  ib.indexOf('**问题分类**：启动问题') >= 0 &&
  ib.indexOf('**启动器版本**：1.5-snapshot3') >= 0 &&
  ib.indexOf('**操作系统**：win32 10.0.19045') >= 0 &&
  ib.indexOf('**社区昵称**：小明') >= 0 &&
  ib.indexOf('---') >= 0 && ib.indexOf('打开就闪退\n日志已传') >= 0,
  'C31 议题正文 = 元信息 + 分隔线 + 原文', JSON.stringify(ib.slice(0, 60)));
const ib2 = C.issueBody({ type: 'other', version: 'x', os: 'y', nick: '', body: '内容' });
ok(ib2.indexOf('**问题分类**') < 0 && ib2.indexOf('**社区昵称**：匿名') >= 0,
  'C32 议题正文：无 subcat 不出该行、空昵称落匿名');
