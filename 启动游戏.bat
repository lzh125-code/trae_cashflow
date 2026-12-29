@echo off
setlocal
cd /d "%~dp0"

set "PORT=8080"
set "URL=http://localhost:%PORT%/index.html"

rem 如果本地服务器已在运行，直接打开游戏页面
curl -s -f -o nul --max-time 2 "%URL%"
if not errorlevel 1 goto :open

rem 查找可用的 Python
set "PY="
where py >nul 2>nul
if not errorlevel 1 set "PY=py -3"
if not defined PY (
    where python >nul 2>nul
    if not errorlevel 1 set "PY=python"
)
if not defined PY (
    echo [错误] 未找到 Python，请先安装 Python 3 并加入 PATH。
    pause
    exit /b 1
)

echo 正在启动本地服务器（端口 %PORT%）...
start "CashFlow Server" /min cmd /c "%PY% -m http.server %PORT% --bind 127.0.0.1"

rem 等待服务器就绪（最多约 15 秒）
for /L %%i in (1,1,30) do (
    curl -s -f -o nul --max-time 1 "%URL%"
    if not errorlevel 1 goto :open
    ping -n 2 127.0.0.1 >nul
)

echo [错误] 本地服务器启动超时，请检查 %PORT% 端口是否被占用。
pause
exit /b 1

:open
start "" "%URL%"
endlocal
