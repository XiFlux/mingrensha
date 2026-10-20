# 战斗界面素材与交互更新

2026-10-18。新增 8 张实际 PNG 栅格资产，均由内置 imagegen 图像生成工具生成并具有透明背景；没有使用 SVG 代替。原有角色立绘与图鉴纸页、人物框保留。

## 素材清单

| 文件（public/assets/ui/） | 用途 |
| --- | --- |
| hp-full.png | 绿色枪形实血量，每枪代表 1 点体力 |
| hp-empty.png | 灰色枪形空血量 |
| role-commander.png | 司令名牌 |
| role-staff.png | 参谋名牌 |
| role-agent.png | 特务名牌 |
| role-rebel.png | 叛徒名牌 |
| role-hidden.png | 未公开身份的问号名牌 |
| button-frame.png | 操作按钮、顶栏按钮与战报按钮的统一黄铜木质边框 |

血条统一移到角色牌右侧竖排，按体力上限排列，无可见数字；辅助阅读保留数字体力说明。当前技能置于血条下方，未设计技能的角色留白；冲淹、余祸随对局状态出现或移除。手牌数放大并增加倾斜牌背图案，示意外围不加底框，人物牌黄铜边框继续保留。

人物底部设武器、防具、防御座驾、进攻座驾四格装备区，空槽淡化，装备后显示牌名及射程或类别标识；姓名保留在装备区上方。艺术身份名牌加宽至94像素，从人物左上角伸出，使用contain保持原始图片比例；阶段提示移至右侧血条上方，避免名牌、手牌数与阶段互相遮挡。窄窗口重新分配上方座位位置与右侧技能间距，未生成新的图片素材。

身份猜测仅在本地界面保存，点击未公开身份名牌后可设置参谋、特务或叛徒，支持修改、清除、Escape关闭与键盘焦点返回。猜测名牌显示“疑”，真实身份公开后优先显示真实身份。它不改变身份、目标、体力、日志或电脑决策。为防止误选目标，名牌按钮与目标选择按钮互为同级。

## 生成提示词与原始文件

工具：内置 imagegen（工具实际模型由平台提供，未配置自定义模型）。原始图片目录：`C:/Users/Estour/.codex/generated_images/01a14f3b-1777-7350-94be-beb7c551d809/`。

### hp-full.png

原始文件：`exec-d23f7131-9efa-4149-a14b-87efad8bdd16.png`

```text
Use case: game UI raster asset. One single horizontal Mauser C96 style 1930s pistol emblem, side profile, barrel points LEFT and grip drops at RIGHT. Compact instantly readable silhouette with the short magazine box in front of trigger, no ammunition. Premium realistic sculpted JADE GREEN enamel relief, saturated medium emerald #5B9D68 bright green center, dark green recessed details, very thin worn brass rim #B59860. This is ONE FULL HEALTH pip for a Shanghai Art Deco card game, shown at about 34 x 22 pixels in a vertical stack. Fill most of a 3:2 landscape canvas with this one clearly readable gun, substantial broad silhouette, flat orthographic view, soft relief only, crisp edge. Transparent background, tight crop with 4% padding. No pedestal, no badge frame, no text, no numbers, no extra objects. Raster material texture, not SVG/vector, no photoreal photo background, no neon. All exterior and spaces inside trigger guard genuinely transparent.
```

### hp-empty.png

原始文件：`exec-a7900e92-17dc-443a-a7a9-439892a22232.png`

```text
Use case: game UI raster asset. One single horizontal Mauser C96 style 1930s pistol emblem, side profile, barrel points LEFT and grip drops at RIGHT. Compact instantly readable silhouette with the short magazine box in front of trigger, no ammunition. Premium realistic sculpted EMPTY HEALTH counterpart: matte gunmetal GREY #747976 center, charcoal recessed details, thin dull pewter rim, a clearly grey hollow-looking inset center, no green anywhere. This is ONE EMPTY HEALTH pip for a Shanghai Art Deco card game, shown at about 34 x 22 pixels in a vertical stack. Fill most of a 3:2 landscape canvas with this one clearly readable gun, substantial broad silhouette, flat orthographic view, soft relief only, crisp edge. Transparent background, tight crop with 4% padding. No pedestal, no badge frame, no text, no numbers, no extra objects. Raster material texture, not SVG/vector, no neon. All exterior and spaces inside trigger guard genuinely transparent.
```

### role-commander.png

原始文件：`exec-af095d4d-29f1-40e5-aa7d-56f4834f7245.png`

```text
Use case: game UI raster asset. A single compact horizontal identity nameplate for a 1930s Shanghai Art Deco card battle UI. Wide 2.2:1 aspect ratio, fills the canvas tightly, transparent background outside the plaque, front-on orthographic, perfectly straight. Thick tactile beveled metal rim, stepped Art Deco corners, fine worn brass inlay #B59860, subtle material grain, restrained geometric fan details only at ends, no weapons, no stars, no badges of real organizations. Flat shallow relief, crisp edges, highly legible at 64 x 34 px. Not SVG, not flat vector. Big clean centered Chinese Song lettering in warm ivory #F6E8C8, two characters only, enough padding. No other text or numbers. Identity: commander. Exact Chinese text: “司令”. Deep oxblood red enamel face #6E2B26, aged brass gold rim, authoritative sober ceremonial design.
```

### role-staff.png

原始文件：`exec-6504202c-9368-4232-b1e8-c329f68ebbc2.png`

