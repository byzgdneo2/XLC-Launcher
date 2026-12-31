'use strict';
/* 打桩用的桥：模拟宿主给「下载恢复器」面板的 plugin API（只在 qa/plugin-rescue-check.js 里用）。
 * 记下每一次 config.set 的入参 —— 检查脚本要断言插件只写 features.downloadGame。 */
const { contextBridge } = require('electron');

let FEATURES = { downloadGame: false, modpack: true };
const SETS = [];

contextBridge.exposeInMainWorld('xlcPlugin', {
  info: async () => ({
    ok: true, id: 'download-rescue', name: '下载恢复器', version: '2.0.1', author: 'XLC',
    theme: 'dark', apiVersion: 2, granted: ['control', 'notify'],
    grantedLabels: ['读取并修改启动器的设置', '在启动器里弹提示']
  }),
  call: async (method, params) => {
    const p = params || {};
    if (method === 'config.get') {
      if (String(p.key) === 'features') return { ok: true, data: Object.assign({}, FEATURES) };
      return { ok: false, error: '桩只实现 features' };
    }
    if (method === 'config.set') {
      SETS.push(JSON.parse(JSON.stringify(p.items || {})));
      const patch = (p.items && p.items.features) || {};
      const changed = [];
      for (const k of Object.keys(patch)) {
        if (FEATURES[k] !== patch[k]) {
          changed.push({ key: 'features.' + k, label: k === 'downloadGame' ? '下载游戏' : k, from: FEATURES[k], to: patch[k] });
        }
        FEATURES[k] = patch[k];
      }
      return { ok: true, data: { changed, keys: changed.map(c => c.key), labels: changed.map(c => c.label) } };
    }
    if (method === 'notify') return { ok: true, data: true };
    return { ok: false, error: '桩没有实现：' + method };
  }
});

/* 给检查脚本读回用（contextBridge 只能传纯数据，所以序列化一份） */
contextBridge.exposeInMainWorld('xlcStubLog', () => JSON.parse(JSON.stringify({ sets: SETS, features: FEATURES })));
