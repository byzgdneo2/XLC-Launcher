'use strict';
/* 社区（论坛）纯逻辑：分类表、输入校验、摘要、统计、筛选排序。
 * 这里不碰 fs / 网络 / DOM —— 主进程与界面都只调用这些函数，单测直接跑这个文件。
 * 数据落盘在 main.js 的 community:* 那一段（XLC数据/community/*.json）。 */

/* 帖子分类：key 存盘，name 显示。顺序 = 发帖下拉里的顺序 */
const CM_CATS = [
  { key: 'chat',   name: '闲聊讨论' },
  { key: 'bug',    name: '问题反馈' },
  { key: 'idea',   name: '意见建议' },
  { key: 'help',   name: '求助' },
  { key: 'notice', name: '公告' }
];

/* 「问题反馈」表单第一栏：反馈类型（三种，决定帖子落到哪个分类） */
const FB_TYPES = [
  { key: 'bug',   name: '问题反馈', desc: '崩溃、报错、功能异常', icon: '#i-feedback', cat: 'bug' },
  { key: 'idea',  name: '功能建议', desc: '希望增加或改进的功能', icon: '#i-vote',     cat: 'idea' },
  { key: 'other', name: '其他',     desc: '使用体验、咨询等',     icon: '#i-chat',     cat: 'chat' }
];

/* 第二栏：问题分类（只影响帖子标签与维护者分流，不改变讨论分类） */
const FB_SUBCATS = [
  { key: 'boot',     name: '启动问题', desc: '启动失败、崩溃、闪退',          icon: '#i-bolt' },
  { key: 'download', name: '下载问题', desc: '资源下载慢、卡住、校验失败',    icon: '#i-download' },
  { key: 'other',    name: '其他',     desc: '功能建议、体验优化等',          icon: '#i-warn' }
];

function catName(key) {
  const hit = CM_CATS.find(c => c.key === key);
  return hit ? hit.name : '其他';
}
function typeName(key) {
  const hit = FB_TYPES.find(t => t.key === key);
  return hit ? hit.name : '问题反馈';
}
function subcatName(key) {
  const hit = FB_SUBCATS.find(t => t.key === key);
  return hit ? hit.name : '';
}