```text
Use case: game UI raster asset. A single compact horizontal identity nameplate for a 1930s Shanghai Art Deco card battle UI. Wide 2.2:1 aspect ratio, fills the canvas tightly, transparent background outside the plaque, front-on orthographic, perfectly straight. Thick tactile beveled metal rim, stepped Art Deco corners, fine worn brass inlay #B59860, subtle material grain, restrained geometric fan details only at ends, no weapons, no stars, no badges of real organizations. Flat shallow relief, crisp edges, highly legible at 64 x 34 px. Not SVG, not flat vector. Big clean centered Chinese Song lettering in warm ivory #F6E8C8, two characters only, enough padding. No other text or numbers. Identity: staff officer. Exact Chinese text: “参谋”. Muted steel teal enamel face #245765, aged pale brass rim, precise and understated military office elegance.
```

### role-agent.png

原始文件：`exec-5d64a450-0925-4439-9b7f-7441167599a6.png`

```text
Use case: game UI raster asset. A single compact horizontal identity nameplate for a 1930s Shanghai Art Deco card battle UI. Wide 2.2:1 aspect ratio, fills the canvas tightly, transparent background outside the plaque, front-on orthographic, perfectly straight. Thick tactile beveled metal rim, stepped Art Deco corners, fine worn brass inlay #B59860, subtle material grain, restrained geometric fan details only at ends, no weapons, no stars, no badges of real organizations. Flat shallow relief, crisp edges, highly legible at 64 x 34 px. Not SVG, not flat vector. Big clean centered Chinese Song lettering in warm ivory #F6E8C8, two characters only unless otherwise specified, enough padding. No other text or numbers. Identity: secret agent. Exact Chinese text: “特务”. Smoked aubergine enamel face #4E4055, darkened antique brass rim, quiet mysterious intelligence dossier design, no neon purple.
```

### role-rebel.png

原始文件：`exec-4c0392d7-fe23-41d8-8305-1dbffae3b7a0.png`

```text
Use case: game UI raster asset. A single compact horizontal identity nameplate for a 1930s Shanghai Art Deco card battle UI. Wide 2.2:1 aspect ratio, fills the canvas tightly, transparent background outside the plaque, front-on orthographic, perfectly straight. Thick tactile beveled metal rim, stepped Art Deco corners, fine worn brass inlay #B59860, subtle material grain, restrained geometric fan details only at ends, no weapons, no stars, no badges of real organizations. Flat shallow relief, crisp edges, highly legible at 64 x 34 px. Not SVG, not flat vector. Big clean centered Chinese Song lettering in warm ivory #F6E8C8, two characters only unless otherwise specified, enough padding. No other text or numbers. Identity: rebel. Exact Chinese text: “叛徒”. Deep forest jade enamel face #2A5140, tarnished antique brass rim, strong angular engraved corner geometry.
```

### role-hidden.png

原始文件：`exec-fbaa79ce-7be7-4823-b7fb-f954bdf04a75.png`

```text
Use case: game UI raster asset. A single compact horizontal identity nameplate for a 1930s Shanghai Art Deco card battle UI. Wide 2.2:1 aspect ratio, fills the canvas tightly, transparent background outside the plaque, front-on orthographic, perfectly straight. Thick tactile beveled metal rim, stepped Art Deco corners, fine worn brass inlay #B59860, subtle material grain, restrained geometric fan details only at ends, no weapons, no stars, no badges of real organizations. Flat shallow relief, crisp edges, highly legible at 64 x 34 px. Not SVG, not flat vector. Big clean centered Chinese Song lettering in warm ivory #F6E8C8, two characters only unless otherwise specified, enough padding. No other text or numbers. Identity: unknown. Exact central symbol only: “？”. Matte charcoal enamel face #262925, dull pewter and worn brass rim, mysterious sealed dossier design. Only this single big question mark, no Chinese letters.
```

### button-frame.png

原始文件：`exec-078ac466-d5fd-4499-b855-7d6952f325ee.png`

```text
Use case: game UI raster asset. One empty wide horizontal button FRAME, a realistic 1930s Shanghai Art Deco brass and dark walnut miniature engraved game interface bezel. Canvas aspect 4:1, frame tightly fills full canvas with 2 percent padding only. Completely TRANSPARENT large center for code-rendered button color and live text. Narrow worn brushed brass border #B59860, dark walnut undercuts #34231C, soft shallow embossed edge shadows, stepped geometric corners, tiny fan grooves at each corner. Outer edges exactly rectangular and straight for nine-slice scaling in CSS. Frame thickness about 10 percent of canvas height, corner ornaments in outermost 16 percent of height. NO text, NO glyphs, no central ornament, no object inside center. True transparent alpha in the entire center and outside the frame. Premium physical board game material, clear quiet geometric Art Deco, not baroque, not vector or SVG, no neon, no excessive shine.
```

## 验证

- `npm run check:polish`：1920×1080、1366×768、1280×720、1068×871 下的初始、选目标、结算和身份猜测流程；截图保存在 `output/playwright/polish/`。
- `npm run check:ui`：三种标准尺寸的技能出牌、无中生有多目标、毁堤及盟友视角。
- `npm run check:codex`：三种标准尺寸下的图鉴、简介、搜索、筛选与返回状态。
- `npm run check:skills`：规则单测与自动对局回归。

最近一次布局调整的检查已通过：四种尺寸均检查角色边框保留、手牌数量外围无框、身份名牌外移与比例、四个装备槽、技能位于右侧血条下方；通过实际出牌装备狙击枪，确认装备区更新。另通过身份猜测设置、改选、清除、Escape和目标保留，三种标准尺寸的技能全流程与生产构建。最新截图与报告保存于 `output/playwright/seat-layout/`；命令为设置 `OUT=output/playwright/seat-layout` 后运行 `npm run check:polish`。

启动方式不变：双击项目中的 `启动游戏.bat`，或运行 `npm run dev` 后打开 `http://localhost:5180/`。六人技能试演：`?mode=jiang`；五人盟友试演：`?mode=jiang&seat=ally`。

