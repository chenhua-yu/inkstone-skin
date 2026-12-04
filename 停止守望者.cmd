@echo off
chcp 65001 >nul
title 停止端砚皮肤守望者
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*skin-watcher*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo [watcher] 已结束守望者进程 (若有)。不涉及注册表或开机项。
timeout /t 3 >nul
