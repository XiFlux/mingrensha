// Command table hosts the same Go rules as the offline WebAssembly client.
package main

import (
	"context"
	"log"
	"mingrensha/backend/internal/salonroom"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"time"
)

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
func main() {
	tables := salonroom.New()
	mux := http.NewServeMux()
	mux.Handle("/api/", tables)
	mux.Handle("/", http.FileServer(http.Dir(env("MRS_WEB_ROOT", "dist"))))
	srv := &http.Server{Addr: net.JoinHostPort(env("HOST", "127.0.0.1"), env("PORT", "5182")), Handler: mux, ReadTimeout: 10 * time.Second, ReadHeaderTimeout: 5 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	idle, _ := strconv.Atoi(os.Getenv("MRS_DESKTOP_IDLE_MS"))
	go func() {
		t := time.NewTicker(250 * time.Millisecond)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				srv.Close()
				return
			case now := <-t.C:
				tables.Tick(now)
				if idle > 0 && tables.Idle() > time.Duration(idle)*time.Millisecond {
					srv.Close()
					return
				}
			}
		}
	}()
	log.Println("牌桌服务监听", srv.Addr)
	if e := srv.ListenAndServe(); e != http.ErrServerClosed {
		log.Fatal(e)
	}
}
