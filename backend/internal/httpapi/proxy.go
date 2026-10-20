package httpapi

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/hex"
	"net"
	"net/http"
	"net/netip"
	"regexp"
	"strings"
	"time"
)

type requestInfo struct{ IP, Protocol, ID string }
type requestInfoKey struct{}

var requestIDPattern = regexp.MustCompile(`^[a-zA-Z0-9_-]{8,64}$`)

func (a *API) trusted(ip netip.Addr) bool {
	for _, p := range a.Config.TrustedProxies {
		if p.Contains(ip.Unmap()) {
			return true
		}
	}
	return false
}
func peerIP(address string) netip.Addr {
	if h, _, e := net.SplitHostPort(address); e == nil {
		address = h
	}
	ip, _ := netip.ParseAddr(address)
	return ip.Unmap()
}
func (a *API) connectionInfo(r *http.Request) requestInfo {
	peer := peerIP(r.RemoteAddr)
	info := requestInfo{IP: peer.String(), Protocol: "http"}
	if !peer.IsValid() {
		info.IP = "unknown"
	}
	if r.TLS != nil {
		info.Protocol = "https"
	}
	if a.trusted(peer) {
		// Walk from our TCP peer towards the client; the first untrusted hop is the client boundary.
		raw := r.Header.Values("X-Forwarded-For")
		if len(raw) == 1 && len(raw[0]) <= 2048 {
			hops := strings.Split(raw[0], ",")
			valid := len(hops) <= 32
			ips := make([]netip.Addr, len(hops))
			for i, h := range hops {
				ip, e := netip.ParseAddr(strings.TrimSpace(h))
				if e != nil || ip.Zone() != "" {
					valid = false
					break
				}
				ips[i] = ip.Unmap()
			}
			if valid {
				client := peer
				for i := len(ips) - 1; i >= 0 && a.trusted(client); i-- {
					client = ips[i]
				}
				info.IP = client.String()
			}
		}
		if values := r.Header.Values("X-Forwarded-Proto"); len(values) == 1 && (values[0] == "http" || values[0] == "https") {
			info.Protocol = values[0]
		}
		if id := r.Header.Get("X-Request-ID"); len(r.Header.Values("X-Request-ID")) == 1 && requestIDPattern.MatchString(id) {
			info.ID = id
		}
	}
	if info.ID == "" {
		var b [16]byte
		if _, e := rand.Read(b[:]); e == nil {
			info.ID = hex.EncodeToString(b[:])
		} else {
			info.ID = "unavailable"
		}
	}
	return info
}
func infoOf(r *http.Request) requestInfo {
	if info, ok := r.Context().Value(requestInfoKey{}).(requestInfo); ok {
		return info
	}
	return requestInfo{IP: peerIP(r.RemoteAddr).String(), Protocol: "http"}
}

// Unwrap keeps ResponseController's flushing/hijacking available for future SSE/WebSocket handlers.
type responseLog struct {
	http.ResponseWriter
	status, bytes int
}

func (w *responseLog) Unwrap() http.ResponseWriter { return w.ResponseWriter }
func (w *responseLog) WriteHeader(status int) {
	if w.status != 0 {
		return
	}
	if status >= 100 && status < 200 && status != 101 {
		w.ResponseWriter.WriteHeader(status)
		return
	}
	w.status = status
	w.ResponseWriter.WriteHeader(status)
}
func (w *responseLog) Flush() {
	if w.status == 0 {
		w.WriteHeader(200)
	}
	_ = http.NewResponseController(w.ResponseWriter).Flush()
}
func (w *responseLog) Hijack() (net.Conn, *bufio.ReadWriter, error) {
	conn, rw, err := http.NewResponseController(w.ResponseWriter).Hijack()
	if err == nil && w.status == 0 {
		w.status = 101
	}
	return conn, rw, err
}
func (w *responseLog) Write(p []byte) (int, error) {
	if w.status == 0 {
		w.WriteHeader(200)
	}
	n, e := w.ResponseWriter.Write(p)
	w.bytes += n
	return n, e
}
func (a *API) requestLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		started := time.Now()
		info := a.connectionInfo(r)
		r = r.WithContext(context.WithValue(r.Context(), requestInfoKey{}, info))
		rec := &responseLog{ResponseWriter: w}
		rec.Header().Set("X-Request-ID", info.ID)
		defer func() {
			status := rec.status
			if status == 0 {
				status = 200
			}
			a.Log.Info("http_request", "request_id", info.ID, "client_ip", info.IP, "protocol", info.Protocol, "method", r.Method, "path", r.URL.Path, "status", status, "duration_ms", time.Since(started).Milliseconds(), "bytes", rec.bytes)
		}()
		next.ServeHTTP(rec, r)
	})
}
