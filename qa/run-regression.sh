#!/usr/bin/env bash
# 回归测试（**按需选择，不要每次都全量**）
# 必须一个一个顺序跑：同机两个 electron 实例的 taskkill /T 会互相带走进程树
#
# 用法：
#   bash qa/run-regression.sh                 全量（**只在发版前 / 动了底层共用模块时用**）
#   bash qa/run-regression.sh quick           快速档：跳过真实下载类（fabric-snap / speed）
#   bash qa/run-regression.sh boot hero ms    只跑指定项（可省略 e2e- 前缀）
#   bash qa/run-regression.sh list            列出全部测试与分组
#
# ---- 改动 → 建议测试 对照表（挑最小的那档，不要全量）----
#   index.html / styles.css 纯样式、图标、文案         → quick（或只跑 hero update）
#   个性化（背景 / 主题色 / 背景图）                      → e2e-personal（离线；毛玻璃与透明效果已全部移除 + 背景图模式实色 + 遮罩不模糊 + 落盘）
#       ⚠️ 界面已统一为不透明实色：验证要查「计算样式里没有 backdrop-filter」，
#          而不是只看有没有 .lg 类名（只查类名是这类主题最常见的假通过）。
#   智能内存分配（模组数 / 可用内存 / 滑块上限）           → e2e-mem + e2e-update-selftest（T23 系列是纯公式用例）
#       ⚠️ 推荐值来自「实例模组数 + 此刻可用内存」四阶段发放（0~起步全给，之后 70%/40%/15%）：
#          别在渲染层自己按物理内存总量算，也别把推荐值当固定档位断言（同一台机器不同时刻会不同）。
#   renderer.js 某页面的局部逻辑                        → 该页面对应的 e2e（如下载页 → loadercompat + update）
#   配置保存 / 自动备份退出时序 / 启动提示 / 删除与同步    → audit-f-fix-smoke（纯 node，含真写临时配置目录）
#       ⚠️ 配置写入必须是「.xlc-tmp → fsync → rename」；坏配置必须改名 .bad-<时间戳> 留档，
#          不许静默返回默认值（那样下一次保存会覆盖掉用户的原始内容）。
#       ⚠️ before-quit 里等自动备份最多 3 秒：别改成无上限等待，否则备份卡住时启动器关不掉。
#       ⚠️ 写这类测试必须设 LMC_DATA_DIR 指向临时目录 —— 直接往项目根的 lmc.config.json 写会污染真实配置。
#   整合包导入（PCL 导出包 / mrpack / CF zip）        → mp-import-fix-smoke（纯 node，只连本机回环）
#       ⚠️ 下载层的三条底线别再退回去：
#          ① 分段下载每段必须有空闲超时，且「本段字节收满就 break」——等 FIN 的写法会让
#             进度条永久停在某个文件上（实测磁盘字节数已满、零增长、进程不报错）；
#          ② mirrorAltUrl / mapUrl 要覆盖 maven.fabricmc.net 与 quilt maven（境内直连 ~1KB/s）；
#          ③ 整合包文件按索引 hashes.sha1 校验，坏文件不许静默落盘。
#       ⚠️ 整合包声明的加载器版本必须一路传到 installFabricLike（层间丢参数的 bug 无声无息）；
#          上游下架时 buildSoft 才允许退回最新并提示，界面手选版本必须报错。
#       ⚠️ PCL「打包启动器」的外层 zip 里套着 .mrpack，导入链要先解一层再探测格式。
#   下载页 → 整合包 → 安装（Modrinth 包，真窗口，离线，10 项） → e2e-modpack-dl
#       ⚠️ 用户报过「下载页装完整合包，版本列表里没有、文件夹里也没有」，链子在
#          mrJson → mrDownload(.mrpack) → installModrinthIndex → 写 versions/<id>/<id>.json。
#          三条别再退回去：
#          ① 429/503 是**限流**不是普通失败：分段里遇到要整段放弃并降级单流，
#             别在 16 个分段上各重试 3 次（会把一次等待放大成几十次请求，越等越封）；
#             单流要按 Retry-After 原地退避，别立刻换源。
#          ② 临时文件一律 tmpPathFor()：目标旁残留的 .xlc-tmp 若是目录，直接
#             createWriteStream 会 EISDIR/EPERM，且 unlink 删不掉 → 下载永久失败。
#          ③ 装失败必须 pruneEmptyVersionDir()：versions/<id> 只剩空壳时 scan 归成 broken，
#             界面上等于「没装」，用户看到的就是「列表没有、文件夹也没有」。
#          QA_MODE=throttle 验①（要求 429 次数 ≥2 且最终装成功）、
#          QA_MODE=leftover 验②（目标旁预置 .xlc-tmp 目录）。
#   导入整合包时右下角浮窗的进度                       → e2e-import-pill（真窗口，离线，15 项）
#       ⚠️ 三条别再退回去：
#          ① 还原包内文件不许再 findZipEntries(buf, () => true) 一次性同步解压 ——
#             主进程被占住，install:progress 全堵在队列里，浮窗会「停在 100% 不动」；
#             要 listZipEntries + readZipEntry 逐条读、每条之间 await；
#          ② 导入 / 安装整合包的整体进度必须走 progWinPush 分段映射（读包 0~6、装游戏 6~70、
#             还原 70~99），子流程自己的 0→100 不许直接甩给界面（会 100%→个位数往回跳）；
#          ③ 浮窗收尾后不许被迟到事件复活（dlTaskShow 里 done 必须直接 return）、
#             新任务入口必须 dlTaskBegin 清标题 / 类型 —— 否则「导入」标签会漂到下一次
#             游戏下载上，停止下载显示成「已取消导入」（用户以为导入失败）。
#   更新下载中的界面重绘（切页 / 后台检测晚到）        → e2e-update-pill（真窗口 + 本地慢速包，离线，19 项）
#       ⚠️ 两条别再退回去：
#          ① #updDlBox / #updHistDl 必须是 index.html 里的固定容器，不许再塞回
#             #updResult / #updHistory 的模板字符串 —— 那两个区会整块 innerHTML 重绘，
#             进度条与「取消下载」会跟着一起消失，下载还在后台跑却没人能取消；
#          ② UPD.busy 期间不许重绘结果区 / 回退区（会把「发现新版本」改写成「已是最新」）；
#             进度状态要留在 UPD.dlUi 里，靠 updDlPaint 重画，别指望 DOM 一直在。
#   世界下载装到哪 / 世界下载进度 / 默认皮肤文案 / 更新包路径白名单
#                                                  → pre1-fix-smoke（纯 node）
#       ⚠️ 世界落点必须走 savesDirFor(instance)：隔离实例读 versions/<实例>/saves，
#          装到全局 saves 的话游戏「单人游戏」里看不到（审计 W1）。
#   下载按钮「卡在下载中…」/ 存档预览路径 / 翻译器按钮 / 许可页转义
#                                                  → audit-n-fix-smoke（纯 node）
#       ⚠️ 下载类按钮一律走 dlGuarded（内部 try/finally + 摘停止监听）：别再写回
#          「await → disarm → 恢复按钮」的直线写法，一次 reject 就会让按钮永久禁用。
#       ⚠️ saves:preview 只认「游戏目录内、父目录叫 saves」的路径（和 saves:delete 同口径），
#          预览存档前的路径校验不许省。还查了 moveInstanceData「没复制成功就不许删源」。
#   审计 1104 项（2026-11-09）L1~L4：默认皮肤文案 / 插件 CSP 越界 /
#   整合包临时文件名 / 坏皮肤每帧重试                  → audit-l-fix-smoke（纯 node）
#       ⚠️ skinImage 解码失败要留 failed 记录，别再 delete(key)：paintSkinRig 是 rAF 每帧
#          调用的，删掉缓存等于每秒重试 60 次解码（坏 PNG 会让账户页持续吃 CPU）。
#       ⚠️ 插件安装补 CSP 前必须校验 entry 仍在临时目录内；整合包临时文件名必须 path.basename。
#   插件页 / 内置插件 / 手柄控制 / 插件页面(page.html)   → e2e-plugins + e2e-gamepad + e2e-plugin-page
#   内置插件「存档备份 / 模组清单对齐」（会往宿主页面注入按钮与卡片）
#                                                  → e2e-bkalign + savebackup-unit + modalign-unit
#       ⚠️ 这两个不是「独立面板插件」，它们的按钮 / 卡片是**插进宿主页面**的：
#          · 存档详情 → 「打开目录」右边多一个「备份存档」（钩子 saveDetail）
#          · 联机页   → 多一张「模组清单对齐」卡片（钩子 mpPage）
#          钩子必须可重复执行（详情每次整块重绘）、必须按插件开关跳过（pluginOn 以 PLG.on 为准）。
#       ⚠️ 备份文件名精确到秒：同一秒连备两次会撞名覆盖 → doSaveBackup 里有「撞了往后挪一秒」的循环，
#          B7b（恢复前兜底 + 手动备份相邻）就是守这条的，别把那个循环删掉。
#       ⚠️ 游戏运行中**禁止恢复**（saves:restore 会拒绝）：边玩边覆盖存档等于毁档。
#       ⚠️ 清单哈希是「前 4MB + 文件大小」的 sha1，只用来判断「是不是同一个文件」，不是完整性校验。
#   模组翻译器（内置插件：上传 JAR → 汉化资源包）        → e2e-translator（联网；连不上翻译服务时 SKIP 产物核对）
#       + translator-unit（纯 node：占位符 / 合并 / pack_format）
#       ⚠️ 占位符保护与还原是全套里最容易翻坏的地方：%s / %1$d / {0} / §7 必须原样还回去，
#          少一个就当这条失败（不写进资源包）。改 translator-core.js 后必跑。
#       ⚠️ 模组自带的 zh_cn 优先，别把别人的汉化覆盖成机翻。
#   社区页（内嵌 BrowserView）的导航护栏 / 路径白名单       → e2e-webguard（真 BrowserView，10 项）
#       + webguard-unit（纯 node：32 项，同域 / 外链 / 内网 / 路径根 / 绕过写法）
#       ⚠️ 社区是**用户发帖的论坛**，帖子里的链接是用户可控内容 —— 护栏是唯一防线：
#          同域（xlc-community.app.workbuddy.host，且必须 https）放行、站外 http(s) 交系统浏览器、
#          file:// / 内网 / 169.254.169.254 / javascript: 一律拦下。
#       ⚠️ 判定与接线都在 src/webguard-core.js（main.js 与测试共用同一份），别在 main.js 里另写一份。
#       ⚠️ 内网判定必须认全 **127.0.0.0/8 整段** 与 **IPv4-mapped IPv6**（::ffff:127.0.0.1 /
#          ::ffff:169.254.169.254）—— Node 的 URL 会把后者规范化成 [::ffff:7f00:1] 这种十六进制形式，
#          只做字符串匹配就会漏（审计 2026-12-02 T1）。已引入 ipaddr.js，仍保留等价的手写兜底路径。
#       ⚠️ 反向验证：把 attachNavigationGuard 的 will-navigate 摘掉 → V2/V2b FAIL，
#          页面会被真导航到 http://192.168.1.1/login.htm（路由器登录页）。
#       ⚠️ file:// 由 Electron 底层先拦（will-navigate 根本不触发），所以 V1 只断言「没被加载」。
#   Fabric / Quilt 加载器自愈 + 崩溃报告诊断读取            → loader-diag-fix-smoke（纯 node，20 项）
#       ⚠️ Quilt 的 maven 坐标是 **org.quiltmc**（net/quiltmc 在 maven 上 404），
#          loaderJarFor 拼错 → 自愈下载必失败，Quilt 实例起不来；兜底扫本地也要扫 libraries/org/quiltmc/。
#       ⚠️ diagnoseGameCrash 只能读崩溃报告**开头 256KB**，别改回 readFileSync 全文读（几百 MB 会撑爆内存）。
#       ⚠️ **Fabric 的两个源不能竞速**（meta.fabricmc.net + BMCLAPI 镜像）：
#          竞速的「优先抛 404」会把「一个源 404 + 另一个源超时」说成「不支持」，
#          界面上显示「✗ 与该版本不兼容」（真实事故：查 Fabric 26.3 得 builds=0，上游明明有 255 条）。
#          现在用 fetchJsonMulti：两源并行全问取并集，有源超时就判 unknown（查得到/查不到），不许谎报不支持。
#       ⚠️ 加载器兼容性断言别绑上游发布进度：上游发了新的预览版就会把「尚未提供」那条断言打红，
#          正确写法是「有构建就说有，查不到就说超时，唯独不许静默说不支持」。
#   社区插件（拓展插件）：包校验 / 安装 / 授权闸门 / 面板窗口与桥
#                                                  → e2e-plugin-selftest（离线自测 C1~C33：含真开面板窗口验证桥与隔离，
#                                                    以及把 docs/examples/hello-xlc 真装真跑一遍，确认作者抄的模板可用）
#                                                  + e2e-plugins（界面：卡片 / 打开入口 / 停用关窗；面板写的存储数据由运行器跨进程核对）
#       ⚠️ 面板 = 主进程开的**独立窗口**里的 file:// 顶层文档（隔离靠「窗口 + 进程」本身：
#          没有 parent / opener、没有 nodeIntegration，只有 plugin-preload.js 挂出的 window.xlcPlugin）。
#          三条路都试过了，别再往回走：① 自定义协议子框架：请求回 200 但 iframe 永不 load；
#          ② 沙箱 file:// iframe：非沙箱时 file:// 文档彼此**同源**（父页能读子页 DOM，权限模型失效）；
#          ③ sandbox:true 的渲染进程在本机（软件渲染 + in-process-gpu）加载任何 URL 都 ERR_FAILED(-2)。
#          面板的 CSP 由主进程在安装时补进入口 HTML 的 <head>，所以别在面板里引 CDN 资源、也别指望 fetch 能出网。
#   账户页 / 离线皮肤 / 账户设置弹窗                          → e2e-hero（主页头像取皮肤）+ e2e-account
#       ⚠️ 账户行的按钮布局：皮肤 / 模型 / 改名统一在「设置」弹窗里（入口在「删除」左边），
#          行上只剩「设为当前 / 设置 / 删除」；改这些地方要同步 e2e-account 的 A2/A3 断言。
#       ⚠️ 在线账户（微软 / 外置登录）的皮肤与玩家名由认证服务器提供，弹窗里是**只读**分支，
#          别为了"统一"给它们加上传按钮。
#   存档管理页 / 已加载区块地图预览                          → e2e-saves-ui + saves-smoke（纯 node 冒烟）
#       ⚠️ saves:preview 打开的 .mca 句柄必须在 finally 里统一关闭（含异常路径）——
#          只在正常读完那条路径 close，畸形存档反复预览会把句柄攒到 EMFILE（审计 B2 已修，audit-b-fix-smoke 守着）。
#       ⚠️ saves:preview **不许有任何缓存**（用户明确要求：每次预览都现场检测区块文件）——
#          每次都重新 findRegionDirs()/regionFilesIn() 扫盘再开文件读；别为了省一次 readdir 加记忆化，
#          region 目录是玩家随时在写的活数据。渲染层同理：详情面板与列表缩略图都不准拿
#          saves:list 里那份 hasRegion 快照提前 return（陈旧快照会让「刚进过世界的存档」永远显示没区块）。
#          saves-smoke 的 T6 用「真写 region 文件后再预览」守住主进程这一侧，
#          e2e-saves-ui 的 S5/S6 用「手动把内存快照改成 false」守住界面这一侧。
#   存档夹具构造工具                                       → qa/lib-saves-fixture.js（两个测试共用；改它两个都要跑）
#   首页版本选择 / 自定义可点行（div + 点击）            → e2e-vsel（依赖真实实例列表，见 LMC_QA_GAME_DIR）
#   主页启动按钮（「启动游戏」↔「关闭游戏」两副面孔）      → e2e-launchbtn（离线；▶→■ 图标切换、运行中点它走关闭分支而不是再启动一次、启动准备中禁点防双开）
#       ⚠️ 运行态判定来自主进程（launch:stage），别在渲染层自己猜；关闭必须收整棵进程树，
#          且用户主动关闭不能按「异常退出」处理（否则每次关游戏都白跑一次崩溃诊断 + 弹诊断页）。
#   下载页版本列表（置顶区 / 最新正式版与预览版）        → e2e-vsel ③（置顶取清单 latest.release/snapshot，搜索时不置顶，远古版不置顶）
#   下载游戏默认开启（2.0-snapshot3：全新配置四分类可点、版本列表可见） → e2e-dl-default（离线）
#   功能下架开关（插件仍可关，只禁不删） → e2e-off（离线；夹具显式 downloadGame=false + downloadOnMigrated=true；tab 置灰 / 默认迁 MOD / 导入按钮 disabled）
#   下载可以「停止」（MOD / 整合包 / 资源包 / 光影 / 数据包）      → e2e-dlstop（本机慢速服务器；下到一半点停止 → 真的打断、不留半截文件；单流回退路径同步覆盖）
#   下载页没选版本 → 装 MOD 时「选择保存位置」                   → e2e-modsave（真实联网；A 直调落盘 / C 界面点安装走另存为分支 / B 取消不下载）
#   CurseForge 模组的「前置资源」（依赖）                        → e2e-cfdep（真实联网；Iris→Sodium、JEI→MezzConfig、前置卡钻取）
#       ⚠️ CF 的依赖就在 /mods/{id}/files 的 files[].dependencies 里（relationType 3 = 必需），
#          别再加回「CurseForge 不提供依赖信息」这种文案；项目名要 POST /v1/mods 批量换。
#   隐患：凡「显示 / 隐藏」靠 CSS 过渡的，都要留个「动画不推进也能用」的兜底
#        （.vsel-panel 曾因过渡卡住而永远打不开，见 vsel-ui.js 的注释）
#   renderer.js 通用件（弹窗/toast/切页/浮窗）           → quick
#   preload.js（IPC 白名单）                            → quick + 该功能 e2e
#   main.js 某 IPC 实现                                 → 该功能 e2e（如 modrinth 搜索 → cf-smoke + all-src-smoke）
#   加载器探测 / NeoForge 版本前缀 / 安装候选挑选         → loader-probe-unit（离线、必跑）+ e2e-loadercompat（联网）
#   加载器「选择版本」下拉（Fabric / Forge / NeoForge / Quilt 能装哪些版本）→ e2e-loader-builds（联网）
#       ⚠️ 1.5-snapshot2 起「安装」是整页（#ipPage / #ipList .ip-row），不再是 #modalBox 弹窗；
#          点行 = 选中并在下面展开 .ip-pick .lver-sel，再点同一行 = 取消回原版，底部 #ipGo 是「开始下载」。
#       ⚠️ Quilt 的 meta 接口返回顺序**不是**「新 → 旧」（实测 1.21.4：0.24.0 排在第 6 位，
#          0.20.0-beta.9 反而第一）→ 必须自己按 semver 降序排（main.js cmpVerDesc），
#          否则下拉第一项会显示成 beta 版、还挂个「最新」角标。
#       ⚠️ Fabric 相反：上游顺序可靠（0.19.5 → 0.19.4 → …）且带 loader.stable 标记，别去"帮忙"重排。
#       ⚠️ Quilt 官方源国内常 25s+ 超时 → 该测试把超时记 SKIP 而不是 FAIL（与「超时 ≠ 不兼容」同一口径）。
#       ⚠️ 界面「加载器版本」下拉的取值函数是渲染层顶层函数 fetchLoaderBuilds（可打桩）；
#          别改成直接调 window.lmc.loaderBuilds（frozen，测试桩打不进去）。
#   「更改加载器」弹窗 / 加载器结论展示                    → e2e-loaderchange（走桩，不联网、不依赖真实实例）
#       ⚠️ 打桩不能改 window.lmc.* —— contextBridge 暴露的对象是 frozen 的（属性 writable=false），
#          赋值会静默失败、用例退化成"真联网查"而随机红（曾把 loaderchange-ui 的桩打空）。
#          要打桩就替换渲染层内部的顶层函数（如 probeOneLoader），或用既有覆盖表/在途表清缓存。
#   游戏设置「修改」页（PCL 式组件行：换版本 / 卸载 / 开始修改）→ e2e-modify（走桩；Fabric API 删除走真实 IPC）
#   游戏设置「资源包 / 光影包」页（PCL CE 式：扫描/包信息/筛选/排序/安装/删除）→ e2e-res（读真实 zip；删除与安装走真实 IPC）
#       ⚠️ 渲染函数叫 gsModRender —— `renderModRows` 已被 MOD 管理页占用（带 instance 参数），
#          同名后声明会把「修改」页的覆盖掉，页面一片空白（曾卡在这里排查很久）。
#       ⚠️ 每次重绘整块 innerHTML 后，旧的行元素已脱离文档 —— 测试里必须重新 query，别缓存引用。
#   main.js 版本号比较 / 更新检测（verParts/compareVer）  → e2e-update-selftest（离线；含 1.1-snapshot1 > 1.0 回归用例）
#       ⚠️ 快照/预发布版本号必须按「目标版本 + 阶段」两段比：1.1-snapshot1 比 1.0 新。
#          曾因把预发布一律塞进「0 系列」，导致装了 1.1 的用户被判「已是最新（线上 1.0）」。
#   下载页部署后「老客户端收不收得到更新」                → node qa/probe-update-legacy.js [index5.html] [--ver 1.1]
#   更新包下载 / 一键替换（update:download / self-replace）→ audit-b-fix-smoke + e2e-update
#       ⚠️ 替换用的 bat 内容固定，路径只经环境变量（%XLC_UPD_SRC% / %XLC_UPD_DST%）传，
#          别改回把路径字符串拼进脚本（文件名带 % 会被 cmd 二次展开 → 复制目标错乱）。
#          路径含 % " 控制字符直接拒绝；有 sha256 必须匹配，清单没带哈希时至少校 PE 头 + 体积。
#   网络测速（net:ping）                                  → audit-b-fix-smoke
#       ⚠️ 只放行官方清单主机 + 自定义下载源主机，别改回「任意 URL」：渲染层被 XSS 时
#          这个通道会变成内网端口探测器（127.0.0.1 / 192.168.x / 169.254.169.254 一律拒）。
#   好友在线状态（MQTT 心跳）                             → friends-smoke + audit-b-fix-smoke
#       ⚠️ 心跳/重连定时器要成对清理：presenceStop() 在 will-quit 调用，别再只起不停。
#       ⚠️ 1.0 的 verParts 把带 snapshot/beta/rc/pre 的号一律当「0 系列」，而它已装在用户手里改不了 ——
#          所以 1.0 用户**永远收不到快照版更新**（界面显示「已是最新版本 · 1.0 / 比更新源上的还新」）。
#          唯一杠杆是下载页里的版本串：要覆盖 1.0，更新源上必须是正式版形态（1.1），且排在页面第一处。
#   ⚠️ 「超时 / 网络失败」必须与「确实没有构建」区分：前者标 unknown（界面显示「⚠ 未能确认 + 重新检测」），
#      只有后者才是不兼容。NeoForge 官方源在国内常被重置、镜像 BMCLAPI 延迟 1~15s 乱跳，
#      这是「谎报不兼容」最常见的来源（见 main.js probeLoaderBuilds 各分支的注释）。
#   main.js 底层下载 / 安装链路                          → 全量（fabric-snap 真装 + e2e-speed）
#   发版打包前                                          → 全量 + qa/e2e-packaged.js
#   便携版「点开就在 exe 旁边建文件」（数据目录回归）      → node qa/check-portable-dirs.js（要 dist 里的 portable 产物）
#       ⚠️ 它真跑一次 dist 的 portable exe：portable 外壳会把程序解压到 %TEMP%，
#          数据目录必须认 PORTABLE_EXECUTABLE_DIR，否则 XLC数据 / .minecraft 建在临时目录、关掉即删。
#
# ⚠️ 绝对不要在脚本执行期间覆盖本文件：bash 按字节偏移读文件，会读到新内容的中间、
#    导致脚本从头重跑（曾把跑了一半的回归日志清空重来）。改 runner 一律先停任务。
set -u
# 优先用 PATH 里的 node（克隆仓库后 npm run 自带环境）；找不到才回退本机被管理的版本目录。
NODE="$(command -v node 2>/dev/null || true)"
if [ -n "$NODE" ] && command -v cygpath >/dev/null 2>&1; then NODE="$(cygpath -m "$NODE" 2>/dev/null || echo "$NODE")"; fi
if [ -z "$NODE" ]; then
  NODE_DIR="$(ls -d /c/Users/Administrator/.workbuddy/binaries/node/versions/*/ 2>/dev/null | grep -v '/current/' | sort -V | tail -1)"
  NODE_DIR="${NODE_DIR%/}"
  [ -n "$NODE_DIR" ] || NODE_DIR="/c/Users/Administrator/.workbuddy/binaries/node/versions/current"
  NODE="$(cygpath -m "$NODE_DIR" 2>/dev/null || echo "$NODE_DIR")/node.exe"
