'use strict';
/* 截图专用：给「示例插件面板」喂一份假的宿主桥。
 * 只在 qa/shot-plugin-panel.js 里使用 —— 真实的桥由主进程 plugin-preload.js 提供。
 * 这里的数据形状必须和 docs/plugin-api.md 里写的一致，否则截出来的界面是假的。
 * 示例面板现在演示的是「插件自己的设置」，所以桩只需要 storage / notify / launcher.info。 */
const { contextBridge } = require('electron');

/* 假装插件之前存过一份设置 —— 截图里能看到「读回来」的效果 */
const STORE = { settings: { nick: '史蒂夫', theme: 'auto', toastOnSave: true, showVersion: true } };

contextBridge.exposeInMainWorld('xlcPlugin', {
  info: async () => ({
    ok: true, id: 'hello-xlc', name: '示例插件', version: '1.2.0', author: 'XLC 示例',
    theme: 'dark', apiVersion: 2, granted: ['notify', 'storage', 'launcher'],
    grantedLabels: ['在启动器里弹提示', '在插件自己的目录里存一小份数据', '读取启动器基础信息']
  }),
  call: async (method, params) => {
    const p = params || {};
    if (method === 'launcher.info') {
      return { ok: true, data: { version: '1.2', gameDir: 'D:\\.minecraft', source: 'bmclapi', theme: 'dark' } };
    }
    if (method === 'storage.get') {
      return { ok: true, data: Object.prototype.hasOwnProperty.call(STORE, p.key) ? STORE[p.key] : null };
    }
    if (method === 'storage.set') {
      STORE[p.key] = p.value;
      return { ok: true, data: JSON.stringify(STORE).length };
    }
    if (method === 'storage.remove') {
      delete STORE[p.key];
      return { ok: true, data: true };
    }
    if (method === 'notify') return { ok: true, data: true };
    return { ok: false, error: '截图桩没有实现：' + method };
  }
});
