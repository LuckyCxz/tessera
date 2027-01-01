# Measures Tessera on a GitHub runner. Never run it on a PC with real Tessera data:
# it replaces the settings, widgets and wallpaper in the data folder.
param([string]$Exe, [string]$Group, [int]$Settle = 45, [int]$Rounds = 2)
if (-not $env:GITHUB_ACTIONS) { throw 'This script replaces Tessera data and only runs on GitHub Actions' }
$ErrorActionPreference = 'Stop'
$data = "$env:LOCALAPPDATA\app.tessera.desktop"

$groups = @{
  a = [ordered]@{ base = ''; js = '--js-flags=--optimize-for-size,--max-semi-space-size=1'; gpumem = '--force-gpu-mem-available-mb=64'; discard = '--force-gpu-mem-discardable-limit-mb=16' }
  b = [ordered]@{ base = ''; lowend = '--enable-low-end-device-mode'; raster = '--num-raster-threads=1'; ingpu = '--in-process-gpu' }
  c = [ordered]@{ base = ''; quiet = '--disable-background-networking --disable-component-update --disable-sync --disable-extensions --disable-default-apps'; netin = '--enable-features=NetworkServiceInProcess2'; noraster = '--disable-gpu-rasterization' }
  app = [ordered]@{ base = '' }
}

function Get-Tree {
  Get-CimInstance Win32_Process | Where-Object { ($_.ExecutablePath -eq $Exe -and $_.CommandLine -notmatch '--taskbar-guard') -or ($_.Name -eq 'msedgewebview2.exe' -and $_.CommandLine -match 'app\.tessera\.desktop') }
}
function Stop-App {
  Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -eq $Exe } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  for ($i = 0; $i -lt 40 -and @(Get-Tree).Count; $i++) { Start-Sleep -Milliseconds 500 }
}
function Get-Sample {
  $perf = @{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process | ForEach-Object { $perf[[int]$_.IDProcess] = [double]$_.WorkingSetPrivate / 1MB }
  $r = [ordered]@{ tessera = 0.0; browser = 0.0; renderer = 0.0; 'gpu-process' = 0.0; other = 0.0; total = 0.0; cpu = 0.0; renderers = 0 }
  foreach ($p in Get-Tree) {
    $t = if ($p.Name -ne 'msedgewebview2.exe') { 'tessera' } elseif ($p.CommandLine -match '--type=([\w-]+)') { $matches[1] } else { 'browser' }
    if ($t -eq 'renderer') { $r.renderers++ }
    if (-not $r.Contains($t)) { $t = 'other' }
    $mb = $perf[[int]$p.ProcessId]; $r[$t] += $mb; $r.total += $mb
    $r.cpu += ($p.KernelModeTime + $p.UserModeTime) / 1e7
  }
  $r
}

try { Set-DisplayResolution -Width 1920 -Height 1080 -Force | Out-Null } catch { "resolution stays as it is: $_" }
Stop-App
Start-Process $Exe -ArgumentList '--minimized'; Start-Sleep 12; Stop-App
python "$PSScriptRoot\seed.py" "$data\tessera.db"
if ($LASTEXITCODE) { throw 'seeding failed' }

$sum = [ordered]@{}
for ($n = 1; $n -le $Rounds; $n++) {
  foreach ($v in $groups[$Group].GetEnumerator()) {
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = $v.Value
    Start-Process $Exe -ArgumentList '--minimized'
    Start-Sleep $Settle
    $a = Get-Sample; Start-Sleep 15; $b = Get-Sample
    $b.cpu = $b.cpu - $a.cpu
    if (-not $sum.Contains($v.Key)) { $sum[$v.Key] = @() }
    $sum[$v.Key] += , $b
    if ($n -eq 1) {
      Add-Type -AssemblyName System.Windows.Forms, System.Drawing
      $s = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp = New-Object Drawing.Bitmap $s.Width, $s.Height
      [Drawing.Graphics]::FromImage($bmp).CopyFromScreen(0, 0, 0, 0, $bmp.Size)
      New-Item -ItemType Directory -Force out | Out-Null; $bmp.Save("$pwd\out\screen-$Group-$($v.Key).png")
    }
    Stop-App
  }
}
$lines = foreach ($k in $sum.Keys) {
  $avg = foreach ($f in $sum[$k][0].Keys) { $x = ($sum[$k] | ForEach-Object { $_[$f] } | Measure-Object -Average).Average; "$f=$([math]::Round($x, 1))" }
  "$k : $($avg -join ' ')   totals: $(($sum[$k] | ForEach-Object { [math]::Round($_.total) }) -join '/')"
}
$lines
"::notice title=memory-$Group::" + ($lines -join '%0A')
Get-Content "$data\tessera.log" -Tail 8 -ErrorAction SilentlyContinue
