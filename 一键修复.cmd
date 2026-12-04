@echo off
chcp 65001 >nul
title 端砚皮肤 - 一键修复
cd /d "%~dp0"

echo.
echo   自动完成: 关闭端砚 ^> 重新写入皮肤 ^> 重启端砚 (对话记录会自动保存)
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   未检测到 Node.js: 请先安装 https://nodejs.org LTS 版
  pause
  exit /b 1
)

node "tools\repair.mjs" %*
echo.
pause
