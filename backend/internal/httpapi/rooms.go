package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"

	"mingrensha/backend/internal/auth"
	"mingrensha/backend/internal/game"
	"mingrensha/backend/internal/online"
)

var roomCodePattern = regexp.MustCompile(`^[1-9][0-9]{5}$`)

func (a *API) roomRoutes(mux *http.ServeMux) {
	mux.Handle("GET /api/v1/rooms", a.session(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !a.roomAllowed(w, r) {
			return
		}
		items, err := a.Rooms.List(r.Context())
		if err != nil {
			a.roomFailure(w, err)
			return
		}
		write(w, 200, map[string]any{"rooms": items})
	}), false))
	mux.Handle("GET /api/v1/rooms/current", a.session(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		code, err := a.Rooms.Current(r.Context(), identity(r).user.ID)
		if err != nil {
			a.internal(w, err)
			return
		}
		write(w, 200, map[string]string{"code": code})
	}), false))
	mux.Handle("POST /api/v1/rooms", a.session(http.HandlerFunc(a.createRoom), false))
	mux.Handle("GET /api/v1/rooms/{code}", a.session(http.HandlerFunc(a.roomView), false))
	mux.Handle("GET /api/v1/rooms/{code}/preview", a.session(http.HandlerFunc(a.roomPreview), false))
	mux.Handle("POST /api/v1/rooms/{code}/commands", a.session(http.HandlerFunc(a.roomCommand), false))
	mux.Handle("GET /api/v1/rooms/{code}/events", a.session(http.HandlerFunc(a.roomEvents), false))
}
func (a *API) roomFailure(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, online.ErrPassword):
		problem(w, 403, "ROOM_PASSWORD", "请输入正确的房间密码")
	case errors.Is(err, online.ErrUnauthenticated):
		problem(w, 401, "UNAUTHENTICATED", "登录已失效，请重新登录")
	case errors.Is(err, online.ErrMissing):
		problem(w, 404, "ROOM_NOT_FOUND", "房间不存在、已卸载或你已离开")
	case errors.Is(err, online.ErrStale):
		problem(w, 409, "ROOM_STALE", "房间状态已变化，请刷新后重试")
	case errors.Is(err, online.ErrMembership):
		problem(w, 409, "ALREADY_SEATED", "你已在其他房间，请先返回原房间")
	case errors.Is(err, online.ErrLimit):
		problem(w, 429, "ROOM_LIMIT", "房间已满或服务器当前名额已用完")
	case errors.Is(err, game.ErrRule):
		message := strings.TrimPrefix(err.Error(), game.ErrRule.Error()+": ")
		if message == game.ErrRule.Error() {
			message = "操作不符合当前房间规则"
		}
		problem(w, 400, "INVALID_MOVE", message)
	default:
		a.internal(w, err)
	}
}
func (a *API) roomAllowed(w http.ResponseWriter, r *http.Request) bool {
	if a.draining.Load() {
		problem(w, 503, "DRAINING", "服务正在重启")
		return false
	}
	if code := r.PathValue("code"); code != "" && !roomCodePattern.MatchString(code) {
		problem(w, 404, "ROOM_NOT_FOUND", "房间号应为6位数字")
		return false
	}
	now := time.Now()
	a.mu.Lock()
	defer a.mu.Unlock()
	for k, b := range a.buckets {
		if now.After(b.until) {
			delete(a.buckets, k)
		}
	}
	keys := []string{"room-user:" + identity(r).user.ID, "room-peer:" + infoOf(r).IP}
	limits := []int{120, 600}
	for i, k := range keys {
		b := a.buckets[k]
		if b.n >= limits[i] || len(a.buckets) >= 10000 {
			w.Header().Set("Retry-After", "60")
			problem(w, 429, "RATE_LIMITED", "操作过于频繁，请稍后重试")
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
func (a *API) createRoom(w http.ResponseWriter, r *http.Request) {
	if !a.roomAllowed(w, r) {
		return
	}
	var body struct {
		ID       string `json:"commandId"`
		Private  bool   `json:"private"`
		Mode     string `json:"mode"`
		Ruleset  string `json:"ruleset"`
		Password string `json:"password"`
	}
	if !decode(w, r, &body) {
		return
	}
	if !uuidPattern.MatchString(body.ID) {
		problem(w, 400, "INVALID_COMMAND", "commandId 必须为 UUID")
		return
	}
	if body.Ruleset != "" && body.Ruleset != "salon" && body.Ruleset != "packages" {
		problem(w, 400, "INVALID_RULESET", "不支持的对局规则")
		return
	}
	if !a.socialAllowed(w, r, "room-create:"+identity(r).user.ID, 10) {
		return
	}
	v, err := a.Rooms.Create(r.Context(), identity(r).user, body.ID, online.CreateOptions{Mode: body.Mode, Private: body.Private, Password: body.Password, SalonRules: body.Ruleset == "salon"})
	if err != nil {
		a.roomFailure(w, err)
		return
	}
	write(w, 200, v)
}
func (a *API) roomView(w http.ResponseWriter, r *http.Request) {
	if !a.roomAllowed(w, r) {
		return
	}
	v, err := a.Rooms.Room(r.Context(), r.PathValue("code"), identity(r).user.ID)
	if err != nil {
		a.roomFailure(w, err)
		return
	}
	write(w, 200, v)
}
func (a *API) roomPreview(w http.ResponseWriter, r *http.Request) {
	if !a.roomAllowed(w, r) {
		return
	}
	v, err := a.Rooms.Preview(r.Context(), r.PathValue("code"))
	if err != nil {
		a.roomFailure(w, err)
		return
	}
	write(w, 200, v)
}
func (a *API) roomCommand(w http.ResponseWriter, r *http.Request) {
	if !a.roomAllowed(w, r) {
		return
	}
	var body struct {
		game.Command
		Password string `json:"password"`
	}
	if !decode(w, r, &body) {
		return
	}
	cmd := body.Command
	if len(cmd.Skill) > 64 || len(cmd.Choice) > 64 || len(cmd.CardIDs) > 1000 || len(cmd.Order) > 1000 || len(cmd.Targets) > 5 || cmd.Number < 0 || cmd.Number > 1000 {
		problem(w, 400, "INVALID_COMMAND", "技能指令参数过长或无效")
		return
	}
	if !uuidPattern.MatchString(cmd.ID) || len(cmd.CardID) > 64 || len(cmd.CharID) > 64 || len(cmd.Kind) > 16 || len(cmd.PromptID) > 64 || len(cmd.MatchID) > 64 {
		problem(w, 400, "INVALID_COMMAND", "指令格式错误")
		return
	}
	if cmd.Kind == "join" && (!a.socialAllowed(w, r, "room-join-user:"+identity(r).user.ID, 15) || !a.socialAllowed(w, r, "room-join-peer:"+infoOf(r).IP, 60)) {
		return
	}
	ack, err := a.Rooms.Execute(r.Context(), identity(r).user, r.PathValue("code"), cmd, body.Password)
	if err != nil {
		a.roomFailure(w, err)
		return
	}
	if cmd.Kind != "join" {
		ack.View = compactRoomView(ack.View, r.Header.Get("X-MRS-Character-Ref"))
	}
	write(w, 200, ack)
}

// A room pins an immutable character list. Negotiate at the wire boundary so
// older subscribers and command hashes are independent of the new encoding.
func characterRef(v game.View) string {
	if v.Engine != game.SalonEngine || v.Status == "closed" || v.CatalogID == "" || v.SalonRulesDigest == "" || len(v.Characters) == 0 {
		return ""
	}
	return "v1:" + v.Code + ":" + v.CatalogID + ":" + v.Mode + ":" + v.SalonRulesDigest
}

func compactRoomView(v game.View, known string) game.View {
	if known != "" && len(v.SalonCharacters) == 0 && known == characterRef(v) {
		v.Characters = nil // Explicit null is a reference. A real empty list stays [].
	}
	return v
}

func (a *API) roomEvents(w http.ResponseWriter, r *http.Request) {
	if !a.roomAllowed(w, r) {
		return
	}
	// EventSource GET has no CSRF header. Require a same-origin browser request;
	// cookies alone must never authorize a cross-origin subscription.
	if origin := r.Header.Get("Origin"); (origin != "" && origin != a.Config.PublicOrigin) || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		problem(w, 403, "ORIGIN_DENIED", "实时连接来源无效")
		return
	}
	p := identity(r)
	sub, err := a.Rooms.Subscribe(r.Context(), r.PathValue("code"), p.user.ID, p.token)
	if err != nil {
		a.roomFailure(w, err)
		return
	}
	defer func() {
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		a.Rooms.Unsubscribe(ctx, sub)
	}()
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("X-Accel-Buffering", "no")
	w.Header().Set("Cache-Control", "no-store")
	ctl := http.NewResponseController(w)
	send := func(body string) bool {
		if ctl.SetWriteDeadline(time.Now().Add(5*time.Second)) != nil {
			return false
		}
		if _, e := fmt.Fprint(w, body); e != nil {
			return false
		}
		if ctl.Flush() != nil {
			return false
		}
		// Limit blocked writes, but do not leave a 5-second deadline over the 10-second idle heartbeat gap.
		return ctl.SetWriteDeadline(time.Time{}) == nil
	}
	if !send("retry: 2000\n\n") {
		return
	}
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()
	allowRefs := r.URL.Query().Get("characterRefs") == "1"
	var sentCharacters string
	for {
		select {
		case <-r.Context().Done():
			return
		case <-a.Rooms.Done():
			return
		case v, ok := <-sub.Views:
			if !ok {
				if sub.Reason != "" {
					_ = send("event: terminated\ndata: {\"reason\":\"" + sub.Reason + "\"}\n\n")
				}
				return
			}
			if allowRefs {
				ref := characterRef(v)
				v = compactRoomView(v, sentCharacters)
				sentCharacters = ref
			}
			raw, e := json.Marshal(v)
			if e != nil || !send("event: view\ndata: "+string(raw)+"\n\n") {
				return
			}
			if v.Status == "closed" || v.Self < 0 {
				return
			}
		case <-ticker.C:
			ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
			_, e := a.Store.SessionUser(ctx, auth.TokenHash(p.token))
			cancel()
			if e != nil {
				return
			}
			if !send(": heartbeat\n\n") {
				return
			}
		}
	}
}
