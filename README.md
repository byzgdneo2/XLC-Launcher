<p align="center">
  <img src="docs/assets/icon.png" width="128" alt="XLC Launcher">
</p>

<p align="center">
  <h1>XLC Launcher</h1>
</p>

<p align="center">
  <b>Windows 上的 Minecraft Java 版启动器</b><br>
  单文件便携运行 · 开箱即用 · 配置与数据都留在自己电脑上
</p>

<p align="center">
  <a href="https://github.com/byzgdneo2/XLC-Launcher/stargazers">
    <img src="https://img.shields.io/github/stars/byzgdneo2/XLC-Launcher?style=flat-square&label=Stars" alt="Stars">
  </a>
  <a href="https://github.com/byzgdneo2/XLC-Launcher/network/members">
    <img src="https://img.shields.io/github/forks/byzgdneo2/XLC-Launcher?style=flat-square&label=Forks" alt="Forks">
  </a>
  <a href="https://github.com/byzgdneo2/XLC-Launcher/issues">
    <img src="https://img.shields.io/github/issues/byzgdneo2/XLC-Launcher?style=flat-square&label=issues" alt="issues">
  </a>
  <a href="LICENSE">
    <img src="https://img.shields.io/github/license/byzgdneo2/XLC-Launcher?style=flat-square&label=License" alt="MIT License">
  </a>
  <a href="https://byzgdneo2.github.io/XLC-Launcher/">
    <img src="https://img.shields.io/badge/%E5%AE%98%E7%BD%91-2f6feb?style=flat-square" alt="官网">
  </a>
  <a href="https://github.com/byzgdneo2/XLC-Launcher/releases/latest">
    <img src="https://img.shields.io/badge/%E4%B8%8B%E8%BD%BD-latest--green?style=flat-square" alt="下载">
  </a>
</p>

<p align="center">
  <a href="https://byzgdneo2.github.io/XLC-Launcher/">官方网站</a> ·
  <a href="https://github.com/byzgdneo2/XLC-Launcher/releases/latest">下载最新版</a> ·
  <a href="https://github.com/byzgdneo2/XLC-Launcher/issues">反馈问题</a>
</p>

## 简介

这是一个运行在 Windows 上的 **Minecraft Java 版启动器**，单文件便携运行，双击即用。
它把「装游戏本体、装模组、装整合包、配 Java、管存档、管账户」这些事都收在一个窗口里，
不用再折腾手动下文件、丢进文件夹、命令行参数。

## 它有什么用？

MC 玩家装游戏时最头疼的就是版本、模组、整合包这一堆东西互相打架：模组要对应某个游戏版本，
整合包要自带加载器，Fabric 和 Forge 的加载器还不能混着放，出错了还常常看不懂报错。

XLC 想做的就是把这些「该选哪个版本」的问题替用户先解决掉：

- 游戏本体的安装、版本切换、实例管理，一页搞定
- 模组、整合包、资源包、光影包、数据包：装之前先选版本，不替你猜
- 下载中的模组包随时能停，不留半截文件
- 存档、账户、Java、内存这些日常配置，都在一个窗口里
- 中文界面，境内网络有镜像加速

## 功能一览

- **实例管理**：多实例共存、版本隔离、实例独立设置（内存 / Java / 启动参数等）
- **模组加载器**：Forge / NeoForge / Fabric / Quilt / OptiFine 一键安装与版本切换，镜像加速，境内网络友好
- **MOD 管理**：扫描与分类、错误 / 重复检测、一键检查更新（Modrinth / CurseForge）；安装前先选模组版本（按 Fabric / Forge / NeoForge / Quilt 分类），没选目标版本时弹系统「选择保存位置」，不替你猜实例
- **先选版本再安装**：MOD / 整合包 / 资源包 / 光影包 / 数据包点「安装」都先进独立的版本选择页 —— 项目卡 + 按游戏版本筛的标签条 + 按 MC 版本折叠的文件列表，点哪个版本装哪个（不再是「总是最新」）
- **下载可停止**：MOD / 整合包 / 资源包 / 光影包 / 数据包下载途中点一下就能断，不留半截临时文件
- **资源包 / 光影包**：自动扫描、更新检测、从文件安装、信息导出
- **世界下载**：从 CurseForge 搜现成世界存档，一键解压进 `saves`（同名自动加序号，不覆盖已有存档）
- **存档保护**：内置「存档备份」插件 —— 手动备份、启动前 / 退出后自动备份（只备变过的）、按存档保留 N 份、一键恢复（恢复前自动兜底一份）
- **联机对表**：内置「模组清单对齐」插件 —— 只交换文件名、体积与前 4MB 哈希，差异分「对方有我缺 / 我有对方缺 / 版本不同」三组，不上传模组内容
- **账户**：离线登录、微软登录、第三方外置登录（Yggdrasil）
- **智能内存分配**：按模组数量与可用内存自动计算推荐值
- **内置插件**：插件面板（独立窗口）、模组翻译器（自动生成汉化资源包）、手柄控制
- **联机 / 开服**：一键联机与本地服务端管理
- **反馈**：侧边栏「反馈」页直接看 Issue 的分档进度，不用先跳到浏览器
- **新功能投票**：侧边栏「新功能投票」页直接列出 GitHub 讨论区的功能投票，投票中的排在最前
- **启动器更新**：检测新版本（GitHub 优先、官网兜底）、支持版本回退

