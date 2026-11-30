package localgame

import (
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"testing"

	"mingrensha/backend/internal/content"
)

type parityRecord struct {
	Suite           string            `json:"suite"`
	API             string            `json:"api"`
	Args            []json.RawMessage `json:"args"`
	Result          json.RawMessage   `json:"result"`
	UndefinedResult bool              `json:"undefinedResult"`
	Unchanged       bool              `json:"unchanged"`
}

// TestTypeScriptParity streams the compressed fixture so the test does not keep
// the 114 MB baseline and all decoded states in memory at the same time. Expected
// values came from the frozen v0.1.5.8 TS engine, including its original skill
// regression fixtures. No rule, event, log, card or numeric field is excluded.
func TestTypeScriptParity(t *testing.T) {
	file, err := os.Open("testdata/typescript-v0158-parity.json.gz")
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	reader, err := gzip.NewReader(file)
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Close()
	dec := json.NewDecoder(reader)
	if token, err := dec.Token(); err != nil || token != json.Delim('{') {
		t.Fatalf("invalid fixture header: %v %v", token, err)
	}
	engine := frozenTypeScriptEngine()
	count, compared, failed := 0, 0, 0
	byAPI, bySuite, byDifference := map[string]int{}, map[string]int{}, map[string]int{}
	type mismatch struct {
		Record     int    `json:"record"`
		Suite      string `json:"suite"`
		API        string `json:"api"`
		Difference string `json:"difference"`
		CallError  string `json:"callError,omitempty"`
	}
	mismatches := []mismatch{}
	filter := os.Getenv("LOCAL_PARITY_FILTER")
	onlyRecord, _ := strconv.Atoi(os.Getenv("LOCAL_PARITY_RECORD"))
	limit := 20
	for dec.More() {
		key, err := dec.Token()
		if err != nil {
			t.Fatal(err)
		}
		if key != "records" {
			var skip json.RawMessage
			if err := dec.Decode(&skip); err != nil {
				t.Fatal(err)
			}
			continue
		}
		if token, err := dec.Token(); err != nil || token != json.Delim('[') {
			t.Fatalf("invalid records: %v %v", token, err)
		}
		for dec.More() {
			var rec parityRecord
			if err := dec.Decode(&rec); err != nil {
				t.Fatalf("record %d: %v", count, err)
			}
			count++
			if onlyRecord > 0 && count != onlyRecord {
				continue
			}
			if filter != "" && !strings.Contains(rec.Suite+"/"+rec.API, filter) {
				continue
			}
			compared++
			got, callErr := parityCall(engine, rec.API, rec.Args)
			var want any
			if err := json.Unmarshal(rec.Result, &want); err != nil {
				t.Fatalf("record %d: invalid expected JSON: %v", count, err)
			}
			var actual any
			encoded, marshalErr := json.Marshal(got)
			if marshalErr == nil {
				marshalErr = json.Unmarshal(encoded, &actual)
			}
			if callErr != nil || marshalErr != nil || !reflect.DeepEqual(actual, want) {
				failed++
				difference := firstJSONDifference(want, actual, "$")
				byAPI[rec.API]++
				bySuite[rec.Suite]++
				byDifference[difference]++
				entry := mismatch{Record: count, Suite: rec.Suite, API: rec.API, Difference: difference}
				if callErr != nil {
					entry.CallError = callErr.Error()
				}
				mismatches = append(mismatches, entry)
				if onlyRecord > 0 {
					if path := os.Getenv("LOCAL_PARITY_REPORT"); path != "" {
						b, _ := json.MarshalIndent(map[string]any{"record": rec, "actual": actual, "error": entry.CallError}, "", "  ")
						if err := os.WriteFile(path+".detail.json", append(b, '\n'), 0600); err != nil {
							t.Fatal(err)
						}
					}
				}
				if failed <= limit {
					t.Errorf("record %d %s/%s: %s (call=%v marshal=%v)", count, rec.Suite, rec.API, firstJSONDifference(want, actual, "$"), callErr, marshalErr)
				}
			}
		}
		if _, err := dec.Token(); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := dec.Token(); err != nil {
		t.Fatal(err)
	}
	if _, err := dec.Token(); err != io.EOF {
		t.Fatalf("trailing fixture data: %v", err)
	}
	if compared == 0 {
		t.Fatalf("no baseline records matched %q", filter)
	}
	t.Logf("%d/%d frozen TS records compared, %d mismatches", compared, count, failed)
	if path := os.Getenv("LOCAL_PARITY_REPORT"); path != "" {
		b, err := json.MarshalIndent(map[string]any{"compared": compared, "records": count, "mismatches": failed, "byApi": byAPI, "bySuite": bySuite, "byDifference": byDifference, "details": mismatches}, "", "  ")
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(path, append(b, '\n'), 0600); err != nil {
			t.Fatal(err)
		}
	}
	if failed > limit {
		t.Errorf("%d additional mismatches omitted after first %d", failed-limit, limit)
	}
}

// The recorded v0.1.5.8 runs used the original preparation-phase ability.
// Keep that historical binding while the shipping template advances to v2.
func frozenTypeScriptEngine() *Engine {
	chars := content.Templates().Characters
	for _, ch := range chars {
		if ch.ID != "lanping" {
			continue
		}
		for i := range ch.Skills {
			if ch.Skills[i].ID == "fenggong" {
				ch.Skills[i].Implementation = &content.SkillImplementation{Type: "native", Handler: "builtin/fenggong@1"}
				ch.Skills[i].Text = "准备阶段，若你已存活 2 回合，你更名为“江青”，并从以下三项中选择两项：1. 强化【危安】；2. 失去【戏骨】，获得【乱权】；3. 加 1 点体力上限并回复 1 点体力。"
				break
			}
		}
		break
	}
	return NewEngine(chars)
}

func parityCall(engine *Engine, api string, args []json.RawMessage) (result any, err error) {
	defer func() {
		if p := recover(); p != nil {
			err = fmt.Errorf("panic: %v", p)
		}
	}()
	return engine.Call(api, args)
}

func firstJSONDifference(want, got any, path string) string {
	if reflect.DeepEqual(want, got) {
		return "equal"
	}
	switch w := want.(type) {
	case map[string]any:
		g, ok := got.(map[string]any)
		if !ok {
			return fmt.Sprintf("%s expected object, got %T (%v)", path, got, got)
		}
		keys := make([]string, 0, len(w)+len(g))
		for k := range w {
			keys = append(keys, k)
		}
		for k := range g {
			if _, ok := w[k]; !ok {
				keys = append(keys, k)
			}
		}
		sort.Strings(keys)
		for _, k := range keys {
			wv, wp := w[k]
			gv, gp := g[k]
			if !wp {
				return fmt.Sprintf("%s.%s unexpected field=%v", path, k, gv)
			}
			if !gp {
				return fmt.Sprintf("%s.%s missing field (expected %v)", path, k, wv)
			}
			if !reflect.DeepEqual(wv, gv) {
				return firstJSONDifference(wv, gv, path+"."+k)
			}
		}
	case []any:
		g, ok := got.([]any)
		if !ok {
			return fmt.Sprintf("%s expected array, got %T (%v)", path, got, got)
		}
		if len(w) != len(g) {
			return fmt.Sprintf("%s array length expected %d got %d", path, len(w), len(g))
		}
		for i := range w {
			if !reflect.DeepEqual(w[i], g[i]) {
				return firstJSONDifference(w[i], g[i], fmt.Sprintf("%s[%d]", path, i))
			}
		}
	}
	return fmt.Sprintf("%s expected %v (%T), got %v (%T)", path, want, want, got, got)
}
