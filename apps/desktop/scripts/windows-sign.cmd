@echo off
setlocal DisableDelayedExpansion
set "signTool=%AETHROXIS_DESKTOP_WINDOWS_SIGNTOOL%"
set "certificateFile=%AETHROXIS_DESKTOP_WINDOWS_CER_FILE%"
set "tokenPin=%AETHROXIS_DESKTOP_WINDOWS_TOKEN_PIN%"
set "keyContainer=%AETHROXIS_DESKTOP_WINDOWS_KEY_CONTAINER%"
set "targetFile=%AETHROXIS_DESKTOP_WINDOWS_SIGN_TARGET%"
set "appendSignature="
if "%AETHROXIS_DESKTOP_WINDOWS_SIGN_APPEND%"=="1" set "appendSignature=/as"
set "AETHROXIS_DESKTOP_WINDOWS_SIGNTOOL="
set "AETHROXIS_DESKTOP_WINDOWS_CER_FILE="
set "AETHROXIS_DESKTOP_WINDOWS_TOKEN_PIN="
set "AETHROXIS_DESKTOP_WINDOWS_KEY_CONTAINER="
set "AETHROXIS_DESKTOP_WINDOWS_SIGN_TARGET="
set "AETHROXIS_DESKTOP_WINDOWS_SIGN_APPEND="
set "signTool=" & set "certificateFile=" & set "tokenPin=" & set "keyContainer=" & set "targetFile=" & set "appendSignature=" & "%signTool%" sign /v /fd sha256 /f "%certificateFile%" /kc "[{{%tokenPin%}}]=%keyContainer%" /csp "eToken Base Cryptographic Provider" %appendSignature% "%targetFile%"
exit /b %errorlevel%
