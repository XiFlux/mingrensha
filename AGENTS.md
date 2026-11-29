# AI 协作入口

本文件面向在本仓库工作的 AI 编码助手。先读取 [项目开发 Skill](.agents/skills/mingrensha-development/SKILL.md)，再按任务读取其中指定的参考文档和实际代码；贡献流程与验收标准见 [CONTRIBUTING.md](CONTRIBUTING.md)。不支持自动发现技能的工具也可直接按链接读取，无需安装插件。

仓库技能随项目版本维护，不依赖某台开发机的全局技能或绝对路径。文档中的架构是导航，实际行为需核对当前代码；发现说明过时，在相关变更中一并修正。

- 本地规则与 AI 在 `backend/internal/localgame/`，由 Go/Wasm 执行；`src/game/reducer.ts` 是桥接导出入口。
- 联机规则在 `backend/internal/game/`，房间服务在 `backend/internal/online/`；涉及两端的行为分别验证。
- 已发布数据库迁移不可改写；不要重置现有数据库、管理员或玩家数据。
- 按改动范围运行检查，明确报告失败、跳过及环境限制，不把历史报告当作本次验证。
- 提交 PR 时使用 `.github/pull_request_template.md`。使用 AI 的贡献者仍负责审查差异和验证结果；涉及架构、规则、协议、生成流程或验证入口的变更，同步维护本技能相关内容。
