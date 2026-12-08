# 名人杀 · 海上暗局

参与开发或提交 Pull Request，请先阅读 [贡献与 PR 规范](CONTRIBUTING.md)。新建 PR 时会自动提供提交模板。

使用 AI 协助开发时，从 [AGENTS.md](AGENTS.md) 与仓库内的 [项目开发 Skill](.agents/skills/mingrensha-development/SKILL.md) 开始，按任务了解架构、规则引擎、角色包和验证流程。

v0.1.5.19 新增官方 v2 角色包高雨·豪斯、于格、汐汐与玛金（共 21 名正式角色），扩展角色包宿主战斗能力、牌面选牌展板及牌桌特效表现，并修复旧角色包蓝萍【戏骨】群攻目标排除。详见[本版更新说明](docs/v0.1.5.19更新说明.md)。

v0.1.5.18 将正式角色、语音、皮肤与基础玩法分别交付，网页支持角色包增量下载。作者可以用同一份 ZIP 导入 Windows 和正式账号房。详见[角色包框架与资源更新](docs/角色包框架与资源更新.md)。

v0.1.5.17 加入角色技能语音和牌内提示，调整蓝萍【逢共】与蔡元培【隐恻】的展示，并修复旧库升级、跨版本技能提示和横屏选将。详见[本版更新说明](docs/v0.1.5.17更新说明.md)。

v0.1.5.16 将联机的即时反馈扩展到响应和弃牌。玩家可先在本机选牌，确认时一次提交。伤害、摸牌和下一响应窗口由服务器结算。详见[更新说明](docs/v0.1.5.16更新说明.md)和[联机双端计算方案](docs/联机预测与校准架构方案.md)。

v0.1.5.14 网页版从 GitHub 美术标签下载加密资源。首次打开或缺少文件时，浏览器会测速并显示所选线路，自动切换失败的镜像。已完整缓存的玩家可直接进入游戏。发布新美术标签和部署步骤见[本版更新说明](docs/v0.1.5.14更新说明.md)。

v0.1.5.12 的角色规则、牌桌与联机账号房见[上一版更新说明](docs/v0.1.5.12更新说明.md)和[运行与兼容性](docs/Go合并版.md)。

## 启动与验证

Windows x64 试玩包解压后运行「名人杀.exe」。开发环境需要 Node.js、npm 和符合 `backend/go.mod` 的 Go 工具链。

```bash
npm ci
npm run dev
```

主站默认在 `http://localhost:5180/`。单机使用浏览器中的 Go/Wasm。账号大厅和管理端需另行启动 Go API 与 PostgreSQL。五人、2v2、斗地主账号房及旧角色包的兼容范围见[运行说明](docs/Go合并版.md)。

```bash
npm run build
npm run check:rules
npm run check:salon
```

在 Windows 上运行 `pwsh -File scripts/build-windows.ps1` 生成试玩包。Linux amd64 宝塔包由干净提交运行 `npm run build:release` 构建。部署前请阅读[宝塔部署说明](deploy/baota/DEPLOY.md)。

<details>
<summary>v0.1.5.11 及更早版本的说明和验收记录</summary>

v0.1.5.11 新增贡献与 PR 规范、GitHub PR 模板及随仓库分发的 AI 项目开发技能。详见[本次更新说明](docs/v0.1.5.11更新说明.md)。

v0.1.5.10 修复本地 Go/Wasm 状态更新后，选牌或点击目标会重播旧受伤动画、指向光束及战报浮窗的问题。详见[本次更新说明](docs/v0.1.5.10更新说明.md)。

v0.1.5.9 将全部本地模式、角色技能和电脑 AI 迁至 Go/WebAssembly，并接入现有角色包与逐模式配置；保留原牌桌、数值和演出，现有联机实现继续使用。详见[本地 Go 引擎迁移说明](docs/v0.1.5.9本地Go引擎迁移说明.md)及[角色包格式](docs/v0.1.5.8角色包使用说明.md)。

