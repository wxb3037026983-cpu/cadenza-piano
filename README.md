# Cadenza · 离线三角钢琴

Cadenza 是一台可以离线演奏的 88 键三角钢琴，支持电脑键盘、鼠标和触屏，提供实录钢琴采样、三维琴体与跟随演奏的双手五线谱。

| 选择版本 | 适合的使用方式 |
| --- | --- |
| **[Windows x64 · v1.6.0-preview.2](https://github.com/Haeney/cadenza-piano/releases/tag/v1.6.0-preview.2)** | [下载便携包](https://github.com/Haeney/cadenza-piano/releases/download/v1.6.0-preview.2/Cadenza-v1.6.0-preview.2-Windows-x64.zip)，完整解压后运行 Cadenza.exe。含 400 项在线曲目及乐章、整部连播和本机自动识谱 |
| [Windows x64 · 上一版 v1.5.0-preview.1](https://github.com/Haeney/cadenza-piano/releases/tag/v1.5.0-preview.1) | 支持 PDF、五线谱图片、MusicXML、MXL 和 MIDI 文件导入与自动演奏 |
| [浏览器单文件版 · v1.1.0](https://github.com/Haeney/cadenza-piano/releases/tag/v1.1.0) | 直接打开 HTML 弹奏和播放内置曲目，不含 Windows 版的自动识谱组件 |

> [!WARNING]
> **自动识谱是预览功能，识别精度有限。** PDF 和图片可能出现漏音、漏小节、节奏、速度、力度或反复错误，即使可以起播也请先试听。优先使用同版 MusicXML 或 MIDI。详见 [Windows 版说明与实测范围](windows/README.md)。

### 从《月光奏鸣曲》开始

1. 在 Windows 版按 **Ctrl + K** 打开“在线曲库”，输入“月光奏鸣曲”、Moonlight 或 Op. 27 No. 2。也可以直接打开“精选”浏览 50 项作品与乐章。
2. 想单听一个乐章，点“下载并演奏”。想从第一乐章听到终曲，点 **“下载并连播 · 3 乐章”**。已经保存的乐章自动跳过下载，播放条支持切换乐章、暂停、调速与跟谱。
3. 下次在“已下载”或“我的乐谱”中离线重播。收藏、搜索和个人乐谱留在本机。Windows 版还支持另存 MIDI。

![Windows 在线曲库与贝多芬月光奏鸣曲](windows/catalog/library.png)

曲库共 **400 项**，每个乐章单独计数。支持 39 部作品整部连播，含贝多芬全部 32 首钢琴奏鸣曲的 102 个乐章。另有肖邦《幻想即兴曲》、李斯特《爱之梦》第三首、德彪西《月光》和《野蜂飞舞》钢琴改编等。从曲库搜索“土耳其进行曲”等内置示范曲可直接演奏，内置入口不增加在线曲目数。

279 项按需从 Mutopia 下载。其余 121 项由项目曲库提供，Windows 便携包附带校验副本，连接失败时可以使用。在线曲库使用数字谱，省去图像识谱步骤。速度、反复和装饰音按所选文件播放，双手参考谱可能简化复调。详见 [曲库来源](windows/catalog/SOURCES.md)、[验证方法](windows/catalog/README.md) 和 [Windows 使用及构建说明](windows/README.md)。

## 浏览器单文件版 v1.1

**打开一个 HTML，就在浏览器里弹奏一台 88 键三角钢琴。** 无需安装、无需联网：音色、3D 琴体、示范曲、五线谱与排版组件全部打包在单个文件中。

![Cadenza 离线三角钢琴：3D 琴体、88 键键盘和调音面板](docs/screenshots/piano.png)

## 特性

- **真正离线**：`dist/Cadenza-Offline-Piano-v1.1.html` 内联全部脚本、样式、琴谱与音频采样，不请求 CDN、远程字体或分析服务。
- **88 键全键盘**：电脑键盘可触发全部琴键，支持和弦、改绑与键位保存；也可用鼠标或触屏点按琴键。
- **三踏板与力度**：空格延音，分号使用柔音踏板，正斜杠使用选择延音踏板；可调音量、触键力度与混响。
- **可演奏的 3D 琴体**：打开/合上琴盖、旋转缩放；WebGL 2 不可用时自动显示静态预览，仍可弹奏与看谱。
- **15 首演奏曲目**：原创三乐章奏鸣曲《潮汐之间》、10 首钢琴名曲、2 首原创小品《湖上微光》《巷口晴天》。
- **双手五线谱**：随奏高亮、自动翻页、点击小节定位、分段跳转，以及与钢琴视图共享位置的 0.5× / 0.75× / 1× / 1.25× 慢练与回放。

![Cadenza 示范曲菜单：奏鸣曲、10 首名曲与原创曲](docs/screenshots/library.png)

《潮汐之间》是为 Cadenza 创作的 D 小调钢琴奏鸣曲，三个乐章《暗涌》《灯影》《破晓》共 320 小节、3,683 次触键和 347 段延音踏板。v1.1 的发行包另附 9 分钟全曲 MP3、可编辑的演奏版 MIDI 与 22 页双手总谱。

## 下载浏览器单文件版

浏览器版本可在 [v1.1.0 发布页](https://github.com/Haeney/cadenza-piano/releases/tag/v1.1.0) 下载。

| 文件 | 用途 |
| --- | --- |
| `Cadenza-v1.1-Share.zip` | 推荐分享：内含模拟器、使用说明、MP3、PDF 总谱与 MIDI |
| `Cadenza-Offline-Piano-v1.1.html` | 独立单文件版，双击即可离线运行 |
| `Between-Tides-v1.1.mp3` | 《潮汐之间》全曲，48 kHz 立体声 |
| `Between-Tides-Score-v1.1.pdf` | 22 页 A4 矢量双手总谱，带目录 |
| `Between-Tides-Performance-v1.1.mid` | 带速度、触键力度与延音踏板的演奏版 MIDI |

用桌面版 **Chrome 或 Edge** 打开 HTML。首次打开请等待数秒，让内置录音完成解码。如果聊天软件只显示附件预览，请先把文件保存到电脑。原始发行包内的详细说明见 [使用说明.txt](使用说明.txt)。

### 默认键位与操作

| 操作 | 按键或手势 |
| --- | --- |
| 中央 C（C4） | `Q` |
| 扩展到两端音区 | 按住 `Shift` |
| 延音踏板 | `Space` |
| 柔音踏板 | `;` |
| 选择延音踏板 | `/` |
| 停止演奏 | `Esc` |
| 旋转 / 缩放视角 | 拖动琴体 / 滚轮 |
| 改绑全部 88 键 | 顶栏「键位设置」，保存后写入当前浏览器 |

琴键上会直接标出电脑键位。点击顶栏「琴谱」或首页「潮汐之间」可以听奏鸣曲、看谱跟弹；点谱面左上角曲名，可切换全部 15 个曲目或乐章。

## 构建浏览器单文件版

需要 Node.js 20 或更高版本、npm，以及一个本机已安装的 Chrome / Edge。首次安装依赖需要网络，构建后的成品完全离线。

```powershell
npm ci
npm run build
npm test
```

构建输出为 `dist/Cadenza-Offline-Piano-v1.1.html`。`dist/`、`node_modules/` 和打包时重建的 `piano.js` 都是生成物，不纳入版本控制。

`npm test` 会依次执行：

1. `tools/audit-sonata.cjs`：独立对照 abcjs 解析结果，逐音符核对《潮汐之间》320 小节的谱面、时值、音高与触键数据。
2. `tools/verify.cjs`：在离线页面中检查 88 键、三踏板、全键盘映射、3D 点键、琴盖、视角、改绑持久化及无外网请求。
3. `tools/check-library.cjs`：逐首核验 10 首名曲与 2 首原创小品的曲库、实时音频输出、播放控制和窄屏布局。
4. `tools/check-desk.cjs`：核对 15 个曲目/乐章的谱页、小节高亮、自动翻页、变速、奏鸣曲队列与离线行为。

测试默认使用 Windows 标准路径下的 Chrome；若使用其他安装位置或 Edge，请先指定浏览器可执行文件：

```powershell
$env:PIANO_BROWSER = "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
npm test
```

浏览器测试为无头模式，截图只写入被忽略的 `tools/*.png`。测试需要可用的 WebGL / 软件渲染环境，完整执行需要几分钟。

### 可选的导出工具

```powershell
npm run export:midi   # dist/Between-Tides-Performance-v1.1.mid；纯 Node，重新打开生成物逐事件校验
npm run export:pdf    # dist/Between-Tides-Score-v1.1.pdf；用 Chrome 排版并校验 22 页 / 80 行谱系 / 320 小节
```

`export:midi` 从原创曲谱的演奏数据重新生成 Standard MIDI File，核对速度、音高、踏板与绝对时间。`export:pdf` 用 abcjs 在浏览器中重新雕刻双手总谱，校样写入 `tools/print/tmp/`（被忽略）。发行包中的 MP3 是已混音的成品，不由上述两个命令生成。

## 工程结构

| 路径 | 内容 |
| --- | --- |
| `index.html`、`style.css`、`app.js` | 界面骨架、响应式样式、交互、播放与键位逻辑 |
| `src/view.js`、`src/model.js` | Three.js 场景与独立绘制的三角钢琴模型；由 esbuild 打成 `piano.js` |
| `src/plate.js`、`src/score-view.js` | 双手谱面渲染、高亮、分页与跟谱 |
| `src/pieces.js`、`src/classics.js`、`src/editions.js`、`src/reference.js` | 演奏数据及生成的跟奏参考谱 |
| `src/sonata.js`、`library/sonata/` | 《潮汐之间》原创作曲源、三个乐章、演奏生成与总谱导出数据 |
| `library/` | 乐谱整理、演奏生成、转录与编译源文件，以及名曲的 MIDI / MusicXML / LilyPond 原稿 |
| `audio/engine.js`、`audio/samples.js` | Web Audio 采样引擎与内嵌的处理后钢琴录音 |
| `tools/` | 自动化验证、MIDI 导出、总谱排版工具 |
| `docs/screenshots/`、`使用说明.txt`、`CHANGELOG.md` | 预览图与版本说明 |

`build.cjs` 先编译各曲库数据、重新生成演奏参考数据并审计原创奏鸣曲，再打包 3D 视图、内联页面与资源，最后把依赖许可、音源说明和曲谱来源写入成品 HTML 的注释中。成品不引用 `src/` 下的任何外部路径。

## 声音、模型与曲谱来源

- **音源**：美国爱荷华大学电子音乐工作室（University of Iowa Electronic Music Studios）Musical Instrument Samples 项目的 Steinway & Sons Model B 录音；演奏 Evan Mazunik，录音 Michael Cash，2001 年 11 月。Cadenza 对原录音做了起音裁剪、降噪、响度整理、尾音淡出、音高校正，并编码为内嵌 Ogg Vorbis。88 键均有实录；A0 为单力度层，A♯0 与 C8 各两层，其余 85 键各三层，缺少的力度层通过同键采样加增益与滤波补足。详见 [音源说明](audio/SOURCES.md)。
- **模型**：3D 三角钢琴由本项目在 Three.js 中独立绘制。名称中的 Steinway & Sons Model B 说明的是实录音源，不表示与琴厂有关联或获得其背书。模型侧重视觉、可演奏外观与可见结构，并非隐藏击弦机或逐弦振动的物理仿真。
- **原创曲谱**：《潮汐之间》及《湖上微光》《巷口晴天》为本项目创作的本地事件谱；奏鸣曲的乐谱与演奏由同一份原创双手谱生成。
- **名曲参考谱**：10 首古典曲的参考谱用于整理音高、节奏和声部，来源为 Mutopia Project（Public Domain）或 Pianomi / Noctave（CC0 1.0）。Cadenza 另行编排了速度、分句、力度、延音与收尾；显示时有声部合并、装饰音或时值简化，原始曲目与录音的署名及条款见 [曲谱来源](SCORES.md)。

## 许可

本项目**原创的源代码、文档、独立绘制的 3D 模型及原创曲谱/演奏数据**以 [MIT License](LICENSE) 发布，版权归 `wxb3037026983-cpu` 所有。

**MIT 许可不涵盖第三方内容**：`audio/samples.js` 及其构建内嵌物中的钢琴录音来自爱荷华大学，受其原始条款与署名要求约束；10 首名曲的第三方参考底稿，以及从这些底稿转录、提取出的谱面与演奏数据，按各自来源的 Public Domain / CC0 1.0 条款提供（见 [曲谱来源](SCORES.md)）。Cadenza 自行编写的解析、转录与编排脚本，以及另行编排的速度、分句、力度、延音与收尾，仍属本项目原创部分。第三方依赖（three、abcjs、esbuild、playwright-core）保留其各自许可。完整说明与许可原文见 [第三方声明](THIRD_PARTY_NOTICES.md) 和 [licenses/](licenses/)。

复刻、改编或再分发时，请保留上述第三方署名，不要将它们声称为 Cadenza 原创或适用 MIT。
