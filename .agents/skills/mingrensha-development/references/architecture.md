# 架构与数据流

以下路径相对仓库根目录。适用于定位代码、评估改动影响；不替代实现和规则文件。

## 产品与入口

《名人杀 · 海上暗局》是民国上海赌场题材的浏览器卡牌游戏。主站使用 React、TypeScript、Vite，三维牌桌由 Three.js / React Three Fiber 呈现；服务端为 Go，持久化为 PostgreSQL。

网页从 `index.html` 进入 `src/salon/bootstrap.ts`。生产主站和管理端先用 `src/art/bootstrap.ts` 准备本页绑定的媒体清单，再动态导入原入口。游戏入口 `src/salon/main.tsx` 安装样式、音效和墨水遮罩，通过 `LocalEngineBoundary` 加载 Wasm 后挂载 `src/salon/App.tsx`。开发服务器和 Windows 便携包直接读取随包文件。App 管理大厅、选角、图鉴、玩家和好友页面，并按需加载牌桌。

| 入口 | 可复现的地址参数 |
| --- | --- |
| 离线选角 | `?mode=identity5&seed=123`、`?mode=identity8&seed=123`、`?mode=team4&seed=8`、`?mode=landlord3&role=farmer` |
| 固定试演 | `?mode=demo6` 进入六人演示，`?mode=caiyp` 进入蔡元培试演；宋美龄试演入口为 `?mode=song`，角色 ID 为 `songml` |
| 多人账号房 | `?view=online`；`table=team4` 或 `table=landlord3` 选择模式，`room` 为六位数字房号 |

## 本地对局

```text
src/salon/ui/GameScreen.tsx
  → src/salon/game/reducer.ts 与 src/salon/native.ts
  → src/local-engine/client.ts → backend/cmd/localwasm/main.go
  → backend/internal/localgame/current/
```

正式牌桌的动作、状态和调用类型位于 `src/salon/game/`。`backend/internal/localgame/api.go` 将 `salon/` 调用分派给正式规则包。`native.ts` 在新的规则快照中复用未改变部分，使一次选牌、改目标或取消选择不会重播之前的受伤和移牌事件。

`salon-query/` 由 Wasm 桥直接交给 `current.StateQueries`。同一不可变牌桌视图的只读查询共用一份已解码快照。可变测试输入需能检测原地修改，AI 查询保持其独立的身份可见范围。旧桥接适配和兼容规则仍由 `src/local-engine/adapter.ts` 与 `backend/internal/localgame/` 中原有实现负责。

## 联机对局

| 入口 | 客户端与服务端 | 状态和传输 |
| --- | --- | --- |
| 五人、2v2、斗地主账号房 | `src/ui/OnlineScreen.tsx`、`src/net/room.ts` → `backend/internal/httpapi/`、`backend/internal/online/` → `backend/internal/game/` | 用账号会话确定席位，HTTP 命令和 SSE 个人视图，PostgreSQL 保存房间快照与指令回执 |

账号房创建页默认提交 `ruleset="salon"`。玩家按相应模式完成准备与选角后，`backend/internal/game/salon.go` 建立正式对局。各模式均通过 `current.Match.Act` 核对提交者及决策窗口，通过 `Match.PlayerView` 产生当前席位可见的数据。房间服务负责处理断线、决策时限和版本冲突。旧版已发布的目录仍可供三种模式建房。开局和浏览器装入使用兼容副本，房间以原发布目录的规则摘要核对重连。新目录发布与普通角色包安装使用现行校验。

`backend/internal/online/service.go` 在接收请求前用一个事务恢复全部活动房间，恢复失败则关闭本次服务。建房和启动恢复共用容量锁，普通命令按房号排队，在 PostgreSQL 行锁下校验版本、占座和指令回执。事务提交后才按席位广播，入队完成后释放该房号。只读请求可读取最近一次已提交的快照。账号跨桌抢座由 `game_room_members.user_id` 主键兜底。

`scheduler.go` 每秒读取活动房间的标识、版本和 PostgreSQL 行修订号，根据提交后记录的决策时限、断线宽限和当前连接筛选需要处理的房间。候选房间重新锁行读取权威状态。AI 行动、自动结算、未完成的接管和旧版对局保留逐秒检查。忙碌房间可延至下一次扫描。`streams.go` 管理连接名额、撤销和替换。同账号在线替换连接时，新流收到完整首帧。房间状态无变化时保留原版本，其他席位不会收到重复广播。订阅和调度信息保存在进程内，同一数据库仍应只运行一个房间服务进程。

`ruleset="packages"` 和旧客户端省略规则字段的请求沿用角色包房。已开局账号房按既有的 `engine` 恢复。房间类型见 `contracts/room.ts`，接口字段与恢复语义见 [API 契约](../../../../contracts/README.md)。