fi
cd "$(dirname "$0")/.." || exit 1
OUT=/tmp/xlc-regression.log

# 快档：纯窗口/逻辑测试，不含真实大文件下载（1~2 分钟级）
FAST="e2e-off e2e-dl-default e2e-boot e2e-seed-session e2e-hero e2e-account e2e-saves-ui e2e-mappreview e2e-skinlib e2e-plugins e2e-plugin-selftest e2e-plugin-page e2e-plugin-rescue e2e-gamepad e2e-vsel e2e-personal e2e-mem e2e-gs-preset e2e-launchbtn e2e-loaderchange e2e-modify e2e-res e2e-dlstop e2e-dlretry e2e-fabriccp e2e-repair e2e-modpack e2e-modpack-dl e2e-import-pill e2e-update-pill e2e-modsave e2e-cfdep e2e-update e2e-update-selftest e2e-loadercompat e2e-loader-builds e2e-optifine-mod e2e-ms e2e-diag e2e-translator e2e-mvver e2e-community e2e-community-webview e2e-community-real e2e-cssvar e2e-worlds e2e-webguard e2e-random e2e-lab-plugins"
# 慢档：真实下载安装（分钟级，依赖网络，偶发抖动会假红）
SLOW="e2e-fabric-snap e2e-speed e2e-skinstation e2e-world3d"
# 纯 node 冒烟（不启 electron，无实例冲突）
SMOKES="modver-unit community-unit world-unit cf-smoke all-src-smoke java-auto-smoke loader-probe-unit bug50-smoke cancel-smoke audit-b-fix-smoke audit-f-fix-smoke audit-n-fix-smoke audit-l-fix-smoke pre1-fix-smoke mp-import-fix-smoke skin-blockhelm-smoke launch-hide-smoke saves-smoke translator-unit modupd-unit md-core-unit search-zh-unit search-dedupe-unit savebackup-unit modalign-unit webguard-unit loader-diag-fix-smoke seedbook-unit session-unit natives-unit update-bat-unit css-var-contract-smoke security-unit"

