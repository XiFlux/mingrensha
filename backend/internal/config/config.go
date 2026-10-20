package config

import (
	"fmt"
	"net"
	"net/url"
	"os"
	"strconv"
	"time"
)

type Config struct {
	Addr, DatabaseURL, PublicOrigin string
	CookieSecure, RegistrationOpen  bool
	SessionTTL                      time.Duration
}

func Load() (Config, error) {
	c := Config{Addr: value("HTTP_ADDR", "127.0.0.1:8080"), DatabaseURL: os.Getenv("DATABASE_URL"), PublicOrigin: value("PUBLIC_ORIGIN", "http://localhost:8080"), SessionTTL: 7 * 24 * time.Hour}
	var err error
	if c.CookieSecure, err = strconv.ParseBool(value("COOKIE_SECURE", "false")); err != nil {
		return c, fmt.Errorf("COOKIE_SECURE must be a boolean")
	}
	if c.RegistrationOpen, err = strconv.ParseBool(value("REGISTRATION_OPEN", "true")); err != nil {
		return c, fmt.Errorf("REGISTRATION_OPEN must be a boolean")
	}
	if c.DatabaseURL == "" {
		return c, fmt.Errorf("DATABASE_URL is required")
	}
	u, err := url.Parse(c.PublicOrigin)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || u.User != nil {
		return c, fmt.Errorf("PUBLIC_ORIGIN must be an http(s) origin without a path")
	}
	if c.CookieSecure && u.Scheme != "https" {
		return c, fmt.Errorf("COOKIE_SECURE requires an https PUBLIC_ORIGIN")
	}
	host, _, err := net.SplitHostPort(c.Addr)
	if err != nil {
		return c, fmt.Errorf("invalid HTTP_ADDR")
	}
	if !c.CookieSecure && host != "127.0.0.1" && host != "localhost" && host != "::1" && os.Getenv("ALLOW_INSECURE_HTTP") != "true" {
		return c, fmt.Errorf("public HTTP requires secure cookies; local proxy development may explicitly set ALLOW_INSECURE_HTTP=true")
	}
	return c, nil
}

func value(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
