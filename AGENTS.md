# AI 协作入口

本文件面向在本仓库工作的 AI 编码助手。先读取 [项目开发 Skill](.agents/skills/mingrensha-development/SKILL.md)，再按任务读取其中指定的参考文档和实际代码；贡献流程与验收标准见 [CONTRIBUTING.md](CONTRIBUTING.md)。不支持自动发现技能的工具也可直接按链接读取，无需安装插件。

仓库技能随项目版本维护，不依赖某台开发机的全局技能或绝对路径。文档中的架构是导航，实际行为需核对当前代码；发现说明过时，在相关变更中一并修正。

- 正式牌桌从 `src/salon/main.tsx` 进入。离线 Go/Wasm、五人账号房 `salon-v4` 和 2v2／斗地主邀请桌共用 `backend/internal/localgame/current/` 的规则、AI 和按席位投影。
- 账号房在 `backend/internal/online/` 持久化，按已保存的引擎标识恢复历史对局。邀请桌在 `backend/internal/salonroom/` 保存进程内状态。涉及规则、可见信息和重连时，分别验证受影响的入口。
- 已发布数据库迁移不可改写；不要重置现有数据库、管理员或玩家数据。
- 按改动范围运行检查，明确报告失败、跳过及环境限制，不把历史报告当作本次验证。
- 提交 PR 时使用 `.github/pull_request_template.md`。使用 AI 的贡献者仍负责审查差异和验证结果；涉及架构、规则、协议、生成流程或验证入口的变更，同步维护本技能相关内容。