/* 摘要：Markdown 标记去掉再看长度，论坛列表里只显示两行 */
function excerpt(body, max) {
  const n = max || 90;
  let s = String(body || '');
  s = s.replace(/```[\s\S]*?```/g, ' ');                 /* 代码块整段丢掉，列表里没用 */
  s = s.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ');           /* 图片 */
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');         /* 链接留文字 */
  s = s.replace(/^#{1,6}\s+/gm, '');                      /* 标题井号 */
  s = s.replace(/[*_~`>]/g, '');                          /* 行内标记 */
  s = s.replace(/^\s*[-+]?\s*\[[ xX]\]\s*/gm, '');       /* 任务列表 */
  s = s.replace(/\s+/g, ' ').trim();
  if (s.length <= n) return s;
  return s.slice(0, n).replace(/[\s,，。.;；:：]+$/, '') + '…';
}

/* 「11 天前」这种：列表里比 2026-11-14 21:03 好读 */
function ago(ts, now) {
  const t = Number(ts) || 0;
  if (!t) return '';
  const base = Number(now) || Date.now();
  const d = Math.max(0, base - t);
  const min = Math.floor(d / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return min + ' 分钟前';
  const h = Math.floor(min / 60);
  if (h < 24) return h + ' 小时前';
  const day = Math.floor(h / 24);
  if (day < 30) return day + ' 天前';
  try { return new Date(t).toLocaleDateString('zh-CN'); } catch (_) { return day + ' 天前'; }
}

function isSameDay(a, b) {
  try {
    const x = new Date(a), y = new Date(b);
    return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
  } catch (_) { return false; }
}

/* ---- 输入校验 ---- */
function validEmail(s) {
  const v = String(s || '').trim();
  if (v.length < 6 || v.length > 120) return false;
  return /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/.test(v);
}
function validCode(s) {
  return /^\d{6}$/.test(String(s || '').trim());
}
/* 昵称：2~12 个字，允许中英文数字与 _ -，不允许纯符号、不允许首尾空格 */
function validNick(s) {
  const v = String(s || '').trim();
  if (v.length < 2 || v.length > 12) return false;
  if (!/^[\u4e00-\u9fa5A-Za-z0-9_\-]+$/.test(v)) return false;
  if (/^[_\-]+$/.test(v)) return false;
  return true;
}
function validTitle(s) {
  const v = String(s || '').trim();
  return v.length >= 4 && v.length <= 60;
}
function validBody(s, max) {
  const v = String(s || '').trim();
  return v.length >= 1 && v.length <= (max || 8000);
}

/* 6 位数字验证码：rand 可注入（测试用），默认 Math.random */
function makeCode(rand) {
  const r = typeof rand === 'function' ? rand : Math.random;
  let s = '';
  for (let i = 0; i < 6; i++) s += String(Math.floor(r() * 10) % 10);
  return s;
}

/* ---- 列表 ---- */
function alive(p) { return p && !p.deletedAt; }

function summarize(posts, now) {
  const list = (Array.isArray(posts) ? posts : []).filter(alive);
  const base = Number(now) || Date.now();
  let replies = 0, today = 0;
  const users = new Set();
  list.forEach(p => {
    replies += Number(p.replyCount) || 0;
    if (isSameDay(p.createdAt, base)) today++;
    if (p.author && p.author.nick) users.add(p.author.nick);
    (Array.isArray(p.replies) ? p.replies : []).forEach(r => {
      if (r && r.nick) users.add(r.nick);
    });
  });
  return { posts: list.length, replies, today, users: users.size };
}

/* 活跃用户：按「发帖 1 + 回复 1」排序，取前 limit 个 */
function activeUsers(posts, limit) {
  const map = new Map();
  (Array.isArray(posts) ? posts : []).filter(alive).forEach(p => {
    const nick = p.author && p.author.nick;
    if (nick) {
      const rec = map.get(nick) || { nick, posts: 0, replies: 0, score: 0, last: 0 };
      rec.posts++;
      rec.score++;
      rec.last = Math.max(rec.last, Number(p.createdAt) || 0);
      map.set(nick, rec);
    }
    (Array.isArray(p.replies) ? p.replies : []).forEach(r => {
      if (!r || !r.nick) return;
      const rec = map.get(r.nick) || { nick: r.nick, posts: 0, replies: 0, score: 0, last: 0 };
      rec.replies++;
      rec.score++;
      rec.last = Math.max(rec.last, Number(r.createdAt) || 0);
      map.set(r.nick, rec);
    });
  });
  return Array.from(map.values())
    .sort((a, b) => (b.score - a.score) || (b.last - a.last))
    .slice(0, limit || 12);
}

/* 筛选 + 排序：置顶永远在最前面（和论坛惯例一致），其余按 sort */
function filterPosts(posts, opt) {
  const o = opt || {};
  const q = String(o.q || '').trim().toLowerCase();
  const cat = o.cat || 'all';
  let list = (Array.isArray(posts) ? posts : []).filter(alive);
  if (cat !== 'all') list = list.filter(p => p.cat === cat);
  if (o.featuredOnly) list = list.filter(p => !!p.featured);
  if (q) {
    list = list.filter(p => {
      const hay = [p.title, p.body, (p.author && p.author.nick) || ''].join('\n').toLowerCase();
      if (hay.indexOf(q) >= 0) return true;
      return (Array.isArray(p.replies) ? p.replies : []).some(r => String(r.body || '').toLowerCase().indexOf(q) >= 0);
    });
  }
  const byNew = o.sort === 'new';
  list.sort((a, b) => {
    if (!!b.pinned !== !!a.pinned) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    return byNew
      ? (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
      : (Number(b.lastActive) || Number(b.createdAt) || 0) - (Number(a.lastActive) || Number(a.createdAt) || 0);
  });
  return list;
}

/* 列表里不把正文整段发过去（几千字 × 20 条会把 IPC 撑大），只带摘要 */
function toListItem(p, now) {
  return {
    id: p.id,
    cat: p.cat,
    catName: catName(p.cat),
    title: p.title,
    excerpt: excerpt(p.body),
    author: { nick: (p.author && p.author.nick) || '匿名', role: (p.author && p.author.role) || 'user' },
    createdAt: p.createdAt,
    ago: ago(p.createdAt, now),
    pinned: p.pinned ? 1 : 0,
    featured: p.featured ? 1 : 0,
    locked: p.locked ? 1 : 0,
    replies: Number(p.replyCount) || 0,
    likes: (Array.isArray(p.likes) ? p.likes.length : 0),
    views: Number(p.views) || 0
  };
}

/* ---------- GitHub 议题桥接（纯函数，主进程建议题用，单测直接跑） ---------- */

/* 议题标题：'[问题反馈] 用户填的标题' */
function issueTitle(cat, title) {
  return '[' + catName(cat) + '] ' + String(title || '').trim();
}

/* 议题正文：元信息块 + 分隔线 + 用户原文（Markdown 原样透传） */
function issueBody(o) {
  const x = o || {};
  const meta = ['**反馈类型**：' + typeName(x.type)];
  if (x.subcat) meta.push('**问题分类**：' + subcatName(x.subcat));
  meta.push('**启动器版本**：' + (x.version || '未知'));
  meta.push('**操作系统**：' + (x.os || '未知'));
  meta.push('**社区昵称**：' + (x.nick || '匿名'));
  return meta.join('  \n') + '\n\n---\n\n' + String(x.body || '');
}

module.exports = {
  CM_CATS, FB_TYPES, FB_SUBCATS,
  catName, typeName, subcatName,
  excerpt, ago, isSameDay,
  validEmail, validCode, validNick, validTitle, validBody,
  makeCode, summarize, activeUsers, filterPosts, toListItem,
  issueTitle, issueBody
};
