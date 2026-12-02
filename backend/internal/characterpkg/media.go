package characterpkg

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"path"

	_ "golang.org/x/image/webp"
	"mingrensha/backend/internal/content"
)

func validateMedia(name string, data []byte) (string, error) {
	if len(data) == 0 || len(data) > content.MaxUpload {
		return "", errors.New("素材为空或超过 5 MiB")
	}
	ext := path.Ext(name)
	if ext == ".ogg" {
		return "audio/ogg", validateOgg(data)
	}
	formats := map[string]string{".png": "png", ".jpg": "jpeg", ".jpeg": "jpeg", ".webp": "webp"}
	cfg, f, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || formats[ext] != f {
		return "", errors.New("图像内容与扩展名不符")
	}
	if cfg.Width < 32 || cfg.Height < 32 || cfg.Width > 4096 || cfg.Height > 4096 || int64(cfg.Width)*int64(cfg.Height) > 12000000 {
		return "", fmt.Errorf("图像尺寸 %dx%d 超限", cfg.Width, cfg.Height)
	}
	if _, _, err = image.Decode(bytes.NewReader(data)); err != nil {
		return "", errors.New("图像无法解码")
	}
	return "image/" + f, nil
}

var oggCRC = func() (table [256]uint32) {
	for i := range table {
		r := uint32(i) << 24
		for j := 0; j < 8; j++ {
			if r&0x80000000 != 0 {
				r = (r << 1) ^ 0x04c11db7
			} else {
				r <<= 1
			}
		}
		table[i] = r
	}
	return
}()

// Validate the complete Ogg stream before trusting a clip's duration or serving its bytes.
func validateOgg(data []byte) error {
	invalid := errors.New("需要完整的单声轨 Ogg Vorbis 或 Opus，时长上限 60 秒")
	var rate, serial, seq uint32
	var granule uint64
	var finished bool
	for len(data) > 0 {
		if finished || len(data) < 27 || string(data[:4]) != "OggS" || data[4] != 0 || data[5]&^byte(7) != 0 {
			return invalid
		}
		segments := int(data[26])
		head := 27 + segments
		if head > len(data) {
			return invalid
		}
		size := head
		for _, n := range data[27:head] {
			size += int(n)
		}
		if size > len(data) {
			return invalid
		}
		page := data[:size]
		data = data[size:]
		var crc uint32
		for i, b := range page {
			if i >= 22 && i < 26 {
				b = 0
			}
			crc = (crc << 8) ^ oggCRC[byte(crc>>24)^b]
		}
		if crc != binary.LittleEndian.Uint32(page[22:]) || seq != binary.LittleEndian.Uint32(page[18:]) {
			return invalid
		}
		if seq == 0 {
			if page[5]&2 == 0 || segments == 0 {
				return invalid
			}
			serial = binary.LittleEndian.Uint32(page[14:])
			p := page[head:]
			switch {
			case len(p) >= 19 && string(p[:8]) == "OpusHead" && p[9] > 0 && p[9] <= 2:
				rate = 48000
			case len(p) >= 30 && p[0] == 1 && string(p[1:7]) == "vorbis" && p[11] > 0 && p[11] <= 2:
				rate = binary.LittleEndian.Uint32(p[12:])
			default:
				return invalid
			}
			if rate < 8000 || rate > 192000 {
				return invalid
			}
		} else if page[5]&2 != 0 || serial != binary.LittleEndian.Uint32(page[14:]) {
			return invalid
		}
		g := binary.LittleEndian.Uint64(page[6:])
		if g != ^uint64(0) {
			if g < granule || g > uint64(rate)*60 {
				return invalid
			}
			granule = g
		}
		finished = page[5]&4 != 0
		seq++
	}
	if !finished || granule == 0 || seq < 2 {
		return invalid
	}
	return nil
}
