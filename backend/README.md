# Go 后端 · 账号与内容管理

当前实现：Go HTTP服务、PostgreSQL迁移、首次部署唯一管理员、注册登录/登出/改密、可撤销会话、玩家查询与昵称/封禁管理、操作记录及独立管理端。主页账号入口和初始化窗口沿用原有风格，游戏仍运行现有单机规则。

v0.1.4新增005迁移：随机唯一8位公开UID、新老账号补齐、玩家公开名片、按完整昵称或UID查询、好友申请与同意/拒绝/撤回/解除。公开类型与私有User分离；关系落库、分页、请求限流、事务并发与CSRF校验，不引入额外中间件。类型和路由见 ../contracts/social.ts 与 ../contracts/README.md。

第二批已加入卡牌/角色草稿编辑、牌组配置、PNG/JPEG上传、数据库图片存储、目录发布与回滚。使用步骤和边界见 ../docs/内容管理使用说明.md。房间、WebSocket、Go 规则结算及游戏消费发布目录仍待后续开发。

## 本地启动

需要 Go 1.26 或以上版本、PostgreSQL 和项目已有 Node.js 依赖。此次本地校验使用 Go 1.27.3；依赖由 go.mod/go.sum 固定。

在项目根目录先运行 `npm run export:backend` 生成目录与迁移对照数据。脚本只读取现有前端，不修改其定义。

启动数据库后，按 backend/.env.example 设置环境变量。Go 不会自动读取 .env 文件。PowerShell 示例：

```powershell
$env:DATABASE_URL = 'postgres://用户名:URL编码后的密码@127.0.0.1:5432/数据库名?sslmode=disable'
$env:PUBLIC_ORIGIN = 'http://localhost:5180'
$env:HTTP_ADDR = '127.0.0.1:8080'
$env:COOKIE_SECURE = 'false'
$env:REGISTRATION_OPEN = 'true'
$env:TRUSTED_PROXIES = '127.0.0.1/32'
$env:APP_ROOT = (Get-Location).Path
$env:UPLOAD_DIR = 'data/uploads'

Set-Location backend
go run ./cmd/server migrate
go run ./cmd/server seed
go run ./cmd/server serve
```

另开终端，在项目根目录运行 `npm run dev`，主站访问 `http://localhost:5180/`，管理端访问 `http://localhost:5180/admin/`。同一个Vite站点代理访问8080的API，无需跨域。首次访问填写服务器私有文件 `data/initial-setup.key` 的密钥并创建唯一管理员；也可在INITIAL_SETUP_TOKEN环境变量中指定32至128字节密钥。完成后不再弹出初始化。普通玩家从主站注册登录，后台只允许管理员使用；在「账号设置」改密会使管理员旧会话全部失效。

此次开发机器的 Go 工具链位于项目忽略目录 `.tools/go/`。本机专用数据库、启动参数和随机生成的管理账号也只放在忽略目录。可用 `scripts/backend.ps1 -Local -Command serve` 启动这套本地环境，账号见 `.tools/local-admin.json`。其他机器按上面通用流程初始化，不依赖这些本机文件。

仅需独立管理端时仍可运行 `npm run dev:admin`，并用 `scripts/backend.ps1 -Local -PublicOrigin http://localhost:5182` 启动匹配Origin的API。默认推荐上述5180同源入口。开发时更换API端口可给Vite设置DEV_API_ORIGIN，生产仍使用Nginx同源反代。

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
- internal/bootstrap：私有的一次性部署密钥，不写入日志，初始化完成后删除。
- internal/config：明确的环境配置、来源校验与公开监听约束。
- internal/auth：Argon2id 密码、随机会话、哈希存储与 CSRF。
- internal/store：事务、迁移校验、会话、管理变更、共享草稿、不可变发布版本、图片与引用保护。
- internal/content：配置模型、行为模板和引用校验、图片验证/规范化与预览图。
- internal/httpapi：当前 HTTP v1 路由，字段、权限、速率与请求体限制。
- migrations：已发布迁移内容不可修改，后续更改新增编号文件。
- seed：从现有前端导出的不可变初始目录。
- testdata：10 组原型开局数据及 60 个前端文件的 SHA-256 基线。复杂结算对照用例在规则迁移时扩充。

接口说明见 ../contracts/README.md，开发状态见 ../docs/Go后端开发进度.md。

## 宝塔部署与真实IP

正式部署见 ../deploy/baota/DEPLOY.md，使用系统Nginx、既有PostgreSQL及www运行的start.sh/stop.sh，不使用容器。Go仅接受回环监听；HTTP_ADDR/PORT冲突报错。生产配置从环境变量读取，脚本负责source私有.env。

TRUSTED_PROXIES明确指定可信代理CIDR；只有可信TCP对端的X-Forwarded-For/Proto有效，客户端IP用于限流、请求和登录日志，并由登录及GET /me返回自身connection信息。Nginx应覆盖XFF为remote_addr，不能把用户传入值原样当作真实IP。

上传图片存于UPLOAD_DIR下的private/public，保留旧API和数据库兼容副本；assets-migrate负责哈希校验与重复迁移。backup/restore子命令调用已有pg_dump/pg_restore，密码不进入进程参数；restore必须显式confirm-data-loss，并在停止服务及保存目标备份后使用。

程序支持serve、migrate、seed、create-admin、select-admin、assets-migrate、backup、restore。create-admin仅在尚未初始化时可用；select-admin --confirm-role-changes仅用于004迁移前的旧多管理员选择，不能替换已初始化的管理员。详细升级步骤见宝塔部署文档。目标源码构建使用Go1.26.8、Node22.22.1；本地测试工具链信息见测试报告，不把交叉编译当成Linux实机验收。
