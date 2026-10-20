# 美术资产生成记录

工具：tripo CLI 0.7.0，模型 `chat_image_2.5_flare`（Image 2.5）。人物立绘用 image-to-image，以杜月笙立绘 du.jpg 为画风参考；牌面插画用 text-to-image。原图 2048×2048，入库时缩为 JPEG（立绘 1024，牌面 768）。

重新生成示例：`tripo generate text-to-image "<提示词>" --model chat_image_2.5_flare`，或 `tripo generate image-to-image public/assets/portraits/du.jpg --prompt "<提示词>" --model chat_image_2.5_flare`。

## 黄金荣 huang.jpg

```text
Using [image 1] only as a style reference (same realistic painterly rendering, same warm brass side lighting, same blurred 1930s Shanghai private casino background with green baize tables, brass lamps and dark walnut panelling, same half-length framing and 3:4 vertical crop), paint a DIFFERENT person: a heavy-set Chinese man in his late fifties, broad fleshy face, closely cropped greying hair, calm commanding expression, seated firmly and solidly. He wears a dark double-breasted 1930s Western suit with waistcoat, a gold watch chain and a dark tie. Colour accents: deep wine red and aged gold. Commercial card-game character art, film-poster colour mood, not sepia. No text, no frame, no watermark.
```

## 张学良 zhang.jpg

```text
Using [image 1] only as a style reference (same realistic painterly rendering, same warm brass side lighting, same blurred 1930s Shanghai private casino background with green baize tables, brass lamps and dark walnut panelling, same half-length framing with the face in the upper third), paint a DIFFERENT person: a lean young Chinese man around thirty, short neatly combed black hair, composed and steady gaze, sharp jawline. He wears a 1930s Republic of China army officer uniform in grey-blue wool with high collar, shoulder boards, polished buttons and a leather Sam Browne belt. Colour accents: grey-blue and olive military green. Commercial card-game character art, film-poster colour mood, not sepia, not a photograph. No text, no frame, no watermark.
```

## 胡蝶 hudie.jpg

```text
Using [image 1] only as a style reference (same realistic painterly rendering, same warm brass side lighting, same blurred 1930s Shanghai private casino background with green baize tables, brass lamps and dark walnut panelling, same half-length framing with the face in the upper third), paint a DIFFERENT person: a glamorous Chinese film actress in her late twenties, round face, gentle confident smile with dimples, glossy finger-waved 1930s curled black hair, pearl earrings. She wears a luxurious silk qipao with fine embroidered pattern and a fur stole over one shoulder. Silver-screen star presence. Colour accents: purple-grey and warm gold. Commercial card-game character art, film-poster colour mood, not sepia, not a photograph. No text, no frame, no watermark.
```

## 阮玲玉 ruan.jpg

```text
Using [image 1] only as a style reference (same realistic painterly rendering, same warm brass side lighting, same blurred 1930s Shanghai private casino background with green baize tables, brass lamps and dark walnut panelling, same half-length framing with the face in the upper third), paint a DIFFERENT person: a Chinese film actress in her mid twenties with delicate features, reserved introspective expression, eyes looking slightly away from the viewer, short softly waved 1930s black hair. She wears an elegant plain pale qipao with minimal ornament and a thin cardigan. Quiet melancholy elegance. Colour accents: muted teal green and cream white. Commercial card-game character art, film-poster colour mood, not sepia, not a photograph. No text, no frame, no watermark.
```

## 周璇 zhou.jpg

```text
Using [image 1] only as a style reference (same realistic painterly rendering, same warm brass side lighting, same blurred 1930s Shanghai private casino background with green baize tables, brass lamps and dark walnut panelling, same half-length framing with the face in the upper third), paint a DIFFERENT person: a young Chinese singer-actress around twenty, bright lively eyes and a hint of a playful smile, short curled 1930s black hair with a delicate jewelled flower hair ornament. She wears a fitted vintage qipao with small floral pattern. Colour accents: warm beige and deep red. Commercial card-game character art, film-poster colour mood, not sepia, not a photograph. No text, no frame, no watermark.
```

## 杀 cards/sha.jpg

