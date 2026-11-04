$ErrorActionPreference = 'Stop'
& node --import tsx/esm "$PSScriptRoot\apps\cli\src\bin.ts" @args
exit $LASTEXITCODE
