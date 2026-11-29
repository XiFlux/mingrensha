# 当前已实现的 HTTP v1 契约

账号类型见 `account.ts`，公开玩家名片与好友类型见 `social.ts`。五人账号房的个人视图、指令和回执见 `room.ts`；2v2／斗地主邀请桌的视图见 `src/salon/online/types.ts`。房间使用范围见[合并版说明](../docs/Go合并版.md)。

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
| GET /health/ready | 公开 | 数据库、001—008迁移和初始目录就绪；停机期间503。首次初始化前仍可200，以便提供初始化流程 |

## 邀请桌

邀请桌界面开放 2v2（`team4`）和斗地主（`landlord3`）。独立牌桌服务与主服务都通过 `backend/internal/salonroom/` 承载以下接口。房间存于进程内，服务重启后失效。

| 方法与路径 | 请求和响应 |
| --- | --- |
| GET /api/health | 返回牌桌协议版本及服务状态 |
| POST /api/rooms | 提交 `name`、`mode`；创建后返回席位 `token` 与本人 `room` |
| POST /api/rooms/{code}/join | 提交 `name`，在等待阶段加入并取得自己的凭证和视图 |
| GET /api/rooms/{code} | 提供席位 Bearer 凭证读取个人视图，`If-None-Match` 命中当前版本时返回 304 |
| POST /api/rooms/{code} | 携带同一席位的 Bearer 凭证，与 `command`、`version` 等字段；牌局动作使用 `command="action"` 和 `action` |

每个浏览器会话保存自己的席位凭证。邀请链接只含模式和房号，加入者取得新席位。版本冲突返回 409，客户端重新拉取个人视图。离席与投降的版本处理见 `backend/internal/salonroom/room.go`。房间结算对当前决策窗口和目标再次校验；响应中的 `state` 来自该席位的投影。

## 五人账号房

所有路由要求有效会话；POST另需CSRF。房间号只是邀请定位符，不授予读取其他玩家私人状态的权限。自己的活动座位唯一。REST读取与SSE均返回同一个显式RoomView，客户端不接收完整Room快照。

| 方法与路径 | 请求 / 响应 |
| --- | --- |
| GET /api/v1/rooms/current | code：当前活动房号，无房间时空字符串 |
| GET /api/v1/rooms | rooms：公开且未关闭的房间，按更新时间倒序；仅code/host昵称/members人数/status/hasPassword，不含密码或私人状态 |
| POST /api/v1/rooms | commandId(UUID)、private(缺省false)、ruleset(见下文)、password(选填4—64 UTF-8字节)：创建；相同ID重试恢复同一房间，不更改原设置；返回RoomView |
| GET /api/v1/rooms/{code}/preview | version、status、matchId、hasPassword，仅供加入时进行版本校验和密码提示 |
| GET /api/v1/rooms/{code} | 仅已占座玩家可读取自己的RoomView |
| POST /api/v1/rooms/{code}/commands | RoomCommand；join可额外带password（不属于持久化指令）；返回view、appliedVersion、duplicate |
| GET /api/v1/rooms/{code}/events | SSE：view事件携带完整个人视图，10秒心跳，原生EventSource重连；同账号后连接替换旧流 |

新版客户端默认在创建请求发送 `ruleset="salon"`，得到 `engine="salon-v4"` 的五人正式房；`ruleset="packages"` 或省略字段时沿用角色包规则。非法规则值返回 400 `INVALID_RULESET`。已经开始的房间从快照恢复原引擎。

正式房开局后，视图的 `salon` 为按本人席位投影的牌桌状态，`salonActor`、`salonClock` 在有对应决策者或计时时提供。客户端用 `kind="action"`，在 `action` 字段提交正式牌桌动作，并携带原账号房的 `commandId`、`expectedVersion` 和 `matchId`。服务端按当前账号定位席位，再检查时限、动作字段和决策窗口。旧引擎的 `respond`／`decide` 继续使用原有提示标识。

RoomView.preparation为gathering/choosing（旧进行中快照可为空）。gathering只接受ready切换准备，人数不足五人也可准备，不分配身份、不接受choose/confirm；五人在线且全部准备后分配身份、生成matchId并转入choosing。choosing接受choose选择唯一角色、confirm确认该选择，修改选择会清除本人confirmed；不接受ready。所有玩家在线且confirmed=true后自动发牌，不因单纯选中角色而开局。Member.ready表示等待阶段已准备，confirmed表示选角已确认。重新连接保留分配；选角阶段有人离开/超时会清空旧身份、选角、准备与确认，返回等待室。旧版本等待快照在新程序启动时重置为新流程，进行中快照不改动。

等待室共用 join/ready/choose/confirm/leave。历史引擎的对局指令包括 play/respond/pass/discard/end，其中对提示的响应使用 promptId。start 仍须全员在线并确认角色，界面在确认后自动开局。指令信封带 commandId、expectedVersion、matchId。身份来源为服务端会话，不能提交actor或手牌对象。403 ROOM_PASSWORD需重新输入房间密码；409 ROOM_STALE需刷新；401需重新登录；429需等待。网络结果不确定时重试原commandId和原参数，不能重新生成ID冒充同一次操作。terminated事件的replaced/unauthenticated原因用于停止旧页面重连；浏览器报告离线时主动关闭旧流、恢复网络后新建流；普通网络断开仍自动重连并取完整视图，不依赖Last-Event-ID补齐历史。

