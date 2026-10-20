package auth

import "testing"

func TestPasswordAndTokens(t *testing.T) {
	first, err := HashPassword("test-password-123")
	if err != nil {
		t.Fatal(err)
	}
	second, err := HashPassword("test-password-123")
	if err != nil {
		t.Fatal(err)
	}
	if first == second {
		t.Fatal("password salt reused")
	}
	if !VerifyPassword(first, "test-password-123") || VerifyPassword(first, "incorrect-password") {
		t.Fatal("password verification failed")
	}
	for _, bad := range []string{"", "$argon2id$v=19$m=999999999,t=2,p=2$a$b", "$argon2id$v=19$m=65536,t=2,p=0$a$b"} {
		if VerifyPassword(bad, "test-password-123") {
			t.Fatal("accepted malformed hash")
		}
	}
	token, err := Token()
	if err != nil {
		t.Fatal(err)
	}
	other, err := Token()
	if err != nil {
		t.Fatal(err)
	}
	if len(token) != 43 || token == other || len(TokenHash(token)) != 32 || CSRF(token) == CSRF(other) {
		t.Fatal("invalid session token")
	}
}