## 内容与生成链路

主站、管理端和宝塔 ZIP 优先从 GitHub 标签 `art-<清单 SHA-256>` 取媒体。`scripts/publish-art.mjs` 将构建产物验证后发布为仅含清单和加密文件的 Git 树。`public/art-sources-v1.js` 提供候选，Worker 并发验证清单并按实测耗时选站。单文件下载失败时依次换站，全部镜像不可用时核对同站清单并使用随包的 `web/_art/`。显式选择同源优先的页面也可在同源失败时进入镜像测速。两种入口共用按摘要验证的 IndexedDB 对象，正式激活前为本版发布标签。

生产构建时，`scripts/art-pack.mjs` 将 `public/assets/` 转为 `/_art/` 内的清单和按内容寻址的 AES-GCM 对象。HTML 中分别记录美术清单与 Worker 代码的摘要。下载程序变化时，页面等对应摘要的 Worker 接管后再开始准备资源；同一批下载优先复用最近通过对象校验的来源。`public/art-worker.js` 校验对象后写入 IndexedDB，按标签页保存完整版本，拦截同源 `/assets/` 和管理端 `/admin/media/` 的 GET/HEAD。视频与音频支持 Range。新增媒体类型时同时维护 MIME 映射和浏览器验收。账号、上传文件、API、SSE 和引擎沿用各自路径。公网使用 HTTPS。

```text
content/characters/index.json + 各角色目录
  → scripts/character-packages.mjs
  → checksums.sha256、src/content/generated-characters.json
    public/assets/ 中的角色资源、output/character-packages/ 中的 ZIP

Go 能力与预设
  → scripts/build-local-engine.mjs
  → src/local-engine/capabilities.json、presets.ts、generated-assets.ts
    public/_engine/ 中的 Wasm 与运行库、output/local-engine/assets.json
```

正式 v2 角色及其语音、皮肤和表现位于 `content/official` 与 `content/skins`。生成器将目录和独立 ZIP 写入 `public/assets/packages`。Go 服务端和离线 Wasm 共享规则解释器；角色按新房或新档固定的目录查询。基础牌组、胜负条件与组队数据在 `content/base/standard.json`。下述 v1 内容链继续支持历史目录。

角色包源目录包含 `manifest.json`、`character.json`、`skills/`（有技能时）、`modes.json`、`presentation.json` 和资源。manifest 的 `skillOrder` 明确技能顺序，不能依赖文件名排序。角色包结构与版本约束见 `docs/v0.1.5.8角色包使用说明.md`。

`src/content/catalog.ts` 维护内置目录、后端发布目录刷新、模式覆盖与对局锁定。角色包房间在创建时固定已发布目录。后台更新后，进行中的角色包房继续使用原有资料。

`backend/internal/characterpkg/` 处理包，`internal/content/` 验证目录与资源，`internal/localcaps/` 和两端 `package_runtime.go` 参与历史能力声明与执行。正式 v2 的 Go 校验和 JS 打包共用 `backend/internal/ruleprogram/engine_requirements.json`，从默认和模式覆盖的技能程序推导清单中的引擎能力。

## 展示、账号、管理和部署

隐恻的公开结算事件在弃置完成后记录双方席位与牌面，只保留牌名、点数和本次花色。客户端从事件重现较量，回复提示使用事件的濒死目标席位。旧快照缺少较量详情时，牌桌用已有花色、弃牌数和胜负展示简版结果。

汐汐的四个灵猫形态由 OpenAI ImageGen 生成，通过角色包的 `familiar.stage0` 至 `familiar.stage3` 引用。透明 WebP 序列条按等大的正方形横向排列，播放器以图片原始尺寸识别帧数。减少动态时显示第 0 帧，旧版单图也可继续使用。

规则实际发动技能时向 `boardCues` 写入 `skill-activation`。其中 `pid` 为发动者，`skill` 为技能 ID。例：赎路记录发动赎路的角色，联谋改目标记录消耗盟标记的角色。可选技能仅在确认后产生事件，牌面查询和界面预览不产生事件。联机房按席位裁剪视图后，将技能语音和发动提示放入可选的 `salon.skillCues`。新版网页按原始事件 ID 与 `boardCues` 合并播放。

