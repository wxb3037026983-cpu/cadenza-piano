param(
    [switch]$QA,
    [Parameter(Mandatory=$true)][string]$Stage,
    [string]$Label='v1.6.0-preview.2'
)
$ErrorActionPreference='Stop'
$srcRoot=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).Path
if(!(Test-Path -LiteralPath $Stage)){throw "Stage directory not found: $Stage"}
$stageRoot=(Resolve-Path -LiteralPath $Stage).Path
$workspaceRoot=(Split-Path $srcRoot -Parent)
if(!$stageRoot.StartsWith($workspaceRoot+'\',[StringComparison]::OrdinalIgnoreCase)){
    throw "Refusing to build outside the build workspace: $stageRoot"
}
$rt=Join-Path $stageRoot 'runtime'
if(!(Test-Path -LiteralPath (Join-Path $rt 'AI\python.exe'))){throw 'Stage runtime is missing the offline Python runtime.'}
Push-Location -LiteralPath $srcRoot
try{
    $html=Join-Path $rt 'Cadenza.html'
    & node.exe build.cjs --ai --out $html --label $Label
    if($LASTEXITCODE -ne 0){throw 'Web build failed'}
    Copy-Item -LiteralPath 'desktop\ai\read_page.py','desktop\ai\fuse.py','desktop\ai\ai_assemble.py','desktop\ai\ai_marks.py' -Destination (Join-Path $rt 'AI') -Force
    Copy-Item -LiteralPath '使用说明.txt' -Destination $stageRoot -Force
    $docs=Join-Path $stageRoot '组件许可'
    New-Item -ItemType Directory -Path $docs -Force | Out-Null
    Copy-Item -LiteralPath 'SCORES.md' -Destination (Join-Path $docs '曲库.md') -Force
    Copy-Item -LiteralPath 'catalog\SOURCES.md' -Destination (Join-Path $docs '在线曲库.md') -Force
    $componentInfo=Join-Path $docs '组件与源码.txt'
    if(Test-Path -LiteralPath $componentInfo){
        $text=[IO.File]::ReadAllText($componentInfo) -replace '^Cadenza v[0-9.a-z-]+',("Cadenza "+$Label)
        [IO.File]::WriteAllText($componentInfo,$text,[Text.UTF8Encoding]::new($false))
    }
    $r=Join-Path $rt 'readers'
    $csc="$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
    $readFlags=@('/nologo','/target:exe','/platform:x64','/optimize+','/codepage:65001','/r:System.dll','/r:System.Core.dll','/r:System.Xml.dll','/r:System.Xml.Linq.dll','/r:System.IO.Compression.dll','/r:System.IO.Compression.FileSystem.dll','/r:System.Drawing.dll',"/out:$r\ReadScore.exe")
    & $csc @readFlags 'desktop\Reader.cs' 'desktop\PageReader.cs' 'desktop\Directions.cs' 'desktop\Photo.cs' 'desktop\DynamicGlyphs.cs'
    if($LASTEXITCODE -ne 0){throw 'Reader compilation failed'}
    $flags=@('/define:NEURAL','/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001','/r:System.dll','/r:System.Core.dll','/r:System.Xml.dll','/r:System.Xml.Linq.dll','/r:System.IO.Compression.dll','/r:System.IO.Compression.FileSystem.dll','/r:System.Drawing.dll','/r:System.Windows.Forms.dll',"/r:$rt\Microsoft.Web.WebView2.Core.dll","/r:$rt\Microsoft.Web.WebView2.WinForms.dll")
    $flags+=@('/r:System.Web.Extensions.dll','/r:System.Net.Http.dll','/resource:catalog\scores.json,Cadenza.Catalog')
    $catalog=Get-Content -LiteralPath 'catalog\scores.json' -Encoding UTF8 -Raw | ConvertFrom-Json
    foreach($entry in $catalog){
        if($entry.provider -ne 'cadenza'){continue}
        $id=[int]$entry.id
        $f="catalog\midi\$id.mid"
        if($entry.path -cne "midi/$id.mid" -or (Get-FileHash -LiteralPath $f -Algorithm SHA256).Hash -ine $entry.sha256){
            throw "Invalid MIDI asset $id"
        }
        $flags+="/resource:$f,Cadenza.Midi.$id"
    }
    if(Test-Path -LiteralPath 'desktop\Cadenza.ico'){ $flags+='/win32icon:desktop\Cadenza.ico' }
    if($QA){$flags+=@('/define:QA',"/out:$stageRoot\CheckPlayer.exe",'desktop\Verify.cs','desktop\VerifyOnline.cs','/resource:tools\check-desktop.js,Cadenza.CheckOnline')}else{$flags+="/out:$stageRoot\Cadenza.exe"}
    & $csc @flags 'desktop\Piano.cs' 'desktop\OnlineScores.cs' 'desktop\Recovery.cs' 'desktop\RunRecovery.cs' 'desktop\Engraving.cs' 'desktop\ChordRecovery.cs' 'desktop\Ensemble.cs' 'desktop\ai\Neural.cs' 'desktop\ai\PureAi.cs'
    if($LASTEXITCODE -ne 0){throw 'Build failed'}
    $exeName=if($QA){'CheckPlayer.exe'}else{'Cadenza.exe'}
    Write-Output ("Built {0}: {1}" -f $exeName,$stageRoot)
}finally{Pop-Location}
