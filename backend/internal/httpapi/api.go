package httpapi

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"mime"
	"mingrensha/backend/internal/salonroom"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/config"
	"mingrensha/backend/internal/online"
	"mingrensha/backend/internal/store"
)

const cookieName = "mrs_session"

var usernamePattern = regexp.MustCompile(`^[a-z0-9_]{3,32}$`)
var uuidPattern = regexp.MustCompile(`^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$`)

type principal struct {
	user  store.User
	token string
}
type principalKey struct{}
type bucket struct {
	n     int
	until time.Time
}
type API struct {
	Tables        *salonroom.Server
	Store         *store.Store
	Config        config.Config
	Log           *slog.Logger
	dummyHash     string
	mu            sync.Mutex
	buckets       map[string]bucket
	passwordSlots chan struct{}
	uploadSlots   chan struct{}
	draining      atomic.Bool
	Rooms         *online.Service
}

func New(s *store.Store, c config.Config, log *slog.Logger) (*API, error) {
	dummy, err := auth.HashPassword("unavailable-account-dummy-password")
	if err != nil {
		return nil, err
	}
	return &API{Tables: salonroom.New(), Store: s, Config: c, Log: log, dummyHash: dummy, buckets: make(map[string]bucket), passwordSlots: make(chan struct{}, 4), uploadSlots: make(chan struct{}, 2), Rooms: online.New(s, c.MaxRooms, c.MaxConnections, log)}, nil
}

func (a *API) Handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health/live", func(w http.ResponseWriter, r *http.Request) { write(w, 200, map[string]string{"status": "ok"}) })
	mux.HandleFunc("GET /health/ready", func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		var initialized bool
		if a.draining.Load() {
			problem(w, 503, "NOT_READY", "服务正在停止")
			return
		}
		if err := a.Store.Pool.QueryRow(ctx, "SELECT EXISTS(SELECT 1 FROM catalog_current c JOIN catalog_releases r ON r.id=c.release_id) AND (SELECT count(*)=8 FROM schema_migrations WHERE name IN ('001_foundation.sql','002_content_management.sql','003_asset_files.sql','004_single_administrator.sql','005_player_social.sql','006_online_rooms.sql','007_room_lobby.sql','008_character_packages.sql'))").Scan(&initialized); err != nil || !initialized {
			problem(w, 503, "NOT_READY", "数据库或初始卡牌目录尚未就绪")
			return
		}
		write(w, 200, map[string]string{"status": "ready"})
	})
	mux.HandleFunc("POST /api/v1/auth/register", a.register)
	mux.HandleFunc("GET /api/v1/setup", a.setupStatus)
	mux.HandleFunc("POST /api/v1/setup", a.setup)
	mux.HandleFunc("POST /api/v1/auth/login", a.login)
	mux.Handle("POST /api/v1/auth/logout", a.session(http.HandlerFunc(a.logout), false))
	mux.Handle("GET /api/v1/me", a.session(http.HandlerFunc(a.me), false))
	mux.Handle("POST /api/v1/auth/password", a.session(http.HandlerFunc(a.password), false))
	mux.Handle("GET /api/v1/admin/users", a.session(http.HandlerFunc(a.users), true))
	mux.Handle("PATCH /api/v1/admin/users/{id}", a.session(http.HandlerFunc(a.updateUser), true))
	mux.HandleFunc("GET /api/v1/catalog/current", a.catalog)
	a.contentRoutes(mux)
	a.socialRoutes(mux)
	a.roomRoutes(mux)
	mux.Handle("/api/rooms", a.Tables)
	mux.Handle("/api/rooms/", a.Tables)
	mux.Handle("/api/health", a.Tables)
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) { problem(w, 404, "NOT_FOUND", "接口不存在") })
	return a.requestLog(a.middleware(mux))
}

func (a *API) Drain() { a.draining.Store(true); a.Rooms.Close() }

