# 在线曲库 · 维护与复验

本地目录中的 154 项分别对应一个独立的 MIDI，部分曲目为单乐章。完整清单见 [来源与版本](SOURCES.md)。桌面端只在用户点击下载时取回所选文件。搜索、排序、收藏和读取已下载的记录均在本机进行。

## 数据流

1. `scores.json` 保存中文标题、原题、谱源、下载相对路径、SHA-256、字节数和演奏数据摘要。页面与桌面入口都嵌入同一份目录。修改目录后请一起重建两个文件。
2. 桌面只接受当前 Cadenza 页面发送的请求号和曲目编号。固定 HTTPS 主机为 www.mutopiaproject.org，固定目录为 /ftp/。不接收用户提供的地址，不跟随重定向，也不发送 Cookie。单文件上限为 256 KiB，单次等待 12 秒，临时连接失败或超时可自动重试一次。
3. 下载后核对 MIDI 文件头、长度和 SHA-256。页面再次核对文件并交给原有数字谱解析器，确认音符数、小节数及音域。校验或解析失败时不写入曲库。若源站更换版本，先核对来源和谱面，再更新清单。
4. 每个条目用稳定的 Mutopia 编号在本机保存原始 MIDI，键名前缀为 mutopia-。收藏独立保存在本机。没有本机存储空间时可临时试听，界面会标明。移除乐谱从库中删除对应记录，保留收藏和已经另存的文件。用户在普通浏览器手动选择文件时采用相同的完整性检查。

## 更新原则

只收录来源页明确标记 Public Domain、可核对早期公版底本且适合 88 键钢琴的数字谱。当前选录的版本均早于 1931 年。先核对具体乐章和来源，再从对应的官方条目取得 MIDI，检查实际速度、音域、首尾和参考谱。不能只用作曲家生卒年来判断版次。标题和检索别名不参与下载。演奏时长按默认速度向下取整，和播放条一致。

## 复验

以下操作在 windows 目录下执行。先按 [Windows 说明](../README.md) 准备独立的运行环境。MIDI 测试目录由测试者单独提供，文件名采用曲目编号，如 295.mid。下载的原文件不附在程序中。

```powershell
npm ci
npm test
node tools/sources.cjs
node tools/audit-catalog.cjs D:\CadenzaQA\scores
& .\desktop\ai\build.ps1 -Stage ..\dist\Cadenza -QA
node tools/check-online.cjs ..\dist\Cadenza\runtime\Cadenza.html D:\CadenzaQA\scores --all
```

`npm test` 只检查本地目录的格式、路径、编号和重复项。带 MIDI 目录的审计还会读取所有文件，逐小节检查双手谱。浏览器测试使用本地真实 MIDI 和模拟的消息通道，在断网环境下覆盖检索、收藏、取消、迟到响应、校验失败、移除、重播、浏览器回退、存储受限和窗口尺寸。浏览器可用 CADENZA_BROWSER 指向本机的 Chrome 或 Edge。

### Windows 端到端测试

在新的测试目录中完成两次运行。首次需要连接 Mutopia，第二次会在桌面入口拒绝所有新下载请求，验证持久化、程序重启后的曲库和无网络重播。两次运行都将 WebView 静音，在音频输出前验证实际的琴键触发和非零信号，不调整系统音量。请勿把测试程序或测试用户目录打进便携包。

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
