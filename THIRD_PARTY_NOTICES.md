# 第三方声明

Cadenza 的原创代码、文档、独立绘制的模型和原创曲谱适用根目录的 [MIT License](LICENSE)。本文件列出的第三方内容、依赖与素材**不在 MIT 授权范围内**，其权利归各自作者或提供方所有。

## 钢琴录音

应用内嵌的钢琴采样来自 **University of Iowa Electronic Music Studios** 的 [Musical Instrument Samples](https://theremin.music.uiowa.edu/mis.html) 项目，由 Lawrence Fritts 主持，原始钢琴录音页面为 <https://theremin.music.uiowa.edu/MISpiano.html>。

- 原始用琴：Steinway & Sons Model B。
- 演奏：Evan Mazunik；录音技术人员：Michael Cash；录制时间：2001 年 11 月。
- 原录音：44.1 kHz、16 位立体声。
- 项目许可与使用条款请以 [原项目说明](https://theremin.music.uiowa.edu/mis.html) 为准；本条目不另行授予这些录音任何超出原条款的权利。

Cadenza 对采样做了起音裁剪、底噪抑制、响度整理、尾音淡出和少量音高校正，采用双声道 Ogg Vorbis 并在播放时缓存为 32 kHz。处理后的 260 段原录音存放于 `audio/samples.js`，并在构建时嵌入单文件 HTML。原始录音及其处理版本的署名、使用条件与限制见 [audio/SOURCES.md](audio/SOURCES.md)。《潮汐之间》MP3 是使用本项目采样引擎与混音处理生成的演奏成品，其中所含录音同样不属于 MIT 素材。

3D 模型、界面和音频引擎是 Cadenza 的原创实现；它们不由 University of Iowa 或 Steinway 提供，也不表示后者对本项目的认可或协作。

## 曲谱、MIDI 与 MusicXML

`src/sonata.js`、`library/sonata/`、原创小品《湖上微光》《巷口晴天》的演奏数据及由其生成的速度、分句、力度、踏板和回放编排为 Cadenza 原创内容，适用项目 MIT 许可。

10 首钢琴名曲的旋律、和声与曲谱不属于 Cadenza 原创，相关第三方参考底稿、转录数据及 `library/` 中保留的 MIDI、MusicXML、LilyPond 原稿适用各自来源的 Public Domain 或 CC0 1.0 条款。原始来源、制谱者、版本与链接逐首列于 [SCORES.md](SCORES.md)；应用内对旧曲的速度、分句、力度、延音与收尾为本项目另行编排，不改变原曲与谱源的权利归属。

上述第三方底稿及其对应的转录、提取数据（包括 `src/classics.js`、`src/editions.js`、`src/reference.js` 中的名曲谱面与演奏数据，以及 `library/classical/`、`library/baroque/`、`library/romantic/`、`library/twilight/`、`library/reference/` 下的第三方谱源与派生数据）不纳入项目原创部分。由 Cadenza 独立编写的解析、转录与编排脚本（例如 `library/classical/midi.cjs`、`library/classical/perform.cjs`、`library/transcribe.cjs`），以及另行编排的速度、分句、力度、延音与收尾，仍适用 MIT 许可。

凡再分发音乐录音、第三方曲谱或其源文件，请核对上述来源各自的条款并保留署名。

## 开源依赖

以下版本按 `package-lock.json` 锁定。许可原文副本保存在 `licenses/`；应用成品内嵌 three 与 abcjs 时也会保留相应许可文本。

| 组件 | 版本 | 许可 | 在项目中的用途 | 许可副本 |
| --- | --- | --- | --- | --- |
| [three](https://github.com/mrdoob/three.js) | 0.170.0 | MIT | 3D 琴体绘制与场景；被 esbuild 打包进 `piano.js` 与成品 HTML | [licenses/three.txt](licenses/three.txt) |
| [abcjs](https://github.com/paulrosen/abcjs) | 6.5.2 | MIT | 本地五线谱排版；嵌入成品 HTML，并用于验证/总谱导出 | [licenses/abcjs.txt](licenses/abcjs.txt) |
| [esbuild](https://github.com/evanw/esbuild) | 0.25.5 | MIT | 构建时打包 3D 视图；不随成品分发 | [licenses/esbuild.txt](licenses/esbuild.txt) |
| [playwright-core](https://github.com/microsoft/playwright) | 1.53.2 | Apache-2.0 | 开发时驱动本机 Chrome 做验证和 PDF 排版；不随成品分发 | [licenses/playwright-core.txt](licenses/playwright-core.txt)、[NOTICE](licenses/playwright-core.NOTICE.txt)、[ThirdPartyNotices](licenses/playwright-core.ThirdPartyNotices.txt) |

esbuild 在安装时会按平台安装其同许可的二进制包（如 `@esbuild/win32-x64`）；playwright-core 的内部组件与其他随包声明，以 npm 安装目录中的包文件及上述 ThirdPartyNotices 为准。`node_modules/` 不提交到仓库。

## 第三方名称与商标

Steinway、Steinway & Sons、Model B 等名称仅用于说明录音所用钢琴；Three.js、abcjs 及其他名称归各自权利人所有。本项目使用这些名称不表示任何赞助、认证或关联。

## Windows 在线曲库

[在线曲目清单](windows/catalog/SOURCES.md) 按条目标明谱源和历史版本。其中 279 份 MIDI 由 [Mutopia Project](https://www.mutopiaproject.org/) 按需提供。项目曲库和 Windows 便携包另含 121 份 MIDI，包括 Mutopia 的公版合辑选曲、参考 [Craig Stuart Sapp 整理的资料及谱面](https://github.com/craigsapp/beethoven-piano-sonatas) 从巴黎 Durand 1915 年版生成的贝多芬乐章，以及 [Noctave](https://noctavepiano.com/) 标记为 CC0 的数字谱选曲。相关公共领域谱面、第三方资料和录谱信息按各来源页标注。在线曲库不包含第三方演奏录音，钢琴使用上文列出的本机采样。

## Windows 自动识谱预览版

Windows 发行包中第三方程序、数据、模型及其源代码的许可独立于本仓库的 MIT 许可。各组件的许可、来源与署名随发行包提供，见“组件许可”目录和运行环境内随附的许可文件。

- Uses homr (https://github.com/liebharc/homr), licensed under AGPL-3.0
- homr model weights by the homr contributors, https://github.com/liebharc/homr, licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). 随包保留 homr 1.0.0 源码归档、AGPL、附加许可与权重说明。模型未修改。
- [Audiveris 5.11.0](https://github.com/Audiveris/audiveris/tree/5.11.0) 作为独立程序运行。[对应源码](https://github.com/Audiveris/audiveris/archive/refs/tags/5.11.0.zip)及发行许可见“组件许可/组件与源码.txt”和“Audiveris.txt”。
- Python、ONNX Runtime DirectML、RapidOCR、WebView2、PDFium、Tesseract 与其他运行时组件的具体版本和许可，见 Windows 包内的许可索引、第三方声明与运行环境。原有录音、曲库和三维显示软件的许可仍然适用。
