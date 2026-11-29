# 架构与数据流

以下路径相对仓库根目录。适用于定位代码、评估改动影响；不替代实现和规则文件。

## 产品与入口

《名人杀 · 海上暗局》是民国上海赌场题材的浏览器卡牌游戏。主站使用 React、TypeScript、Vite，三维牌桌由 Three.js / React Three Fiber 呈现；服务端为 Go，持久化为 PostgreSQL。

网页和 Windows WebView2 都从 `index.html` 加载 `src/salon/main.tsx`。它安装样式、音效和墨水遮罩，通过 `LocalEngineBoundary` 加载 Wasm 后挂载 `src/salon/App.tsx`。App 管理大厅、选角、图鉴、玩家和好友页面，并按需加载牌桌。

| 入口 | 可复现的地址参数 |
| --- | --- |
| 离线选角 | `?mode=identity5&seed=123`、`?mode=identity8&seed=123`、`?mode=team4&seed=8`、`?mode=landlord3&role=farmer` |
| 固定试演 | `?mode=demo6` 进入六人演示，`?mode=caiyp` 进入蔡元培试演；宋美龄试演入口为 `?mode=song`，角色 ID 为 `songml` |
| 五人账号房 | `?view=online`；邀请入口为 `?room=六位数字房号` |
| 2v2／斗地主邀请桌 | `?mode=online`；客户端分享的链接带 `table` 和 `room` 参数 |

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
| 五人账号房 | `src/ui/OnlineScreen.tsx`、`src/net/room.ts` → `backend/internal/httpapi/`、`backend/internal/online/` → `backend/internal/game/` | 用账号会话确定席位，HTTP 命令和 SSE 个人视图，PostgreSQL 保存房间快照与指令回执 |
| 2v2／斗地主邀请桌 | `src/salon/online/OnlineScreen.tsx` → `backend/internal/salonroom/`，可由主服务或 `backend/cmd/table` 托管 | 用桌内席位凭证确认操作者，轮询个人视图，进程内保存房间 |

账号房创建页默认提交 `ruleset="salon"`。五人全部准备并确认选角后，`backend/internal/game/salon.go` 建立正式对局。账号房和邀请桌均通过 `current.Match.Act` 核对提交者及决策窗口，通过 `Match.PlayerView` 产生当前席位可见的数据。房间服务负责处理断线、决策时限和版本冲突。

`ruleset="packages"` 和旧客户端省略规则字段的请求沿用角色包房。已开局账号房按既有的 `engine` 恢复。账号房类型见 `contracts/room.ts`，邀请桌类型见 `src/salon/online/types.ts`，接口字段与恢复语义见 [API 契约](../../../../contracts/README.md)。

## 内容与生成链路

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

正式角色的资料和立绘索引位于 `backend/internal/localgame/current/characters.json`，正式技能的 Go 结算位于同目录。下述生成链路用于可由后台发布的角色包。

角色包源目录包含 `manifest.json`、`character.json`、`skills/`（有技能时）、`modes.json`、`presentation.json` 和资源。manifest 的 `skillOrder` 明确技能顺序，不能依赖文件名排序。角色包结构与版本约束见 `docs/v0.1.5.8角色包使用说明.md`。

`src/content/catalog.ts` 维护内置目录、后端发布目录刷新、模式覆盖与对局锁定。角色包房间在创建时固定已发布目录。后台更新后，进行中的角色包房继续使用原有资料。

`backend/internal/characterpkg/` 处理包，`internal/content/` 验证目录与资源，`internal/localcaps/` 和两端 `package_runtime.go` 参与能力声明与执行。`implementation.handler` 引用已实现能力；需要配套能力的复杂技能也要通过依赖校验。

## 展示、账号、管理和部署

| 范围 | 实现入口与边界 |
| --- | --- |
| 二维牌桌 | `src/salon/ui/GameScreen.tsx`、同目录的 `Seat.tsx`、`Hand.tsx` 和 `TargetCardPicker.tsx`；账号房与邀请桌将个人视图传入正式牌桌 |
| 三维与动效 | `src/salon/scene/TableScene.tsx`、`src/salon/ui/CardTransferLayer.tsx`、`src/salon/audio/` |
| 样式 | `src/salon/styles/tokens.css` 是正式牌桌基础变量，角色框使用同目录的 `seat-v2.css` |
| 玩家与好友 | `src/net/account.ts`、`social.ts`、`src/ui/AccountEntry.tsx`、`PlayerScreen.tsx`；公开名片与私有账号类型分离 |
| 管理端 | `admin/main.tsx`、`CatalogManager.tsx`、`CharacterPackages.tsx`、`CharacterRulesEditor.tsx`、`api.ts`、`packageApi.ts` |
| 服务端 | `backend/cmd/server/main.go`，`internal/config`、`bootstrap`、`auth`、`httpapi`、`store`、`media` |
| 契约 | `contracts/account.ts`、`social.ts`、`content.ts`、`room.ts`、`local-game.ts` |
| 部署 | `deploy/baota/DEPLOY.md` 与 `ONLINE.md`，根目录 `start.sh`、`stop.sh`；Windows 试玩包使用 `scripts/build-windows.ps1`，包含 WebView2 宿主和邀请桌服务 |

开发 Vite 默认为 5180，`/api`、`/health` 代理到默认 8080 的 Go API；管理端入口为 `/admin/`。主站构建资源在 `/_app/`，管理端在 `/admin/assets/`，引擎在 `/_engine/`，不要混用路径。

账号服务认证使用 HttpOnly Cookie；已登录写请求携带 CSRF，保持同源校验。唯一管理员在首次初始化时创建，无默认管理员密码；公开 UID 与内部账号 UUID 不可混淆。迁移位于 `backend/migrations/`，已发布文件不可修改，新的结构变更新增编号。

部署使用 Nginx、Go 与已有 PostgreSQL。配置及用户数据留在目标环境，不能用开发样例覆盖。静态页面、Wasm 和 API 应作为兼容的一份发布交付；详细升级与回滚以部署文档为准。