```text
Single card illustration for a premium 1930s Shanghai noir card game. Artistic silhouette style: subject rendered as a solid deep black ink silhouette with no visible face or facial features, set on warm ivory rice paper (#E8DCC5). The whole image is like Chinese ink-wash painting meets Art Deco film poster: soft grey ink washes, dry-brush texture, and the outer edges of the illustration dissolve naturally into the paper with ink bleeding and feathering, fading to plain ivory at all four borders. Limited palette: black ink, warm greys, ivory paper, plus one restrained accent colour. Square composition, subject centred with generous empty margin. No text, no letters, no frame, no border, no watermark. Subject: a man in a fedora hat and long trench coat seen in side profile, one arm extended forward aiming a pistol, his figure a black silhouette with a motion-blur ghost afterimage trailing behind him like smeared ink, face completely hidden in shadow. Accent: a thin streak of dark vermilion red (#963D36) ink at the muzzle.
```

## 闪 cards/shan.jpg

```text
Single card illustration for a premium 1930s Shanghai noir card game. Artistic silhouette style: subject rendered as a solid deep black ink silhouette with no visible face or facial features, set on warm ivory rice paper (#E8DCC5). The whole image is like Chinese ink-wash painting meets Art Deco film poster: soft grey ink washes, dry-brush texture, and the outer edges of the illustration dissolve naturally into the paper with ink bleeding and feathering, fading to plain ivory at all four borders. Limited palette: black ink, warm greys, ivory paper, plus one restrained accent colour. Square composition, subject centred with generous empty margin. No text, no letters, no frame, no border, no watermark. Subject: a slender figure in a long coat holding a black umbrella, twisting and stepping sideways out of the way in a narrow rainy 1930s Shanghai shikumen stone lane with gas street lamps and low brick houses, the body splitting into two or three overlapping ghost silhouettes to show a swift dodge, diagonal rain strokes. Accent: faint cold blue-grey wash. Strictly historical 1930s setting: absolutely no modern skyline, no TV tower, no Oriental Pearl Tower, no skyscrapers.
```

## 桃 cards/tao.jpg

```text
Single card illustration for a premium 1930s Shanghai noir card game. Artistic silhouette style: subject rendered as a solid deep black ink silhouette with no visible face or facial features, set on warm ivory rice paper (#E8DCC5). The whole image is like Chinese ink-wash painting meets Art Deco film poster: soft grey ink washes, dry-brush texture, and the outer edges of the illustration dissolve naturally into the paper with ink bleeding and feathering, fading to plain ivory at all four borders. Limited palette: black ink, warm greys, ivory paper, plus one restrained accent colour. Square composition, subject centred with generous empty margin. No text, no letters, no frame, no border, no watermark. Subject: a banquet table seen at eye level with a tall stacked pyramid of Chinese longevity peach buns (shoutao) on a porcelain plate, the peaches painted in soft pink and white with gentle red blush, green leaves, inside a traditional indoor banquet hall with red lanterns and carved wooden screens, while the banquet guests behind are black silhouettes raising cups, out of focus. Accent: soft peach pink and a touch of vermilion. Strictly historical 1930s setting: absolutely no modern skyline, no TV tower, no Oriental Pearl Tower, no skyscrapers.
```

## 无中生有 cards/wuzhong.jpg

```text
Single card illustration for a premium 1930s Shanghai noir card game. Artistic silhouette style: subject rendered as a solid deep black ink silhouette with no visible face or facial features, set on warm ivory rice paper (#E8DCC5). The whole image is like Chinese ink-wash painting meets Art Deco film poster: soft grey ink washes, dry-brush texture, and the outer edges of the illustration dissolve naturally into the paper with ink bleeding and feathering, fading to plain ivory at all four borders. Limited palette: black ink, warm greys, ivory paper, plus one restrained accent colour. Square composition, subject centred with generous empty margin. No text, no letters, no frame, no border, no watermark. Subject: a gloved hand in a dark suit sleeve, black silhouette, flicking open and two playing cards materialising out of swirling ink smoke as if from nothing, a gambler's sleight of hand. Accent: muted antique brass gold (#B59860) on the card edges.
```
