package salonroom

import (
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"mingrensha/backend/internal/localgame/current"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

type Server struct {
	mu     sync.Mutex
	rooms  map[string]*room
	limits map[string]*quota
	last   time.Time
}
type quota struct {
	at            time.Time
	reads, writes int
}

func New() *Server {
	return &Server{rooms: map[string]*room{}, limits: map[string]*quota{}, last: time.Now()}
}
func (s *Server) Idle() time.Duration { s.mu.Lock(); defer s.mu.Unlock(); return time.Since(s.last) }
func (s *Server) Tick(now time.Time) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for code, r := range s.rooms {
		if now.Sub(r.touched) > 2*time.Hour {
			delete(s.rooms, code)
			continue
		}
		active := false
		for _, m := range r.members {
			offline := !m.Bot && now.Sub(m.Seen) > 15*time.Second
			if m.Offline != offline {
				m.Offline = offline
				r.version++
			}
			active = active || !m.Bot && !m.Left && !offline
		}
		if active {
			_ = r.step(now)
		}
	}
	for k, q := range s.limits {
		if now.Sub(q.at) > time.Minute {
			delete(s.limits, k)
		}
	}
}
func write(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
func fail(w http.ResponseWriter, code int, text string) {
	write(w, code, map[string]string{"error": text})
}
func body(w http.ResponseWriter, r *http.Request, v any) bool {
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "application/json") {
		fail(w, 415, "需要 JSON 请求")
		return false
	}
	d := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384))
	if e := d.Decode(v); e != nil {
		fail(w, 400, "请求参数无效")
		return false
	}
	return true
}
func invite(host string) []string {
	h, port, _ := net.SplitHostPort(host)
	if h != "localhost" && !net.ParseIP(h).IsLoopback() {
		return nil
	}
	out := []string{}
	addrs, _ := net.InterfaceAddrs()
	for _, a := range addrs {
		ip, _, _ := net.ParseCIDR(a.String())
		if ip.To4() != nil && ip.IsPrivate() {
			out = append(out, "http://"+net.JoinHostPort(ip.String(), port))
		}
	}
	return out
}
func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if o := r.Header.Get("Origin"); o != "" {
		u, e := url.Parse(o)
		if e != nil || u.Host != r.Host {
			fail(w, 403, "请求来源无效")
			return
		}
	}
	now := time.Now()
	ip, _, _ := net.SplitHostPort(r.RemoteAddr)
	s.mu.Lock()
	defer s.mu.Unlock()
	s.last = now
	q := s.limits[ip]
	if q == nil || now.Sub(q.at) > 10*time.Second {
		q = &quota{at: now}
		s.limits[ip] = q
	}
	q.reads++
	if r.Method == "POST" {
		q.writes++
	}
	if q.reads > 600 || q.writes > 120 {
		fail(w, 429, "操作过于频繁")
		return
	}
	path := r.URL.Path
	if path == "/api/health" && r.Method == "GET" {
		write(w, 200, map[string]any{"ok": true, "service": "mingrensha-online", "protocol": 2, "rooms": len(s.rooms), "lanOrigins": invite(r.Host)})
		return
	}
	parts := strings.Split(strings.Trim(path, "/"), "/")
	if len(parts) < 2 || parts[0] != "api" || parts[1] != "rooms" {
		http.NotFound(w, r)
		return
	}
	if len(parts) == 2 || len(parts) == 4 && parts[3] == "join" {
		if r.Method != "POST" {
			fail(w, 405, "需要 POST")
			return
		}
		var b struct{ Name, Mode string }
		if !body(w, r, &b) {
			return
		}
		name := strings.TrimSpace(b.Name)
		if n := utf8.RuneCountInString(name); n < 1 || n > 16 {
			fail(w, 400, "昵称需要 1–16 个字")
			return
		}
		var table *room
		if len(parts) == 2 {
			if current.Capacity(b.Mode) == 0 {
				fail(w, 400, "不支持的模式")
				return
			}
			if len(s.rooms) >= 100 {
				fail(w, 503, "房间已满")
				return
			}
			code := strings.ToUpper(token(3))
			for s.rooms[code] != nil {
				code = strings.ToUpper(token(3))
			}
			table = &room{code: code, mode: b.Mode, phase: "lobby", host: 0, picks: map[int]string{}}
			s.rooms[code] = table
		} else {
			table = s.rooms[parts[2]]
			if table == nil {
				fail(w, 404, "房间不存在")
				return
			}
			if table.phase != "lobby" || len(table.members) >= current.Capacity(table.mode) {
				fail(w, 400, "房间已满或已开局")
				return
			}
		}
		m := table.add(name, now)
		table.version++
		table.touched = now
		write(w, 201, map[string]any{"token": m.Token, "room": table.view(m, now)})
		return
	}
	if len(parts) != 3 {
		http.NotFound(w, r)
		return
	}
	table := s.rooms[parts[2]]
	if table == nil {
		fail(w, 404, "房间不存在")
		return
	}
	cred, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	var m *member
	if ok && len(cred) == 64 {
		for _, p := range table.members {
			if !p.Bot && !p.Left && subtle.ConstantTimeCompare([]byte(cred), []byte(p.Token)) == 1 {
				m = p
				break
			}
		}
	}
	if m == nil {
		fail(w, 401, "房间凭证无效")
		return
	}
	if m.Offline {
		m.Offline = false
		table.version++
	}
	m.Seen = now
	table.touched = now
	switch r.Method {
	case "GET":
		tag := fmt.Sprint(table.version)
		if r.Header.Get("If-None-Match") == tag {
			w.Header().Set("Cache-Control", "no-store")
			w.WriteHeader(304)
			return
		}
		w.Header().Set("ETag", tag)
		write(w, 200, table.view(m, now))
	case "POST":
		var c command
		if !body(w, r, &c) {
			return
		}
		if err := table.act(m, c, now); err != nil {
			status := 400
			if err == stale {
				status = 409
			} else if err == forbidden {
				status = 403
			}
			fail(w, status, err.Error())
			return
		}
		if table.host < 0 {
			delete(s.rooms, table.code)
		}
		if m.Left {
			write(w, 200, map[string]bool{"left": true})
			return
		}
		write(w, 200, table.view(m, now))
	default:
		fail(w, 405, "不支持的请求方法")
	}
}
