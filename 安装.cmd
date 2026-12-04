@echo off
chcp 65001 >nul
title 端砚皮肤管理器 - 安装
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   未检测到 Node.js。
  echo   请先安装 Node.js LTS 版本: https://nodejs.org
  echo   安装后关闭本窗口, 重新双击本文件。
  echo.
  pause
  exit /b 1
)

node "tools\setup.mjs" %*
echo.
pause