func (a *API) middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasSuffix(r.URL.Path, "/events") {
			ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
			defer cancel()
			r = r.WithContext(ctx)
		}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-store")
		defer func() {
			if recover() != nil {
				a.Log.Error("request panic", "method", r.Method, "path", r.URL.Path)
				problem(w, 500, "INTERNAL", "服务暂时不可用")
			}
		}()
		if r.Method != "GET" && r.Method != "HEAD" && r.Method != "OPTIONS" {
			if origin := r.Header.Get("Origin"); origin != "" && origin != a.Config.PublicOrigin {
				problem(w, 403, "ORIGIN_DENIED", "请求来源不受支持")
				return
			}
			if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
				problem(w, 403, "ORIGIN_DENIED", "请求来源不受支持")
				return
			}
			content, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
			isUpload := r.Method == "POST" && (r.URL.Path == "/api/v1/admin/assets" || r.URL.Path == "/api/v1/admin/character-packages/import") && content == "multipart/form-data"
			if err != nil || (content != "application/json" && !isUpload) {
				problem(w, 415, "JSON_REQUIRED", "请使用 JSON 请求")
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

func (a *API) session(next http.Handler, admin bool) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(cookieName)
		if err != nil || len(cookie.Value) != 43 {
			problem(w, 401, "UNAUTHENTICATED", "请先登录")
			return
		}
		u, err := a.Store.SessionUser(r.Context(), auth.TokenHash(cookie.Value))
		if errors.Is(err, store.ErrNotFound) {
			problem(w, 401, "UNAUTHENTICATED", "登录已失效")
			return
		}
		if err != nil {
			a.internal(w, err)
			return
		}
		if admin && u.Role != "system_admin" {
			problem(w, 403, "FORBIDDEN", "没有玩家管理权限")
			return
		}
		if r.Method != "GET" && r.Method != "HEAD" && subtle.ConstantTimeCompare([]byte(r.Header.Get("X-CSRF-Token")), []byte(auth.CSRF(cookie.Value))) != 1 {
			problem(w, 403, "CSRF_DENIED", "操作凭据已失效，请刷新后重试")
			return
		}
		ctx := online.AuthenticatedContext(r.Context(), u.ID, auth.TokenHash(cookie.Value))
		next.ServeHTTP(w, r.WithContext(context.WithValue(ctx, principalKey{}, principal{u, cookie.Value})))
	})
}

