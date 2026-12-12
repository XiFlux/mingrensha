# 当前已实现的 HTTP v1 契约

账号类型见 `account.ts`，公开玩家名片与好友类型见 `social.ts`。各联机模式的个人视图、指令和回执见 `room.ts`。房间使用范围见[合并版说明](../docs/Go合并版.md)。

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

## 多人账号房

正式房的个人视图将技能语音与铭牌事件放在 `salon.skillCues`。旧网页只读取 `salon.boardCues`；新版网页将两组事件按原始 ID 合并。旧快照中仅有花色和双方数量的【隐恻】事件可直接展示结果。

房间关闭时，SSE 最终视图和离场回执均返回 `status="closed"`、`self=-1`、`log=[]`。客户端返回联机大厅；若离场回执丢失，可用原指令 ID 重试。

所有路由要求有效会话；POST另需CSRF。房间号只是邀请定位符，不授予读取其他玩家私人状态的权限。自己的活动座位唯一。REST读取与SSE均返回同一个显式RoomView，客户端不接收完整Room快照。

| 方法与路径 | 请求 / 响应 |
| --- | --- |
| GET /api/v1/rooms/current | code：当前活动房号，无房间时空字符串 |
| GET /api/v1/rooms | rooms：公开且未关闭的房间，按更新时间倒序；含code/host昵称/members人数/mode/capacity/status/hasPassword，不含密码或私人状态 |
| POST /api/v1/rooms | commandId(UUID)、private(缺省false)、mode(缺省identity5)、ruleset(见下文)、password(选填4—64 UTF-8字节)：创建；相同ID重试恢复同一房间，不更改原设置；返回RoomView |
| GET /api/v1/rooms/{code}/preview | version、status、matchId、hasPassword，仅供加入时进行版本校验和密码提示 |
| GET /api/v1/rooms/{code} | 仅已占座玩家可读取自己的RoomView |
| POST /api/v1/rooms/{code}/commands | RoomCommand；join可额外带password（不属于持久化指令）；返回view、appliedVersion、duplicate |
| GET /api/v1/rooms/{code}/events | SSE 的 view 事件默认携带个人视图，每 10 秒心跳，支持原生 EventSource 重连，同账号后连接替换旧流，在线状态不变且无其他状态变化时保留房间版本 |

正式房可在 SSE 地址追加 `?characterRefs=1`，每次新连接和重连的首帧仍带完整的 `characters`。普通 POST 命令可用 `X-MRS-Character-Ref` 请求头声明已有的角色表，值为 `v1:<code>:<catalogId>:<mode>:<salonRulesDigest>`。引用匹配时，后续 SSE 视图和命令回执可用 `characters: null` 复用这份列表，`[]` 仍表示空列表。角色表只在当前连接或发出该命令时的视图内复用，缓存失配时客户端重新读取完整视图。恢复回执时保留原命令编号及版本。未协商、新建、加入、查询和关闭房间沿用原有格式。协商信息不进入命令体或幂等校验。

新版客户端默认在创建请求发送 `ruleset="salon"`，得到 `engine="salon-v4"` 的正式房。支持 `identity5`、`team4`、`landlord3`，人数分别为 5、4、3；`ruleset="packages"` 或省略字段时沿用五人角色包规则。非法规则值返回 400 `INVALID_RULESET`。已经开始的房间从快照恢复原引擎。

正式房开局后，视图的 `salon` 为按本人席位投影的牌桌状态，`salonActor`、`salonClock` 在有对应决策者或计时时提供。客户端用 `kind="action"`，在 `action` 字段提交正式牌桌动作，并携带原账号房的 `commandId`、`expectedVersion` 和 `matchId`。服务端按当前账号定位席位，再检查时限、动作字段和决策窗口。旧引擎的 `respond`／`decide` 继续使用原有提示标识。

当本席视图返回 `localSelection: true` 时，玩家可以在浏览器内选牌和依次选目标。提交出牌或其他后续动作时，同一条 `kind="action"` 指令可带 `selection: {cardId, targets}`，无目标时传空数组。服务端在同一版本和决策窗口内验证牌的归属，逐个验证目标，再执行最终动作。全部通过后只增加一个房间版本，失败时整条指令作废。未收到该字段、已有服务端选牌或处于特殊决策窗口时沿用原有逐步指令。客户端仅预播操作反馈，牌的消耗、伤害和技能结算均以服务端视图为准。

v0.1.5.16 起，`salon-v4` 席位视图可以携带 `prediction`。客户端需要识别其 `schema`、`revision` 和 `catalogId`，并在本席当前 `windowId` 内使用指定的 `draft`。普通响应、无懈与弃牌在确认时将 `decisionSelection: {windowId, cardIds}` 和最终动作一起发送。服务端验证每张牌及最终动作后一次提交。未识别的预测版本或未开放的窗口继续使用服务器逐步选牌。

