# 名人杀 0.1.6.0 合并版

以仓库归档 7e3cade34ba0401866ac539f1db119085b72689f 为基础，将《海上暗局》Demo 的技能结算、电脑决策和玩家视角移入 Go。正式角色池含 17 名角色，技能说明、初始资料和立绘索引位于 `backend/internal/localgame/current/characters.json`。历史人物条目供旧数据引用。

## 运行

Windows x64 试玩包需完整解压，再双击「名人杀.exe」。主机需要 Edge WebView2 运行时。离线可玩五人、八人、协作 2v2、斗地主。协作和斗地主可从大厅点「联机入席」→「本机开桌」，朋友从同一局域网打开邀请链接。临时桌随进程关闭而清空。

开发环境按仓库要求安装 Go 与 Node，执行 `npm ci` 和 `npm run dev`。生产前端执行 `npm run build`、`npm run build:admin`。在 Windows x64 上执行 `pwsh -File scripts/build-windows.ps1` 可生成同款试玩包。额外的五人账号房、好友和后台使用完整 Go 服务与 PostgreSQL，部署沿用仓库的[部署文档](../deploy/baota/ONLINE.md)。

## 对局从哪里结算

| 入口 | 执行规则的位置 | 状态保存位置 |
| --- | --- | --- |
| 离线单机、教学与技能演示 | 浏览器或 WebView2 加载 Go/Wasm | 当前客户端内存 |
| 邀请桌 | `cmd/table` 或主服务中的同一 Go 包 | 房主服务进程内存 |
| 新版五人账号房 | 主服务调用同一 Go 包，按席位投影 | PostgreSQL，支持断线和服务重启后恢复 |

`src/salon` 负责 React 界面、Three.js 牌桌、粒子、牌面动画、音乐与音声。玩家提交操作，Go 校验当前决策者及目标，完成技能、摸弃牌、濒死与胜负结算。联机按席位返回可见状态。角色结算按主题分在 `backend/internal/localgame/current`，例如 `cai.go`、`du.go`、`buildings.go` 和 `ink_actions.go`。

网站账号房默认选「新版正式规则」。老客户端、已开始的历史房间和房主明确选「后台发布的角色包」时，沿用对应版本的 Go 结算。旧版后台的自定义包独立于新版正式角色池，发布旧包不会改写正式技能。

## 回归验证

在 `backend` 目录运行 `go test ./...`。设置 `TEST_DATABASE_URL` 指向专用测试库，并提供 `pg_dump`、`pg_restore` 后，测试会覆盖真实存档、重启、重复提交及备份恢复。

构建本地引擎后，运行 `npm run check:salon` 可检查正式角色与核心交互。也可在项目根目录运行 `node scripts/run-local-check.mjs scripts/salon/caiyp-check.ts`。相同入口可运行 `du-check.ts`、`zhang-check.ts`、`identity-eight-check.ts`、`board-effects-check.ts` 等新版用例，直接检查实际交付的 Go/Wasm。