mode="${1:-}"
SET=""
SMOKE_SET=""
case "$mode" in
  list)
    echo "快档:   $FAST"
    echo "慢档:   $SLOW"
    echo "冒烟:   $SMOKES"
    echo "全量 = 快档 + 慢档 + 冒烟"
    exit 0
    ;;
  quick)  SET="$FAST";   SMOKE_SET="$SMOKES" ;;
  "")     SET="$FAST $SLOW"; SMOKE_SET="$SMOKES" ;;
  *)      # 指定项：逐个匹配，允许省略 e2e- 前缀；冒烟项走各自的分支
          for want in "$@"; do
            hit=""
            for t in $FAST $SLOW $SMOKES; do
              if [ "$t" = "$want" ] || [ "$t" = "e2e-$want" ]; then hit="$t"; fi
            done
            if [ -z "$hit" ]; then
              echo "!! 未知测试：$want（用 list 看可选列表）"
              continue
            fi
            case " $SMOKES " in
              *" $hit "*) SMOKE_SET="$SMOKE_SET $hit" ;;
              *)          SET="$SET $hit" ;;
            esac
          done
          ;;
esac

: > "$OUT"
echo "==== 本次运行：$SET${SMOKE_SET:+ +$SMOKE_SET} ====" | tee -a "$OUT"

