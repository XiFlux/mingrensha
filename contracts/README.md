# 当前已实现的 HTTP v1 契约

账号类型见 account.ts。管理端直接引用这些类型；后端响应通过真实 PostgreSQL 集成测试验证。实时房间与游戏命令协议尚待规则迁移阶段实现。

所有写请求使用 application/json。浏览器使用同站 HttpOnly 会话 Cookie；登录和 GET /me 返回 csrfToken，已登录写操作必须在 X-CSRF-Token 请求头中携带该值。跨站 Origin 被拒绝，接口不开放跨站 CORS。错误体统一为 `{ "error": { "code": "...", "message": "..." } }`。

| 方法与路径 | 权限 | 请求/响应 |
| --- | --- | --- |
| POST /api/v1/auth/register | 未登录 | username、nickname、password；201 返回 user；不会自动登录 |
| POST /api/v1/auth/login | 未登录 | username、password；返回 user、csrfToken，并设置 Cookie |
| GET /api/v1/me | 已登录 | 当前 user、csrfToken |
| POST /api/v1/auth/logout | 已登录及 CSRF | 空对象；撤销当前会话并删除 Cookie |
| POST /api/v1/auth/password | 已登录及 CSRF | currentPassword、newPassword；成功撤销该玩家全部会话 |
| GET /api/v1/admin/users | 系统管理员 | q、limit=1..100、offset=0..100000；返回 items、total、limit、offset |
| PATCH /api/v1/admin/users/{id} | 系统管理员及 CSRF | nickname/role/status 至少一项，reason 必填；返回 user；权限或状态变化撤销目标玩家会话 |
| GET /api/v1/catalog/current | 公开 | 返回带 id、schemaVersion 的初始目录，支持 ETag 条件读取 |
| GET /health/live | 公开 | 进程存活 |
| GET /health/ready | 公开 | 数据库、基础迁移和初始目录就绪；尚未覆盖未来房间/规则引擎的就绪状态 |

用户名统一为小写，3—32 位 ASCII 字母数字或下划线；昵称 1—32 个 Unicode 字符；密码 10—128 UTF-8 字节。注册接口不接受 role/status 等额外字段。权限字段只允许 player、content_admin、system_admin；状态只允许 active、banned。

主要错误码：UNAUTHENTICATED、INVALID_CREDENTIALS、FORBIDDEN、CSRF_DENIED、ORIGIN_DENIED、INVALID_JSON、JSON_REQUIRED、INVALID_FIELDS、USERNAME_TAKEN、REGISTRATION_CLOSED、RATE_LIMITED、BUSY、USER_NOT_FOUND、LAST_ADMIN、STATE_CHANGED、CATALOG_NOT_READY、INTERNAL。客户端按错误码判断，message 用于显示。

此批尚无卡牌编辑/上传、一次性密码重置、主动踢出会话独立接口或实时房间接口，前端不展示对应可点击入口。
