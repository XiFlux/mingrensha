@echo off
chcp 65001 >nul
cd /d "%~dp0"
if not exist node_modules (
  echo 请先在项目目录单独运行 npm ci 安装锁定的依赖，再启动游戏。
  exit /b 1
)
start "" http://localhost:5180/
call npm run dev
