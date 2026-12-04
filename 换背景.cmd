@echo off
chcp 65001 >nul
title 端砚换背景
cd /d "%~dp0"
if "%~1"=="" (
  echo.
  echo   把一张图片拖到本文件图标上, 即可设为端砚背景
  echo   (约 2 秒自动生效, 无需重启端砚)
  echo.
  echo   也可以命令行使用:
  echo     node tools\set-background.mjs 图片路径 [--dim 0.35] [--po 0.3]
  echo     --dim 压暗程度 0~0.9    --po 面板透明度 越小背景越明显
  echo.
  pause
  exit /b
)
node tools\set-background.mjs %*
echo.
pause
