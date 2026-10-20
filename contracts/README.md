# 当前已实现的 HTTP v1 契约

账号类型见 account.ts。管理端直接引用这些类型；后端响应通过真实 PostgreSQL 集成测试验证。实时房间与游戏命令协议尚待规则迁移阶段实现。

除图片上传使用 multipart/form-data，其余写请求使用 application/json。浏览器使用同站 HttpOnly 会话 Cookie；登录和 GET /me 返回 csrfToken，已登录写操作必须在 X-CSRF-Token 请求头中携带该值。跨站 Origin 被拒绝，接口不开放跨站 CORS。错误体统一为 `{ "error": { "code": "...", "message": "..." } }`。

| 方法与路径 | 权限 | 请求/响应 |
| --- | --- | --- |
| GET /api/v1/setup | 公开 | required：是否尚未创建管理员；不返回部署密钥或管理员资料 |
| POST /api/v1/setup | 未初始化且部署密钥正确 | setupToken、username、nickname、password；201创建唯一管理员，初始化后永久409 SETUP_COMPLETE |
| POST /api/v1/auth/register | 未登录 | username、nickname、password；201 返回 user；不会自动登录 |
| POST /api/v1/auth/login | 未登录 | username、password；返回 user、csrfToken，并设置 Cookie |
| GET /api/v1/me | 已登录 | 当前 user、csrfToken、connection.ip/protocol（调用者自身连接信息） |
| POST /api/v1/auth/logout | 已登录及 CSRF | 空对象；撤销当前会话并删除 Cookie |
| POST /api/v1/auth/password | 已登录及 CSRF | currentPassword、newPassword；成功撤销该玩家全部会话 |
| GET /api/v1/admin/users | 系统管理员 | q、limit=1..100、offset=0..100000；返回 items、total、limit、offset |
| PATCH /api/v1/admin/users/{id} | 唯一管理员及CSRF | nickname/status和reason；兼容未变更的role，变更角色或封禁管理员返回409；状态变化撤销目标玩家会话 |
| GET /api/v1/catalog/current | 公开 | 返回带 id、schemaVersion 的初始目录，支持 ETag 条件读取 |
| GET /health/live | 公开 | 进程存活 |
| GET /health/ready | 公开 | 数据库、001—004迁移和初始目录就绪；停机期间503。首次初始化前仍可200，以便提供初始化流程 |

用户名统一为小写，3—32位ASCII字母数字或下划线；昵称1—32个Unicode字符；密码10—128 UTF-8字节。普通注册只创建player，不接受role/status。只有首次初始化能创建唯一system_admin，之后不能增设管理员或更换身份；管理员不能删除、降权、封禁或修改用户名。昵称及密码仍可修改。状态只允许active/banned；玩家注册受REGISTRATION_OPEN控制，管理员初始化不受此开关影响，初始化前普通注册返回503 SETUP_REQUIRED。

主要错误码：UNAUTHENTICATED、INVALID_CREDENTIALS、FORBIDDEN、CSRF_DENIED、ORIGIN_DENIED、INVALID_JSON、JSON_REQUIRED、INVALID_FIELDS、USERNAME_TAKEN、REGISTRATION_CLOSED、RATE_LIMITED、BUSY、USER_NOT_FOUND、ADMINISTRATOR_PROTECTED、SETUP_REQUIRED、SETUP_COMPLETE、INVALID_SETUP_TOKEN、STATE_CHANGED、CATALOG_NOT_READY、INTERNAL。客户端按错误码判断，message用于显示。

## 内容管理（第二批）

类型定义见content.ts。以下admin接口均只允许active的唯一system_admin，写操作还要求CSRF。所有变更在事务中再次检查角色和状态。004迁移将旧content_admin保留为普通玩家并撤销其旧会话。

| 方法与路径 | 请求/响应 |
| --- | --- |
| GET /api/v1/admin/catalog/draft | revision、baseReleaseId、document、updatedAt、hasChanges；首次从当前版本初始化 |
| GET /api/v1/admin/catalog/templates | 只读基线模板，提供受支持行为与技能 |
| POST /api/v1/admin/catalog/cards 或 characters | revision、reason、item（完整定义）；201返回新草稿 |
| PUT /api/v1/admin/catalog/cards/{id} 或 characters/{id} | revision、reason、item（完整定义）；标识不可修改；返回新草稿 |
| PUT /api/v1/admin/catalog/decks/{basic或junzheng} | revision、reason、item（完整牌组数组）；返回新草稿 |
| POST /api/v1/admin/catalog/publish | revision、reason；验证并原子发布，返回同步后的草稿 |
| GET /api/v1/admin/catalog/releases | items，最近100个不可变版本及current状态 |
| POST /api/v1/admin/catalog/rollback | revision、reason、releaseId；有未发布变更时拒绝；返回同步后的草稿 |
| POST /api/v1/admin/catalog/discard | revision、reason；明确放弃整批草稿，恢复当前发布版本，不改变公开目录 |
| GET /api/v1/admin/assets | 最近100个图片元数据，不返回二进制 |
| POST /api/v1/admin/assets | multipart单个file字段，PNG/JPEG≤5 MB；201返回asset和path |
| DELETE /api/v1/admin/assets/{sha256} | reason；任何草稿/历史版本引用时拒绝 |
| GET /api/v1/assets/{sha256}（及 /thumbnail） | 发布图片307跳转到/uploads哈希文件，由Nginx直出；未发布图片仅唯一管理员可读，其他人404 |

保存草稿/发布/回滚以 revision 防止覆盖，冲突为409 REVISION_CONFLICT。格式错误400 INVALID_JSON；内容校验失败422 INVALID_CONTENT；图片无效422 INVALID_IMAGE；上传超限413 IMAGE_TOO_LARGE；图片引用保护409 ASSET_REFERENCED；不存在404 CONTENT_NOT_FOUND。图片处理最多并发2个请求，超出返回429 BUSY。

牌组的kind引用卡牌定义id；卡牌kind/behaviorKey引用现有行为模板。这两种标识不能混淆。原单机游戏尚未消费当前发布目录。

登录也返回connection。真实IP/协议仅在TCP对端命中TRUSTED_PROXIES时解析X-Forwarded-For/Proto；否则忽略转发头。request_id由可信代理提供或服务端生成，在响应X-Request-ID和JSON日志中关联。没有添加跨域CORS或把token存入localStorage。

一次性密码重置、主动踢出会话独立接口和实时房间接口仍未实现。
