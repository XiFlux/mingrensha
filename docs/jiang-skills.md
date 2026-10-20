# 蒋介石与名人图鉴

本次在现有工程上增加蒋介石机制、开放 12 位名人图鉴。未采用旧技能草案中其他角色的技能，其技能列表留白。12 位人物简介已在后续更新中补齐，资料见 `docs/character-bios.md`。

## 进入方式

- 主菜单 → 名人图鉴 → 蒋介石 → 技能试演 / 以盟友身份试演。
- 对局右上角“名人图鉴”可随时查阅；查阅期间暂停电脑行动与结算，返回保留对局和选牌。
- 本地开发地址：`http://localhost:5180/?mode=codex`。
- 蒋介石试演：`?mode=jiang`；盟友试演：`?mode=jiang&seat=ally`。
- 前者为六人 4/4 无身份试演；后者为五人身份场，你为参谋，蒋介石为司令，沿用司令体力上限 +1 的原有规则。
- 原六人白板演示局继续使用原来的六位角色。五人身份场选到蒋介石时，使用同一套技能规则。

## 技能文本

文本以 `src/game/skills.ts` 为唯一来源。联谋采用用户最后提供的两段文字；蒋介石短句为“介于两石之间，十分中正”。图鉴中不插入规则例子或解释。

## 已确认并实现的结算

1. 联谋：蒋介石的摸牌阶段开始时清除全员旧盟；从其下家开始，存活的其他角色按座次各选择一次，支持者令本阶段摸牌数 +1 并获得盟。旧盟可持续跨过轮次边界，直到下个摸牌阶段开始。
2. 增减目标：每名有盟的其他角色依次可以增加或移除一名目标，也可保持不变。可移空；不能重复增加已有目标。增加时无距离与人数限制，仍检查目标存活与牌的作用条件。杀、决斗、顺手牵羊等不能指向使用者；顺手牵羊与过河拆桥要求目标区域内有牌。无中生有、桃、酒可增加其他合法目标；桃要求目标已受伤。
3. 牌只消耗一次，多目标分别结算。响应、选择目标区域的牌、濒死救援等暂停完成后，恢复后续目标。蒋介石救援使用桃也可触发联谋；原救援和群体伤害的剩余队列会在这次救援完全结算后恢复。
4. 毁堤：蒋介石出牌阶段发动，全局限一次。以现有一轮起点为界，下轮开始时其他存活角色获得冲淹，再下一轮开始时包括蒋介石在内的所有存活角色失去冲淹、获得余祸。发动后的轮次效果独立保留。
5. 冲淹：准备阶段弃置所有区域的牌；有盟可在手牌区、整个装备区各保留至多一张。可改选、不选，也可两区都不保留。准备阶段完成后再进入摸牌阶段。
6. 余祸：基础摸牌与联谋额外摸牌合计后减半，向上取整；出牌阶段无中生有等效果不减半。手牌上限 −1（与宋美龄丽质等修正叠加，最低为 0）；回合结束时有盟者失去余祸，没有盟则继续保留。（2026-10-19 修订：原“回合结束弃光手牌”已取消。）

## 目前范围

- 接入现有基本牌、即时锦囊与装备系统；响应打出的闪、决斗中打出的杀不进入使用牌的目标调整。
- 现有工程没有延时锦囊与判定区；冲淹处理目前实际存在的手牌区、装备区。以后添加判定区时需扩展区域处理。
- 电脑仍使用简单策略；演示局按座位奇偶决定是否支持联谋，身份场按原有阵营关系支持。试演是独立入口，不代表联网或完整规则产品。
- 其他 11 位角色技能保留空白；人物简介使用独立撰写并核对来源的生平概述。

## 验证与截图

- `npm run check:skills`：定向规则检查，以及 30 场包含蒋介石的自动身份局；逐次验证牌张守恒。
- `npm run check:codex`：1920×1080、1366×768、1280×720，检查 12 张人物素材、筛选、搜索、空白栏目、滚动和返回牌局。
- `npm run check:ui`：三档分辨率的初始、选牌选目标、结算和毁堤状态，以及盟友视角的联谋与冲淹流程。
- `npm run shots`：原六人演示局三档分辨率、三个状态的回归截图。
- 新截图与报告：`output/playwright/`、`output/playwright/skills/`。

## 新增美术资产

采用内置 image_gen 生成并保存到工程，不是 SVG；沿用原有 12 张实际人物立绘。

- `public/assets/ui/deco-portrait-frame.png`：透明黄铜/胡桃木装饰艺术人物边框；图鉴缩略卡与详情肖像共用。
- `public/assets/ui/codex-paper.png`：墨绿皮面、象牙白纸与黄铜细线的档案纸页。

### 边框提示词

```text
Use case: game UI raster asset. Create a single high quality 2D game portrait FRAME only, frontal orthographic flat scan, vertical 3:4 aspect ratio, 1024 by 1365 approximate. Shanghai 1930 Art Deco private club, restrained cinematic realism, premium physical trading card materials. Narrow worn antique brass border #B59860 with dark walnut recessed edges #34231C, sculpted stepped Art Deco corner details and very small engraved fan/sunburst geometries, subtle verdigris, finely brushed metal grain, contact shadows inside the actual frame. The frame occupies only the outermost 6 percent of the image on each edge, corners up to 10 percent, interior is a huge completely transparent rectangular portrait opening. Outside also transparent. The frame must remain simple enough to overlay full character illustration, no picture, no people, no lettering, no symbols, no medallions in the center. Antique brass only small tasteful highlights, elegant quiet geometry, no excessive baroque flourishes, no neon, no SVG or vector illustration look. Asset will overlay existing painted character portraits with CSS. Real material texture, crisp edges, translucent anti-aliasing, true transparent alpha center.
```

### 纸页提示词

```text
Use case: game UI raster texture. Asset type: wide landscape texture panel 3:2, front facing flat scan for an interactive 1930s Shanghai character encyclopedia. A large blank warm ivory laid paper sheet #E8DCC5 with extremely subtle linen fibers, mounted inside a dark emerald leather album #153D33. Outer leather border at most 4 percent wide. Thin antique brass #B59860 inlaid rules with restrained stepped Art Deco corners and tiny embossed fan ornaments, quiet geometry. Central 88 percent is clean bright warm ivory blank paper, uniform enough for crisp dark text overlay. Slight tactile edge shadows, gentle scuffing at margins only, elegant museum archival document quality. No letters, no writing, no diagrams, no images, no objects, no portrait frame in the center, no stains crossing center. Not yellow sepia, no burn marks, no ornate baroque scrollwork, no SVG/vector look. Clearly real photographic physical texture with soft studio illumination. Sharp frontal edges, no tilt or perspective.
```