> 整合包在线安装自 1.4-snapshot2 起默认开放；「下载页」（游戏本体）默认收起，装上 `XLC-Plugin-download-rescue-2.0.1.zip`（发行版附件）点一下即可放回，不用重启。

## 下载

前往 [**Releases**](https://github.com/byzgdneo2/XLC-Launcher/releases) 下载：

| 版本 | 文件 | 说明 |
| --- | --- | --- |
| 2.0.2 | `XLC-Launcher-2.0.2-Setup.exe` / `XLC-Launcher-2.0.2-portable.exe` | 正式版（最新）：工程化维护版 —— `package.json` 补齐 `npm test` / `npm run smoke` / `test:list` / `test:all` / `test:packaged` / `build:release` 一键命令，直接复用现有 252 个 QA 脚本；移除 `index.html` 静态兜底里过时的「1.0」字样，窗口标题与侧栏提示继续从主进程 APP_VERSION 动态读取；2.0.1 的 BlueMap 致谢与全部功能保持不变 |
| 2.0.1 | `XLC-Launcher-2.0.1-Setup.exe` / `XLC-Launcher-2.0.1-portable.exe` | 正式版：第三方许可与致谢补充版 ——「设置 → 开源许可与致谢」及 THIRD-PARTY.md 补齐世界 3D 预览所用 BlueMap（MIT，按需下载的 5.29 CLI，不随安装包分发）的独立致谢条目，README 许可一节同步列名；2.0 正式版全部功能、后台安全自愈与界面保持不变 |
| 2.0 | `XLC-Launcher-2.0-Setup.exe` / `XLC-Launcher-2.0-portable.exe` | 正式版：2.0 全系列更新日志汇总（snapshot1 → 正式版）—— 后台自动修复 Minecraft2Shell（静默刷新 Mojang 版本清单并预下载内置 FreeType 2.15.0 修复库，双源兜底、不弹窗不加卡片）、Java4Shell 风险日志提示；一键性能预设四卡（低配续航 / 均衡推荐 / 高帧畅玩 / 大型整合包，自定义永远优先）；种子手册与多实例并行；全站十三页 + 六插件面板深空控制台合龙与 CSS 变量契约守卫；附更新覆盖、26.3 natives、物理机 GPU、资源列表行高等全系列修复 |
| 2.0-RC1 | `XLC-Launcher-2.0-RC1-Setup.exe` / `XLC-Launcher-2.0-RC1-portable.exe` | 候选发布：游戏设置页新增「一键性能预设」—— 低配续航 / 均衡推荐 / 高帧畅玩 / 大型整合包四张卡片，按本机物理内存显示「xxGB 内存电脑建议 a–bGB」，点一下填入推荐内存与 G1GC 系列 JVM 参数；保留「自定义」，手填内容永不被自动覆盖。前几版的种子手册、多实例并行、全站深空合龙与 CSS 变量守卫全部保留 |
| 2.0-pre1 | `XLC-Launcher-2.0-pre1-Setup.exe` / `XLC-Launcher-2.0-pre1-portable.exe` | 预发布：2.0 深空换肤全线合龙后的第一个预发布版 —— 种子手册（1.21.9+ 新格式种子全量收录、可搜索筛选）与多实例会话并行正式进入 2.0，十三个页面统一「深空控制台」科技风；补齐从未定义过的文字层次色变量（皮肤来源按钮标题、皮肤卡名字两处悄然退化）并加常驻守卫。功能状态色与功能逻辑一字未动，前几版的换肤、GPU 修复、下载恢复与更新覆盖修复全部保留 |
| 2.0-snapshot8 | `XLC-Launcher-2.0-snapshot8-Setup.exe` / `XLC-Launcher-2.0-snapshot8-portable.exe` | 快照版：存档管理 / 种子手册 / 多实例会话三页也换上「深空控制台」科技风（存档卡与地图预览窗、种子搜索与详情、会话卡与日志窗全部青色霓虹化，运行中绿点 / 准备中黄标 / 硬核红等功能状态色保留）—— 至此启动器全站视觉统一合龙。前几版的全页深空换肤、六插件面板换肤、资源列表行高修复、物理机 GPU 修复、下载恢复与种子手册 / 多实例并行全部保留 |
| 2.0-snapshot7 | `XLC-Launcher-2.0-snapshot7-Setup.exe` / `XLC-Launcher-2.0-snapshot7-portable.exe` | 快照版：六个内置插件的面板内部也换上「深空控制台」科技风（种子地图 / 一键开服 / 手柄控制 / 模组翻译器 / 存档备份 / 模组清单对齐，运行中绿点、成功绿勾等状态色保留）；同时修好下载页资源列表每行被压成窄条、图标与模组名显示不全的问题（行高冻结 + 布局守卫）。前几版的全页深空换肤、物理机 GPU 修复、下载恢复与种子手册 / 多实例并行全部保留 |
| 2.0-snapshot6 | `XLC-Launcher-2.0-snapshot6-Setup.exe` / `XLC-Launcher-2.0-snapshot6-portable.exe` | 快照版：诊断页、导入页与设置页也换上「深空控制台」科技风，至此全页视觉统一；诊断规则卡 / 游戏日志 / AI 结论、三张导入卡与游戏目录条、设置页下载源与线程配置全部青色霓虹化，功能状态色（更新绿点、测速快慢、在线状态）原样保留，功能逻辑一字未动 |
| 2.0-snapshot5 | `XLC-Launcher-2.0-snapshot5-Setup.exe` / `XLC-Launcher-2.0-snapshot5-portable.exe` | 快照版：账户页、好友页、联机页与顶部栏也换上「深空控制台」科技风，九处视觉全面统一；侧边栏精简两颗图标；修复物理机被误当虚拟机、强制关掉 GPU 导致首页卡顿的问题 —— 物理机默认硬件加速，虚拟机 / 远程桌面才退回软件渲染。前几版的下载恢复、更新覆盖修复与种子手册/多实例并行全部保留 |
| 2.0-snapshot4 | `XLC-Launcher-2.0-snapshot4-Setup.exe` / `XLC-Launcher-2.0-snapshot4-portable.exe` | 快照版：工具箱页与插件页也换上「深空控制台」科技风（网格背景 + 青色霓虹玻璃卡片、开关/按钮霓虹化、浅色主题适配），主页/下载页/工具箱/插件四页视觉统一，只换皮肤不动功能；快照3 的「下载游戏默认开启」与更新覆盖修复全部保留 |
| 2.0-snapshot3 | `XLC-Launcher-2.0-snapshot3-Setup.exe` / `XLC-Launcher-2.0-snapshot3-portable.exe` | 快照版：主页与下载页换成「深空控制台」科技风（深蓝黑网格 + 青色霓虹玻璃卡片，浅色主题同步适配），只换皮肤不动功能；**恢复「下载游戏」** —— 正式版 / 快照版 / 远古版本 / 全部四个分类默认开启，开箱即可下载，不再必须装「下载恢复器」插件，开关能力保留。快照2 的更新覆盖修复全部保留 |
| 2.0-snapshot2 | `XLC-Launcher-2.0-snapshot2-Setup.exe` / `XLC-Launcher-2.0-snapshot2-portable.exe` | 快照版：专修「更新时覆盖失败」—— 安装版下载便携版点「替换并重启」时，旧脚本只等主进程就覆盖，杀软/索引器残留句柄占着 exe 会报「文件被映射、无法覆盖」；现在等主进程与目标 exe 都退出、失败重试 8 次，脚本全 ASCII 不再冒乱码命令。2.0 快照1 的种子手册、多实例并行与 26.3 natives 启动修复全部保留 |
| 2.0-snapshot1 | `XLC-Launcher-2.0-snapshot1-Setup.exe` / `XLC-Launcher-2.0-snapshot1-portable.exe` | 快照版：新增**种子手册**独立页（全存档种子速查、前端搜索筛选不打 IPC、按「实例 | 存档目录名」隔离的备注、一键开种子地图）与**多实例并行**（准备串行 / 运行并行、各会话日志与 PID 隔离、主页大按钮语义不变）；联机与多实例会话的图标拆开；另修复 26.3 等新版本实例因 natives 子目录缺失、找不到 `lwjgl.dll` 而无法启动的问题（同一个实例 PCL 能启动、XLC 不能）。其余行为与 1.5.1 一致 |
| 1.5.1 | `XLC-Launcher-1.5.1-Setup.exe` / `XLC-Launcher-1.5.1-portable.exe` | 正式版：紧急修复「更新」流程 —— 安装版用户在更新页下到便携版后点「运行安装包」，以前只会另起一个空白启动器（数据目录在下载目录里、账户全空、当前程序一个字节没变）；现在下载完成区按实际下到的是哪种包给按钮：便携版只给「替换并重启」（覆盖当前程序文件再自动打开），安装版才给「运行安装包」；下载列表按当前是安装版还是便携版排序并标「推荐」；删掉用安装包覆盖便携版的「一键更新并重启」错路；主进程兜底拒绝把便携版当安装包运行。其余功能与 1.5 正式版完全一致 |
| 1.5 | `XLC-Launcher-1.5-Setup.exe` / `XLC-Launcher-1.5-portable.exe` | 正式版：下载页三个「整页」定稿 —— 装 MOD、装游戏、装整合包 / 资源包 / 光影 / 数据包全是整页挑选，必需前置能看见也能钻进去；社区搬到线上正式站点（主窗口内嵌、帖子列表完整显示），问题反馈一键开 GitHub 议题；游戏设置新增「世界」页签（BlueMap 渲染 3D 地图）；诊断页可一键导出崩溃日志 zip；新增向导式安装版 Setup，装机不用手动拷文件。修下载链的限流退避 / 临时文件自愈 / 代理不再永久拉黑，修 Quilt 加载器自愈 404、Fabric 同名库重复导致起不来，堵上社区内网绕过（127 段与 IPv4-mapped IPv6），诊断卡不再整份读超大崩溃报告 |
| 1.5-rc1 | `XLC-Launcher-1.5-rc1-Setup.exe` / `XLC-Launcher-1.5-rc1-portable.exe` | 候选版：首次提供**向导式安装版 Setup** —— 一路下一步、可自选安装目录、快捷方式可选、卸载走「应用和功能」；便携版照旧单文件免安装，两者数据互通、存档设置可直接继承。检查更新与更新下载统一改走官网（官网不可用时才回退 GitHub），候选版不再只走 GitHub；源码里不再留任何密钥（反馈用令牌改运行时读取） |
| 1.5-pre1 | `XLC-Launcher-1.5-pre1-portable.exe` | 上一预发布：社区内嵌网页的导航判定与路径白名单统一到 webguard-core（站内只放行 https，站外交系统浏览器，file:// / 内网 / 云元数据地址一律拦下）；修 26.1-Fabric 起不来 —— 同一 maven artifact 只留一个版本避免 duplicate classes，实例漏写加载器本体时启动自动补下；崩溃诊断只读报告开头 256KB |
| 1.5-snapshot2 | `XLC-Launcher-1.5-snapshot2-portable.exe` | 快照版：下载游戏的「安装」也改成一整页，布局照 PCL —— 顶上版本名一栏（改名就是装成自定义实例），下面一叠加载器卡片（Forge / NeoForge / Fabric / Quilt / OptiFine）各自写着「获取中… / 可以添加 / 不兼容的原因」，点开哪张卡片就在卡片里直接铺出全部版本（最新版单独一块 + 每个版本带「发布于 …」或稳定版标记，一次只展开一张），底部「开始下载」固定在窗口下沿，一张都不展开就是原版；下载中按钮变「停止安装 / 转入后台」，进度与速度留在页面里。同线的 1.5-snapshot1 已带：模组版本页整页化 + 前置 MOD 钻取、CurseForge 依赖、下载页版本行「详情」直通中文 Minecraft Wiki |
| 1.4 | `XLC-Launcher-1.4-portable.exe` | 正式版：账户页皮肤预览的 Q 弹与转圈彩蛋转正；正式版更新改为官网优先下载、GitHub 兜底，两条都不通会直接提示下载失败 |
| 1.4-rc1 | `XLC-Launcher-1.4-rc1-portable.exe` | 候选版：账户页皮肤预览活了 —— 坐下点一下画面小人会 Q 弹（压扁再弹回来）、连点 4 次触发彩蛋：转圈 + 放 BGM + 跟着鼓点每拍弹一下；弹跳从「每拍瞬间置形」改成连续曲线，不再一顿一顿；侧身满压扁顶出画布加了越界平移兜底 |
| 1.4-pre1 | `XLC-Launcher-1.4-pre1-portable.exe` | 预发布：1.4 进入预发布阶段，这一版没有新功能，全在收口 —— 账户页「默认皮肤」两处说法统一（以前一边写史蒂夫、一边写按 UUID 分配）；插件安装补 CSP 前校验入口仍在解包目录内、整合包下载临时文件名只取 basename；账户页皮肤预览遇到坏图不再每帧重试解码，图片缓存加 32 条上限 |
| 1.4-snapshot6 | `XLC-Launcher-1.4-snapshot6-portable.exe` | 上一快照：账户页的皮肤预览换成 3D —— 皮肤贴到带厚度的立方体上（头 / 身 / 双臂 / 双腿），侧面背面都能看、明暗跟着角度走；鼠标在启动器窗口里移动时头会跟着转（左右 ±46°、上下 ±26°、移出窗口回正）；预览从「账户设置」弹窗搬到账户页右侧，点账户列表任意一行就换人，动作定成 5 个（走路 / 跑步 / 游泳 / 坐下 / 默认） |
| 1.4-snapshot5 | `XLC-Launcher-1.4-snapshot5-portable.exe` | 上一快照：整合包导入实测修复 —— 分段下载不再永久卡死（本段收满即走 + 25 秒空闲超时）、Fabric / Quilt 加载器 jar 走 BMCLAPI 镜像、整合包声明的加载器版本不再被忽略、PCL「打包启动器」包装包可识别、CF 整合包 overrides 落实例目录、整合包文件按 sha1 校验、中文包名显示原名 |
| 1.4-snapshot4 | `XLC-Launcher-1.4-snapshot4-portable.exe` | 上一快照：下载页皮肤改成三种来源（皮肤站 / 正版档案 / 本地文件，离线账户也能换皮肤）；皮肤库安全收口 —— 按 URL 导入拦内网/回环地址、改名补路径校验 |
| 1.4-snapshot3 | `XLC-Launcher-1.4-snapshot3-portable.exe` | 上一快照：下载页新增「皮肤」分类（按正版玩家名抓 Mojang 官方皮肤）、账户设置新增皮肤库与六种动作预览；修复存档区块预览只能画成正方形；更新公告只留当前版本 |
| 1.4-snapshot2 | `XLC-Launcher-1.4-snapshot2-portable.exe` | 上一快照：修中文名导致账户列表清空、下载卡 94%、整合包装不进实例、Fabric 实例缺加载器启动报 KnotClient；新增「补全文件」；接管系统代理 |
| 1.4-snapshot1 | `XLC-Launcher-1.4-snapshot1-portable.exe` | 上一快照：功能开关搬进设置项，装上「下载恢复器」插件（`XLC-Plugin-download-rescue-2.0.0.zip`）就能把下架的下载页放回来 |
| 1.3.1 | `XLC-Launcher-1.3.1-portable.exe` | 正式版，建议日常使用：默认皮肤换成游戏里真正的史蒂夫贴图 |
| 1.3 | `XLC-Launcher-1.3-portable.exe` | 上一版正式版，需要回退时使用 |
| 1.2 | `XLC-Launcher-1.2-portable.exe` | 更早的正式版 |

都是免安装便携版，双击即用；配置与游戏数据存在 exe 旁边的 `XLC数据`，不写注册表、不装系统服务。

每个发行版都附了 MD5 校验值（正式版另附 SHA256），历史版本在 [Releases](https://github.com/byzgdneo2/XLC-Launcher/releases) 里都能找到。

## 反馈

遇到问题或想提建议，请到 [Issues](https://github.com/byzgdneo2/XLC-Launcher/issues) 提交。
如果问题涉及安装失败或启动报错，把启动器「设置 → 诊断」页导出的日志一起附上，定位会快很多。

## 免责声明

- 本项目与 Mojang / Microsoft 无关；*Minecraft* 是 Mojang AB 的商标，请支持正版。
- 部分在线资源依赖 BMCLAPI 等公共镜像服务，感谢维护者的付出。

## 许可

本项目基于 [MIT License](LICENSE) 开源；第三方组件（含 Terracotta、authlib-injector、
BlueMap 等）的许可，以及界面与交互设计的参考来源（含 PCL、星落 LaunCher 等），
见 [THIRD-PARTY.md](THIRD-PARTY.md)。

设计参考仅限功能形态层面的借鉴，XLC 的相关代码均为独立实现，未复制上述项目的源代码或美术
资源，也与这些项目没有隶属、赞助或背书关系。