func identity(r *http.Request) principal { return r.Context().Value(principalKey{}).(principal) }
func decode(w http.ResponseWriter, r *http.Request, v any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, 64*1024)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	if err := d.Decode(v); err != nil {
		problem(w, 400, "INVALID_JSON", "请求字段或格式错误")
		return false
	}
	if err := d.Decode(new(any)); !errors.Is(err, io.EOF) {
		problem(w, 400, "INVALID_JSON", "请求只能包含一个 JSON 对象")
		return false
	}
	return true
}
func write(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func problem(w http.ResponseWriter, status int, code, message string) {
	write(w, status, map[string]any{"error": map[string]string{"code": code, "message": message}})
}
func (a *API) internal(w http.ResponseWriter, err error) {
	a.Log.Error("database operation failed", "type", strings.SplitN(err.Error(), ":", 2)[0])
	problem(w, 500, "INTERNAL", "服务暂时不可用")
}
func validNickname(s string) bool {
	return strings.TrimSpace(s) == s && utf8.RuneCountInString(s) > 0 && utf8.RuneCountInString(s) <= 32 && !strings.ContainsAny(s, "\r\n\x00")
}

// Account and peer limits plus bounded Argon2 concurrency prevent unbounded hash work.
func (a *API) allow(w http.ResponseWriter, r *http.Request, account string) bool {
	peer := infoOf(r).IP
	now := time.Now()
	a.mu.Lock()
	defer a.mu.Unlock()
	for k, b := range a.buckets {
		if now.After(b.until) {
			delete(a.buckets, k)
		}
	}
	keys := []string{"peer:" + peer, "account:" + account}
	limits := []int{120, 10}
	for i, k := range keys {
		b := a.buckets[k]
		if b.n >= limits[i] || len(a.buckets) >= 10000 {
			w.Header().Set("Retry-After", "60")
			problem(w, 429, "RATE_LIMITED", "尝试过于频繁，请稍后重试")
			return false
		}
	}
	for _, k := range keys {
		b := a.buckets[k]
		if b.n == 0 {
			b.until = now.Add(time.Minute)
		}
		b.n++
		a.buckets[k] = b
	}
	return true
}
func (a *API) hashSlot(w http.ResponseWriter, r *http.Request) bool {
	select {
	case a.passwordSlots <- struct{}{}:
		return true
	default:
		w.Header().Set("Retry-After", "2")
		problem(w, 429, "BUSY", "请求较多，请稍后重试")
		return false
	}
}

type credentials struct {
	Username string `json:"username"`
	Nickname string `json:"nickname"`
	Password string `json:"password"`
}

func (a *API) register(w http.ResponseWriter, r *http.Request) {
	if !a.Config.RegistrationOpen {
		problem(w, 403, "REGISTRATION_CLOSED", "当前未开放注册")
		return
	}
	required, err := a.Store.SetupRequired(r.Context())
	if err != nil {
		a.internal(w, err)
		return
	}
	if required {
		problem(w, 503, "SETUP_REQUIRED", "请先完成管理员初始化")
		return
	}
	var in credentials
	if !decode(w, r, &in) {
		return
	}
	in.Username = strings.ToLower(strings.TrimSpace(in.Username))
	in.Nickname = strings.TrimSpace(in.Nickname)
	if !usernamePattern.MatchString(in.Username) || !validNickname(in.Nickname) || len(in.Password) < 10 || len(in.Password) > 128 {
		problem(w, 400, "INVALID_FIELDS", "用户名为3至32位小写字母、数字或下划线；昵称1至32字；密码10至128字节")
		return
	}
	if !a.allow(w, r, in.Username) || !a.hashSlot(w, r) {
		return
	}
	defer func() { <-a.passwordSlots }()
	hash, err := auth.HashPassword(in.Password)
	if err != nil {
		a.internal(w, err)
		return
	}
	u, err := a.Store.CreateUser(r.Context(), in.Username, in.Nickname, hash, "player")
	if errors.Is(err, store.ErrConflict) {
		problem(w, 409, "USERNAME_TAKEN", "用户名已存在")
		return
	}
	if err != nil {
		a.internal(w, err)
		return
	}
	write(w, 201, map[string]any{"user": u})
}
func (a *API) login(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Username string `json:"username"`
		Password string `json:"password"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Username = strings.ToLower(strings.TrimSpace(in.Username))
	if !usernamePattern.MatchString(in.Username) || len(in.Password) > 128 {
		problem(w, 401, "INVALID_CREDENTIALS", "用户名或密码错误")
		return
	}
	if !a.allow(w, r, in.Username) || !a.hashSlot(w, r) {
		return
	}
	defer func() { <-a.passwordSlots }()
	u, err := a.Store.UserByName(r.Context(), in.Username)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		a.internal(w, err)
		return
	}
	hash := u.PasswordHash
	if errors.Is(err, store.ErrNotFound) {
		hash = a.dummyHash
	}
	valid := auth.VerifyPassword(hash, in.Password)
	if !valid || u.ID == "" || u.Status != "active" {
		problem(w, 401, "INVALID_CREDENTIALS", "用户名或密码错误")
		return
	}
	token, err := auth.Token()
	if err != nil {
		a.internal(w, err)
		return
	}
	expiry := time.Now().Add(a.Config.SessionTTL)
	if err = a.Store.NewSession(r.Context(), u.ID, u.PasswordHash, auth.TokenHash(token), expiry); err != nil {
		if errors.Is(err, store.ErrConflict) {
			problem(w, 401, "INVALID_CREDENTIALS", "账号状态已变化，请重新登录")
			return
		}
		a.internal(w, err)
		return
	}
	// Rotate the current browser session on login without invalidating other devices.
	if old, e := r.Cookie(cookieName); e == nil {
		_ = a.Store.DeleteSession(r.Context(), auth.TokenHash(old.Value))
	}
	a.cookie(w, token, int(a.Config.SessionTTL.Seconds()), expiry)
	info := infoOf(r)
	a.Log.Info("auth_login", "request_id", info.ID, "client_ip", info.IP, "user_id", u.ID, "protocol", info.Protocol)
	write(w, 200, map[string]any{"user": u, "csrfToken": auth.CSRF(token), "connection": map[string]string{"ip": info.IP, "protocol": info.Protocol}})
}
func (a *API) cookie(w http.ResponseWriter, token string, maxAge int, expiry time.Time) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: token, Path: "/", HttpOnly: true, Secure: a.Config.CookieSecure, SameSite: http.SameSiteStrictMode, MaxAge: maxAge, Expires: expiry})
}
func (a *API) me(w http.ResponseWriter, r *http.Request) {
	p := identity(r)
	info := infoOf(r)
	write(w, 200, map[string]any{"user": p.user, "csrfToken": auth.CSRF(p.token), "connection": map[string]string{"ip": info.IP, "protocol": info.Protocol}})
}
func (a *API) logout(w http.ResponseWriter, r *http.Request) {
	if err := a.Store.DeleteSession(r.Context(), auth.TokenHash(identity(r).token)); err != nil {
		a.internal(w, err)
		return
	}
	a.Rooms.Revoke(identity(r).user.ID, identity(r).token)
	a.cookie(w, "", -1, time.Unix(1, 0))
	write(w, 200, map[string]bool{"ok": true})
}
func (a *API) password(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Current string `json:"currentPassword"`
		Next    string `json:"newPassword"`
	}
	if !decode(w, r, &in) {
		return
	}
	if len(in.Next) < 10 || len(in.Next) > 128 {
		problem(w, 400, "INVALID_PASSWORD", "新密码需为10至128字节")
		return
	}
	p := identity(r)
	if !a.allow(w, r, p.user.Username) || !a.hashSlot(w, r) {
		return
	}
	defer func() { <-a.passwordSlots }()
	if !auth.VerifyPassword(p.user.PasswordHash, in.Current) {
		problem(w, 400, "INVALID_PASSWORD", "当前密码错误")
		return
	}
	hash, err := auth.HashPassword(in.Next)
	if err != nil {
		a.internal(w, err)
		return
	}
	if err = a.Store.ChangePassword(r.Context(), p.user.ID, p.user.PasswordHash, hash); err != nil {
		if errors.Is(err, store.ErrConflict) {
			problem(w, 409, "STATE_CHANGED", "账号状态已变化，请重新登录")
			return
		}
		a.internal(w, err)
		return
	}
	a.Rooms.Revoke(p.user.ID, "")
	a.cookie(w, "", -1, time.Unix(1, 0))
	write(w, 200, map[string]bool{"ok": true})
}
func (a *API) users(w http.ResponseWriter, r *http.Request) {
	limit, offset := 25, 0
	var err error
	if v := r.URL.Query().Get("limit"); v != "" {
		limit, err = strconv.Atoi(v)
		if err != nil || limit < 1 || limit > 100 {
			problem(w, 400, "INVALID_PAGE", "limit 必须在1至100之间")
			return
		}
	}
	if v := r.URL.Query().Get("offset"); v != "" {
		offset, err = strconv.Atoi(v)
		if err != nil || offset < 0 || offset > 100000 {
			problem(w, 400, "INVALID_PAGE", "offset 超出范围")
			return
		}
	}
	q := r.URL.Query().Get("q")
	if len(q) > 128 {
		problem(w, 400, "INVALID_SEARCH", "搜索内容过长")
		return
	}
	users, total, err := a.Store.ListUsers(r.Context(), q, limit, offset)
	if err != nil {
		a.internal(w, err)
		return
	}
	write(w, 200, map[string]any{"items": users, "total": total, "limit": limit, "offset": offset})
}
func (a *API) updateUser(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if !uuidPattern.MatchString(id) {
		problem(w, 400, "INVALID_ID", "玩家标识格式错误")
		return
	}
	var in store.UserPatch
	if !decode(w, r, &in) {
		return
	}
	if (in.Nickname == nil && in.Role == nil && in.Status == nil) || len(strings.TrimSpace(in.Reason)) == 0 || utf8.RuneCountInString(in.Reason) > 500 {
		problem(w, 400, "INVALID_FIELDS", "请填写变更字段和操作原因")
		return
	}
	if in.Nickname != nil && !validNickname(*in.Nickname) {
		problem(w, 400, "INVALID_NICKNAME", "昵称需为1至32字")
		return
	}
	if in.Role != nil && *in.Role != "player" && *in.Role != "system_admin" {
		problem(w, 400, "INVALID_ROLE", "权限角色不受支持")
		return
	}
	if in.Status != nil && *in.Status != "active" && *in.Status != "banned" {
		problem(w, 400, "INVALID_STATUS", "账号状态不受支持")
		return
	}
	u, err := a.Store.UpdateUser(r.Context(), identity(r).user.ID, id, in)
	switch {
	case errors.Is(err, store.ErrAdministratorProtected):
		problem(w, 409, "ADMINISTRATOR_PROTECTED", "唯一管理员不能删除、降权或封禁，也不能新增其他管理员")
	case errors.Is(err, store.ErrNotFound):
		problem(w, 404, "USER_NOT_FOUND", "玩家不存在")
	case errors.Is(err, store.ErrConflict):
		problem(w, 409, "STATE_CHANGED", "管理员状态已变化，请重新登录")
	case err != nil:
		a.internal(w, err)
	default:
		if u.Status == "banned" {
			a.Rooms.Revoke(u.ID, "")
		}
		write(w, 200, map[string]any{"user": u})
	}
}
func (a *API) catalog(w http.ResponseWriter, r *http.Request) {
	data, id, err := a.Store.Catalog(r.Context())
	if errors.Is(err, store.ErrNotFound) {
		problem(w, 503, "CATALOG_NOT_READY", "卡牌目录尚未初始化")
		return
	}
	if err != nil {
		a.internal(w, err)
		return
	}
	w.Header().Set("ETag", strconv.Quote(id))
	if r.Header.Get("If-None-Match") == strconv.Quote(id) {
		w.WriteHeader(304)
		return
	}
	write(w, 200, data)
}
