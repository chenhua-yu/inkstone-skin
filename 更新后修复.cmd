@echo off
chcp 65001 >nul
title 端砚皮肤管理器 - 更新后修复
cd /d "%~dp0"

echo.
echo   端砚自动更新后, 会用自己的新文件覆盖 app.asar, 皮肤随之消失。
echo   本脚本会把皮肤重新写回去 (先完全退出端砚, 包括托盘图标)。
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   未检测到 Node.js, 无法修复。
  pause
  exit /b 1
)

node "tools\patch.mjs" %*
echo.
pause
