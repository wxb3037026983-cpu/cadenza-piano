# 在线曲库 · 维护与复验

曲库的 400 项分别对应一个独立的 MIDI。130 个乐章可按 39 部作品连播，其中 102 个乐章覆盖贝多芬 32 首钢琴奏鸣曲。连播按 movement 序号排列，和推荐顺序无关。完整清单见 [来源与版本](SOURCES.md)。桌面端只在用户点击下载时取回所选文件。搜索、排序、收藏和读取已下载的记录均在本机进行。

## 数据流

1. `scores.json` 保存中文标题、原题、谱源、下载相对路径、SHA-256、字节数和演奏数据摘要。页面与桌面入口都嵌入同一份目录。修改目录后请一起重建两个文件。
2. 桌面只接受当前 Cadenza 页面发送的请求号和曲目编号。279 项从 www.mutopiaproject.org 的 /ftp/ 目录下载，单次最多 12 秒，暂时连接失败时可重试一次。121 项使用 raw.githubusercontent.com 下本仓库 v1.6.0-preview.2 标签的 windows/catalog/midi 目录，连接超时或无法访问时读取 Windows 程序中对应的备用副本。单次等待 4 秒。两条路径均限定 HTTPS、256 KiB 和固定曲目编号，不接受外部地址，不跟随重定向，不发送 Cookie。校验不匹配时停止，不使用备用副本绕过校验。
3. 下载后核对 MIDI 文件头、长度和 SHA-256。页面再次核对文件并交给原有数字谱解析器，确认音符数、小节数及音域。校验或解析失败时不写入曲库。若源站更换版本，先核对来源和谱面，再更新清单。
4. 本地保存键沿用 mutopia- 加原编号，项目曲库使用 cadenza- 加项目编号。收藏独立保存在本机。没有本机存储空间时可临时试听，界面会标明。移除乐谱从库中删除对应记录，保留收藏和已经另存的文件。用户在普通浏览器手动选择文件时采用相同的完整性检查。

## 更新原则

只收录可追溯早期公版底本且适合 88 键钢琴的曲谱。核对具体版次、乐章和来源，留存历史谱面、Public Domain 或 CC0 数字谱的出处。检查 MIDI 速度、音域、首尾和参考谱。不能只用作曲家生卒年来判断版次。标题和检索别名不参与下载。演奏时长按默认速度向下取整。全曲时长先加总再取整，保留每个乐章的余音。可选的轨道 0 标记 Cadenza/1/bar 和 Cadenza/1/end 用于保留弱起等不规则小节，缺失或不完整时按普通 MIDI 拍号处理。修改目录、桌面资源或标签后，需要同步更新两端下载路径及逐曲校验值，重新生成来源表并构建。

## 复验

以下操作在 windows 目录下执行。先按 [Windows 说明](../README.md) 准备独立的运行环境。MIDI 测试目录由测试者单独提供，文件名采用曲目编号，如 295.mid。项目曲库的 121 份 MIDI 可从 catalog/midi 复制，其他 279 份需另行从谱源获取。

```powershell
npm ci
npm test
node tools/sources.cjs
node tools/audit-catalog.cjs D:\CadenzaQA\scores
& .\desktop\ai\build.ps1 -Stage ..\dist\Cadenza -QA
node tools/check-online.cjs ..\dist\Cadenza\runtime\Cadenza.html D:\CadenzaQA\scores --all
```

`npm test` 离线检查目录、文件散列、资源、乐章序号和组曲完整性。带 MIDI 目录的审计还会读取所有文件，逐小节检查双手谱，并验证整部连播的起速、时长、乐章边界和触键数。浏览器测试使用本地真实 MIDI 和模拟的消息通道，在断网环境下覆盖检索、收藏、取消、迟到响应、校验失败、移除、重播、浏览器回退、存储受限和窗口尺寸。浏览器可用 CADENZA_BROWSER 指向本机的 Chrome 或 Edge。

### Windows 端到端测试

在新的测试目录中完成两次运行。首次运行下载《悲怆》第二乐章、德彪西《第一阿拉伯风格曲》和《月光奏鸣曲》三个乐章，验证跟谱和跳转。第二次会在桌面入口拒绝所有新下载请求，验证持久化、程序重启后的曲库和无网络重播。两次运行都将 WebView 静音，在音频输出前验证实际的琴键触发和非零信号，不调整系统音量。请勿把测试程序或测试用户目录打进便携包。

```powershell
$env:CADENZA_QA_OUT = Join-Path $env:TEMP ('cadenza-library-' + [guid]::NewGuid().ToString('N'))
$qa = (Resolve-Path ..\dist\Cadenza\CheckPlayer.exe).Path
foreach ($mode in @('--library','--offline-library')) {
    Start-Process -FilePath $qa -ArgumentList $mode -WindowStyle Hidden -Wait
    $log = Get-Content -LiteralPath (Join-Path $env:CADENZA_QA_OUT 'qa-log.txt') -Raw
    if ($log -notmatch 'PASS') { throw $log }
    Write-Output $log
}
```
