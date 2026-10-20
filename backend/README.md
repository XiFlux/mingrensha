# Go 后端 · 账号与内容管理

当前实现：Go HTTP 服务、PostgreSQL 迁移、初始卡牌目录导入、注册登录/登出/改密、可撤销会话、玩家查询与昵称/权限/封禁管理、操作记录、独立管理端。原游戏的 src、public 与样式没有修改，游戏仍运行现有单机规则。

第二批已加入卡牌/角色草稿编辑、牌组配置、PNG/JPEG上传、数据库图片存储、目录发布与回滚。使用步骤和边界见 ../docs/内容管理使用说明.md。房间、WebSocket、Go 规则结算及游戏消费发布目录仍待后续开发。

## 本地启动

需要 Go 1.26 或以上版本、PostgreSQL 和项目已有 Node.js 依赖。此次本地校验使用 Go 1.27.3；依赖由 go.mod/go.sum 固定。

在项目根目录先运行 `npm run export:backend` 生成目录与迁移对照数据。脚本只读取现有前端，不修改其定义。

启动数据库后，按 backend/.env.example 设置环境变量。Go 不会自动读取 .env 文件。PowerShell 示例：

```powershell
$env:DATABASE_URL = 'postgres://用户名:URL编码后的密码@127.0.0.1:5432/数据库名?sslmode=disable'
$env:PUBLIC_ORIGIN = 'http://localhost:5182'
$env:HTTP_ADDR = '127.0.0.1:8080'
$env:COOKIE_SECURE = 'false'

Set-Location backend
go run ./cmd/server migrate
go run ./cmd/server seed
$env:ADMIN_USERNAME = 'owner'
$env:ADMIN_NICKNAME = '管理员'
$taskAdminPassword = Read-Host '管理员密码' -MaskInput
$taskAdminPassword | go run ./cmd/server create-admin
Remove-Variable taskAdminPassword
go run ./cmd/server serve
```

另开终端，在项目根目录运行 `npm run dev:admin`，访问 `http://localhost:5182/admin/`。管理端由 Vite 代理访问 8080 上的 API。首次管理员没有默认密码；通过维护命令创建。密码不从命令行参数读取，也不写入仓库。

此次开发机器的 Go 工具链位于项目忽略目录 `.tools/go/`。本机专用数据库、启动参数和随机生成的管理账号也只放在忽略目录。可用 `scripts/backend.ps1 -Local -Command serve` 启动这套本地环境，账号见 `.tools/local-admin.json`。其他机器按上面通用流程初始化，不依赖这些本机文件。

## 检查

```powershell
Set-Location backend
# 通过 TEST_DATABASE_URL 显式指定专用测试数据库；集成测试在该库中创建随机独立 schema。
$env:TEST_DATABASE_URL = 'postgres://测试用户:URL编码后的密码@127.0.0.1:5432/测试数据库?sslmode=disable'
go test -count=1 -v ./...
go vet ./...
```

未设置 TEST_DATABASE_URL 时，集成测试显示 SKIP，不能据此声称数据库验收通过。测试结束只删除自己创建的随机 schema，不清空用户已有表。

项目根目录运行 `npm run build`、`npm run build:admin`、现有规则检查。浏览器验收：启动 API 和管理端、准备本地管理员凭据后运行 `node scripts/backend-admin-check.mjs`；可用 ADMIN_CREDENTIALS_FILE 指向独立凭据文件，输出不包含密码。

## 当前模块

- cmd/server：serve、migrate、seed、create-admin。
- internal/config：明确的环境配置、来源校验与公开监听约束。
- internal/auth：Argon2id 密码、随机会话、哈希存储与 CSRF。
- internal/store：事务、迁移校验、会话、管理变更、共享草稿、不可变发布版本、图片与引用保护。
- internal/content：配置模型、行为模板和引用校验、图片验证/规范化与预览图。
- internal/httpapi：当前 HTTP v1 路由，字段、权限、速率与请求体限制。
- migrations：已发布迁移内容不可修改，后续更改新增编号文件。
- seed：从现有前端导出的不可变初始目录。
- testdata：10 组原型开局数据及 60 个前端文件的 SHA-256 基线。复杂结算对照用例在规则迁移时扩充。

接口说明见 ../contracts/README.md，开发状态见 ../docs/Go后端开发进度.md。

## Linux 部署文件

deploy/linux 中已提供多阶段 Dockerfile、Compose、Caddy 和环境示例。此批完成 Linux amd64 二进制交叉编译；当前开发机器没有 Docker，容器构建、真实域名 HTTPS 与 Linux 运行验收尚未执行。

在目标服务器完成域名指向、准备随机数据库密码后：

```bash
cd deploy/linux
cp .env.example .env
# 编辑 .env：站点、PUBLIC_ORIGIN、数据库密码及匹配的连接串。
docker compose build
docker compose up -d db
docker compose run --rm api migrate
docker compose run --rm api seed
export ADMIN_USERNAME=owner ADMIN_NICKNAME=管理员
read -r -s -p '管理员密码: ' task_admin_password
printf '\n'
printf '%s\n' "$task_admin_password" | docker compose run --rm -T -e ADMIN_USERNAME -e ADMIN_NICKNAME api create-admin
unset task_admin_password
docker compose up -d api web
```

反向代理提供同源的游戏、/admin/ 与 /api/；数据库和 API 没有宿主机公网端口映射。发布包中的游戏此时仍是单机版，后续实时房间与规则迁移完成后才能多人同局。

数据库卷是唯一持久化账号数据来源，初始化命令不自动清库。内容导入重复执行不会覆盖现有发布指针；同一初始版本 ID 对应内容变化时拒绝覆盖。
