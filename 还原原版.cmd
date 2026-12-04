@echo off
chcp 65001 >nul
title 端砚皮肤管理器 - 还原原版
cd /d "%~dp0"

echo.
echo   用装皮肤前的备份 app.asar.bak 还原端砚原版外观。
echo   注意: 如果端砚此后自动更新过, 备份可能是旧版本, 还原会造成版本回退。
echo   那种情况请改用「更新后修复.cmd」重打补丁, 不要用本脚本。
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   未检测到 Node.js, 无法执行还原。
  pause
  exit /b 1
)

node "tools\unpatch.mjs" %*
echo.
pause
