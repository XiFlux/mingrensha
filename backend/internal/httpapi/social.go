package httpapi

import (
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"mingrensha/backend/internal/store"
)

var uidPattern = regexp.MustCompile(`^[1-9][0-9]{7}$`)

func (a *API) socialRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/v1/players/{uid}", a.playerCard)
	mux.Handle("GET /api/v1/players", a.session(http.HandlerFunc(a.searchPlayers), false))
	mux.Handle("GET /api/v1/friends", a.session(http.HandlerFunc(a.friends), false))
	mux.Handle("POST /api/v1/friends/{uid}", a.session(http.HandlerFunc(a.friendAction), false))
}

func (a *API) socialAllowed(w http.ResponseWriter, r *http.Request, key string, limit int) bool {
	now := time.Now()
	a.mu.Lock()
	defer a.mu.Unlock()
	for k, b := range a.buckets {
		if now.After(b.until) {
			delete(a.buckets, k)
		}
	}
	key = "social:" + key
	b := a.buckets[key]
	if b.n >= limit || len(a.buckets) >= 10000 {
		w.Header().Set("Retry-After", "60")
		problem(w, 429, "RATE_LIMITED", "操作过于频繁，请稍后重试")
		return false
	}
	if b.n == 0 {
		b.until = now.Add(time.Minute)
	}
	b.n++
	a.buckets[key] = b
	return true
}
func socialPage(w http.ResponseWriter, r *http.Request) (int, int, bool) {
	limit, offset := 20, 0
	var err error
	if v := r.URL.Query().Get("limit"); v != "" {
		limit, err = strconv.Atoi(v)
		if err != nil {
			limit = 0
		}
	}
	if v := r.URL.Query().Get("offset"); v != "" {
		offset, err = strconv.Atoi(v)
		if err != nil {
			offset = -1
		}
	}
	if limit < 1 || limit > 50 || offset < 0 || offset > 100000 {
		problem(w, 400, "INVALID_PAGE", "分页参数错误")
		return 0, 0, false
	}
	return limit, offset, true
}
func (a *API) playerCard(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	if !uidPattern.MatchString(uid) {
		problem(w, 400, "INVALID_UID", "UID 必须为8位数字")
		return
	}
	if !a.socialAllowed(w, r, "card:"+infoOf(r).IP, 120) {
		return
	}
	p, err := a.Store.PlayerCard(r.Context(), uid)
	if errors.Is(err, store.ErrNotFound) {
		problem(w, 404, "PLAYER_NOT_FOUND", "玩家不存在或暂不可访问")
		return
	}
	if err != nil {
		a.internal(w, err)
		return
	}
	write(w, 200, map[string]any{"player": p})
}
func (a *API) searchPlayers(w http.ResponseWriter, r *http.Request) {
	if !a.socialAllowed(w, r, "search:"+identity(r).user.ID, 60) {
		return
	}
	kind, query := r.URL.Query().Get("kind"), strings.TrimSpace(r.URL.Query().Get("q"))
	if (kind != "uid" && kind != "nickname") || (kind == "uid" && !uidPattern.MatchString(query)) || (kind == "nickname" && !validNickname(query)) {
		problem(w, 400, "INVALID_SEARCH", "请选择昵称或 UID，填写完整昵称或8位 UID")
		return
	}
	limit, offset, ok := socialPage(w, r)
	if !ok {
		return
	}
	items, total, err := a.Store.SearchPlayers(r.Context(), identity(r).user.ID, kind, query, limit, offset)
	if err != nil {
		a.internal(w, err)
		return
	}
	write(w, 200, map[string]any{"items": items, "total": total, "limit": limit, "offset": offset})
}
func (a *API) friends(w http.ResponseWriter, r *http.Request) {
	kind := r.URL.Query().Get("kind")
	if kind == "" {
		kind = "accepted"
	}
	if kind != "accepted" && kind != "incoming" && kind != "outgoing" {
		problem(w, 400, "INVALID_KIND", "好友列表类型错误")
		return
	}
	limit, offset, ok := socialPage(w, r)
	if !ok {
		return
	}
	items, total, err := a.Store.Friends(r.Context(), identity(r).user.ID, kind, limit, offset)
	if err != nil {
		a.internal(w, err)
		return
	}
	write(w, 200, map[string]any{"items": items, "total": total, "limit": limit, "offset": offset})
}
func (a *API) friendAction(w http.ResponseWriter, r *http.Request) {
	uid := r.PathValue("uid")
	if !uidPattern.MatchString(uid) {
		problem(w, 400, "INVALID_UID", "UID 必须为8位数字")
		return
	}
	if uid == identity(r).user.UID {
		problem(w, 400, "SELF_FRIEND", "不能添加自己为好友")
		return
	}
	var in struct {
		Action string `json:"action"`
	}
	if !decode(w, r, &in) {
		return
	}
	switch in.Action {
	case "request", "accept", "reject", "cancel", "remove":
	default:
		problem(w, 400, "INVALID_ACTION", "好友操作不受支持")
		return
	}
	if !a.socialAllowed(w, r, "action:"+identity(r).user.ID, 30) {
		return
	}
	relationship, err := a.Store.FriendAction(r.Context(), identity(r).user.ID, uid, in.Action)
	switch {
	case errors.Is(err, store.ErrNotFound):
		problem(w, 404, "PLAYER_NOT_FOUND", "玩家不存在或暂不可访问")
	case errors.Is(err, store.ErrFriendAction):
		problem(w, 409, "FRIEND_STATE_CHANGED", "好友状态已变化，请刷新后重试")
	case err != nil:
		a.internal(w, err)
	default:
		write(w, 200, map[string]string{"relationship": relationship})
	}
}
