[CmdletBinding()]
param([string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$destination = if ($OutputDirectory) { [IO.Path]::GetFullPath($OutputDirectory) } else { Join-Path $project 'output\Windows试玩' }
$bundle = Join-Path $destination '名人杀 海上暗局'
$version = '1.0.4370.26'
$archive = Join-Path $env:TEMP "mrs-sdk-$version.zip"
$sdk = Join-Path $env:TEMP "mrs-sdk-$version"
$expected = '1C0DACAC84B70109B3FD42F90C53A0BA942ABC3A87590D7A4E0CCD86E4A06CF4'
if (!(Test-Path -LiteralPath $archive) -or (Get-FileHash -LiteralPath $archive).Hash -ne $expected) {
    Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $archive
}
if ((Get-FileHash -LiteralPath $archive).Hash -ne $expected) { throw 'WebView2 SDK checksum mismatch' }
Expand-Archive -LiteralPath $archive -DestinationPath $sdk -Force
New-Item -ItemType Directory -Force $bundle | Out-Null
Push-Location $project
try {
    & node scripts/character-packages.mjs
    if ($LASTEXITCODE) { throw 'Content package build failed' }
    & node scripts/build-local-engine.mjs
    if ($LASTEXITCODE) { throw 'Go/Wasm build failed' }
    & node node_modules/typescript/bin/tsc --noEmit
    if ($LASTEXITCODE) { throw 'TypeScript check failed' }
    & node node_modules/vite/bin/vite.js build --mode portable --outDir (Join-Path $bundle 'game') --logLevel warn
    if ($LASTEXITCODE) { throw 'Game build failed' }
    $go = if ($env:GO_BIN) { $env:GO_BIN } elseif (Test-Path .tools/go/bin/go.exe) { (Resolve-Path .tools/go/bin/go.exe).Path } else { 'go' }
    # The previous demo put these two files in the reusable output directory.
    foreach ($oldName in 'table-server.exe','启动牌桌服务.cmd') {
        $oldFile = Join-Path $bundle $oldName
        if ([IO.File]::Exists($oldFile)) { [IO.File]::Delete($oldFile) }
    }
    $toolsDir = Join-Path $bundle '角色包工具'
    New-Item -ItemType Directory -Force $toolsDir | Out-Null
    & $go -C backend build -buildvcs=false -mod=readonly -trimpath '-ldflags=-s -w' -o (Join-Path $toolsDir 'packctl.exe') ./cmd/packctl
    if ($LASTEXITCODE) { throw 'Character package authoring tool failed to build' }
    Copy-Item -LiteralPath 'docs/角色包框架与资源更新.md','docs/角色包规则接口-v2.md','docs/正式角色包管理与恢复.md','examples/firstguest-1.0.0.mrs-character.zip' -Destination $toolsDir
    $schemas = Join-Path $toolsDir 'schemas'
    New-Item -ItemType Directory -Force $schemas | Out-Null
    Copy-Item -LiteralPath 'docs/schemas/character-package-v2.schema.json' -Destination $schemas
    $goRoot = & $go env GOROOT
    New-Item -ItemType Directory -Force (Join-Path $bundle 'licenses') | Out-Null
    Copy-Item -LiteralPath (Join-Path $goRoot 'LICENSE') -Destination (Join-Path $bundle 'licenses/Go-LICENSE.txt')
    Copy-Item -LiteralPath 'desktop/联机说明.txt' -Destination $bundle
    $core = Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.Core.dll'
    $forms = Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'
    Copy-Item -LiteralPath $core,$forms,(Join-Path $sdk 'runtimes/win-x64/native/WebView2Loader.dll') -Destination $bundle
    $csc = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    $exe = Join-Path $bundle '名人杀.exe'
    & $csc /nologo /target:winexe /platform:x64 /codepage:65001 /optimize+ "/out:$exe" "/r:$forms" "/r:$core" /r:System.Drawing.dll /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /win32manifest:desktop\Salon.manifest /win32icon:public\assets\ui\salon.ico .\desktop\Salon.cs
    if ($LASTEXITCODE) { throw 'Desktop host compilation failed' }
    $notices = Join-Path $bundle 'licenses'
    New-Item -ItemType Directory -Force $notices | Out-Null
    foreach ($name in 'LICENSE','NOTICE') {
        Copy-Item -LiteralPath (Join-Path $sdk "$name.txt") -Destination (Join-Path $notices "WebView2-$name.txt")
    }
    $packages = & node -p "Object.entries(require('./package-lock.json').packages).filter(([name,pkg]) => name && !pkg.dev).map(([name]) => name).join('\n')"
    foreach ($package in $packages) {
        $tag = $package.Replace('node_modules/','').Replace('/','-')
        foreach ($license in Get-ChildItem -LiteralPath $package -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(LICENSE|LICENCE|COPYING|NOTICE)(\.|$)' }) {
            Copy-Item -LiteralPath $license.FullName -Destination (Join-Path $notices "$tag-$($license.Name).txt")
        }
    }
    $zip = Join-Path $destination '名人杀-海上暗局-Windows-x64.zip'
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $pending = "$zip.$([guid]::NewGuid()).tmp"
    [IO.Compression.ZipFile]::CreateFromDirectory($bundle, $pending, [IO.Compression.CompressionLevel]::Optimal, $true, [Text.Encoding]::UTF8)
    if ([IO.File]::Exists($zip)) { Move-Item -LiteralPath $pending -Destination $zip -Force }
    else { [IO.File]::Move($pending, $zip) }
    $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $zip).Hash.ToLowerInvariant()
    $checksum = "$zip.sha256"
    [IO.File]::WriteAllText($checksum, "$hash  $([IO.Path]::GetFileName($zip))`n", [Text.UTF8Encoding]::new($false))
    Get-Item -LiteralPath $exe,$zip,$checksum | Select-Object FullName,Length
} finally { Pop-Location }
