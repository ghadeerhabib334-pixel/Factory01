# Downloads the CC0 Poly Haven textures/HDRI and the three.js r181 add-ons used by the factory hall.
# Run once from the Factory folder:  powershell -ExecutionPolicy Bypass -File factory\tools\fetch_assets.ps1
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)   # ...\factory
$tex = Join-Path $root "assets\tex"; $hdr = Join-Path $root "assets\hdr"; $jsm = Join-Path $root "vendor\jsm"
New-Item -ItemType Directory -Force $tex, $hdr, $jsm | Out-Null

# --- Poly Haven textures: asset, resolution
$sets = @(@("concrete_floor_02", "2k"), @("corrugated_iron_02", "1k"), @("concrete_wall_008", "1k"), @("metal_plate", "1k"), @("painted_metal_shutter", "1k"))
foreach ($s in $sets) {
  $a, $res = $s; $files = Invoke-RestMethod "https://api.polyhaven.com/files/$a"
  foreach ($map in @(@("Diffuse", "diff"), @("nor_gl", "nor"), @("Rough", "rough"))) {
    $url = $files.($map[0]).$res.jpg.url; $out = Join-Path $tex "$($a)_$($map[1]).jpg"
    if (-not (Test-Path $out)) { Write-Host "tex $a $($map[1])"; Invoke-WebRequest -UseBasicParsing $url -OutFile $out }
  }
}
# --- HDRI
$h = Join-Path $hdr "industrial_workshop_foundry_1k.hdr"
if (-not (Test-Path $h)) { Invoke-WebRequest -UseBasicParsing "https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/industrial_workshop_foundry_1k.hdr" -OutFile $h }

# --- three.js r181 add-ons, with their relative imports resolved recursively
$base = "https://cdn.jsdelivr.net/npm/three@0.181.0/examples/jsm/"
$queue = New-Object System.Collections.Queue
@("postprocessing/EffectComposer.js", "postprocessing/RenderPass.js", "postprocessing/GTAOPass.js", "postprocessing/UnrealBloomPass.js",
  "postprocessing/OutputPass.js", "postprocessing/SMAAPass.js", "loaders/GLTFLoader.js", "loaders/HDRLoader.js",
  "libs/meshopt_decoder.module.js", "environments/RoomEnvironment.js", "utils/BufferGeometryUtils.js") | % { $queue.Enqueue($_) }
$seen = @{}
while ($queue.Count) {
  $rel = $queue.Dequeue(); if ($seen[$rel]) { continue }; $seen[$rel] = 1
  $out = Join-Path $jsm $rel; New-Item -ItemType Directory -Force (Split-Path $out) | Out-Null
  if (-not (Test-Path $out)) { Write-Host "jsm $rel"; Invoke-WebRequest -UseBasicParsing ($base + $rel) -OutFile $out }
  $src = Get-Content $out -Raw
  foreach ($m in [regex]::Matches($src, "from\s+'(\.{1,2}/[^']+)'")) {
    $dir = [System.IO.Path]::GetDirectoryName($rel).Replace('\', '/')
    $parts = New-Object System.Collections.ArrayList; if ($dir) { $dir.Split('/') | % { [void]$parts.Add($_) } }
    foreach ($p in $m.Groups[1].Value.Split('/')) { if ($p -eq '..') { $parts.RemoveAt($parts.Count - 1) } elseif ($p -ne '.') { [void]$parts.Add($p) } }
    $queue.Enqueue(($parts -join '/'))
  }
}
Write-Host "done"