## 玩家与好友（v0.1.4）

user新增uid（字符串，10000000—99999999），由数据库生成并永久绑定；内部id仍为原UUID。不接受客户端指定uid。已有玩家和管理员在005迁移中自动补齐，重复迁移不改变UID。公开名片与搜索结果刻意使用单独类型，不包含用户名、内部id、权限、状态、IP、密码或会话信息。

| 方法与路径 | 权限 | 请求/响应 |
| --- | --- | --- |
| GET /api/v1/players/{uid} | 公开 | player: uid、nickname、createdAt；不存在/封禁账号404，IP限速120次/分钟 |
| GET /api/v1/players | 已登录 | kind=nickname/uid、q=完整昵称/8位UID、limit=1..50（缺省20）、offset=0..100000；items含公开名片和relationship，另有total/limit/offset；每账号60次/分钟 |
| GET /api/v1/friends | 已登录 | kind=accepted/incoming/outgoing（缺省accepted）；同上分页；items含公开名片、relationship及updatedAt，隐藏封禁玩家 |
| POST /api/v1/friends/{uid} | 已登录及CSRF | action=request/accept/reject/cancel/remove；返回relationship；每账号30次/分钟 |

relationship为self/none/outgoing/incoming/friends。request重复发送幂等；交叉申请仍保持原申请方向，不自动同意；accept/reject只允许接收方，cancel只允许发起方，remove允许任一好友解除双向关系。唯一有序账号对约束防止并发重复，所有状态变更在数据库事务内完成。不能添加自己或封禁玩家。无关玩家不能处理他人申请。状态不符409 FRIEND_STATE_CHANGED；格式错误400 INVALID_UID/INVALID_SEARCH/INVALID_KIND/INVALID_ACTION/INVALID_PAGE；自己添加400 SELF_FRIEND；目标不可用404 PLAYER_NOT_FOUND。

同源名片地址 `/?player={uid}` 只表达目标玩家，不包含凭据、不自动发送申请；访客登录后保留目标页面，再由本人明确发申请或同意。分享使用系统分享功能，不支持时复制链接；UID可单独复制。好友页提供刷新按钮，不引入WebSocket、推送服务或聊天。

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

牌组的kind引用卡牌定义id；卡牌kind/behaviorKey引用现有行为模板。这两种标识不能混淆。角色包房创建时固定已发布目录。正式角色池与图鉴使用内置 Go 定义，本地正式牌桌通过 Go/Wasm 结算。

v0.1.5.8 角色包接口（唯一管理员；写入仍需CSRF）：

| 方法与路径 | 请求/响应 |
| --- | --- |
| GET /api/v1/admin/character-packages/capabilities | 格式、能力、可配置参数、模式支持与大小限制 |
| GET /api/v1/admin/character-packages | 已上传原始包版本元数据 items |
| POST /api/v1/admin/character-packages/import | multipart：file、revision、reason、可选replaceId；返回draft、package、duplicate；新角色默认停用 |
| GET /api/v1/admin/character-packages/{id}/export?source=draft | 下载带素材与当前配置的单角色包，使用新导出身份与origin |
| GET /api/v1/admin/character-packages/{id}/export?source=version&version=...&packageId=... | 下载精确的原始上传版本 |
| GET /api/v1/admin/character-packages/export-all?source=draft | 下载含各独立角色ZIP的集合包，首版不支持集合直接上传 |

导入/导出共享一个处理槽，忙时429 BUSY。ZIP校验失败422 INVALID_CHARACTER_PACKAGE，同ID/version不同内容409；重复原包返回duplicate，不覆盖后续编辑。使用角色包的房间引擎为 identity5-packages-v3，兼容旧 v1/v2；room.ts增加activeSkills/currentForm/skillActions/decision.title，角色带packageRef与presentation。角色模式配置在content.ts定义。

登录也返回connection。真实IP/协议仅在TCP对端命中TRUSTED_PROXIES时解析X-Forwarded-For/Proto；否则忽略转发头。request_id由可信代理提供或服务端生成，在响应X-Request-ID和JSON日志中关联。没有添加跨域CORS或把token存入localStorage。

一次性密码重置、主动踢出会话独立接口尚未实现。实时房间接口见上文。


v0.1.5.2：room.ts新增skills-v2引擎、个人技能decision、公开事件序号、桌面牌与装备/标记投影；skill/decide命令使用原commandId、expectedVersion、matchId和promptId验证。私密查看牌只发送给当前决策者；摸牌和暗置事件不带牌面/内部ID。旧basic-v1继续使用prompt，前端分支兼容。


v0.1.5.3：个人decision新增可选的selectableCardIds，仅当前响应者可见，空数组表示没有合法牌；save的target表示实际濒死角色。角色快照可携带公开brief/faction供角色卡显示，旧快照缺省不补写。
