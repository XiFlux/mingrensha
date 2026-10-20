# 选将页美术更新 · 2026-10-19

本轮修改聚焦美术视觉，沿用当前版本的白日体力图案及战斗布局。

## 改动

- 体力条只显示实、空白日图案，移除可见数字；辅助阅读保留数值说明。
- 三张候选将牌与司令小像复用图鉴 `public/assets/ui/deco-portrait-frame.png`，以实际 PNG 纹理覆盖边缘。候选选中后保留亮边，并加“已选”签。
- 司令信息移除“5/5”文字，改为五格体力图案。
- 司令、参谋、特务、叛徒及未知身份均使用完整生成的圆形黄铜珐琅名牌，角色称谓嵌在图片中。复用到选将、对局、身份猜测和结算，状态与身份数据仍来自原有逻辑。
- 调整候选牌与说明的间距，保持人物框比例及主要按钮高度。

## 素材与生成方式

本轮使用内置 imagegen 工具生成五张透明 PNG；没有使用 SVG 或纯 CSS 图案代替名牌。原素材未删除，新文件独立保存。

### 司令

项目素材：`public/assets/ui/role-medallion-commander.png`

生成原件：`C:/Users/Estour/.codex/generated_images/01a14f3b-1777-7350-94be-beb7c551d809/exec-ed3d8819-47df-4026-bbcb-f9943fa92dd0.png`

最终提示词：

```text
Use case: stylized-concept. Asset type: finished circular identity medallion PNG for a 1930s Shanghai Art Deco card battle interface. Primary request: one premium ROUND identity nameplate, commander. Perfectly circular silhouette viewed straight on, no perspective, centered on square canvas, fills 92% of image with 4% transparent padding. Thick worn antique brass rim #B59860, shallow layered metal bevel, fine material grain, precise symmetric stepped Art Deco rays. Flat deep oxblood red enamel #702B28 center, a little natural wear, no glossy bubble or domed plastic. Large central two-character Chinese Song type carved/embossed in warm ivory #F4E6C7. Exact text ONLY: “司令”. Text runs horizontally on one line, clear enough at 64 pixels, fills about 67% of inner disk width. For single question mark make it equally prominent. All identity information must be part of this single raster image. Calm premium physical game token, commercial Chinese card game UI art, tightly controlled details. Genuinely transparent alpha outside the circular token and around edges. No rectangle, no shield, no banner or ribbon, no wings, no real party emblems, no extra text, no stars, no number, no watermark. No vector/SVG style, no gradients in background, no scene, no supporting objects.
```

### 参谋

项目素材：`public/assets/ui/role-medallion-staff.png`

生成原件：`C:/Users/Estour/.codex/generated_images/01a14f3b-1777-7350-94be-beb7c551d809/exec-b8929361-0b8b-4325-9fb4-aa9ca85f3e15.png`

最终提示词：

```text
Use case: stylized-concept. Asset type: finished circular identity medallion PNG for a 1930s Shanghai Art Deco card battle interface. Primary request: one premium ROUND identity nameplate, staff. Perfectly circular silhouette viewed straight on, no perspective, centered on square canvas, fills 92% of image with 4% transparent padding. Thick worn antique brass rim #B59860, shallow layered metal bevel, fine material grain, fine engraved concentric geometric bands. Flat muted steel teal enamel #285762 center, a little natural wear, no glossy bubble or domed plastic. Large central two-character Chinese Song type carved/embossed in warm ivory #F4E6C7. Exact text ONLY: “参谋”. Text runs horizontally on one line, clear enough at 64 pixels, fills about 67% of inner disk width. For single question mark make it equally prominent. All identity information must be part of this single raster image. Calm premium physical game token, commercial Chinese card game UI art, tightly controlled details. Genuinely transparent alpha outside the circular token and around edges. No rectangle, no shield, no banner or ribbon, no wings, no real party emblems, no extra text, no stars, no number, no watermark. No vector/SVG style, no gradients in background, no scene, no supporting objects.
```

### 特务

项目素材：`public/assets/ui/role-medallion-agent.png`

生成原件：`C:/Users/Estour/.codex/generated_images/01a14f3b-1777-7350-94be-beb7c551d809/exec-2994432f-e24a-4def-a80b-5f0db08b39ac.png`

最终提示词：