| 范围 | 实现入口与边界 |
| --- | --- |
| 二维牌桌 | `src/salon/ui/GameScreen.tsx`、同目录的 `Seat.tsx`、`Hand.tsx` 和 `TargetCardPicker.tsx`；账号房将个人视图传入正式牌桌 |
| 三维与动效 | `src/salon/scene/TableScene.tsx` 绘制桌面，`src/salon/scene/vfx/StageVfxCanvas.tsx` 在座位上方提供前景画布。新三维演出作为前景画布的子层，复用同目录下 `domAnchors.ts` 的视口像素坐标与 `cameraShake.ts` 的震动采样。两层均按需重绘，页面隐藏时暂停。减少动态效果时以静态回合框与桌面反光提示当前行动者。牌区转移和声音分别见 `src/salon/ui/CardTransferLayer.tsx` 与 `src/salon/audio/` |
| 受击与决策 | `ui/useHitImpacts.ts` 从当前席位可见的损血事件、护甲差值与新弹道生成表现时间线。`ui/boardTiming.ts` 统一火球与指向的飞行时间。体力轨、跳字、音效、镜头和前景爆点在同一命中时刻更新。角色包的一至两个非牌面选项与慈幼选端在操作区提交，真实牌面与私密牌背继续使用工作台。 |
| 样式 | `src/salon/styles/tokens.css` 是正式牌桌基础变量，角色框使用同目录的 `seat-v2.css` |
| 玩家与好友 | `src/net/account.ts`、`social.ts`、`src/ui/AccountEntry.tsx`、`PlayerScreen.tsx`；公开名片与私有账号类型分离 |
| 管理端 | `admin/main.tsx`、`CatalogManager.tsx`、`CharacterPackages.tsx`、`CharacterRulesEditor.tsx`、`api.ts`、`packageApi.ts` |
| 服务端 | `backend/cmd/server/main.go`，`internal/config`、`bootstrap`、`auth`、`httpapi`、`store`、`media` |
| 契约 | `contracts/account.ts`、`social.ts`、`content.ts`、`room.ts`、`local-game.ts` |
| 部署 | `deploy/baota/DEPLOY.md` 与 `ONLINE.md`，根目录 `start.sh`、`stop.sh`；Windows 试玩包使用 `scripts/build-windows.ps1`，包含 WebView2 宿主、离线游戏和服务器连接入口 |

开发 Vite 默认为 5180，`/api`、`/health` 代理到默认 8080 的 Go API；管理端入口为 `/admin/`。主站构建资源在 `/_app/`，管理端在 `/admin/assets/`，引擎在 `/_engine/`，不要混用路径。

账号服务认证使用 HttpOnly Cookie；已登录写请求携带 CSRF，保持同源校验。唯一管理员在首次初始化时创建，无默认管理员密码；公开 UID 与内部账号 UUID 不可混淆。迁移位于 `backend/migrations/`，已发布文件不可修改，新的结构变更新增编号。

正式账号房在普通出牌窗口用席位视图的 `localSelection` 表示可以暂存在浏览器的选择。浏览器通过 Go/Wasm 计算选牌和目标，将选择随操作一起提交。服务端按房间版本复核并原子提交。出牌起手只改变本人手牌外观，飞牌、伤害、日志及对手视图依赖服务端更新。

正式房只在 `backend/internal/httpapi/rooms.go` 编码时按客户端协商省略重复的 `characters`。每次连接先发完整角色表，`src/net/room.ts` 按房间号、目录、模式和规则摘要补全后再交给界面。不得跨连接或账号共享缓存。席位视图中的隐藏牌别名只在该席脱敏后的副本上解析，避免写入权威状态。协议见 `contracts/README.md`，兼容性回归见 `scripts/salon/room-character-refs-check.ts`。

从 v0.1.5.16 起，`salon-v4` 的可选 `prediction` 字段协商规则修订号、投影结构和房间内容目录。响应、无懈和弃牌草稿绑定本席的决策窗口，提交时携带 `decisionSelection`。规则或窗口不匹配时检查权威视图。装备预览用席位可见输入计算，最终槽位和攻击范围来自同一提交版本的权威结果。处理 POST/SSE 时分别核验命令回执和视图版本，禁止迟到回包解除另一条命令或倒退牌桌。协议入口见 `contracts/room.ts`，规则见 `backend/internal/localgame/current/prediction.go`。

部署使用 Nginx、Go 与已有 PostgreSQL。配置及用户数据留在目标环境，不能用开发样例覆盖。静态页面、Wasm 和 API 应作为兼容的一份发布交付；详细升级与回滚以部署文档为准。

炎爆的 `publicVolleyCharge` 由 Go 从栈顶生成。单机牌桌读取 Wasm 只读查询，账号房读取同结构的席位投影。玩家先按「发动」提交 `launch`。自选模式在服务端开启目标窗口后逐枚点选合法席位，随机模式由引擎直接结算。纸飞机使用 `seal.source` 定位收件人。纸飞机与炎爆复用前景画布、DOM 席位锚点和命中时钟。