1930年代上海私人赌场题材的浏览器卡牌游戏：React三维牌桌与二维界面、Go权威规则服务、PostgreSQL持久化。逐步实现完整联网对局，同时保留本地对电脑、教学与技能演示。

后端开发规划：[Go 后端与 Linux 部署开发任务规划](docs/Go后端与Linux部署开发任务规划.md)。该文档是待实施任务清单，覆盖账号、管理员卡牌与卡面设置、实时房间及自动卸载；游戏前端沿用现有样式。

开发已开始：[当前进度](docs/Go后端开发进度.md) · [Go 后端启动说明](backend/README.md) · [宝塔部署说明](deploy/baota/DEPLOY.md)。已有账号、玩家和内容管理、图片上传及发布回滚；v0.1.5.8提供本地对电脑/在线联机选择、公开房间列表、密码房；等待室先准备，五人全部准备后分配身份并进入选角，全员确认角色后自动开始五人联网技能局；九组已定义人物技能、军争锦囊和装备由Go结算，其他七名角色无已定义技能，2v2与斗地主仍仅支持本地练习。参见[联网范围](deploy/baota/ONLINE.md)。运行Go API及 `npm run dev` 后，主站和管理端可同源访问 `http://localhost:5180/` 与 `/admin/`。首页“设置”左侧提供登录/注册；本地试玩无需登录。

身份场基础规则见 [docs/rules.md](docs/rules.md)；2v2 与斗地主采用 [模式扩展实施记录](docs/模式扩展-实施与验收.md) 所列固定版本，数字版与补充纸模共用模式配置。

## 启动

```bash
npm ci
npm run build:local-engine  # 需要预装 Go；可用 GO_BIN 指定路径
npm run dev        # 打开 http://localhost:5180/
```

或双击 `启动游戏.bat`。生产构建：`npm run build`，产物在 `dist/`。

## 联网入口

主站选择身份暗局后进入房间，或访问 ?view=online。需要五名注册玩家准备后开局，分享 ?room=六位房间号 邀请入席。新房间使用人物技能规则，升级前的基础规则对局保持原版本，详见[部署、断线规则和验收](deploy/baota/ONLINE.md)。

## 模式与本地练习

- **身份场 · 五人**：司令（主公）、参谋（忠臣）、特务（内奸）、叛徒（反贼）×2，使用军争牌堆（99 张）。规则见 [docs/rules.md](docs/rules.md)。
- **六人演示局**：六人白板快打，基础牌堆，无身份与距离，用于熟悉出牌流程。
- **名人图鉴**：16 位名人的立绘、简介与技能。
- 图鉴已采用书房环境、墨绿皮面与象牙纸分层排版，基础体力为无框横排；实施与素材记录见 [名人图鉴改版方案](docs/名人图鉴改版方案.md)。
- **技能试演**：`?mode=jiang`（蒋介石）、`?mode=jiang&seat=ally`（参谋视角）、`?mode=daili`（戴笠）、`?mode=song`（宋美龄）、`?mode=song&seat=other`（其他角色视角）。宋美龄规则与操作见 [docs/song-skills.md](docs/song-skills.md)。
- **双人协作 · 2v2**：四人公开分队，一四甲队、二三乙队；公开将池依二、一、四、三选将，包含先后手与队友阵亡补偿。
- **斗地主 · 1v2**：地主与两名农民，身份公开；含地主初值加成、跋扈、农民补偿与阵营结算，可指定练习身份。
- **模式大厅**：三张入局请柬、规则摘要和一个「进入选角」入口。学习玩法与自由练习为辅助入口。
- [A4 模式补充牌](output/print/模式补充牌.html)：两页阵营／模式卡与一页主持参考，浏览器原尺寸打印。

地址栏测试参数：`?mode=demo6`、`?mode=identity5&seed=123`、`&fxslow=5`（特效放慢）、`&equipdemo=1`（开局随机发装备，检查装备区排版）。

