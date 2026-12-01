@echo off
chcp 65001 >nul
cd /d "%~dp0"
REM 皇帝遊戲 3D：一鍵啟動（預設 5113 埠，被佔用時改用 5123）
REM 設定 EMPEROR_NO_BROWSER=1 可不自動開瀏覽器
if not defined EMPEROR_PORT (
  set "EMPEROR_PORT=5113"
  netstat -ano | findstr /r /c:":5113 .*LISTENING" >nul && set "EMPEROR_PORT=5123"
)
set "PY=python"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
"%PY%" -c "import flask" 2>nul || (
  echo 第一次執行：建立虛擬環境並安裝 Flask…
  py -3 -m venv .venv 2>nul || python -m venv .venv || goto error
  set "PY=.venv\Scripts\python.exe"
  ".venv\Scripts\python.exe" -m pip install -r requirements.txt || goto error
)
echo 請用 Chrome 或 Edge 開啟 http://127.0.0.1:%EMPEROR_PORT%
if not defined EMPEROR_NO_BROWSER start "" http://127.0.0.1:%EMPEROR_PORT%
"%PY%" app.py
exit /b %errorlevel%
:error
echo Python 安裝或套件下載失敗，請確認已安裝 Python 3.10 以上並可連網。
pause
exit /b 1
