/* 社区（论坛 + 问题反馈）真实主进程冒烟 —— 由 qa/e2e-community-real.js 以 LMC_SMOKE_UI_JS 方式执行
 * 这里不桩任何 IPC：真窗口 + 真 handler + 真落盘（XLC数据/community/*.json）。
 * 守的是渲染层测不到的那一段：验证码哈希比对、昵称/标题校验、60 秒发帖限频、
 * Markdown 渲染 + 脚本清洗、点赞切换、软删除、退出登录。 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra !== undefined ? ' [' + extra + ']' : ''));
const pad6 = (n) => String(n).padStart(6, '0');

/* R1 全新数据目录：需要注册，分类表随 state 下发 */
const st0 = await window.lmc.communityState();
ok(st0 && st0.ok && st0.needsRegister === true, 'R1 全新数据目录下处于「需要注册」状态',
  st0 && st0.account ? '已有账号' : 'needsRegister=' + (st0 && st0.needsRegister));
ok(st0 && st0.meta && st0.meta.types.length === 3 && st0.meta.subcats.length === 3 && st0.meta.cats.length >= 4,
  'R2 分类表由主进程下发', st0 && st0.meta ? st0.meta.cats.length + ' 分类 / ' + st0.meta.types.length + ' 类型' : 'n/a');

/* R3 非法邮箱 */
const s1 = await window.lmc.communitySendCode({ email: 'not-an-email' });
ok(!s1.ok, 'R3 非法邮箱被拒', s1.error);

/* R4 正常邮箱：演示模式直接给码 */
const s2 = await window.lmc.communitySendCode({ email: 'qa@example.com' });
ok(s2.ok && /^\d{6}$/.test(String(s2.code)), 'R4 演示模式返回 6 位验证码', s2.code);

/* R5 一分钟内重复发送被拦 */
const s3 = await window.lmc.communitySendCode({ email: 'qa@example.com' });
ok(!s3.ok && /一分钟/.test(String(s3.error)), 'R5 验证码一分钟只能发一次', s3.error);

/* R6 昵称不合法 */
const n1 = await window.lmc.communityRegister({ email: 'qa@example.com', code: s2.code, nick: 'A' });
ok(!n1.ok, 'R6 昵称过短被拒', n1.error);

/* R7 验证码错 */
const wrong = pad6((Number(s2.code) + 1) % 1000000);
const w1 = await window.lmc.communityRegister({ email: 'qa@example.com', code: wrong, nick: 'QA测试号' });
ok(!w1.ok && /验证码/.test(String(w1.error)), 'R7 验证码不对时注册失败', w1.error);

/* R8 正确注册 */
const r1 = await window.lmc.communityRegister({ email: 'qa@example.com', code: s2.code, nick: 'QA测试号' });
ok(r1.ok && r1.account && r1.account.nick === 'QA测试号', 'R8 注册成功并返回账号',
  r1.ok ? r1.account.nick : r1.error);
const st1 = await window.lmc.communityState();
ok(st1.ok && st1.account && st1.account.email === 'qa@example.com', 'R9 账号已落盘（state 读得到）',
  st1.account ? st1.account.email : 'n/a');

/* R10 初始化：只有一篇欢迎帖 */
const l1 = await window.lmc.communityList({});
ok(l1.ok && l1.items.length === 1 && /欢迎来到/.test(l1.items[0].title), 'R10 首次列表只有欢迎帖',
  l1.ok ? l1.items.length + ' 条' : l1.error);
ok(l1.ok && l1.stats.posts === 1 && l1.stats.replies === 0, 'R11 统计与列表一致',
  l1.ok ? JSON.stringify(l1.stats) : 'n/a');

/* R12 标题太短不发 */
const c0 = await window.lmc.communityCreate({ cat: 'bug', title: '短', body: 'x' });
ok(!c0.ok, 'R12 标题不足 4 字被拒', c0.error);

/* R13 正常发帖（正文里塞一段 <script>，验证清洗） */
const c1 = await window.lmc.communityCreate({
  cat: 'bug', type: 'bug', subcat: 'boot',
  title: 'QA 自动化发帖',
  body: '这是自动化测试生成的帖子。\n\n- 第一条\n- 第二条\n\n<script>window.__xss = 1;</script>'
});
ok(c1.ok && Number(c1.id) > 1, 'R13 发帖成功', c1.ok ? 'id=' + c1.id : c1.error);