新增入口：`?mode=team4&seed=8`、`?mode=landlord3&role=landlord`、`?mode=landlord3&role=farmer`。模式检查：`npm run check:modes`；启动开发服务后运行 `npm run check:modes-ui`。纸模复现：`npm run export:modes-paper`。

## 查阅规则的地方（玩家视角）

- **卡牌详情**：悬停、键盘聚焦或选中手牌，右下角显示牌名、时机、目标、效果和当前修正（如攻击范围、酒的加伤、不能使用的原因）。
- **角色技能与装备**：点击任意角色头像（包括自己）展开技能卡，列出技能全文与已装备的牌。
- **选将**：点击或用Enter/空格选择人物后切换技能详情；悬停及仅聚焦不会更换选择。候选和司令采用横排体力，底栏常驻显示已选姓名、返回与确认出战。实施与检查见 [选角界面改版方案](docs/选角界面改版方案.md)。
- **对局内规则摘要**：顶栏左侧的模式标签。
- **目标牌区**：过河拆桥、顺手牵羊和二级危安展开目标手牌／装备。手牌保持匿名牌背；点击单选、再次点击或Esc清除，确认后才处理。顺手获得的牌从原玩家牌区飞入手牌，拆桥进入弃牌堆，开启减少动态效果后直接落位。详见 [牌区与转移动效验收](docs/战斗牌区选择与转移动效方案.md#12-实施结果与验收记录)。
- **技能演出**：逢共与毁堤采用 LibTV 生成的花瓣／巨浪透明素材，均为3秒。逢共同步遮罩切换蓝萍→江青；毁堤包含压暗、卷浪、卡片震动及水色淡出。[预览、素材与验收记录](docs/技能演出-LibTV.md)。

## 检查与测试

```bash
# 规则回归（无需启动浏览器）：群体牌濒死、联谋目标条件、酒的时效、护心镜、判定牌堆耗尽等
npx esbuild scripts/rules-check.ts --bundle --platform=node --outfile=scripts/.rules.cjs && node scripts/.rules.cjs

# 电脑对局模拟：统计轮数与胜负分布，检查卡死
npx esbuild scripts/sim.ts --bundle --platform=node --outfile=scripts/.sim.cjs && node scripts/.sim.cjs 300
```

已有检查：`npm run check:rules`（同上，规则回归）、`npm run check:skills`（蒋介石技能 19 项）、`npm run check:song`（宋美龄规则与混合对局）、`npm run check:song-ui`（宋美龄四种窗口尺寸交互）、`check:codex`、`check:ui`、`check:polish`、`check:pick-art`。

牌区改版检查：`npm run check:card-zones`（请求、匿名映射、转移规则与权限）；启动开发服务后运行 `npm run check:card-zone-ui`（四种桌面尺寸、窄屏／大量手牌、真实飞牌来源、键盘、墨水与电脑视角、减少动态效果）。截图在 `output/playwright/card-zone-redesign/`，结果在 `output/checks/card-zone*-report.json`。

浏览器截图验收（需先 `npm run dev`，使用本机 Edge）：`npm run shots`、`node scripts/identity.mjs`、`node scripts/daili.mjs`、`node scripts/fxcheck.mjs`、`node scripts/flow.mjs`、`node scripts/discard.mjs`。截图保存在 `docs/screenshots/`。

注意：电脑对手会读取真实身份行动，自动模拟只能证明流程能走完，不能证明身份博弈与阵营平衡；后者需要五人真人盲测。

## 目录

```
src/
  game/        规则与状态：reducer（唯一结算入口）、cards / cardRules（牌数据与详情文字）、characters、skills、roles
  scene/       三维场景：牌桌、桌面卡牌飞入与弃牌动画、牌堆、筹码
  ui/          二维界面：角色框、手牌、牌面、卡牌详情、技能卡、选将、图鉴、结算
  styles/      tokens.css（颜色、字号、间距、层级）与各界面样式；seat-v2.css 为当前角色框样式
docs/
  rules.md           纸模规则 v0.1（规则唯一依据）
  skills-draft.md    其余名人的技能草案（未定稿）
  song-skills.md     宋美龄已确认规则、试演入口与检查记录
  art-prompts.md     立绘与牌面的生成提示词
public/assets/       发布用美术（已按显示尺寸压缩）
art-source/ui/       界面贴图高清原图归档，不随发布；重新压缩：powershell -File scripts/shrink-ui.ps1
```

## 宝塔单机部署 · v0.1.5.8

本版统一联机与本地角色框、目标/阶段提示、手牌详情和操作按钮，保留Go五人身份技能规则及全座位动画。升级需完整备份并执行migrate确认001—008，保留已有管理员、玩家、UID、好友和内容。仍无预置管理员；首次空库部署由部署者创建。

新增好友申请、随机唯一8位UID、玩家主页、复制UID与分享邀请名片。大厅「好友」位于「学习玩法」左侧；点击登录后的昵称进入账号窗口，再选择「玩家主页」。按完整昵称或UID查找玩家，重名通过UID区分，双方同意后建立好友关系。新老账号均持久化UID，升级不重置账号。使用说明见 [玩家与好友](docs/玩家与好友.md)。

正式路径为「git pull → 本机构建 → 迁移 → 切换版本 → 宝塔AI项目启停」。Nginx处理HTTPS与同源静态/API，Go只监听回环，PostgreSQL使用服务器现有实例。[部署说明](deploy/baota/DEPLOY.md)包含配置、真实IP、幂等启停、上传迁移、备份回滚和验收。脚本不安装系统软件、不修改Nginx/证书配置。

首次访问会弹出管理员初始化窗口：运行用户从服务器 `data/initial-setup.key` 读取一次性密钥，创建唯一管理员；完成后密钥文件删除，再访问只显示游戏。普通玩家继续在主站注册/登录，后台仅管理员可用；后台「账号设置」可修改密码。管理员不能删除、替换、降权或封禁。旧库已有一个管理员时保留原账号和密码；多个管理员时需按部署文档明确选择，不删除其余账号。

`npm run build:release`生成Linux amd64辅助ZIP与SHA-256文件；通过GO_BIN指定构建用Go，未指定时使用PATH。主站哈希资源在 `/_app/`，管理端资源在 `/admin/assets/`。上传文件进入应用目录的data/uploads；数据库兼容副本暂时保留，完整备份需包含数据库、uploads与私有角色包目录。产品发布号取package.json的releaseVersion；npm版本使用合法SemVer（本版0.1.5-8），发布标签和ZIP使用v0.1.5.8。

部署入口统一为deploy/baota/，旧部署文件可在Git历史中查阅。联网房间创建时固定后台发布目录，单机练习继续使用原型目录。Linux/Nginx/宝塔实机验收及4核2GB主机容量测试仍待目标服务器完成。

## 美术资产

- 人物立绘（12 张）与牌面插画由 tripo CLI 的 Image 2.5 生成，提示词见 `docs/art-prompts.md`。
- 体力白日、“盟”徽章、身份章外圈等界面图标同样由 Image 2.5 生成；图鉴边框、档案纸、身份名牌与按钮边框的来源与提示词见 `docs/jiang-skills.md`、`docs/ui-polish-assets.md`、`docs/pick-art.md`。

## 尚未完成

- 角色：16 人中 9 人已接入技能，正式模式使用已测试技能人物白名单；其余保持白板。模式试玩尚不能证明真人平衡性。
- 规则：尚无延时锦囊、无懈可击、判定区。
- 实体化：已提供模式补充牌；行动牌印刷模板、实物试印与桌测仍需后续完成。
- 平台：战斗界面以桌面 1280 宽以上为准；主页与新模式选角支持窄屏纵向滚动，手机战斗布局未适配。
- 其他：电脑策略简单且读取真实身份；2v2/斗地主联网模式及竞赛积分待开发。斗地主飞扬待判定区与延时锦囊接入后启用。

</details>
