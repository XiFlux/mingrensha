---
name: mingrensha-development
description: Develop, review, and prepare pull requests for the Mingrensha card game repository, including React UI, Go/Wasm local rules, online rooms, character packages, and backend services. Use when working in this repository or explaining its implementation.
---

# 名人杀项目开发

所有项目路径均以仓库根目录（含 `package.json`、`backend/` 的目录）为基准；本文件的参考链接相对本文件解析。本技能适用于本仓库，不要求贡献者安装外部技能。

## 先建立任务上下文

1. 读取根目录 [贡献规范](../../../CONTRIBUTING.md)，查看工作区差异，保留他人未提交改动。
2. 读取 [架构与数据流](references/architecture.md)，确认任务属于本地引擎、联机、界面、内容还是管理服务。
3. 按 [任务修改路线](references/change-routes.md) 查找实现与规则依据，再读涉及的代码和测试。不必一次载入全部角色定义和历史报告。
4. 按 [验证与交付](references/validation.md) 选择实际需要的检查，并在 PR 中记录证据。

## 关键约束

- 不在 React 或旧 TypeScript 入口中另写一套规则来绕过 Go。界面负责输入与展示，合法操作和结算由对应引擎决定。
- 新版正式牌桌共用 `backend/internal/localgame/current/` 的 Go 结算。五人、2v2 和斗地主沿用同一账号房协议。服务端验证会话及 CSRF，将命令回执、成员关系和快照写入同一 PostgreSQL 事务后，用 SSE 推送席位视图。
- v2 角色包用受限声明组合事件、条件、决策、分区状态、效果和已登记的复杂战斗能力。增加宿主能力时一并维护校验、服务端与 Wasm，例局由 packctl simulate 使用同一引擎执行。
- 正式选将与图鉴读取已发布的 v2 角色目录。新房固定目录和规则摘要，离线新档使用安装的包。按旧快照中的引擎和运行时标识恢复历史牌局。
- 区分确认规则、技能草案、历史说明和当前实现。发现冲突时报告具体差异；不要自行将草案当作玩法改动依据。
- 项目包含历史版本说明，版本号、已实现范围、脚本和迁移数量需以当前仓库核对。更换仓库所有者不意味着应改写既有角色包的 `packageId`。

## 技能维护

改动架构、目录、接口边界、生成链路或检查入口时，更新对应参考文档；只改数值或文字时通常无需重写架构图。记录可复用的实现约束，避免把一次调试日志或特定开发机路径写成长期要求。
