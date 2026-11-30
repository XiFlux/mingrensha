package ruleprogram

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"
)

func TestProceduresRejectInvalidGraphsBeforeInstallation(t *testing.T) {
	type obj = map[string]any
	call := func(name string) obj { return obj{"op": "call", "procedure": name} }
	loop := func(name string, bound int) obj {
		return obj{"op": "forEach", "in": "others", "as": "seat", "bound": bound, "procedure": name}
	}
	steps := func(n int) []obj {
		list := make([]obj, n)
		for i := range list {
			list[i] = obj{"op": "cue"}
		}
		return list
	}
	rule := func(procs map[string][]obj, effects []obj) json.RawMessage {
		v := obj{"triggers": []obj{{"event": "turn.start", "effects": effects}}, "procedures": procs}
		b, e := json.Marshal(v)
		if e != nil {
			t.Fatal(e)
		}
		return b
	}
	good := map[string][]obj{"each": {call("award")}, "award": {{"op": "gainArmor", "target": "$var.who", "amount": 1}}}
	if err := Validate(rule(good, []obj{loop("each", 8)})); err != nil {
		t.Fatal(err)
	}
	deep := map[string][]obj{"p7": steps(1)}
	for i := 6; i >= 1; i-- {
		deep[fmt.Sprintf("p%d", i)] = []obj{call(fmt.Sprintf("p%d", i+1))}
	}
	tests := map[string]json.RawMessage{
		"unknown":             rule(nil, []obj{call("missing")}),
		"direct":              rule(map[string][]obj{"a": {call("a")}}, []obj{call("a")}),
		"unreachable cycle":   rule(map[string][]obj{"bad": {call("other")}, "other": {call("bad")}}, steps(1)),
		"depth":               rule(deep, []obj{call("p1")}),
		"expanded work":       rule(map[string][]obj{"inner": steps(8), "outer": {loop("inner", 16)}}, []obj{loop("outer", 16)}),
		"many trailing steps": rule(map[string][]obj{"batch": steps(30)}, append([]obj{loop("batch", 16)}, steps(16)...)),
		"zero":                rule(good, []obj{loop("each", 0)}),
		"negative":            rule(good, []obj{loop("each", -1)}),
		"high":                rule(good, []obj{loop("each", 17)}),
		"unknown seat source": rule(good, []obj{{"op": "forEach", "in": "hidden-hands", "as": "seat", "procedure": "each"}}),
		"unlisted reference":  rule(nil, []obj{{"op": "choose", "kind": "target", "decider": "$secret.seat", "save": "who"}}),
		"onPass on required":  rule(nil, []obj{{"op": "choose", "kind": "target", "save": "who", "onPass": "continue"}}),
		"bad argument":        rule(good, []obj{{"op": "call", "procedure": "award", "with": obj{"x": strings.Repeat("x", 129)}}}),
	}
	for name, raw := range tests {
		t.Run(name, func(t *testing.T) {
			if err := Validate(raw); err == nil {
				t.Fatal("invalid graph was accepted")
			}
		})
	}
}
