# 架构与数据流

以下路径相对仓库根目录。适用于定位代码、评估改动影响；不替代实现和规则文件。

## 产品与入口

《名人杀 · 海上暗局》是民国上海赌场题材的浏览器卡牌游戏。主站使用 React、TypeScript、Vite，三维牌桌由 Three.js / React Three Fiber 呈现；服务端为 Go，持久化为 PostgreSQL。

`src/main.tsx` 安装全局样式、字体、音效和墨水遮罩后挂载 `src/App.tsx`。App 管理菜单、选角、图鉴、玩家、好友、本地对局和联机页面，按需加载较重的对局界面。

入口可用地址参数复现：`?mode=identity5&seed=123` 进入五人选角，`?mode=team4&seed=8` 进入 2v2，`?mode=landlord3&role=farmer` 进入斗地主，`?mode=demo6` 为六人演示；`?view=online` 为联机大厅，`?room=六位房间号` 为房间入口。技能试演参数与角色 ID 不一定相同，例如宋美龄入口为 `?mode=song`，角色 ID 为 `songml`。以 App 的实际分支为准。

## 本地对局：浏览器中的 Go/Wasm

```text
GameScreen / PickScreen / ModePickScreen
  → src/game/reducer.ts（重新导出，无独立 TS 结算）
  → src/local-engine/adapter.ts（类型适配、查询缓存、状态引用复用）
  → src/local-engine/client.ts（加载运行库及 Wasm、JSON 调用协议）
  → backend/cmd/localwasm/main.go
  → backend/internal/localgame/api.go → 规则、技能、模式和 AI
```

- `contracts/local-game.ts` 定义本地动作等桥接契约，`src/game/types.ts` 定义前端状态类型；Go 对应类型在 `backend/internal/localgame/types.go`。
- `localgame/core.go`、`commands.go`、`cards.go`、`skills.go`、`skills_special.go`、`modes.go`、`ai.go` 是主要实现。`api.go` 分派 JSON 调用；此计算边界不访问 HTTP、数据库、时钟或文件系统。
- `LocalEngineBoundary.tsx` 负责异步准备引擎，准备完成后的动作调用保持同步，供 React 展示中间状态。
- Go 返回 JSON 会重建对象。`adapter.ts` 的 `reuseUnchanged` 保留未改变分支的引用，防止选择牌或目标时重播旧受伤、光束和战报动画；不要为了简化适配删除这一行为，也不要修改上一份状态快照。
- 快照查询缓存以受控不可变状态和目录 generation 为条件；手动构造或可变测试对象不应误用缓存。

## 联机：服务端权威结算

```text
OnlineScreen / OnlineLobby / OnlineControls 等组件
  → src/net/room.ts（HTTP 指令 + EventSource/SSE）
  → backend/internal/httpapi/
  → backend/internal/online/（房间、等待室、协调）
  → backend/internal/game/（联机规则及个人视图）
  → backend/internal/store/（事务与持久化）
```

接口类型位于 `contracts/room.ts`。SSE 推送完整个人视图，并非完整房间内部快照，也不是 WebSocket 增量协议。客户端传动作与标识，由会话确定操作者；不信任客户端自报身份、手牌或结算结果。

等待室先准备，五人在线且全员准备才分配身份并选角，全员确认角色后开局。选中角色与确认出战不同。命令携带 `commandId`、`expectedVersion` 和 `matchId`，响应决策使用 `promptId`；网络结果不确定时重试原指令 ID，版本冲突应重新读取视图。具体协议与断线流程读 `contracts/README.md`、`deploy/baota/ONLINE.md` 和当前实现。

本地五人、2v2、斗地主不代表都支持联机；检查当前联机范围，不向未实现的模式暴露联机入口。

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

角色源目录包含 `manifest.json`、`character.json`、`skills/`（有技能时）、`modes.json`、`presentation.json` 和资源。manifest 的 `skillOrder` 明确技能顺序，不能依赖文件名排序。角色包结构与版本约束见 `docs/v0.1.5.8角色包使用说明.md`。

`src/content/catalog.ts` 维护内置目录、后端发布目录刷新、模式覆盖与对局锁定。界面边界刷新目录，本地开局锁定资料；联网创建房间固定已发布目录。不要在对局中随后台更新替换技能定义。

`backend/internal/characterpkg/` 处理包，`internal/content/` 验证目录与资源，`internal/localcaps/` 和两端 `package_runtime.go` 参与能力声明与执行。`implementation.handler` 引用已实现能力；需要配套能力的复杂技能也要通过依赖校验。

## 展示、账号、管理和部署

| 范围 | 实现入口与边界 |
| --- | --- |
| 二维牌桌 | `src/ui/GameScreen.tsx`、`Seat.tsx`、`Hand.tsx`、`TargetCardPicker.tsx`；联机有对应 Online 组件 |
| 三维与动效 | `src/scene/TableScene.tsx`、`src/ui/CardTransferLayer.tsx`、`SkillCutin.tsx`、`skillTimeline.ts`、`src/audio/` |
| 样式 | `src/styles/tokens.css` 是基础变量，角色框当前使用 `seat-v2.css`；检查主站与联机受影响组件 |
| 玩家与好友 | `src/net/account.ts`、`social.ts`、`src/ui/AccountEntry.tsx`、`PlayerScreen.tsx`；公开名片与私有账号类型分离 |
| 管理端 | `admin/main.tsx`、`CatalogManager.tsx`、`CharacterPackages.tsx`、`CharacterRulesEditor.tsx`、`api.ts`、`packageApi.ts`；不在 `admin/src/` |
| 服务端 | `backend/cmd/server/main.go`，`internal/config`、`bootstrap`、`auth`、`httpapi`、`store`、`media` |
| 契约 | `contracts/account.ts`、`social.ts`、`content.ts`、`room.ts`、`local-game.ts` |
| 部署 | `deploy/baota/DEPLOY.md` 与 `ONLINE.md`，根目录 `start.sh`、`stop.sh` 和 `scripts/` 中的发布工具 |

开发 Vite 默认为 5180，`/api`、`/health` 代理到默认 8080 的 Go API；管理端入口为 `/admin/`。主站构建资源在 `/_app/`，管理端在 `/admin/assets/`，引擎在 `/_engine/`，不要混用路径。

认证使用 HttpOnly Cookie；已登录写请求携带 CSRF，保持同源校验。唯一管理员在首次初始化时创建，无默认管理员密码；公开 UID 与内部账号 UUID 不可混淆。迁移位于 `backend/migrations/`，已发布文件不可修改，新的结构变更新增编号。

部署使用 Nginx、Go 与已有 PostgreSQL。配置及用户数据留在目标环境，不能用开发样例覆盖。静态页面、Wasm 和 API 应作为兼容的一份发布交付；详细升级与回滚以部署文档为准。