```text
Use case: stylized-concept. Asset type: finished circular identity medallion PNG for a 1930s Shanghai Art Deco card battle interface. Primary request: one premium ROUND identity nameplate, agent. Perfectly circular silhouette viewed straight on, no perspective, centered on square canvas, fills 92% of image with 4% transparent padding. Thick worn antique brass rim #B59860, shallow layered metal bevel, fine material grain, discreet angular fan cuts. Flat smoked aubergine enamel #4F4058 center, a little natural wear, no glossy bubble or domed plastic. Large central two-character Chinese Song type carved/embossed in warm ivory #F4E6C7. Exact text ONLY: “特务”. Text runs horizontally on one line, clear enough at 64 pixels, fills about 67% of inner disk width. For single question mark make it equally prominent. All identity information must be part of this single raster image. Calm premium physical game token, commercial Chinese card game UI art, tightly controlled details. Genuinely transparent alpha outside the circular token and around edges. No rectangle, no shield, no banner or ribbon, no wings, no real party emblems, no extra text, no stars, no number, no watermark. No vector/SVG style, no gradients in background, no scene, no supporting objects.
```

### 叛徒

项目素材：`public/assets/ui/role-medallion-rebel.png`

生成原件：`C:/Users/Estour/.codex/generated_images/01a14f3b-1777-7350-94be-beb7c551d809/exec-6b5e484f-a5dc-4712-81e3-377428293c2c.png`

最终提示词：

```text
Use case: stylized-concept. Asset type: finished circular identity medallion PNG for a 1930s Shanghai Art Deco card battle interface. Primary request: one premium ROUND identity nameplate, rebel. Perfectly circular silhouette viewed straight on, no perspective, centered on square canvas, fills 92% of image with 4% transparent padding. Thick worn antique brass rim #B59860, shallow layered metal bevel, fine material grain, strong engraved chevrons around the rim. Flat deep forest jade enamel #2C5140 center, a little natural wear, no glossy bubble or domed plastic. Large central two-character Chinese Song type carved/embossed in warm ivory #F4E6C7. Exact text ONLY: “叛徒”. Text runs horizontally on one line, clear enough at 64 pixels, fills about 67% of inner disk width. For single question mark make it equally prominent. All identity information must be part of this single raster image. Calm premium physical game token, commercial Chinese card game UI art, tightly controlled details. Genuinely transparent alpha outside the circular token and around edges. No rectangle, no shield, no banner or ribbon, no wings, no real party emblems, no extra text, no stars, no number, no watermark. No vector/SVG style, no gradients in background, no scene, no supporting objects.
```

### ？

项目素材：`public/assets/ui/role-medallion-hidden.png`

生成原件：`C:/Users/Estour/.codex/generated_images/01a14f3b-1777-7350-94be-beb7c551d809/exec-f2cc6cc9-9ec8-47f8-85ec-338e38d15a26.png`

最终提示词：

```text
Use case: stylized-concept. Asset type: finished circular identity medallion PNG for a 1930s Shanghai Art Deco card battle interface. Primary request: one premium ROUND identity nameplate, hidden. Perfectly circular silhouette viewed straight on, no perspective, centered on square canvas, fills 92% of image with 4% transparent padding. Thick worn antique brass rim #B59860, shallow layered metal bevel, fine material grain, restrained symmetric geometric grooves. Flat matte charcoal enamel #2B302C center, a little natural wear, no glossy bubble or domed plastic. Large central two-character Chinese Song type carved/embossed in warm ivory #F4E6C7. Exact text ONLY: “？”. Text runs horizontally on one line, clear enough at 64 pixels, fills about 67% of inner disk width. For single question mark make it equally prominent. All identity information must be part of this single raster image. Calm premium physical game token, commercial Chinese card game UI art, tightly controlled details. Genuinely transparent alpha outside the circular token and around edges. No rectangle, no shield, no banner or ribbon, no wings, no real party emblems, no extra text, no stars, no number, no watermark. No vector/SVG style, no gradients in background, no scene, no supporting objects.
```

## 验证与预览

启动：双击 `启动游戏.bat`，或 `npm run dev` 后打开 `http://localhost:5180/`。

参考截图对应的选将入口：`http://localhost:5180/?mode=identity5&seed=5071`（叛徒，司令蒋介石，候选戴笠、张啸林、孟小冬）。

`npm run check:pick-art` 检查 1920×1080、1366×768、1280×720、1068×871 的未选、选中与进入对局状态，以及四种身份变体、键盘选择、身份猜测、图片加载、无数字体力、候选牌比例与边界。实际截图与报告保存至 `output/playwright/pick-art/`。生产构建：`npm run build`。

