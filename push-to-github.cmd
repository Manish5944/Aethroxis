@echo off
setlocal
echo ============================================================
echo   Upload Aethroxis Project to GitHub
echo ============================================================
set /p REPO_URL="Enter your GitHub Repository URL (e.g. https://github.com/user/repo.git): "

if "%REPO_URL%"=="" (
    echo [ERROR] Repository URL cannot be empty.
    pause
    exit /b 1
)

echo.
echo [1/3] Setting remote origin...
git remote remove origin 2>nul
git remote add origin %REPO_URL%

echo [2/3] Setting default branch to main...
git branch -M main

echo [3/3] Pushing source code to GitHub...
git push -u origin main

if %ERRORLEVEL% EQU 0 (
    echo.
    echo ============================================================
    echo   SUCCESS: Project uploaded to GitHub successfully!
    echo ============================================================
) else (
    echo.
    echo [ERROR] Push failed. Please check your URL and GitHub credentials.
)
echo.
pause

