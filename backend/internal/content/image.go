package content

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
)

const MaxUpload = 5 * 1024 * 1024

type Image struct {
	ID, MIME        string
	Width, Height   int
	Data, Thumbnail []byte
}

// Normalize decodes actual pixels and re-encodes them, stripping metadata and appended payloads.
func Normalize(data []byte) (Image, error) {
	out := Image{}
	if len(data) > MaxUpload {
		return out, fmt.Errorf("图片不能超过5 MB")
	}
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || (format != "png" && format != "jpeg") {
		return out, fmt.Errorf("仅支持有效的PNG或JPEG图片")
	}
	if cfg.Width < 32 || cfg.Height < 32 || cfg.Width > 4096 || cfg.Height > 4096 || int64(cfg.Width)*int64(cfg.Height) > 12000000 {
		return out, fmt.Errorf("图片宽高需为32至4096像素，总像素不超过1200万")
	}
	im, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return out, fmt.Errorf("图片内容损坏")
	}
	var full bytes.Buffer
	if format == "png" {
		err = png.Encode(&full, im)
		out.MIME = "image/png"
	} else {
		err = jpeg.Encode(&full, im, &jpeg.Options{Quality: 92})
		out.MIME = "image/jpeg"
	}
	if err != nil || full.Len() > 8*1024*1024 {
		return out, fmt.Errorf("处理后的图片超过8 MB，请缩小图片")
	}
	w, h := cfg.Width, cfg.Height
	if w > 512 || h > 512 {
		if w >= h {
			h = h * 512 / w
			w = 512
		} else {
			w = w * 512 / h
			h = 512
		}
	}
	thumb := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			r, g, b, a := im.At(x*cfg.Width/w, y*cfg.Height/h).RGBA() // composite transparency onto ivory
			inv := uint32(65535) - a
			thumb.SetRGBA(x, y, color.RGBA{uint8((r + inv*245/255) >> 8), uint8((g + inv*237/255) >> 8), uint8((b + inv*221/255) >> 8), 255})
		}
	}
	var small bytes.Buffer
	if err = jpeg.Encode(&small, thumb, &jpeg.Options{Quality: 82}); err != nil {
		return out, err
	}
	out.Data = full.Bytes()
	out.Thumbnail = small.Bytes()
	out.Width = cfg.Width
	out.Height = cfg.Height
	sum := sha256.Sum256(out.Data)
	out.ID = hex.EncodeToString(sum[:])
	return out, nil
}
