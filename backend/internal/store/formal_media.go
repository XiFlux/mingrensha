package store

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/sha256"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"

	"regexp"
	"strings"

	"mingrensha/backend/internal/basepack"
	"mingrensha/backend/internal/content"
)

// Read only media fields so new rule instructions remain opaque to the editor.
func collectCardMedia(raw json.RawMessage) (map[string]string, error) {
	var pack struct {
		Cards map[string]struct {
			Artwork struct{ Path, Scene string }
			Voices  map[string]string
		}
	}
	if err := json.Unmarshal(basepack.Freeze(raw), &pack); err != nil {
		return nil, err
	}
	out := map[string]string{}
	add := func(p, kind string) error {
		if p == "" {
			return nil
		}
		if strings.HasPrefix(p, "assets/") {
			p = "/" + p
		}
		if existing := out[p]; existing != "" && existing != kind {
			return fmt.Errorf("%w: 图片和音频不能引用同一素材 %s", ErrInvalid, p)
		}
		out[p] = kind
		return nil
	}
	for _, card := range pack.Cards {
		for _, p := range []string{card.Artwork.Path, card.Artwork.Scene} {
			if err := add(p, "image/"); err != nil {
				return nil, err
			}
		}
		for _, p := range card.Voices {
			if err := add(p, "audio/"); err != nil {
				return nil, err
			}
		}
	}
	return out, nil
}

var shippedCardMedia = func() map[string]string {
	m, err := collectCardMedia(nil)
	if err != nil {
		panic(err)
	}
	return m
}()

var pinnedArtManifest = regexp.MustCompile(`<meta\s+name="mrs-art-manifest"\s+content="/_art/manifests/([0-9a-f]{64})\.json"`)

type sealedCardAsset struct {
	Path, Hash, MIME string
	Bytes            int64
}

type sealedArtIndex struct {
	entries map[string]sealedCardAsset
	gcm     cipher.AEAD
}

func sealedCardMedia(dir string) *sealedArtIndex {
	if dir == "" {
		return nil
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil
	}
	defer root.Close()
	read := func(name string, limit int64) []byte {
		file, err := root.Open(name)
		if err != nil {
			return nil
		}
		defer file.Close()
		raw, err := io.ReadAll(io.LimitReader(file, limit+1))
		if err != nil || int64(len(raw)) > limit {
			return nil
		}
		return raw
	}
	match := pinnedArtManifest.FindSubmatch(read("index.html", 1<<20))
	if len(match) != 2 {
		return nil
	}
	digest := string(match[1])
	raw := read("_art/manifests/"+digest+".json", 8<<20)
	if fmt.Sprintf("%x", sha256.Sum256(raw)) != digest {
		return nil
	}
	var manifest struct {
		Schema int
		Key    []byte
		Files  []sealedCardAsset
	}
	if err = json.Unmarshal(raw, &manifest); err != nil || manifest.Schema != 1 || len(manifest.Key) != 32 || manifest.Files == nil {
		return nil
	}
	block, err := aes.NewCipher(manifest.Key)
	if err != nil {
		return nil
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil
	}
	out := &sealedArtIndex{entries: make(map[string]sealedCardAsset, len(manifest.Files)), gcm: gcm}
	for _, asset := range manifest.Files {
		if _, dup := out.entries[asset.Path]; dup || !strings.HasPrefix(asset.Path, "/assets/") || path.Clean(asset.Path) != asset.Path || !content.AssetID.MatchString(asset.Hash) || asset.Bytes < 0 || asset.Bytes > 1<<53-1 || asset.MIME == "" {
			return nil
		}
		out.entries[asset.Path] = asset
	}
	return out
}

