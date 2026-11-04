# PowerShell wrapper for rebrand-to-aethroxis script
param(
  [switch]$DryRun
)

$scriptPath = Join-Path $PSScriptRoot "scripts\rebrand-to-aethroxis.mjs"
$argsList = @()
if ($DryRun) {
  $argsList += "--dry-run"
}

node $scriptPath @argsList