开启装备预览时，客户端可用 Go/Wasm 预估装备槽及攻击范围。服务端在完整状态上独立计算，把本席的范围写入 `predictionFacts.attackRange`。同一条已处理命令的回执为 `receipt: {matchId, commandId, appliedVersion}`，可从本人 HTTP 结果或 SSE 视图取得。客户端根据命令编号和应用版本解除等待，并保留较新的视图。其他席位的视图不含本席回执。

2v2 和斗地主按相应人数入座，房主可在等待时用 `bots` 补足电脑或用 `removeBot` 移除一个。就绪后按模式顺序选角，个人视图只提供本席可选候选。进行中用 `surrender` 和布尔字段 `vote` 表决投降，同阵营存活真人一致同意后结束。主动 `escape` 交由电脑接管；结算后房主可 `rematch`。选角、投票和操作均使用相同的事务回执与 SSE。

五人房的 RoomView.preparation为gathering/choosing（旧进行中快照可为空）。gathering只接受ready切换准备，人数不足五人也可准备，不分配身份、不接受choose/confirm；五人在线且全部准备后分配身份、生成matchId并转入choosing。choosing接受choose选择唯一角色、confirm确认该选择，修改选择会清除本人confirmed；不接受ready。所有玩家在线且confirmed=true后自动发牌，不因单纯选中角色而开局。Member.ready表示等待阶段已准备，confirmed表示选角已确认。重新连接保留分配；选角阶段有人离开/超时会清空旧身份、选角、准备与确认，返回等待室。旧版本等待快照在新程序启动时重置为新流程，进行中快照不改动。

等待室共用 join/ready/choose/confirm/leave。历史引擎的对局指令包括 play/respond/pass/discard/end，其中对提示的响应使用 promptId。start 仍须全员在线并确认角色，界面在确认后自动开局。指令信封带 commandId、expectedVersion、matchId。身份来源为服务端会话，不能提交actor或手牌对象。403 ROOM_PASSWORD需重新输入房间密码；409 ROOM_STALE需刷新；401需重新登录；429需等待。网络结果不确定时重试原commandId和原参数，不能重新生成ID冒充同一次操作。terminated事件的replaced/unauthenticated原因用于停止旧页面重连；浏览器报告离线时主动关闭旧流、恢复网络后新建流；普通网络断开由 EventSource 自动重连。若网关短暂返回 502 等错误并关闭流，客户端以 1 至 8 秒退避重新读取本席视图、订阅 SSE。会话失效、房间已关闭或同账号替换连接时停止重试。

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

`salon-v4` 的 `salon.publicVolleyCharge` 是可选公开投影。蓄力时给出发动席位 `pid`、剩余火球 `count`、每枚伤害 `damage`、随机标志 `random` 和阶段 `offer` 或 `aim`，结束时为 `null`。可选目标只出现在决策者的 `skillPrompt.options` 中。挽尊的 `seal` 事件用 `pid` 表示贡献者，可选 `source` 表示收件人。

## 正式配置工作台

以下接口使用管理员会话。写操作携带 CSRF 令牌，按草稿修订号提交。冲突返回 409，前端保留表单。正式玩法以 `baseRules` 和 `salonCharacters` 为准；旧的 `/admin/catalog/cards|characters|decks` 继续编辑兼容配置。

| 接口（均在 `/api/v1` 下） | 请求与返回 |
| --- | --- |
| `GET /admin/catalog/draft`、`GET /admin/character-packages/capabilities` | 前者返回草稿与修订号；历史内置角色回退以 `legacySalon` 标出。后者返回 `formalModes`，实际可选模式还须出现在草稿的玩法配置中。 |
| `PUT /admin/formal/cards/{id}` | 传 `revision / reason / item`。游戏牌字段与可执行效果成对写入，返回新草稿。从已支持的摸牌锦囊模板新建时，在 item 中传 copyFrom，路径中的 id 为新牌标识。 |
| `PUT /admin/formal/modes/{id}` | 保存牌堆配方、起手与身份配比；创建模式专用牌堆时一次提交复制与绑定。 |
| `POST /admin/workbench/preview` | 只传 `revision` 做发布预检；另传 `trial` 时从该草稿开独立测试桌。支持 `mode / platform / seed / characters`，可附 `play.hands / health / targets`。返回发牌结果、实际响应席位、体力和日志，席位从 0 起算。 |
| `GET /admin/catalog/migration?source=…`、`POST /admin/catalog/migration` | 预览所选发布版或当前草稿里的旧配置。提交 `revision / source / reason / keys` 只写入勾选项。 |
| `GET /admin/catalog/release-diff?base=…` | 分别返回规则、表现、下载资源及受影响模式的差异。 |

角色与独立皮肤原包的读取、派生、导出与上游合并见[正式角色包管理与恢复](../docs/正式角色包管理与恢复.md)。发布和回滚沿用现有接口。草稿试打使用相同目录和 Go 规则；线上账号房以及离线存档仍使用开局锁定的版本。
