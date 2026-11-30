// Package characterpkg reads data-only, checksummed character archives. It never
// extracts archive names onto the host filesystem or executes imported content.
package characterpkg

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"path"
	"regexp"
	"sort"
	"strings"
	"unicode/utf8"

	"mingrensha/backend/internal/content"
)

const MaxCompressed = 20 * 1024 * 1024
const MaxExpanded = 40 * 1024 * 1024
const MaxFiles = 128
const MaxJSON = 256 * 1024

var packageID = regexp.MustCompile(`^[a-z][a-z0-9_.-]{0,95}$`)
var versionID = regexp.MustCompile(`^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[a-zA-Z0-9][a-zA-Z0-9.-]{0,63})?$`)

type Requirements struct {
	EngineCapabilities []string `json:"engineCapabilities"`
	UICapabilities     []string `json:"uiCapabilities"`
}
type Manifest struct {
	Kind          string              `json:"kind,omitempty"`
	Dependencies  map[string]string   `json:"dependencies,omitempty"`
	FormatVersion int                 `json:"formatVersion"`
	PackageID     string              `json:"packageId"`
	Version       string              `json:"version"`
	CharacterID   string              `json:"characterId"`
	Entry         string              `json:"entry"`
	SkillOrder    []string            `json:"skillOrder,omitempty"`
	Origin        *content.PackageRef `json:"origin,omitempty"`
	Requires      Requirements        `json:"requires"`
}
type Package struct {
	Skin      *content.Skin
	Archive   *DecodedV2
	Manifest  Manifest
	Character content.Character
	Images    map[string]content.Image
	Digest    string
}

func Digest(data []byte) string { h := sha256.Sum256(data); return hex.EncodeToString(h[:]) }

