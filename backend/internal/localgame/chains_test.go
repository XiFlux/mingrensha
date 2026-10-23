package localgame

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"os"
	"reflect"
	"strings"
	"testing"

	"mingrensha/backend/internal/content"
)

type chainStep struct {
	Action Action          `json:"action"`
	AI     json.RawMessage `json:"ai"`
	Hash   string          `json:"hash"`
}
type chainFixture struct {
	Name        string          `json:"name"`
	Config      GameConfig      `json:"config"`
	InitialHash string          `json:"initialHash"`
	Steps       []chainStep     `json:"steps"`
	Result      json.RawMessage `json:"result"`
}

// This test feeds each Go result into the next Go action, rather than restoring a
// TS state at each step. It catches omissions that only surface after several
// turns, including persistent flags, RNG advancement and event sequence numbers.
func TestTypeScriptLongChains(t *testing.T) {
	file, err := os.Open("testdata/typescript-v0158-chains.json.gz")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	z, err := gzip.NewReader(file)
	if err != nil {
		t.Fatal(err)
	}
	defer z.Close()
	var baseline struct {
		Fixtures []chainFixture `json:"fixtures"`
	}
	if err := json.NewDecoder(z).Decode(&baseline); err != nil {
		t.Fatal(err)
	}
	count := 0
	for _, fixture := range baseline.Fixtures {
		if filter := os.Getenv("LOCAL_CHAIN_FILTER"); filter != "" && !strings.Contains(fixture.Name, filter) {
			continue
		}
		t.Run(fixture.Name, func(t *testing.T) {
			engine := NewEngine(content.Templates().Characters)
			s, err := engine.createGame(fixture.Config)
			if err != nil {
				t.Fatal(err)
			}
			for _, p := range s.Players {
				p.IsHuman = false
			}
			if got := canonicalHash(t, s); got != fixture.InitialHash {
				t.Fatalf("initial state expected hash %s got %s", fixture.InitialHash, got)
			}
			for i, step := range fixture.Steps {
				if len(step.AI) > 0 {
					gotAI := engine.aiDecide(s)
					if !sameJSON(t, step.AI, gotAI) {
						got, _ := json.Marshal(gotAI)
						t.Fatalf("step %d AI expected %s got %s", i+1, step.AI, got)
					}
				}
				s = engine.reducer(s, step.Action)
				got := canonicalHash(t, s)
				if got != step.Hash {
					if path := os.Getenv("LOCAL_CHAIN_DUMP"); path != "" {
						b, _ := json.MarshalIndent(s, "", "  ")
						if err := os.WriteFile(path, append(b, '\n'), 0600); err != nil {
							t.Fatal(err)
						}
					}
					t.Fatalf("step %d action %s: expected full-state hash %s got %s; inspect frozen oracle with --inspect=%s:%d", i+1, step.Action.Type, step.Hash, got, fixture.Name, i+1)
				}
				count++
			}
			if !sameJSON(t, fixture.Result, s.Result) {
				t.Fatalf("final result differs: %v", s.Result)
			}
		})
	}
	t.Logf("%d cumulative full-state transitions verified", count)
}

func canonicalHash(t *testing.T, value any) string {
	t.Helper()
	b, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	var tree any
	if err = json.Unmarshal(b, &tree); err != nil {
		t.Fatal(err)
	}
	var canonical bytes.Buffer
	encoder := json.NewEncoder(&canonical)
	encoder.SetEscapeHTML(false)
	if err = encoder.Encode(tree); err != nil {
		t.Fatal(err)
	}
	digest := sha256.Sum256(bytes.TrimSuffix(canonical.Bytes(), []byte{'\n'}))
	return hex.EncodeToString(digest[:])
}
func sameJSON(t *testing.T, expected json.RawMessage, actual any) bool {
	t.Helper()
	var want, got any
	if err := json.Unmarshal(expected, &want); err != nil {
		t.Fatal(err)
	}
	b, err := json.Marshal(actual)
	if err != nil {
		t.Fatal(err)
	}
	if err = json.Unmarshal(b, &got); err != nil {
		t.Fatal(err)
	}
	return reflect.DeepEqual(want, got)
}
