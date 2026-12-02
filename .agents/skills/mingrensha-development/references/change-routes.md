# 任务修改路线

所有路径相对仓库根目录。先明确复现入口、模式、角色、动作顺序及预期行为，再从相应路线读取代码。

## 规则、技能与电脑 AI

规则依据：身份场读 `docs/rules.md`；2v2 和斗地主读 `docs/模式扩展-实施与验收.md`；具体技能读对应已确认说明、角色包和现有测试。`docs/skills-draft.md` 是草案，不能据此推断已实现规则。技能文本、操作入口、结算结果需一致。

正式牌桌从 `backend/internal/localgame/current/` 定位动作、技能和 AI。新增可联网操作时，核对 `actions.json` 的字段、`match.go` 中的动作校验和 `online_view.go` 的决策者及可见范围。同步核对 `src/salon/game/` 中的动作类型及 `src/salon/native.ts` 的桥接方法，重新构建 Wasm 做回归。

正式账号房从 `backend/internal/game/salon.go` 和 `backend/internal/online/` 核对命令、持久化与恢复。2v2 和斗地主的有序选将、电脑补位及投降表决也进入 `game.Room` 快照。分别验证各模式容量、选将隐私、事务回执和重连。历史账号房与扩展角色包改动按存档引擎查 `backend/internal/game/` 中的对应实现。

回归关注：目标合法性、距离、卡牌所在区域、阶段或次数限制、响应与濒死链、死亡后流程、随机种子及胜负结算。按本次问题补充用例，无需每次重跑所有浏览器脚本。已有冻结 TS 基准在 `backend/internal/localgame/testdata/`；不为让测试变绿直接覆写预期，规则有意调整时说明影响。

## 角色与角色包

正式内容从 `content/official/<id>` 进入，独立皮肤位于 `content/skins`，基础玩法位于 `content/base`。先验证作者包，再检查离线选将、账号房、存档恢复与网页增量更新。作者入口见 `docs/角色包框架与资源更新.md`。

维护后台扩展包时，先读 `docs/v0.1.5.8角色包使用说明.md`、`docs/v0.1.5.9本地Go引擎迁移说明.md` 和相邻角色包。修改 `content/characters/` 源文件，再用 `npm run content:build` 生成校验和、目录与包。`content:check` 是对比现有产物，不会修复缺失或过期文件，干净检出首次使用前需先构建。

区分只改展示、复用既有 handler 和实现新行为。新行为需核对 Go 的能力清单、校验依赖及两端运行时；未知 handler 应被拒绝。模式体力覆盖与技能覆盖不能额外叠加模式核心已计算的体力。检查普通选角池与固定教学或试演的差异。

新增资源记录来源、授权或生成方式。仓库迁移至 XiFlux 不要求重命名已有 `org.neutrdice.*` 包 ID；这些是持久标识，变更需明确兼容方案。

## 界面与动画

从 `src/salon/App.tsx` 找到实际入口、组件和样式。正式牌桌共用 `src/salon/ui/GameScreen.tsx`，账号房流程在 `src/ui/OnlineScreen.tsx`，桌面连接入口在 `src/salon/online/`。合法目标及可用性从引擎查询，不能仅用按钮禁用替代服务端校验。

选牌或选目标造成旧动画重播时，先查桥接状态引用复用、effect 依赖和事件标识，参见 `docs/v0.1.5.10更新说明.md`；不要删除正常的新伤害演出以隐藏问题。牌区与转移需求读 `docs/战斗牌区选择与转移动效方案.md`，保持匿名手牌、单选确认、取消与减少动态效果路径。

截图说明实际入口、窗口尺寸、前后行为；涉及键盘、触摸、全屏或滚动时验证相应路径。当前移动端覆盖范围以实现为准，不从旧 README 的限制描述直接推断新版本行为。

## 房间、账号、好友及后台

账号与管理功能先读 `contracts/` 对应类型，再读 `src/net/` 或 `admin/` 调用及 `backend/internal/httpapi/` 路由，沿 service/store 查事务和校验。`contracts/README.md` 部分段落保留历史版本描述，实际类型、路由和新版迁移说明需交叉核对。

联机检查版本冲突、重复命令、断线重连、私有决策和不同座位可见范围；不能把后端完整状态直接交给前端。好友申请与同意是不同操作，公开名片不包含私有账号字段。管理写操作保留权限、CSRF、revision 冲突与审计；发布和回滚不绕过引用保护。

变更 API 时同步类型、错误处理、接口说明及测试，考虑已有客户端和持久化房间。数据库升级新增迁移，使用独立测试库验证旧数据保留，不能重建管理员解决升级问题。

## 构建与部署

读 `package.json`、`.gitignore`、受影响脚本及 `deploy/baota/DEPLOY.md`。`predev`、`prebuild` 会先构建角色内容和引擎；`build:admin` 是独立检查。使用 `GO_BIN` 或 PATH，不硬编码本机工具链。

源码生成物中有跟踪文件，也有忽略文件；按当前 Git 跟踪与脚本约定提交，不把整个 `dist/`、`output/`、`public/_engine/` 或本地工具目录加入 PR。指定发布号时，核对 `package.json` 的 `releaseVersion` 与 npm SemVer、锁文件根版本、`desktop/Salon.cs` 的文件版本及对应更新说明。Windows 交付用 `scripts/build-windows.ps1`，Linux 宝塔包用 `npm run build:release`。生产部署与源码 PR 分开执行。

## 管理端正式牌桌配置

从 `admin/CatalogManager.tsx` 进入。正式游戏牌和模式修改经 `internal/store/formal_rules.go` 写入 `baseRules`，角色与独立皮肤基于原包派生，再进入目录草稿。旧配置页写入兼容目录。修改字段时检查预览、发布、回滚、旧房续局和 Web 增量下载是否取同一份数据。管理员试打在新建的独立牌局中调用共用 Go 引擎；其完整手牌和剩余牌序只供管理员查看。
