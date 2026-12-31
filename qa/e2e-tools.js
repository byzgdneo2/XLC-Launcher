/* 无头 electron 验证工具箱页：gotoPage('tools') 渲染 + 结构断言 */
const { app, BrowserWindow } = require('electron');
const path = require('path');
const ROOT = path.join(__dirname, '..');

app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-gpu');
app.commandLine.appendSwitch('disable-gpu-compositing');
app.commandLine.appendSwitch('disable-software-rasterizer');
app.commandLine.appendSwitch('no-sandbox');
app.commandLine.appendSwitch('in-process-gpu');

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false, width: 1200, height: 820,
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: false
    }
  });
  await win.loadFile(path.join(ROOT, 'src', 'index.html'));

  let res;
  try {
    res = await win.webContents.executeJavaScript(`(async () => {
      const out = {};
      if (typeof gotoPage !== 'function' || typeof renderTools !== 'function') return { error: '函数不在全局作用域' };
      gotoPage('tools');
      out.activePage = document.querySelector('.page.active') && document.querySelector('.page.active').id;
      const rail = document.querySelector('#railNav .rail-btn[data-page=tools]');
      out.railBtn = !!rail;
      out.groups = document.querySelectorAll('#toolsWrap .tools-group').length;
      out.cards = document.querySelectorAll('#toolsWrap .tool-card').length;
      out.icons = document.querySelectorAll('#toolsWrap .tool-ic').length;
      out.groupNames = [...document.querySelectorAll('#toolsWrap .tools-group')].map(x => x.textContent).join(' | ');
      /* 等待 favicon 加载尝试（成功/失败都会改 DOM 或保持 fallback） */
      await new Promise(r => setTimeout(r, 4000));
      out.loadedIcons = document.querySelectorAll('#toolsWrap .tool-ic img').length;
      /* 二次进入不重复渲染 */
      gotoPage('home'); gotoPage('tools');
      out.cardsAfter = document.querySelectorAll('#toolsWrap .tool-card').length;
      /* 点击卡片 → toast 提示 + openUrl（测试环境无 handler，只验证 toast 文案） */
      document.querySelector('#toolsWrap .tool-card').click();
      const t0 = document.querySelector('#toasts .toast');
      out.toastText = t0 && t0.textContent;
      out.toastShown = !!out.toastText;
      return out;
    })()`);
  } catch (e) {
    console.error('E2E 失败:', e.message);
    app.exit(1);
  }

  const R = [];
  const ok = (c, msg, extra) => R.push((c ? 'PASS ' : 'FAIL ') + msg + (extra ? '  [' + extra + ']' : ''));
  if (res.error) {
    ok(false, '函数可访问', res.error);
  } else {
    ok(res.activePage === 'page-tools', 'T1 gotoPage(tools) 激活工具箱页', res.activePage);
    ok(res.railBtn, 'T2 侧栏存在工具箱按钮');
    ok(res.groups === 9, 'T3 共 9 个分组', res.groupNames);
    ok(res.cards === 38, 'T4 共 38 个站点卡片', 'n=' + res.cards);
    ok(res.icons === res.cards, 'T5 每个卡片有图标占位');
    ok(res.loadedIcons > 0, 'T6 favicon 在线加载（至少 1 个成功）', res.loadedIcons + '/' + res.icons);
    ok(res.cardsAfter === res.cards, 'T7 二次进入不重复渲染');
    ok(/https:\/\//.test(res.toastText || ''), 'T8 点击卡片弹提示（含链接）', res.toastText);
  }
  R.forEach(l => console.log(l));
  console.log('---- ' + R.filter(l => l.startsWith('PASS')).length + '/' + R.length + ' PASS');
  app.exit(R.some(l => l.startsWith('FAIL')) ? 1 : 0);
});
