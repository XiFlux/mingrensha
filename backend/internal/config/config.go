package config

import (
	"fmt"
	"net"
	"net/netip"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Addr, DatabaseURL, PublicOrigin string
	CookieSecure, RegistrationOpen  bool
	SessionTTL                      time.Duration
	AppRoot, UploadDir              string
	StaticDir, CharacterPackageDir  string
	TrustedProxies                  []netip.Prefix
	InitialSetupToken               string
	MaxRooms, MaxConnections        int
}

func Load() (Config, error) {
	return LoadFor("serve")
}

func LoadFor(command string) (Config, error) {
	c := Config{DatabaseURL: os.Getenv("DATABASE_URL"), PublicOrigin: os.Getenv("PUBLIC_ORIGIN"), SessionTTL: 7 * 24 * time.Hour}
	var err error
	port := value("PORT", "8080")
	if n, e := strconv.Atoi(port); e != nil || n < 1 || n > 65535 {
		return c, fmt.Errorf("PORT must be between 1 and 65535")
	}
	c.Addr = value("HTTP_ADDR", net.JoinHostPort("127.0.0.1", port))
	host, listenPort, err := net.SplitHostPort(c.Addr)
	ip, e := netip.ParseAddr(host)
	if err != nil || e != nil || !ip.IsLoopback() {
		return c, fmt.Errorf("HTTP_ADDR must use a literal loopback IP and port")
	}
	if n, e := strconv.Atoi(listenPort); e != nil || n < 1 || n > 65535 {
		return c, fmt.Errorf("HTTP_ADDR port must be between 1 and 65535")
	}
	if os.Getenv("PORT") != "" && listenPort != port {
		return c, fmt.Errorf("HTTP_ADDR and PORT disagree")
	}
	if c.DatabaseURL == "" {
		return c, fmt.Errorf("DATABASE_URL is required")
	}
	db, e := url.Parse(c.DatabaseURL)
	if e != nil || (db.Scheme != "postgres" && db.Scheme != "postgresql") || db.Hostname() == "" || db.Path == "" || db.Path == "/" {
		return c, fmt.Errorf("DATABASE_URL must be a PostgreSQL URL with a host and database")
	}
	c.AppRoot = os.Getenv("APP_ROOT")
	if c.AppRoot == "" {
		c.AppRoot, err = os.Getwd()
		if err != nil {
			return c, fmt.Errorf("APP_ROOT is unavailable")
		}
	}
	c.AppRoot, err = filepath.Abs(c.AppRoot)
	if err != nil {
		return c, fmt.Errorf("APP_ROOT is invalid")
	}
	c.UploadDir = value("UPLOAD_DIR", "data/uploads")
	if !filepath.IsAbs(c.UploadDir) {
		c.UploadDir = filepath.Join(c.AppRoot, c.UploadDir)
	}
	c.UploadDir = filepath.Clean(c.UploadDir)
	rel, e := filepath.Rel(c.AppRoot, c.UploadDir)
	if e != nil || rel == "." || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return c, fmt.Errorf("UPLOAD_DIR must be inside APP_ROOT")
	}
	for _, item := range []struct {
		key, fallback string
		target        *string
	}{
		{"STATIC_DIR", "current/web", &c.StaticDir},
		{"CHARACTER_PACKAGE_DIR", "data/character-packages", &c.CharacterPackageDir},
	} {
		p := value(item.key, item.fallback)
		if !filepath.IsAbs(p) {
			p = filepath.Join(c.AppRoot, p)
		}
		p = filepath.Clean(p)
		r, err := filepath.Rel(c.AppRoot, p)
		if err != nil || r == "." || !filepath.IsLocal(r) {
			return c, fmt.Errorf("%s must be inside APP_ROOT", item.key)
		}
		*item.target = p
	}
	appReal, err := existingRealPath(c.AppRoot)
	if err != nil {
		return c, fmt.Errorf("APP_ROOT cannot be resolved")
	}
	realPaths := map[string]string{}
	for key, p := range map[string]string{"STATIC_DIR": c.StaticDir, "UPLOAD_DIR": c.UploadDir, "CHARACTER_PACKAGE_DIR": c.CharacterPackageDir} {
		rp, e := existingRealPath(p)
		if e != nil {
			return c, fmt.Errorf("%s cannot be resolved", key)
		}
		r, e := filepath.Rel(appReal, rp)
		if e != nil || !filepath.IsLocal(r) || r == "." {
			return c, fmt.Errorf("%s must resolve inside APP_ROOT", key)
		}
		realPaths[key] = rp
	}
	for _, public := range []string{"STATIC_DIR", "UPLOAD_DIR"} {
		if pathsOverlap(realPaths["CHARACTER_PACKAGE_DIR"], realPaths[public]) {
			return c, fmt.Errorf("CHARACTER_PACKAGE_DIR must not overlap %s", public)
		}
	}
	for _, raw := range strings.Split(os.Getenv("TRUSTED_PROXIES"), ",") {
		raw = strings.TrimSpace(raw)
		if raw == "" {
			continue
		}
		p, e := netip.ParsePrefix(raw)
		if e != nil {
			return c, fmt.Errorf("TRUSTED_PROXIES must contain IP CIDRs")
		}
		if p.Bits() == 0 {
			return c, fmt.Errorf("TRUSTED_PROXIES cannot trust the entire internet")
		}
		c.TrustedProxies = append(c.TrustedProxies, p.Masked())
	}
	if command != "serve" {
		return c, nil
	}
	for _, item := range []struct {
		key               string
		target            *int
		fallback, maximum int
	}{{"MAX_ACTIVE_ROOMS", &c.MaxRooms, 20, 100}, {"MAX_REALTIME_CONNECTIONS", &c.MaxConnections, 100, 500}} {
		n, e := strconv.Atoi(value(item.key, strconv.Itoa(item.fallback)))
		if e != nil || n < 1 || n > item.maximum {
			return c, fmt.Errorf("%s must be between 1 and %d", item.key, item.maximum)
		}
		*item.target = n
	}
	c.InitialSetupToken = os.Getenv("INITIAL_SETUP_TOKEN")
	if c.InitialSetupToken != "" && (len(c.InitialSetupToken) < 32 || len(c.InitialSetupToken) > 128 || strings.TrimSpace(c.InitialSetupToken) != c.InitialSetupToken) {
		return c, fmt.Errorf("INITIAL_SETUP_TOKEN must be 32 to 128 bytes without surrounding whitespace")
	}
	if os.Getenv("COOKIE_SECURE") == "" || os.Getenv("REGISTRATION_OPEN") == "" || c.PublicOrigin == "" {
		return c, fmt.Errorf("PUBLIC_ORIGIN, COOKIE_SECURE and REGISTRATION_OPEN are required for serve")
	}
	if c.CookieSecure, err = strconv.ParseBool(os.Getenv("COOKIE_SECURE")); err != nil {
		return c, fmt.Errorf("COOKIE_SECURE must be a boolean")
	}
	if c.RegistrationOpen, err = strconv.ParseBool(os.Getenv("REGISTRATION_OPEN")); err != nil {
		return c, fmt.Errorf("REGISTRATION_OPEN must be a boolean")
	}
	u, err := url.Parse(c.PublicOrigin)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.User != nil {
		return c, fmt.Errorf("PUBLIC_ORIGIN must be an http(s) origin without a path")
	}
	if c.CookieSecure && u.Scheme != "https" {
		return c, fmt.Errorf("COOKIE_SECURE requires an https PUBLIC_ORIGIN")
	}
	if c.CookieSecure && len(c.TrustedProxies) == 0 {
		return c, fmt.Errorf("TRUSTED_PROXIES is required behind the HTTPS reverse proxy")
	}
	return c, nil
}

func value(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}

// Resolve existing ancestors too: a not-yet-created private directory may sit
// below a symlink. Do not permit public/static aliases to expose original ZIPs.
func existingRealPath(path string) (string, error) {
	parent := path
	tail := []string{}
	for {
		if _, err := os.Lstat(parent); err == nil {
			real, e := filepath.EvalSymlinks(parent)
			if e != nil {
				return "", e
			}
			for i := len(tail) - 1; i >= 0; i-- {
				real = filepath.Join(real, tail[i])
			}
			return real, nil
		} else if !os.IsNotExist(err) {
			return "", err
		}
		next := filepath.Dir(parent)
		if next == parent {
			return "", fmt.Errorf("no existing ancestor")
		}
		tail = append(tail, filepath.Base(parent))
		parent = next
	}
}
func pathsOverlap(a, b string) bool {
	for _, pair := range [][2]string{{a, b}, {b, a}} {
		r, e := filepath.Rel(pair[0], pair[1])
		if e == nil && filepath.IsLocal(r) {
			return true
		}
	}
	return false
}
