package httpapi

import (
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"net/http"
	"strings"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/bootstrap"
	"mingrensha/backend/internal/store"
)

func (a *API) setupStatus(w http.ResponseWriter, r *http.Request) {
	required, err := a.Store.SetupRequired(r.Context())
	if err != nil {
		a.internal(w, err)
		return
	}
	write(w, 200, map[string]bool{"required": required})
}
func (a *API) setup(w http.ResponseWriter, r *http.Request) {
	required, err := a.Store.SetupRequired(r.Context())
	if err != nil {
		a.internal(w, err)
		return
	}
	if !required {
		problem(w, 409, "SETUP_COMPLETE", "管理员已经创建，初始化入口已关闭")
		return
	}
	var in struct {
		Username string `json:"username"`
		Nickname string `json:"nickname"`
		Password string `json:"password"`
		Token    string `json:"setupToken"`
	}
	if !decode(w, r, &in) {
		return
	}
	if !a.allow(w, r, "setup:"+infoOf(r).IP) {
		return
	}
	if a.Config.InitialSetupToken == "" {
		problem(w, 503, "SETUP_UNAVAILABLE", "初始化凭据尚未准备好，请联系服务器管理员")
		return
	}
	got, want := sha256.Sum256([]byte(in.Token)), sha256.Sum256([]byte(a.Config.InitialSetupToken))
	if subtle.ConstantTimeCompare(got[:], want[:]) != 1 {
		problem(w, 403, "INVALID_SETUP_TOKEN", "初始化密钥不正确，请从服务器取得首次部署密钥")
		return
	}
	in.Username = strings.ToLower(strings.TrimSpace(in.Username))
	in.Nickname = strings.TrimSpace(in.Nickname)
	if !usernamePattern.MatchString(in.Username) || !validNickname(in.Nickname) || len(in.Password) < 10 || len(in.Password) > 128 {
		problem(w, 400, "INVALID_FIELDS", "用户名为3至32位字母、数字或下划线；昵称1至32字；密码10至128字节")
		return
	}
	if !a.hashSlot(w, r) {
		return
	}
	defer func() { <-a.passwordSlots }()
	hash, err := auth.HashPassword(in.Password)
	if err != nil {
		a.internal(w, err)
		return
	}
	u, err := a.Store.InitializeAdministrator(r.Context(), in.Username, in.Nickname, hash)
	switch {
	case errors.Is(err, store.ErrSetupComplete):
		problem(w, 409, "SETUP_COMPLETE", "管理员已经创建，初始化入口已关闭")
	case errors.Is(err, store.ErrConflict):
		problem(w, 409, "USERNAME_TAKEN", "用户名已存在，请选择其他用户名")
	case err != nil:
		a.internal(w, err)
	default:
		if a.Config.AppRoot != "" {
			if err = bootstrap.Remove(a.Config.AppRoot); err != nil {
				a.Log.Warn("setup credential cleanup failed")
			}
		}
		info := infoOf(r)
		a.Log.Info("site_initialized", "request_id", info.ID, "client_ip", info.IP, "user_id", u.ID)
		write(w, 201, map[string]any{"user": u})
	}
}
