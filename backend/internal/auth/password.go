package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"fmt"
	"strings"

	"golang.org/x/crypto/argon2"
)

const memory uint32 = 64 * 1024

func HashPassword(password string) (string, error) {
	if len(password) < 10 || len(password) > 128 {
		return "", fmt.Errorf("password must contain 10 to 128 UTF-8 bytes")
	}
	return hashPassword(password)
}

func HashRoomPassword(password string) (string, error) {
	if len(password) < 4 || len(password) > 64 {
		return "", fmt.Errorf("room password must contain 4 to 64 UTF-8 bytes")
	}
	return hashPassword(password)
}

func hashPassword(password string) (string, error) {
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	hash := argon2.IDKey([]byte(password), salt, 2, memory, 2, 32)
	return fmt.Sprintf("$argon2id$v=19$m=%d,t=2,p=2$%s$%s", memory, base64.RawStdEncoding.EncodeToString(salt), base64.RawStdEncoding.EncodeToString(hash)), nil
}

func VerifyPassword(encoded, password string) bool {
	if len(password) > 128 || len(encoded) > 512 {
		return false
	}
	parts := strings.Split(encoded, "$")
	if len(parts) != 6 || parts[1] != "argon2id" || parts[2] != "v=19" {
		return false
	}
	var m, t uint32
	var p uint8
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &m, &t, &p); err != nil || m < 8192 || m > 128*1024 || t < 1 || t > 4 || p < 1 || p > 4 {
		return false
	}
	salt, e1 := base64.RawStdEncoding.DecodeString(parts[4])
	want, e2 := base64.RawStdEncoding.DecodeString(parts[5])
	if e1 != nil || e2 != nil || len(salt) != 16 || len(want) != 32 {
		return false
	}
	got := argon2.IDKey([]byte(password), salt, t, m, p, 32)
	return subtle.ConstantTimeCompare(got, want) == 1
}

func Token() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

func TokenHash(token string) []byte { h := sha256.Sum256([]byte(token)); return h[:] }
func CSRF(token string) string {
	h := sha256.Sum256([]byte("mingrensha:csrf:" + token))
	return base64.RawURLEncoding.EncodeToString(h[:])
}
