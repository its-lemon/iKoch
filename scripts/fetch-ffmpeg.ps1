$ErrorActionPreference = "Stop"

# Downloads static FFmpeg & FFprobe sidecars for Windows x64 into src-tauri/binaries/.
$Root = Split-Path -Parent $PSScriptRoot
$Dest = Join-Path $Root "src-tauri\binaries"
New-Item -ItemType Directory -Force -Path $Dest | Out-Null

$Tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("lemix-ffmpeg-" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $Tmp | Out-Null
try {
  $Url = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip"
  $Zip = Join-Path $Tmp "ffmpeg.zip"
  Write-Host "==> Downloading static FFmpeg (Windows x64)..."
  Invoke-WebRequest -Uri $Url -OutFile $Zip
  $Extract = Join-Path $Tmp "extracted"
  Expand-Archive -Path $Zip -DestinationPath $Extract -Force

  $ffmpeg = Get-ChildItem $Extract -Recurse -Filter "ffmpeg.exe" | Select-Object -First 1
  $ffprobe = Get-ChildItem $Extract -Recurse -Filter "ffprobe.exe" | Select-Object -First 1
  if (-not $ffmpeg -or -not $ffprobe) {
    throw "ffmpeg.exe / ffprobe.exe not found in the archive"
  }
  Copy-Item $ffmpeg.FullName (Join-Path $Dest "ffmpeg-x86_64-pc-windows-msvc.exe") -Force
  Copy-Item $ffprobe.FullName (Join-Path $Dest "ffprobe-x86_64-pc-windows-msvc.exe") -Force
  Write-Host "==> Sidecars written to $Dest"
} finally {
  Remove-Item -Recurse -Force $Tmp -ErrorAction SilentlyContinue
}
