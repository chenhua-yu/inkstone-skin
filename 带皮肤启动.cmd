@echo off
chcp 65001 >nul
title 端砚 - 带皮肤启动
cd /d "%~dp0"

echo.
echo   端砚带皮肤启动: 使用官方程序 + 启动瞬间注入皮肤 (不修改安装文件)
echo   若端砚已在运行, 请先从托盘完全退出后再试
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   未检测到 Node.js: 请安装 22 或更新版本的 LTS 版 https://nodejs.org
  pause
  exit /b 1
)

node "tools\launch-inject.mjs" %*
if errorlevel 1 (
  echo.
  pause
) else (
  timeout /t 2 /nobreak >nul
)
