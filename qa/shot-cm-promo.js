/* XLC 社区线上真实素材截图（12-01 公测宣传片用）
 * 运行：node qa/run-shot.js qa/shot-cm-promo.js → qa/out/cmp-*.png
 * 直连线上社区站点 https://xlc-community.app.workbuddy.host/?sharecode=K5EOSJ4H3Y
 * 只截图、不写云端数据（不登录、不发帖），安全只读。
 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const fs = require('fs');

const OUT = path.join(__dirname, 'out');
const URL_CM = 'https://xlc-community.app.workbuddy.host/?sharecode=K5EOSJ4H3Y';

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('force-device-scale-factor', '1');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

app.whenReady().then(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const win = new BrowserWindow({
    show: false, width: 1440, height: 900, useContentSize: true,
    webPreferences: { contextIsolation: false, nodeIntegration: true, webviewTag: false }
  });
  const run = (code) => win.webContents.executeJavaScript('(async () => {' + code + '})()', true)
    .catch(e => 'JS-ERR: ' + String((e && e.message) || e));
  const shot = async (name, code) => {
    const r = await run(code);
    await sleep(700);
    const img = await win.webContents.capturePage();
    const f = path.join(OUT, name + '.png');
    fs.writeFileSync(f, img.toPNG());
    console.log('SAVED', name, img.getSize().width + 'x' + img.getSize().height, '| probe =', r);
  };

  await win.loadURL(URL_CM);
  /* 等云端同步完成（帖子列表有内容） */
  await sleep(4500);

  /* ① 首页（帖子列表 + 侧栏活跃成员） */
  await shot('cmp-home',
    "return 'posts=' + S.posts.length + ' members=' + (MEMBERS.list ? MEMBERS.list.length : -1)" +
    " + ' people=' + (document.querySelector('#people') ? document.querySelector('#people').textContent.slice(0,80) : 'NA');");

  /* ② 登录弹窗（手机号 / 邮箱 双通道） */
  await shot('cmp-login',
    "openAuth();" +
    "await new Promise(r=>setTimeout(r,700));" +
    "return 'modal=' + !!document.querySelector('.modal') + ' tabs=' + document.querySelectorAll('.auth-tabs .seg-btn').length;");

  /* ②b 弹窗区域精确截图（capturePage 带 clip，不受缩放影响） */
  {
    const rect = await win.webContents.executeJavaScript(`(() => {
      const m = document.querySelector('.modal');
      if (!m) return null;
      const r = m.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    })()`);
    if (rect && rect.width > 0) {
      const img = await win.webContents.capturePage(rect);
      const f = path.join(OUT, 'cmp-login-card.png');
      fs.writeFileSync(f, img.toPNG());
      console.log('SAVED cmp-login-card', img.getSize().width + 'x' + img.getSize().height, JSON.stringify(rect));
    } else {
      console.log('SAVED cmp-login-card SKIPPED (no modal rect)');
    }
  }

  /* ③ 手机号通道 */
  await shot('cmp-login-phone',
    "const pb = document.querySelector('#aPhone'); if (pb) pb.value = '13800138000';" +
    "await new Promise(r=>setTimeout(r,300));" +
    "return 'phone=' + (document.querySelector('#aPhone') ? document.querySelector('#aPhone').value : 'NA')" +
    " + ' send=' + (document.querySelector('#aSend') ? document.querySelector('#aSend').textContent : 'NA');");

  /* ④ 发帖页 */
  await shot('cmp-compose',
    "document.querySelector('#aCancel') && document.querySelector('#aCancel').click();" +
    "await new Promise(r=>setTimeout(r,400));" +
    "if (location.hash !== '#/new') location.hash = '#/new';" +
    "await new Promise(r=>setTimeout(r,900));" +
    "return 'hash=' + location.hash + ' fields=' + document.querySelectorAll('#main input,#main textarea').length;");

  /* ⑤ 帖子详情 */
  await shot('cmp-detail',
    "location.hash = '#/';" +
    "await new Promise(r=>setTimeout(r,700));" +
    "const c = document.querySelector('#main article.post');" +
    "if (c) c.click();" +
    "await new Promise(r=>setTimeout(r,1100));" +
    "return 'hash=' + location.hash + ' detail=' + !!document.querySelector('#main .detail');");

  /* ⑥ 侧栏特写（活跃成员 + 统计） */
  await shot('cmp-aside',
    "location.hash = '#/';" +
    "await new Promise(r=>setTimeout(r,900));" +
    "return 'aside=' + (document.querySelector('#aside') ? 'yes' : 'no');");

  app.quit();
});
