# Cadenza v1.5.0-preview.1 · Windows x64

[下载完整 Windows 压缩包](https://github.com/wxb3037026983-cpu/cadenza-piano/releases/tag/v1.5.0-preview.1) · [第三方声明](../THIRD_PARTY_NOTICES.md)

**Windows x64 离线钢琴预览版，支持导入乐谱并自动演奏。项目开发暂时停止，这个版本保留当前可用的功能。**

> [!WARNING]
> **PDF 和五线谱图片的自动识别精度有限。** 即使显示“可演奏”，也可能漏音、漏小节、错拍，或读错速度、力度、反复和结尾。请对照原谱试听。需要可靠的演奏时，优先选择同一版本的 MusicXML、MXL 或 MIDI。

## 使用

完整解压到本地短路径并打开 Cadenza.exe。需要 Windows x64 和 Microsoft Edge WebView2 运行时。在 Windows 11 x64 上测试，无需另装 Python。本地数据位置为 `%LOCALAPPDATA%\Cadenza\Preview-1.5.0-1`，与原有测试版分开。

点击“导入乐谱”或直接拖放文件。可先用示例谱《欢乐颂》体验跟谱。建议先试一页，再导入整份乐谱。

### 识谱与播放

- PDF、PNG、JPG、WebP、BMP 支持本机离线识别。默认使用纯 AI 和 CPU。双引擎与常规识别也可以手动选择。显卡辅助可选，整本乐谱可能需要等待数分钟。
- 纯 AI 结果为“需复核”时不会自动弹奏，可在“我的乐谱”中查看记录并主动试听。没读到谱面速度时可能采用默认的 96 BPM，可在播放条调整。
- 导入 MusicXML、MXL 和 MIDI 时直接读取数字谱。演奏时可以看双手参考谱、调速和定位小节。此版独立保存本地设置与导入记录，不自动迁移旧曲库。

### 已知局限

基于本版识谱引擎的 24 份清晰谱样本中，有 20 份直接起播，4 份要求复核。16 份通过了落键、节长和明确速度等基础检查。样本量较小，结果不代表其他乐谱的成功率。扫描件、多声部、同小节变速和跨行反复尤其需要核对。

本轮以 16 份 PDF 和 8 张由同版原谱渲染的图片做首次纯 AI、CPU 检查。包括 6 份多页谱。直接起播的结果中至少有 3 份出现明确的结尾遗漏、附点速度单位误读或变速位置错误。另有一处同音弧线与数字谱的解释不同。基础检查不覆盖所有力度、装饰音、踏板和主观听感，也没有做跨设备稳定性保证。

## 从源码重建桌面入口

本目录保存 Windows 预览版源码。根目录保留独立的网页版本和共用的钢琴录音及预览图。Windows 发行包还包含大型离线依赖、第三方程序、模型与授权材料，它们不直接存进 Git 历史。

1. 在 Windows 上准备 Node.js、npm、PowerShell 和 .NET Framework 4.x 编译器。检出此标签，并下载、校验同标签的 Windows 压缩包。
2. 在仓库下新建 dist/Cadenza，将完整解压出的应用目录内容复制进去，确认 dist/Cadenza/runtime/AI/python.exe 存在。请用单独副本，构建会更新该目录下的程序与资源。
3. 在仓库根目录运行以下命令。

```powershell
npm ci --prefix windows
& .\windows\desktop\ai\build.ps1 -Stage .\dist\Cadenza
```

从 dist/Cadenza/Cadenza.exe 启动。只构建内嵌页面可使用 `npm --prefix windows run build`。自动识谱依赖 Windows 桌面入口。打包版保留第三方程序、模型、许可和示例乐谱。

Uses homr (https://github.com/liebharc/homr), licensed under AGPL-3.0
