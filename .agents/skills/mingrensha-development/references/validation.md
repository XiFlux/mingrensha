# 验证与交付

所有命令从仓库根目录执行，标明 `backend/` 的除外。以 `package.json` 和脚本当前前置条件为准；此处用于选择覆盖面，不要求每个 PR 执行所有命令。

## 准备与构建

```bash
npm ci
npm run content:build
npm run build:local-engine
npm run build
```

`npm run build` 自带角色内容与引擎构建前置步骤；上面两个独立构建命令也可用于只运行专项检查时准备产物。Go 版本要求见 `backend/go.mod`，支持 `GO_BIN` 指定构建工具；不要仅照抄历史测试机版本。

管理端改动运行 `npm run build:admin`。纯文档变更核对路径、命令、链接和语义即可。构建可能更新受跟踪生成文件，结束后检查差异，保留与本次来源修改一致的生成结果。

## 本地规则与内容

| 任务 | 可选的对应检查 |
| --- | --- |
| 正式牌桌规则、技能、UI 查询与可见范围 | `npm run check:salon`。单项示例为 `node scripts/run-local-check.mjs scripts/salon/state-query-check.ts` 或同目录的 `caiyp-check.ts` |
| 正式模式长局和 AI 模拟 | 依范围选 `scripts/salon/modes-check.ts` 等长测入口，使用同一 Wasm 检查脚本单独运行。排除清单见 `scripts/check-salon.mjs` |
| 历史本地基础规则 | `npm run check:rules` |
| 历史本地模式 | `npm run check:modes` |
| 历史本地技能 | `check:skills`、`check:song`、`check:wangjw`、`check:shinji`、`check:luxun`、`check:wangyq`、`check:lanping`，以 `npm run 名称` 执行 |
| 目标牌区 | `npm run check:card-zones` |
| 角色包 | 先 `npm run content:build`，再 `npm run content:check`、`npm run check:character-content` |
| 桥接状态和演出 | `npm run check:local-effects`，必要时运行 `node scripts/local-engine-browser-check.mjs` |

`scripts/run-local-check.mjs` 实际加载生成的 Wasm 再运行 TypeScript 断言，不是备用 TS 引擎。检查前必须保证本地 Wasm 是本次代码构建所得。

联机视图优化在 `backend/` 运行 `go test ./internal/localgame/current -run TestViewAliasesAreSeatLocal -bench BenchmarkFiveSeatPlayerViews -benchmem`，用 `go test ./internal/httpapi -run 'TestRoomCharacterRefs|TestNegotiatedRoomCharacterStream' -v` 核对首帧、回执、重连与旧客户端。后者的流测试需要专用 `TEST_DATABASE_URL`。前端运行 `node scripts/run-local-check.mjs scripts/salon/room-character-refs-check.ts`，再用 `scripts/salon/room-catalog-ui-check.mjs` 检查精简帧和皮肤更新。

Go 正式规则及账号房可在 `backend/` 中执行 `go test ./internal/localgame/current ./internal/game ./internal/online`。历史本地规则执行 `go test ./internal/localgame`，改变与旧引擎一致性时关注 `TestTypeScriptParity`、`TestTypeScriptLongChains`。后端改动在 `backend/` 运行 `go test ./...` 和 `go vet ./...`，并增加能覆盖本次行为的测试。

## 浏览器和联机

镜像选路回归使用跨域回环服务器，覆盖最快有效清单、对象损坏换源、旧 Worker 自动接管、镜像持续 503 后复用源站，以及缓存完整时零下载。测试宝塔构建时，将候选包的 `web` 目录传给 `node scripts/art-cache-check.mjs`。可用 `LEGACY_ART_WORKER` 指定上个版本所附的 Worker，复测同一浏览器数据升级。实际部署验收时从真实浏览器验证公开美术标签可达性。

`node scripts/salon/frozen-rules-upgrade-check.mjs <旧版 game 目录> <候选版 game 目录>` 使用两份 Windows 试玩网页，验证旧存档的自定义武器射程、缺省射程，以及无法迁移时保留状态、目录和重试入口。用 `TestLegacyFrozenWeaponRoomStartsAndReconnects` 覆盖旧五人房重启，用 `TestPublishedLegacyWeaponCatalogCreatesRooms` 覆盖从当前发布目录创建三种新房。再用 `scripts/salon/room-catalog-ui-check.mjs` 复测首次完整帧和精简帧连接。

美术分发变更需依次运行 `npm run build`、`npm run build:admin` 和 `npm run check:art-cache`。最后一项使用独立 Edge 用户目录和临时回环服务器，对生产构建统计首次、重开浏览器、增量更新、校验失败与重试的资源请求，验证管理端、媒体 Range 和进行中的旧标签页。结果及截图在 `output/playwright/art-cache/`。

先运行 `npm run dev`。本地引擎浏览器检查使用 Playwright 与 Edge（`msedge`），默认访问回环地址 5180，支持 `LOCAL_BROWSER_URL`；没有浏览器环境时报告未执行。

