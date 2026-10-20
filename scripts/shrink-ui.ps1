# 界面贴图瘦身：高清原图移到 art-source/ui 归档，public 中只保留按显示尺寸缩小的 PNG（保留透明通道）
# 用法：powershell -File scripts/shrink-ui.ps1
Add-Type -AssemblyName System.Drawing
$root = Split-Path $PSScriptRoot -Parent
$ui = Join-Path $root 'public\assets\ui'
$archive = Join-Path $root 'art-source\ui'
New-Item -ItemType Directory -Force $archive | Out-Null

# 文件名 → 输出最大边长（像素，约为最大显示尺寸的 2.5 倍，兼顾高分屏）
$targets = @{
  'role-medallion-commander.png' = 192; 'role-medallion-staff.png' = 192; 'role-medallion-agent.png' = 192
  'role-medallion-rebel.png' = 192; 'role-medallion-hidden.png' = 192
  'button-frame.png' = 512; 'deco-portrait-frame.png' = 720; 'codex-paper.png' = 1600
}
foreach ($name in $targets.Keys) {
  $src = Join-Path $ui $name
  $orig = Join-Path $archive $name
  if (-not (Test-Path $orig)) { Copy-Item $src $orig }
  $img = [System.Drawing.Image]::FromFile($orig)
  $max = $targets[$name]
  $scale = [Math]::Min(1.0, $max / [Math]::Max($img.Width, $img.Height))
  $w = [int]($img.Width * $scale); $h = [int]($img.Height * $scale)
  $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'; $g.SmoothingMode = 'HighQuality'
  $g.DrawImage($img, 0, 0, $w, $h)
  $g.Dispose(); $img.Dispose()
  $bmp.Save($src, [System.Drawing.Imaging.ImageFormat]::Png); $bmp.Dispose()
  '{0,-30} {1}x{2}  {3} KB' -f $name, $w, $h, [int]((Get-Item $src).Length / 1KB)
}
# 已不再引用的旧图（旧版血条、旧身份牌、旧印章外圈）移出 public
foreach ($old in 'hp-full.png', 'hp-empty.png', 'role-commander.png', 'role-staff.png', 'role-agent.png', 'role-rebel.png', 'role-hidden.png', 'seal-ring.png') {
  $p = Join-Path $ui $old
  if (Test-Path $p) { Move-Item $p (Join-Path $archive $old) -Force; "archived $old" }
}
