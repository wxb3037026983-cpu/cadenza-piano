# Cadenza v1.5.0-preview.1

Windows x64 便携预览版 · [下载与已知问题](https://github.com/wxb3037026983-cpu/cadenza-piano/releases/tag/v1.5.0-preview.1)

- 添加本机 PDF、五线谱图片识别和 MusicXML、MXL、MIDI 导入，支持自动演奏、跟谱、变速、PDF 选页和本机曲库。
- 可选纯 AI、双引擎、常规识别，默认纯 AI 与 CPU。识谱相关组件随 Windows 包提供。
- **识别精度有限。** 自动起播仍可能漏掉结尾、读错节拍或变速，建议优先导入数字谱。使用限制与测试范围见 [Windows 版说明](windows/README.md)。
- 暂停后续开发，保留现有功能。浏览器版 v1.1.0 的下载和构建方式保持不变。

# Cadenza v1.1

2026 年 12 月 15 日

## 原创乐曲

《潮汐之间》是为本模拟器创作的 D 小调钢琴奏鸣曲。第一乐章以奏鸣曲式组织两个对照主题，第二乐章将首句扩展成 6/8 拍夜歌，终章用回旋主题将同一动机带到 D 大调。三乐章共 320 小节，3,683 次触键和 347 段延音踏板。

- 第一乐章《暗涌》112 小节，4 分 18 秒。
- 第二乐章《灯影》48 小节，2 分 09 秒。
- 第三乐章《破晓》160 小节，2 分 33 秒。

模拟器内合计约 9 分钟。另附带乐章间停顿的 48 kHz 立体声 MP3、可编辑演奏版 MIDI，以及 22 页双手总谱。原 v1.0 的文件保持不变。

## 琴谱

- 新增双手五线谱、随奏高亮、自动翻页、分段定位和四档慢练及播放速度。钢琴视图与谱面共用当前播放位置。
- 10 首钢琴名曲及 2 首原创小品另配演奏参考谱。参考谱保留 11,287 个原有触键音高，合并重叠声部并简化部分节奏，用于跟奏。旧曲演奏数据未修改。
- 乐谱在本地使用 abcjs 排版。音色仍来自爱荷华大学录制的 Steinway & Sons Model B。详见 [谱源与组件说明](SCORES.md) 和 [音源说明](audio/SOURCES.md)。

## 工程与验证

在仓库根目录运行 `node build.cjs` 即可重新生成单文件版 `dist/Cadenza-Offline-Piano-v1.1.html`。新开发环境先运行 `npm ci`。用 `npm test` 核对谱音、硬件键位、踏板、琴谱显示、播放及离线行为。

- 作品源谱在 library/sonata，write.cjs 生成同一份演奏和谱面数据。library/reference 和 library/transcribe.cjs 生成旧曲的参考谱。
- 工具 tools/print/build.cjs 负责双手总谱，tools/export-midi.cjs 负责演奏版 MIDI；它们和 `npm run export:pdf`、`npm run export:midi` 分别输出到 `dist/`。
- 演奏数据的完整校验与浏览器抽测分开。浏览器会遍历所有谱页，在各乐章的翻页点核对实际声源触发，并利用进度条测试换曲。