- `npm run check:local-effects` 验证旧受伤、光束、日志不随选择重播，并验证新伤害仍正常出现。
- `npm run check:online-play-feedback` 在构建后验证联机出牌反馈、延迟确认、服务端拒绝和旧服兼容。单独运行 `npm run check:online-play-feedback -- clock clock-mobile clock-pass` 可检查无懈、反无懈和放弃响应的结算、响应读条，以及房间推送先于 HTTP 回执时的连续操作。后端命令验证另由 Go 测试覆盖。
- 预测协议改动还需运行 `prediction-respond`、`prediction-discard`、`equipment-calibration`、`unknown-revision` 和 `clock-prediction` 场景。核对草稿点选的命令数、同一提交版本的权威数值、旧回执和拒绝后的选择恢复。另将 `ONLINE_UI_URL` 指向使用独立 PostgreSQL 的本机测试站，运行 `npm run check:online-prediction-room` 验证三种模式的真实命令、重连及本席回执。
- 历史客户端专项从开发测试页 `/scripts/fixtures/legacy.html` 加载 `src/main.tsx`。正式界面从网站根路径加载。对照测试时保留两个入口各自的角色池、按钮和规则；运行依赖 Go 规则的 Node 检查前先构建本次 Wasm。
- `npm run check:card-zone-ui`、`npm run check:modes-ui` 等用于各自界面需求，执行前读取脚本确认环境。
- 五人正式账号房从 `?view=online` 创建，覆盖五名玩家准备、确认选角、处理私密决策、断线刷新与历史角色包选项。配置专用数据库后，`go test ./internal/online -run TestSalonRoomRestartDuringMulligan` 验证刷牌决策跨服务重启和重复命令回执。
- 从大厅分别进入 2v2 和斗地主，使用不同账号验证六位房号邀请、准备、有序选角和本人手牌；在选角或刷牌时重启 Go，确认席位、倒计时、已用次数和重复指令回执。通过短暂返回 502 的同源代理复测，无需刷新即可接回 SSE 并继续操作。
- `npm run check:online` 需要独立测试 API、数据库及 `ONLINE_UI_URL`，会注册五名测试玩家，从新版大厅的「账号房间」进入，显式选择后台角色包，验证历史账号房的出牌、私有视图与重连。新版正式账号房需另测默认规则、选角和刷牌。
- `npm run check:online-close` 在独立回环测试站点（`ONLINE_UI_URL`）注册五个测试账号，验证三种模式的最后一人离席、关房推送、丢失回执后重试，以及再次建房和加入。
- `npm run check:online-skills` 使用 `ONLINE_UI_URL` 指向隔离的本机测试站，自行注册临时账号并创建五人角色包房。兼容旧的 `ONLINE_SKILLS_PROFILE` 时只取其中的回环站点地址。
- 后台浏览器检查的参数见 `backend/README.md` 和对应脚本，不猜测默认管理员或读取生产凭据。

报告中区分自动检查、手动验证、模拟视口和真实设备；本地模拟不能证明真人平衡或 Linux 服务器部署成功。

## 数据库与部署

集成测试显式设置专用 `TEST_DATABASE_URL`，由测试创建隔离 schema。缺少配置的 SKIP 仅表示未执行，不能当作数据库通过。备份恢复测试还可能需要 `PG_DUMP_BIN`、`PG_RESTORE_BIN`，按测试前置条件配置。

Windows 发布构建在项目根目录执行 `pwsh -File scripts/build-windows.ps1`。解压后检查离线启动和连接已部署的账号服务器两条路径。Linux 部署包从已提交的干净工作区执行 `npm run build:release`，记录生成的版本和校验和。

结构和部署变更应记录旧数据升级、健康检查、启动停止和回滚的实际环境与结果。不能用交叉编译成功替代宝塔 Linux 真机验收；不要为运行测试操作正式数据。

## PR 交付

隐恻演出可在构建本次 Wasm 并启动开发服务后运行 `node scripts/yince-duel-ui-check.mjs http://localhost:5180`，覆盖胜、负、平、减少动态与第三方回复。蒋介石跨轮语音、伤害与技能失去体力的回归在 `scripts/salon/skill-audio-check.ts`，随 `check:salon` 执行。