for t in $SET; do
  if [ ! -f "qa/$t.js" ]; then
    echo "==== SKIP $t（文件不存在） ====" | tee -a "$OUT"
    continue
  fi
  echo "==== RUN $t ====" | tee -a "$OUT"
  # 跑之前确认没有别的 electron 实例（有就等它退干净）
  for i in 1 2 3 4 5 6; do
    n=$(tasklist 2>/dev/null | grep -ci electron)
    [ "$n" = "0" ] && break
    sleep 5
  done
  env -u NODE_OPTIONS LMC_SMOKE_TIMEOUT=${LMC_SMOKE_TIMEOUT:-900} "$NODE" "qa/$t.js" >> "$OUT" 2>&1
  echo "---- $t exit=$? ----" | tee -a "$OUT"
  sleep 3   # 收掉可能的残留
done

for t in $SMOKE_SET; do
  if [ ! -f "qa/$t.js" ]; then
    echo "==== SKIP $t（文件不存在） ====" | tee -a "$OUT"
    continue
  fi
  echo "==== RUN $t ====" | tee -a "$OUT"
  env -u NODE_OPTIONS "$NODE" "qa/$t.js" >> "$OUT" 2>&1
  echo "---- $t exit=$? ----" | tee -a "$OUT"
done

echo "==== 全部结束 ====" | tee -a "$OUT"
grep -E "^  (PASS|FAIL) |\[UI-JS\]|\[UPDATE-TEST\]|\[MS-TEST\]|==== 结果|---- .* exit=" "$OUT" | tail -200