// StrictJSON rejects duplicate keys at every depth as well as unknown struct
// fields. The token pass also catches JSON documents concatenated after a value.
func StrictJSON(raw []byte, out any) error {
	if len(raw) > MaxJSON || !utf8.Valid(raw) {
		return fmt.Errorf("JSON超过256 KiB或不是UTF-8")
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	var value func(int) error
	value = func(depth int) error {
		if depth > 32 {
			return fmt.Errorf("JSON嵌套过深")
		}
		t, err := d.Token()
		if err != nil {
			return err
		}
		if delim, ok := t.(json.Delim); ok {
			switch delim {
			case '{':
				seen := map[string]bool{}
				for d.More() {
					key, e := d.Token()
					if e != nil {
						return e
					}
					k, ok := key.(string)
					if !ok || seen[k] {
						return fmt.Errorf("JSON含重复字段")
					}
					seen[k] = true
					if e = value(depth + 1); e != nil {
						return e
					}
				}
			case '[':
				for d.More() {
					if err = value(depth + 1); err != nil {
						return err
					}
				}
			default:
				return fmt.Errorf("JSON格式错误")
			}
			_, err = d.Token()
			return err
		}
		return nil
	}
	if err := value(0); err != nil {
		return err
	}
	if _, err := d.Token(); err != io.EOF {
		return fmt.Errorf("JSON只能包含一个值")
	}
	d = json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	return d.Decode(out)
}

func validName(n string) bool {
	return n != "" && len(n) <= 200 && utf8.ValidString(n) && !strings.ContainsAny(n, "\\:\x00\r\n") && !strings.HasPrefix(n, "/") && path.Clean(n) == n && n != "." && !strings.HasPrefix(n, "../")
}
func allowed(n string) bool {
	if n == "manifest.json" || n == "character.json" || n == "modes.json" || n == "presentation.json" || n == "checksums.sha256" || n == "README.md" {
		return true
	}
	if strings.HasPrefix(n, "skills/") && path.Ext(n) == ".json" && content.Identifier.MatchString(strings.TrimSuffix(strings.TrimPrefix(n, "skills/"), ".json")) {
		return true
	}
	return strings.HasPrefix(n, "assets/") && (path.Ext(n) == ".png" || path.Ext(n) == ".jpg" || path.Ext(n) == ".jpeg")
}

// Read validates compressed and actual decompressed sizes, paths, file types,
// checksums, capability requirements, JSON schemas, and actual image pixels.
func Read(raw []byte, engine, ui []string) (*Package, error) {
	files, err := archiveFiles(raw, allowedV2)
	if err != nil {
		return nil, err
	}
	var probe struct {
		FormatVersion int `json:"formatVersion"`
	}
	if err := json.Unmarshal(files["manifest.json"], &probe); err != nil {
		return nil, fmt.Errorf("manifest.json: %w", err)
	}
	if probe.FormatVersion == 2 {
		return serverPackageV2(files, raw, engine, ui)
	}
	for n := range files {
		if !allowed(n) {
			return nil, fmt.Errorf("v1 不支持文件 %s", n)
		}
	}
	for _, n := range []string{"manifest.json", "character.json", "modes.json", "presentation.json", "checksums.sha256", "README.md"} {
		if _, ok := files[n]; !ok {
			return nil, fmt.Errorf("角色包缺少 %s", n)
		}
	}
	if err = verifyChecksums(files); err != nil {
		return nil, err
	}
	p := &Package{Images: map[string]content.Image{}, Digest: Digest(raw)}
	if err = StrictJSON(files["manifest.json"], &p.Manifest); err != nil {
		return nil, fmt.Errorf("manifest.json: %w", err)
	}
	m := p.Manifest
	if m.FormatVersion != 1 || m.Kind != "" || len(m.Dependencies) != 0 || m.Entry != "character.json" || !packageID.MatchString(m.PackageID) || !versionID.MatchString(m.Version) || !content.Identifier.MatchString(m.CharacterID) {
		return nil, fmt.Errorf("角色包清单标识、版本或格式不受支持")
	}
	if err = require(m.Requires.EngineCapabilities, engine, "规则"); err != nil {
		return nil, err
	}
	if err = require(m.Requires.UICapabilities, ui, "表现"); err != nil {
		return nil, err
	}
	if err = StrictJSON(files[m.Entry], &p.Character); err != nil {
		return nil, fmt.Errorf("character.json: %w", err)
	}
	if p.Character.ID != m.CharacterID || len(p.Character.Skills) != 0 || p.Character.FormatVersion != 0 || p.Character.InitialArmor != 0 || p.Character.DefaultSkin != "" || len(p.Character.Voices)+len(p.Character.Skins)+len(p.Character.AI)+len(p.Character.Dependencies) > 0 {
		return nil, fmt.Errorf("角色ID与清单不一致，或基础技能未使用独立skills文件")
	}
	if err = StrictJSON(files["modes.json"], &p.Character.ModeProfiles); err != nil {
		return nil, fmt.Errorf("modes.json: %w", err)
	}
	if err = StrictJSON(files["presentation.json"], &p.Character.Presentation); err != nil {
		return nil, fmt.Errorf("presentation.json: %w", err)
	}
	names := make([]string, 0, len(files))
	for n := range files {
		names = append(names, n)
	}
	sort.Strings(names)
	for _, n := range names {
		if strings.HasPrefix(n, "skills/") {
			var s content.Skill
			if err = StrictJSON(files[n], &s); err != nil {
				return nil, fmt.Errorf("%s: %w", n, err)
			}
			if path.Base(n) != s.ID+".json" || len(s.Program) > 0 {
				return nil, fmt.Errorf("技能文件名与ID不符")
			}
			p.Character.Skills = append(p.Character.Skills, s)
		}
	}
	if len(m.SkillOrder) > 0 {
		if len(m.SkillOrder) != len(p.Character.Skills) {
			return nil, fmt.Errorf("skillOrder必须覆盖全部技能")
		}
		byID := map[string]content.Skill{}
		for _, s := range p.Character.Skills {
			byID[s.ID] = s
		}
		ordered := []content.Skill{}
		for _, id := range m.SkillOrder {
			s, ok := byID[id]
			if !ok {
				return nil, fmt.Errorf("skillOrder重复或引用缺失技能")
			}
			ordered = append(ordered, s)
			delete(byID, id)
		}
		p.Character.Skills = ordered
	}
	// Normalize each referenced image once, sequentially, bounding decode memory.
	converted, err := RewriteAssets(p.Character, func(n string) (string, error) {
		if !strings.HasPrefix(n, "assets/") {
			return "", fmt.Errorf("包内图片必须使用assets/相对路径")
		}
		b, ok := files[n]
		if !ok {
			return "", fmt.Errorf("包内图片不存在: %s", n)
		}
		im, ok := p.Images[n]
		if !ok {
			var e error
			im, e = content.Normalize(b)
			if e != nil {
				return "", fmt.Errorf("%s: %w", n, e)
			}
			p.Images[n] = im
		}
		return "/api/v1/assets/" + im.ID, nil
	})
	if err != nil {
		return nil, err
	}
	p.Character = converted
	for n := range files {
		if strings.HasPrefix(n, "assets/") {
			if _, ok := p.Images[n]; !ok {
				return nil, fmt.Errorf("包内含未引用素材: %s", n)
			}
		}
	}
	p.Character.PackageRef = &content.PackageRef{ID: m.PackageID, Version: m.Version, Checksum: p.Digest}
	if err = content.ValidateCharacter(p.Character); err != nil {
		return nil, err
	}
	document := content.Templates()
	document.Characters = []content.Character{p.Character}
	if err = content.Validate(document, false); err != nil {
		return nil, err
	}
	return p, nil
}

func require(want, have []string, label string) error {
	if len(want) > 64 {
		return fmt.Errorf("能力要求过多")
	}
	seen := map[string]bool{}
	for _, k := range have {
		seen[k] = true
	}
	for _, k := range want {
		if !seen[k] {
			return fmt.Errorf("不支持的%s能力: %s", label, k)
		}
	}
	return nil
}
func verifyChecksums(files map[string][]byte) error {
	seen := map[string]bool{}
	for _, line := range strings.Split(strings.TrimSpace(string(files["checksums.sha256"])), "\n") {
		line = strings.TrimSuffix(line, "\r")
		if len(line) < 67 || line[64:66] != "  " {
			return fmt.Errorf("checksums.sha256格式错误")
		}
		n := line[66:]
		b, ok := files[n]
		if !ok || n == "checksums.sha256" || seen[n] || Digest(b) != line[:64] {
			return fmt.Errorf("角色包文件校验失败: %s", n)
		}
		seen[n] = true
	}
	if len(seen) != len(files)-1 {
		return fmt.Errorf("角色包校验清单未覆盖全部文件")
	}
	return nil
}

// RewriteAssets transforms only typed artwork fields, never arbitrary text.
func RewriteAssets(c content.Character, transform func(string) (string, error)) (content.Character, error) {
	// Maps and pointer fields belong to the caller's catalogue snapshot.
	raw, cloneErr := json.Marshal(c)
	if cloneErr != nil {
		return c, cloneErr
	}
	var cloned content.Character
	if cloneErr = json.Unmarshal(raw, &cloned); cloneErr != nil {
		return c, cloneErr
	}
	c = cloned
	var err error
	apply := func(p *string) {
		if err == nil && *p != "" {
			*p, err = transform(*p)
		}
	}
	apply(&c.Portrait)
	apply(&c.AwakenedPortrait)
	for k, v := range c.Forms {
		apply(&v.Portrait)
		c.Forms[k] = v
	}
	if c.Presentation != nil {
		for k, v := range c.Presentation.Forms {
			apply(&v.Portrait)
			c.Presentation.Forms[k] = v
		}
		for k, v := range c.Presentation.Effects {
			apply(&v.Asset)
			c.Presentation.Effects[k] = v
		}
	}
	return c, err
}

type AssetReader func(string) ([]byte, string, error)

// Build exports the effective character plus all actual assets. Its output can
// be re-imported on a server with no access to the source installation.
func Build(c content.Character, manifest Manifest, read AssetReader) ([]byte, error) {
	files := map[string][]byte{}
	seen := map[string]string{}
	var err error
	c, err = RewriteAssets(c, func(p string) (string, error) {
		if n, ok := seen[p]; ok {
			return n, nil
		}
		b, mime, e := read(p)
		if e != nil {
			return "", e
		}
		ext := ".jpg"
		if mime == "image/png" {
			ext = ".png"
		} else if mime != "image/jpeg" {
			return "", fmt.Errorf("不支持的图片类型")
		}
		n := "assets/" + Digest(b) + ext
		files[n] = b
		seen[p] = n
		return n, nil
	})
	if err != nil {
		return nil, err
	}
	manifest.FormatVersion = 1
	manifest.Entry = "character.json"
	manifest.CharacterID = c.ID
	if manifest.PackageID == "" {
		manifest.PackageID = "export." + c.ID
	}
	if manifest.Version == "" {
		manifest.Version = "1.0.0"
	}
	if !packageID.MatchString(manifest.PackageID) || !versionID.MatchString(manifest.Version) {
		return nil, fmt.Errorf("角色包标识或版本错误")
	}
	put := func(n string, v any) error {
		b, e := json.MarshalIndent(v, "", "  ")
		if e == nil && len(b) > MaxJSON {
			e = fmt.Errorf("导出JSON超过256 KiB")
		}
		if e == nil {
			files[n] = append(b, '\n')
		}
		return e
	}
	manifest.SkillOrder = nil
	for _, s := range c.Skills {
		manifest.SkillOrder = append(manifest.SkillOrder, s.ID)
		if err = put("skills/"+s.ID+".json", s); err != nil {
			return nil, err
		}
	}
	modes, presentation := c.ModeProfiles, c.Presentation
	c.Skills = nil
	c.ModeProfiles = nil
	c.Presentation = nil
	c.PackageRef = nil
	for _, v := range []struct {
		n string
		v any
	}{{"manifest.json", manifest}, {"character.json", c}, {"modes.json", modes}, {"presentation.json", presentation}} {
		if err = put(v.n, v.v); err != nil {
			return nil, err
		}
	}
	files["README.md"] = []byte("# " + c.Name + "\n\n数据型角色包；规则由已注册的服务端能力执行。此导出包含当前角色设置与素材，不含账号或服务器密钥。\n")
	return Zip(files, true)
}

// Zip writes stable ordered archives without timestamps or executable modes.
// Collection archives use checksummed=false and are never accepted by Read.
func Zip(files map[string][]byte, checksummed bool) ([]byte, error) {
	if checksummed {
		delete(files, "checksums.sha256")
	}
	names := make([]string, 0, len(files))
	for n := range files {
		if !validName(n) {
			return nil, fmt.Errorf("非法导出路径")
		}
		names = append(names, n)
	}
	sort.Strings(names)
	if checksummed {
		var sums strings.Builder
		for _, n := range names {
			fmt.Fprintf(&sums, "%s  %s\n", Digest(files[n]), n)
		}
		files["checksums.sha256"] = []byte(sums.String())
		names = append(names, "checksums.sha256")
		sort.Strings(names)
	}
	var out bytes.Buffer
	z := zip.NewWriter(&out)
	total := 0
	for _, n := range names {
		total += len(files[n])
		if checksummed && (total > MaxExpanded || len(names) > MaxFiles) {
			z.Close()
			return nil, fmt.Errorf("导出角色包超过限制")
		}
		h := &zip.FileHeader{Name: n, Method: zip.Deflate}
		h.SetMode(0644)
		w, e := z.CreateHeader(h)
		if e != nil {
			return nil, e
		}
		if _, e = w.Write(files[n]); e != nil {
			return nil, e
		}
	}
	if err := z.Close(); err != nil {
		return nil, err
	}
	if checksummed && out.Len() > MaxCompressed {
		return nil, fmt.Errorf("导出角色包超过20 MiB")
	}
	return out.Bytes(), nil
}

func archiveFiles(raw []byte, accept func(string) bool) (map[string][]byte, error) {
	if len(raw) == 0 || len(raw) > MaxCompressed {
		return nil, fmt.Errorf("角色包压缩后不能超过20 MiB")
	}
	z, err := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
	if err != nil {
		return nil, fmt.Errorf("角色包不是有效ZIP")
	}
	if len(z.File) > MaxFiles {
		return nil, fmt.Errorf("角色包最多包含128个条目")
	}
	files := map[string][]byte{}
	seen := map[string]bool{}
	total := 0
	for _, f := range z.File {
		n := f.Name
		if f.FileInfo().IsDir() {
			n = strings.TrimSuffix(n, "/")
		}
		if !validName(n) || seen[strings.ToLower(n)] || f.Mode()&(0o170000) != 0 || (f.Mode().Type() != 0 && !f.FileInfo().IsDir()) {
			return nil, fmt.Errorf("角色包含重复路径、链接或非法路径")
		}
		seen[strings.ToLower(n)] = true
		if f.FileInfo().IsDir() {
			continue
		}
		if !accept(n) {
			return nil, fmt.Errorf("角色包含不支持的文件: %s", n)
		}
		limit := MaxExpanded - total
		if strings.HasSuffix(n, ".json") && limit > MaxJSON {
			limit = MaxJSON
		}
		if n == "README.md" || n == "checksums.sha256" {
			if limit > 64*1024 {
				limit = 64 * 1024
			}
		}
		if f.UncompressedSize64 > uint64(limit) {
			return nil, fmt.Errorf("角色包文件或解压总量超过限制")
		}
		r, e := f.Open()
		if e != nil {
			return nil, fmt.Errorf("ZIP条目无法读取")
		}
		b, e := io.ReadAll(io.LimitReader(r, int64(limit)+1))
		closeErr := r.Close()
		if e != nil || closeErr != nil || len(b) > limit {
			return nil, fmt.Errorf("ZIP校验失败或解压量超过限制")
		}
		total += len(b)
		files[n] = b
	}
	return files, nil
}