/* R14 60 秒内再发被限频 */
const c2 = await window.lmc.communityCreate({ cat: 'chat', title: '再来一帖看看限频', body: '正文' });
ok(!c2.ok && /秒后再试/.test(String(c2.error)), 'R14 发帖限频生效（60 秒）', c2.error);

/* R15 搜索能命中 */
const l2 = await window.lmc.communityList({ q: '自动化' });
ok(l2.ok && l2.items.length === 1 && l2.items[0].id === c1.id, 'R15 搜索命中刚发的帖子',
  l2.ok ? l2.items.length + ' 条' : l2.error);
ok(l2.ok && l2.stats.posts === 2, 'R16 统计里帖子数变成 2', l2.ok ? l2.stats.posts : 'n/a');

/* R17 详情：Markdown 列表渲染 + 脚本被清掉 */
const d1 = await window.lmc.communityDetail({ id: c1.id });
ok(d1.ok && /<li>/.test(d1.post.bodyHtml), 'R17 正文按 Markdown 渲染（列表成了 <li>）',
  d1.ok ? d1.post.bodyHtml.slice(0, 40) : d1.error);
ok(d1.ok && !/<script/i.test(d1.post.bodyHtml) && !/__xss/.test(d1.post.bodyHtml),
  'R18 帖子正文里的 <script> 被清洗掉');
ok(d1.ok && d1.post.views >= 1 && d1.post.mine === true, 'R19 浏览数 +1 且标出「我的帖子」',
  d1.ok ? 'views=' + d1.post.views : 'n/a');

/* R20 回复 */
const rp = await window.lmc.communityReply({ id: c1.id, body: '自动回复一条' });
ok(rp.ok, 'R20 回复成功', rp.ok ? 'ok' : rp.error);
const d2 = await window.lmc.communityDetail({ id: c1.id });
ok(d2.ok && d2.post.replies.length === 1 && d2.post.replies[0].floor === 1 &&
  d2.post.replies[0].nick === 'QA测试号', 'R21 回复落盘并带楼层号',
  d2.ok ? JSON.stringify(d2.post.replies[0] || {}).slice(0, 60) : 'n/a');

/* R22 20 秒内连回复被拦 */
const rp2 = await window.lmc.communityReply({ id: c1.id, body: '再回一条' });
ok(!rp2.ok && /秒后再试/.test(String(rp2.error)), 'R22 回复限频生效（20 秒）', rp2.error);

/* R23 点赞 / 取消 */
const lk = await window.lmc.communityLike({ id: c1.id });
ok(lk.ok && lk.liked === true && lk.likes === 1, 'R23 点赞成功', lk.ok ? 'likes=' + lk.likes : lk.error);
const lk2 = await window.lmc.communityLike({ id: c1.id });
ok(lk2.ok && lk2.liked === false && lk2.likes === 0, 'R24 再点一次取消赞', lk2.ok ? 'likes=' + lk2.likes : lk2.error);

/* R25 软删除 */
const dl = await window.lmc.communityDelete({ id: c1.id });
ok(dl.ok, 'R25 删除自己的帖子', dl.ok ? 'ok' : dl.error);
const l3 = await window.lmc.communityList({});
ok(l3.ok && !l3.items.some(x => x.id === c1.id), 'R26 删除后列表里不再出现');
const d3 = await window.lmc.communityDetail({ id: c1.id });
ok(!d3.ok, 'R27 删除后详情打不开', d3.error);

/* R28 退出登录 → 回到闸门 */
const lo = await window.lmc.communityLogout();
const st2 = await window.lmc.communityState();
ok(lo.ok && st2.needsRegister === true, 'R28 退出登录后回到未注册状态');
gotoPage('community');
await sleep(900);
ok(document.getElementById('cmGate') && document.getElementById('cmGate').style.display !== 'none',
  'R29 页面上重新显示注册闸门',
  document.getElementById('cmGate') ? document.getElementById('cmGate').style.display : 'missing');

return { ok: lines.every(l => !l.startsWith('FAIL')), lines, summary: 'community-real' };
