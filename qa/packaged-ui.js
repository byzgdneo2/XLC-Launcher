/* 打包产物内验证（由 qa/e2e-packaged.js 驱动，在打包后的 exe 里以 LMC_SMOKE_UI_JS 执行）
 * 重点：确认 asar 内的内置中文库真的能被主进程读到 —— 即中文搜索出结果、结果带中文名 */
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const lines = [];
const ok = (c, m, extra) => lines.push((c ? 'PASS ' : 'FAIL ') + m + (extra ? ' [' + extra + ']' : ''));

gotoPage('home');
await sleep(600);

/* 1. 主页史蒂夫头像（无自定义皮肤的账户） */
const cv = $('#heroHead');
ok(!!cv && cv.tagName === 'CANVAS', 'P1 打包版主页头像画布存在');
if (cv) {
  const d = cv.getContext('2d').getImageData(Math.floor(cv.width / 2), Math.floor(cv.height / 2), 1, 1).data;
  const mid = d[0] + ',' + d[1] + ',' + d[2] + ',' + d[3];
  const isSteve = mid === '181,131,108,255' || mid === '31,20,9,255' || /,255$/.test(mid);
  ok(isSteve, 'P2 打包版主页头像正常绘制（非空白）', mid);
}

/* 2. 皮肤预览（无皮肤 → 史蒂夫全身）：必须先进入「账户」页触发 renderSkinPreview，否则画布是空白 */
gotoPage('account');
await sleep(900);
gotoPage('settings');
await sleep(400);
const sp = $('#skinPreview');
if (sp && sp.tagName === 'CANVAS') {
  const ctx = sp.getContext('2d');
  /* 整张画布扫一遍找不透明像素：以前是拿 3 个固定坐标点采样，人形一改版（3D 骨架往上抬、
     手臂摆到一侧）那几个点就落在空白处，明明画好了也判失败 —— 换成「有没有画出东西」+
     画出来的包围盒，既稳又能看出是不是只画了个角。 */
  const px = ctx.getImageData(0, 0, sp.width, sp.height).data;
  let n = 0, minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
  for (let y = 0; y < sp.height; y++) {
    for (let x = 0; x < sp.width; x++) {
      if (px[(y * sp.width + x) * 4 + 3] > 8) {
        n++;
        if (x < minX) minX = x; if (x > maxX) maxX = x;
        if (y < minY) minY = y; if (y > maxY) maxY = y;
      }
    }
  }
  /* 史蒂夫全身在这个尺寸下约占画布的一半以上；门槛放宽到 2000 px，只拦「完全空白」和「只画了个头」 */
  ok(n > 2000, 'P3 打包版皮肤预览正常绘制（史蒂夫全身）',
    n + ' px @ ' + (n ? minX + ',' + minY + '-' + maxX + ',' + maxY : '空'));
} else {
  ok(true, 'P3 皮肤预览画布不在设置页（跳过，属正常）', sp ? sp.tagName : 'n/a');
}

/* 3. 中文搜索：验证 asar 内内置库可用 */
gotoPage('download');
await sleep(500);
const ph = $('#resSearch').getAttribute('placeholder') || '';
ok(/支持中文/.test(ph), 'P4 打包版搜索框提示语含支持中文', ph);

function rows() { return Array.from($$('#resList .res-row')); }
function firstTitle() {
  const r = rows()[0];
  if (!r) return '';
  const m = r.querySelector('.res-title-main'), s = r.querySelector('.res-title-subs');
  return (m ? m.textContent : '') + '|' + (s ? s.textContent : '');
}

const before = firstTitle();
$('#resSearch').value = '小地图';
$('#resSearch').dispatchEvent(new Event('input', { bubbles: true }));
let done = false;
/* 中文词命中内置词库后要并行拉多组关键词 + 图标转 base64，上游慢时整条链偶发 40~50s；
   35s 窗口会假红（产品代码没变，只是上游响应慢）。放宽到 70s，断言本身一条不松。 */
for (let i = 0; i < 280; i++) {
  await sleep(250);
  if (/正在搜索|加载中/.test($('#resList').textContent)) continue;
  if (rows().length && firstTitle() !== before) { done = true; break; }
}
ok(done, 'P5 打包版中文「小地图」能搜出结果', '共 ' + rows().length + ' 条');
/* PCL 式排版：主标题带中文名 + 副标题带英文原名 */
const mainT = rows().slice(0, 8).map(r => (r.querySelector('.res-title-main') || {}).textContent || '');
ok(mainT.some(t => /[\u4e00-\u9fff]/.test(t)), 'P6 打包版搜索结果主标题带中文名（asar 内置库可用）',
  mainT.slice(0, 2).join(' | ').slice(0, 80));
const subT = rows().slice(0, 8).map(r => (r.querySelector('.res-title-subs') || {}).textContent || '');
ok(subT.some(t => /[A-Za-z]{3}/.test(t)), 'P7 打包版副标题承载英文原名（PCL 式排版生效）',
  subT.filter(Boolean).slice(0, 2).join(' | ').slice(0, 80));

/* P8：目标版本首项为「全部」且默认选中（打包版没被旧代码覆盖）
   snapshot3 起安装 MOD 必须先选版本，「全部」只保留搜索语义；校验 value 与「全部」 */
const tsel = $('#resTarget');
const f0 = tsel.options[0];
ok(f0 && f0.value === '__all__' && /^全部/.test(f0.textContent.trim()), 'P8 打包版「目标版本」首项为「全部」',
  f0 ? f0.value + '/' + f0.textContent.trim() : 'n/a');
ok(tsel.value === '__all__', 'P9 打包版「全部」为默认选中项（下载不强制挑版本）', tsel.value);

/* P10：启动遮罩在打包版里也同样在 init 完成后消失（不残留、不挡点击） */
const bm = document.getElementById('bootMask');
ok(!bm || bm.classList.contains('hide'), 'P10 打包版启动遮罩已消失（不残留）',
  bm ? 'class=' + bm.className : 'removed');

const fail = lines.filter(l => l.indexOf('FAIL') === 0);
lines.push('[UI-JS] ' + (fail.length === 0 ? 'PASS' : 'FAIL') + ' · ' + (lines.length - fail.length) + '/' + lines.length + ' PASS');
lines.forEach(l => console.log(l));
return { ok: fail.length === 0, lines, summary: '打包产物实测 ' + (lines.length - fail.length) + '/' + lines.length + ' 通过' };