func mediaMIME(clear []byte, declared string) bool {
	actual := http.DetectContentType(clear)
	switch declared {
	case "audio/ogg":
		return bytes.HasPrefix(clear, []byte("OggS\x00"))
	case "audio/wav":
		return actual == "audio/wave"
	case "audio/mpeg":
		return actual == "audio/mpeg" || (len(clear) > 3 && clear[0] == 0xff && clear[1]&0xe0 == 0xe0 && clear[1]&6 != 0 && clear[2]&0xf0 != 0xf0)
	case "image/avif":
		if len(clear) < 16 || string(clear[4:8]) != "ftyp" {
			return false
		}
		for i := 8; i+4 <= len(clear) && i < 64; i += 4 {
			if tag := string(clear[i : i+4]); tag == "avif" || tag == "avis" {
				return true
			}
		}
		return false
	case "image/svg+xml":
		decoder := xml.NewDecoder(bytes.NewReader(clear))
		for {
			token, err := decoder.Token()
			if err != nil {
				return false
			}
			if element, ok := token.(xml.StartElement); ok {
				return element.Name.Local == "svg" && (element.Name.Space == "" || element.Name.Space == "http://www.w3.org/2000/svg")
			}
		}
	default:
		return actual == declared
	}
}

// The browser consumes nonce || ciphertext || tag and authenticates the
// plaintext digest before installing it. Use the key from the pinned manifest.
func (index *sealedArtIndex) verifies(dir, p, kind string) bool {
	if index == nil {
		return false
	}
	asset, ok := index.entries[p]
	if !ok || !strings.HasPrefix(asset.MIME, kind) {
		return false
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return false
	}
	defer root.Close()
	file, err := root.Open("_art/blobs/" + asset.Hash + ".bin")
	if err != nil {
		return false
	}
	defer file.Close()
	length := asset.Bytes + int64(index.gcm.NonceSize()+index.gcm.Overhead())
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() || info.Size() != length {
		return false
	}
	packed, err := io.ReadAll(io.LimitReader(file, length+1))
	if err != nil || int64(len(packed)) != length {
		return false
	}
	n := index.gcm.NonceSize()
	clear, err := index.gcm.Open(packed[n:n], packed[:n], packed[n:], nil)
	return err == nil && int64(len(clear)) == asset.Bytes && fmt.Sprintf("%x", sha256.Sum256(clear)) == asset.Hash && mediaMIME(clear, asset.MIME)
}

// Official art is also delivered by a sealed GitHub bundle. These registered
// paths do not require a second plaintext copy on the host. Private media must
// already be retrievable from this host and agree with the declared type.
func (s *Store) VerifyFormalMedia(ctx context.Context, raw json.RawMessage) error {
	refs, err := collectCardMedia(raw)
	if err != nil {
		return err
	}
	var sealed *sealedArtIndex
	sealedLoaded := false
	for p, kind := range refs {
		if kind == shippedCardMedia[p] {
			continue
		}
		if tail, ok := strings.CutPrefix(p, "/api/v1/assets/"); ok && kind == "image/" && content.AssetID.MatchString(tail) {
			// Draft and release transactions independently check every uploaded image reference.
			continue
		}
		if tail, ok := strings.CutPrefix(p, "/api/v1/package-assets/"); ok {
			pack, asset, found := strings.Cut(tail, "/")
			if found && content.AssetID.MatchString(pack) && content.AssetID.MatchString(asset) {
				m, e := s.PublishedPackageMedia(ctx, pack, asset)
				if e == nil && strings.HasPrefix(m.MIME, kind) {
					continue
				}
			}
		} else if strings.HasPrefix(p, "/assets/") && path.Clean(p) == p && s.StaticAssetRoot != "" {
			if !sealedLoaded {
				sealed = sealedCardMedia(s.StaticAssetRoot)
				sealedLoaded = true
			}
			if sealed.verifies(s.StaticAssetRoot, p, kind) {
				continue
			}
		}
		return fmt.Errorf("%w: 未找到可用的%s素材 %s，请上传图片或使用已发布资源包中的素材", ErrInvalid, map[string]string{"image/": "图片", "audio/": "音频"}[kind], p)
	}
	return nil
}