版本 PR 按[贡献规范的标签流程](../../../../CONTRIBUTING.md#版本-pr-与标签)逐版填写更新说明、验证提交和已有部署包的构建提交。维护者合并后核对远端标签实际指向的提交 SHA，并在 PR 中记录结果。

使用 `.github/pull_request_template.md`，描述具体触发条件、结果、范围、适用命令与结果、截图和兼容性风险。AI 辅助时补充已读取的项目技能及适用参考、关键约束如何落实、未验证项；不需要提交模型推理过程或完整对话。

提交前检查 `git diff --check` 和完整工作区差异，确认没有真实凭据、玩家数据、无关工具和缓存；新文件也要检查。更改架构、规则依据、协议、生成链路或测试入口时，同步更新本技能受影响段落。不要将此次新写文档声称为已启用的 CI 或分支保护。

修改内置角色包后运行 `npm run export:backend` 和 `npm run content:check`，用上个发布版已初始化的测试库复测升级、重复 seed 与既有目录引用。宝塔的源码构建和 ZIP 打包均按本次角色包清单收录文件；核对产物时可在构建缓存中放入一份已淘汰的包，确认它未进入发布目录。

## 角色包与增量更新

运行 `go test ./internal/characterpkg ./internal/localgame/current ./internal/store`（backend 目录）与 `npm run check:art-cache`。下载检查以实际角色重打一个补丁版本，模拟损坏、续传、旧页与热启动；数据库测试需要隔离的 PostgreSQL。用 `packctl init / validate / simulate / pack / migrate` 检查作者入口。

能力声明变更运行 `node --test scripts/package-distribution.test.mjs` 和 `go test ./internal/ruleprogram ./internal/characterpkg ./cmd/packctl`。角色包电脑策略回归包括 `TestReclaimAutoplaySeed847PreservesCirculationAndFinishes` 与 `TestReclaimAutoplayBatchFinishesAndUsesReclaim`。`check:salon` 加载正式包复测 Wasm 的种子 847。

正式目录的 256、257、500 和 501 人边界由 `backend/internal/game` 的 `TestPublishedSalonRosterCapacity` 覆盖。使用专用 PostgreSQL 运行 `TestSalonRoomRestartDuringMulligan` 可核对五个账号实际收到的身份和重启后的牌局。自定义配比写在玩法包的 `profiles.identity5.roles` 中。

浏览器使用本次构建的 Wasm，将 `SALON_URL` 指向本地游戏。运行 `node scripts/salon/package-runtime-ui-check.mjs examples/firstguest-1.0.0.mrs-character.zip` 检查五人、八人身份配比和目录回滚；运行 `node scripts/salon/match-retention-ui-check.mjs` 检查关页后的存档回收、同种子双桌刷新和旧存档保留期。

运行 `node scripts/salon/combat-package-ui-check.mjs` 检查空立绘、公开状态、牌面多选顺序、类别互斥、窄屏滚动、墨水贡品牌背、选择重连与连发的动态和静态效果。运行 `node scripts/salon/phase2-impact-ui-check.mjs` 验证档案徽章、实际受击分档与跳字、前景粒子绘制、减少动态和两代 WebGL 着色器；截图写入 `output/playwright/phase2-ui-impact/`。本机验证未发布的生产预览时，以 `VITE_MRS_ART_DELIVERY=local` 构建并提供同源美术包，`SALON_URL` 指向该预览，`SALON_SHADER_URL` 指向同一工作区的 Vite 开发服务以读取原始着色器。后端的 `TestCombatPackageRoomRestartWithPostgres` 使用隔离 schema 验证正式房的选牌与付费窗口、嵌套发射及其他席位视图。

运行 `node scripts/salon/phase3-vfx-ui-check.mjs` 检查挽尊两架飞机的落点、炎爆两种蓄力、瞄准、逐枚点射和 389/390ms 体力边界，同时在 WebGL1 和 WebGL2 编译并链接技能着色器。实机截图保存在 `output/playwright/phase3-vfx/`。`SALON_URL` 和 `SALON_SHADER_URL` 沿用受击检查的约定。生产构建后运行 `npm run check:online-play-feedback -- volley-target`，覆盖先按「发动」，在目标窗口 SSE 先于发动回执抵达时等待回执，再逐枚点射的流程。

## 正式配置工作台

在独立的本机数据库中初始化正式分发包及管理账号，启动管理端与 API，先构建本次 Wasm。设置 `CONTENT_ADMIN_URL` 与临时管理员凭据文件 `CONTENT_ADMIN_CREDENTIALS_FILE`（JSON 字段为 username、password）。运行 `node scripts/formal-workbench-check.mjs`，核对复制斗地主牌堆、发布前可见性、蓝萍群攻例局、单机与联机固定种子全牌序及回滚。保留兼容页用例 `npm run check:content-admin`。运行 `node scripts/salon/release-cache-check.mjs` 检查媒体摘要、304、下载中断与恢复。

工作台发布效果的托管回归运行 `TestBotPlaysPublishedCardEffectsOnFirstStep` 和 `scripts/salon/published-card-effects-check.ts`。手牌相关的试打体力边界由 `TestWorkbenchTrialHandBoundHealthUsesFixtureBeforeValidatingBothPlatforms` 覆盖。

将 `SALON_URL` 指向运行本次 Wasm 的本地游戏，执行 `node scripts/salon/frozen-media-upgrade-check.mjs`。它会保存一局五人桌，模拟升级后移除旧立绘，依次检查断网续局、清空媒体缓存后联网补图，以及再次断网刷新同一桌。

王亚樵 v2 新包回归使用 node scripts/run-local-check.mjs scripts/salon/wangyq-package-check.ts。在已构建引擎且 Vite 运行时，用 SALON_URL 指向本地测试站，执行 node scripts/salon/wangyq-package-ui-check.mjs 验证读档分配和死亡选择。旧版 wangyq-check.ts 继续覆盖历史规则。
