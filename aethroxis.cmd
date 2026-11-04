@echo off
setlocal
node --import tsx/esm "%~dp0apps\cli\src\bin.ts" %*
