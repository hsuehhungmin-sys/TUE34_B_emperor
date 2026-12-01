@echo off
chcp 65001 >nul
REM 瀏覽器驗收：以測試模式在背景啟動伺服器（5113 埠），依序用 Chrome、Edge 跑 Playwright
cd /d "%~dp0.."
set "EMPEROR_TEST=1"
if not defined EMPEROR_PORT set "EMPEROR_PORT=5113"
set "EMPEROR_URL=http://127.0.0.1:%EMPEROR_PORT%/"
start "emperor-test" /min python app.py
ping -n 4 127.0.0.1 >nul
set "RC=0"
set "BROWSER=chrome"
node tests\browser.cjs || set "RC=1"
set "BROWSER=msedge"
node tests\browser.cjs || set "RC=1"
taskkill /fi "WINDOWTITLE eq emperor-test*" /t /f >nul 2>nul
exit /b %RC%
