// Package current implements the current salon rules for native servers and WebAssembly.
// Snapshots are ordered JSON records. A missing optional field is distinct from null.
package current

import (
	"bytes"
	"encoding/json"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
)

type V = any
type fn func(...V) V
type absent struct{}

var undef = absent{}

type record struct {
	keys []string
	data map[string]V
}
type list struct{ values []V }
type collection struct {
	keys   []V
	values map[V]V
}
type pair struct{ k, v V }
type spread struct{ v V }

func missing(v V) bool { _, ok := v.(absent); return ok }
func argument(a []V, i int) V {
	if i < 0 || i >= len(a) {
		return undef
	}
	return a[i]
}
func items(v V) []V {
	switch v := v.(type) {
	case *list:
		return v.values
	case *collection:
		return v.keys
	case string:
		out := []V{}
		for _, r := range v {
			out = append(out, string(r))
		}
		return out
	}
	return nil
}
func expand(args []V) []V {
	for i, v := range args {
		if _, ok := v.(spread); ok {
			out := append([]V{}, args[:i]...)
			for _, a := range args[i:] {
				if s, ok := a.(spread); ok {
					out = append(out, items(s.v)...)
				} else {
					out = append(out, a)
				}
			}
			return out
		}
	}
	return args
}
func array(args ...V) *list { return &list{expand(args)} }
func object(parts ...V) *record {
	out := &record{data: map[string]V{}}
	for _, v := range parts {
		switch p := v.(type) {
		case pair:
			setField(out, p.k, p.v)
		case spread:
			if r, ok := p.v.(*record); ok {
				for _, k := range r.keys {
					setField(out, k, r.data[k])
				}
			}
		}
	}
	return out
}
func truth(v V) bool {
	switch x := v.(type) {
	case nil, absent:
		return false
	case bool:
		return x
	case string:
		return x != ""
	case int:
		return x != 0
	case float64:
		return x != 0 && !math.IsNaN(x)
	}
	return true
}
func number(v V) float64 {
	switch x := v.(type) {
	case float64:
		return x
	case int:
		return float64(x)
	case bool:
		if x {
			return 1
		}
		return 0
	case nil:
		return 0
	case string:
		if strings.TrimSpace(x) == "" {
			return 0
		}
		n, err := strconv.ParseFloat(x, 64)
		if err == nil {
			return n
		}
	}
	return math.NaN()
}
func str(v V) string {
	switch x := v.(type) {
	case string:
		return x
	case absent:
		return "undefined"
	case nil:
		return "null"
	case float64:
		return strconv.FormatFloat(x, 'f', -1, 64)
	case *list:
		return str(method(x, "join"))
	case *record:
		return "[object Object]"
	}
	return fmt.Sprint(v)
}
func concat(a ...V) string {
	var b strings.Builder
	for _, v := range a {
		b.WriteString(str(v))
	}
	return b.String()
}
func idx(v V) int {
	switch x := v.(type) {
	case int:
		return x
	case float64:
		if x >= 0 && x == math.Trunc(x) {
			return int(x)
		}
	case string:
		i, e := strconv.Atoi(x)
		if e == nil && strconv.Itoa(i) == x {
			return i
		}
	}
	return -1
}
func field(o, k V) V {
	switch x := o.(type) {
	case *record:
		if v, ok := x.data[str(k)]; ok {
			return v
		}
	case *list:
		if k == "length" {
			return float64(len(x.values))
		}
		return argument(x.values, idx(k))
	case *collection:
		if k == "size" {
			return float64(len(x.keys))
		}
	case string:
		if k == "length" {
			return float64(len(utf16.Encode([]rune(x))))
		}
		i := idx(k)
		r := []rune(x)
		if i >= 0 && i < len(r) {
			return string(r[i])
		}
	}
	return undef
}
func setField(o, k, v V) V {
	switch x := o.(type) {
	case *record:
		s := str(k)
		if _, ok := x.data[s]; !ok {
			x.keys = append(x.keys, s)
		}
		x.data[s] = v
	case *list:
		i := idx(k)
		if i < 0 || i > 20000 {
			panic("invalid list index")
		}
		for i >= len(x.values) {
			x.values = append(x.values, undef)
		}
		x.values[i] = v
	default:
		panic("cannot set field " + str(k))
	}
	return v
}
func delField(o, k V) V {
	if x, ok := o.(*record); ok {
		s := str(k)
		delete(x.data, s)
		for i, key := range x.keys {
			if key == s {
				x.keys = append(x.keys[:i], x.keys[i+1:]...)
				break
			}
		}
	}
	return true
}
func kind(v V) string {
	switch v.(type) {
	case absent:
		return "undefined"
	case string:
		return "string"
	case int, float64:
		return "number"
	case bool:
		return "boolean"
	case fn, func(...V) V:
		return "function"
	}
	return "object"
}
func binary(op string, l, r V) V {
	switch op {
	case "+":
		if kind(l) == "string" || kind(r) == "string" {
			return str(l) + str(r)
		}
		return number(l) + number(r)
	case "-":
		return number(l) - number(r)
	case "*":
		return number(l) * number(r)
	case "/":
		return number(l) / number(r)
	case "%":
		return math.Mod(number(l), number(r))
	case "^":
		return float64(int32(int64(number(l))) ^ int32(int64(number(r))))
	case "|":
		return float64(int32(int64(number(l))) | int32(int64(number(r))))
	case ">>>":
		return float64(uint32(int64(number(l))) >> (uint32(number(r)) & 31))
	case "===", "!==", "!=":
		if op == "!=" && (l == nil || missing(l)) && (r == nil || missing(r)) {
			return false
		}
		eq := l == r
		if kind(l) == "number" && kind(r) == "number" {
			eq = number(l) == number(r)
		}
		if op != "===" {
			eq = !eq
		}
		return eq
	case "<":
		return number(l) < number(r)
	case ">":
		return number(l) > number(r)
	case "<=":
		return number(l) <= number(r)
	case ">=":
		return number(l) >= number(r)
	case "in":
		if o, ok := r.(*record); ok {
			_, ok = o.data[str(l)]
			return ok
		}
		return false
	}
	panic(op)
}
func choose(v V, y, n func() V) V {
	if truth(v) {
		return y()
	}
	return n()
}
func and(v V, r func() V) V {
	if truth(v) {
		return r()
	}
	return v
}
func or(v V, r func() V) V {
	if truth(v) {
		return v
	}
	return r()
}
func coalesce(v V, r func() V) V {
	if v == nil || missing(v) {
		return r()
	}
	return v
}

type family string

const (
	vArray           family = "Array"
	vObject          family = "Object"
	vMath            family = "Math"
	vDate            family = "Date"
	vSet             family = "Set"
	vMap             family = "Map"
	vError           family = "Error"
	vNumber          family = "Number"
	vBoolean         family = "Boolean"
	vString          family = "String"
	vstructuredClone family = "clone"
)

func call(f V, args ...V) V {
	args = expand(args)
	a := argument(args, 0)
	switch f := f.(type) {
	case fn:
		return f(args...)
	case func(...V) V:
		return f(args...)
	case family:
		switch f {
		case vArray:
			return &list{make([]V, int(number(a)))}
		case vSet, vMap:
			c := &collection{values: map[V]V{}}
			for _, x := range items(a) {
				if f == vSet {
					method(c, "add", x)
				} else {
					method(c, "set", field(x, 0), field(x, 1))
				}
			}
			return c
		case vNumber:
			return number(a)
		case vBoolean:
			return truth(a)
		case vString, vError:
			return str(a)
		case vstructuredClone:
			return clone(a)
		}
	}
	panic(fmt.Sprintf("invalid function %T", f))
}
func clone(v V) V {
	switch o := v.(type) {
	case *record:
		n := object()
		for _, k := range o.keys {
			setField(n, k, clone(o.data[k]))
		}
		return n
	case *list:
		n := array()
		for _, x := range o.values {
			n.values = append(n.values, clone(x))
		}
		return n
	}
	return v
}
func bound(a []V, i, def, n int) int {
	if i >= len(a) || missing(a[i]) {
		return def
	}
	j := int(number(a[i]))
	if j < 0 {
		j += n
	}
	return min(n, max(0, j))
}
func method(receiver V, name string, args ...V) V {
	if receiver == nil || missing(receiver) {
		return undef
	}
	args = expand(args)
	a := argument(args, 0)
	b := argument(args, 1)
	switch x := receiver.(type) {
	case *list:
		v := x.values
		n := len(v)
		switch name {
		case "push":
			x.values = append(x.values, args...)
			return float64(len(x.values))
		case "pop":
			if n == 0 {
				return undef
			}
			x.values = v[:n-1]
			return v[n-1]
		case "slice":
			i := bound(args, 0, 0, n)
			j := max(i, bound(args, 1, n, n))
			return &list{append([]V{}, v[i:j]...)}
		case "splice":
			i := bound(args, 0, 0, n)
			j := n
			if len(args) > 1 {
				j = i + min(n-i, max(0, int(number(b))))
			}
			removed := array(v[i:j]...)
			tail := append([]V{}, v[j:]...)
			x.values = v[:i:i]
			if len(args) > 2 {
				x.values = append(x.values, args[2:]...)
			}
			x.values = append(x.values, tail...)
			return removed
		case "entries":
			r := array()
			for i, z := range v {
				r.values = append(r.values, array(float64(i), z))
			}
			return r
		case "join":
			sep := ","
			if !missing(a) {
				sep = str(a)
			}
			r := make([]string, n)
			for i, z := range v {
				if z != nil && !missing(z) {
					r[i] = str(z)
				}
			}
			return strings.Join(r, sep)
		case "fill":
			for i := range v {
				v[i] = a
			}
			return x
		case "sort":
			sort.SliceStable(v, func(i, j int) bool {
				if missing(a) {
					return str(v[i]) < str(v[j])
				}
				return number(call(a, v[i], v[j])) < 0
			})
			return x
		case "reverse":
			for i := 0; i < n/2; i++ {
				v[i], v[n-i-1] = v[n-i-1], v[i]
			}
			return x
		case "includes", "indexOf":
			for i, z := range v {
				if truth(binary("===", a, z)) {
					if name == "includes" {
						return true
					}
					return float64(i)
				}
			}
			if name == "includes" {
				return false
			}
			return float64(-1)
		case "reduce":
			acc := b
			for i, z := range v {
				acc = call(a, acc, z, float64(i), x)
			}
			return acc
		case "map", "flatMap", "forEach", "some", "every", "filter", "find", "findIndex":
			out := array()
			for i, z := range v {
				r := call(a, z, float64(i), x)
				switch name {
				case "map":
					out.values = append(out.values, r)
				case "flatMap":
					if arr, ok := r.(*list); ok {
						out.values = append(out.values, arr.values...)
					} else {
						out.values = append(out.values, r)
					}
				case "filter":
					if truth(r) {
						out.values = append(out.values, z)
					}
				case "some", "find", "findIndex":
					if truth(r) {
						if name == "some" {
							return true
						}
						if name == "find" {
							return z
						}
						return float64(i)
					}
				case "every":
					if !truth(r) {
						return false
					}
				}
			}
			switch name {
			case "every":
				return true
			case "some":
				return false
			case "find", "forEach":
				return undef
			case "findIndex":
				return float64(-1)
			}
			return out
		}
	case *collection:
		switch name {
		case "get":
			if v, ok := x.values[a]; ok {
				return v
			}
			return undef
		case "has":
			_, ok := x.values[a]
			return ok
		case "set", "add":
			if _, ok := x.values[a]; !ok {
				x.keys = append(x.keys, a)
			}
			if name == "add" {
				b = a
			}
			x.values[a] = b
			return x
		case "delete":
			if _, ok := x.values[a]; !ok {
				return false
			}
			delete(x.values, a)
			for i, z := range x.keys {
				if z == a {
					x.keys = append(x.keys[:i], x.keys[i+1:]...)
					break
				}
			}
			return true
		}
	case string:
		switch name {
		case "startsWith":
			return strings.HasPrefix(x, str(a))
		case "trim":
			return strings.TrimSpace(x)
		case "includes":
			return strings.Contains(x, str(a))
		case "replace":
			return strings.Replace(x, str(a), str(b), 1)
		case "split":
			out := array()
			for _, z := range strings.Split(x, str(a)) {
				out.values = append(out.values, z)
			}
			return out
		}
	case family:
		switch x {
		case vArray:
			if name == "isArray" {
				_, ok := a.(*list)
				return ok
			}
			if name == "from" {
				out := array()
				n := len(items(a))
				if size := field(a, "length"); !missing(size) {
					n = int(number(size))
				}
				for i := 0; i < n; i++ {
					v := argument(items(a), i)
					if !missing(b) {
						v = call(b, v, float64(i))
					}
					out.values = append(out.values, v)
				}
				return out
			}
		case vObject:
			if name == "fromEntries" {
				out := object()
				for _, p := range items(a) {
					setField(out, field(p, 0), field(p, 1))
				}
				return out
			}
			out := array()
			add := func(k string, v V) {
				switch name {
				case "keys":
					out.values = append(out.values, k)
				case "values":
					out.values = append(out.values, v)
				case "entries":
					out.values = append(out.values, array(k, v))
				}
			}
			switch v := a.(type) {
			case *record:
				keys := append([]string{}, v.keys...)
				sort.SliceStable(keys, func(i, j int) bool { a, b := idx(keys[i]), idx(keys[j]); return a >= 0 && (b < 0 || a < b) })
				for _, k := range keys {
					add(k, v.data[k])
				}
			case *list:
				for i, z := range v.values {
					add(strconv.Itoa(i), z)
				}
			}
			return out
		case vMath:
			n := number(a)
			switch name {
			case "floor":
				return math.Floor(n)
			case "ceil":
				return math.Ceil(n)
			case "tanh":
				return math.Tanh(n)
			case "sign":
				if n == 0 {
					return n
				}
				return math.Copysign(1, n)
			case "min", "max":
				if len(args) == 0 {
					if name == "min" {
						return math.Inf(1)
					}
					return math.Inf(-1)
				}
				for _, z := range args[1:] {
					if name == "min" {
						n = math.Min(n, number(z))
					} else {
						n = math.Max(n, number(z))
					}
				}
				return n
			case "imul":
				return float64(int32(int64(n)) * int32(int64(number(b))))
			}
		case vNumber:
			if name == "isInteger" {
				n, ok := a.(float64)
				return ok && !math.IsInf(n, 0) && math.Trunc(n) == n
			}
		case vDate:
			return float64(time.Now().UnixMilli())
		}
	}
	panic(fmt.Sprintf("unknown operation %T.%s", receiver, name))
}
func invokeExport(f V, args []V) V {
	switch f.(type) {
	case func(...V) V, fn:
		return call(f, args...)
	}
	return f
}
func readValue(d *json.Decoder) (V, error) {
	t, err := d.Token()
	if err != nil {
		return nil, err
	}
	switch t {
	case json.Delim('{'):
		r := object()
		for d.More() {
			k, err := d.Token()
			if err != nil {
				return nil, err
			}
			v, err := readValue(d)
			if err != nil {
				return nil, err
			}
			setField(r, k, v)
		}
		_, err = d.Token()
		return r, err
	case json.Delim('['):
		r := array()
		for d.More() {
			v, err := readValue(d)
			if err != nil {
				return nil, err
			}
			r.values = append(r.values, v)
		}
		_, err = d.Token()
		return r, err
	}
	return t, nil
}
func plain(v V) V {
	switch o := v.(type) {
	case absent:
		return nil
	case *record:
		r := make(map[string]V, len(o.keys))
		for _, k := range o.keys {
			if x := o.data[k]; !missing(x) {
				r[k] = plain(x)
			}
		}
		return r
	case *list:
		r := make([]V, len(o.values))
		for i, x := range o.values {
			r[i] = plain(x)
		}
		return r
	case float64:
		if math.IsNaN(o) || math.IsInf(o, 0) {
			return nil
		}
	}
	return v
}

// Keep insertion order across Wasm calls. Equipment and card-zone iteration can
// affect the next legal choice when multiple candidates have the same score.
func writeValue(out *bytes.Buffer, value V) error {
	switch v := value.(type) {
	case *record:
		out.WriteByte('{')
		count := 0
		for _, key := range v.keys {
			item := v.data[key]
			if missing(item) {
				continue
			}
			if count > 0 {
				out.WriteByte(',')
			}
			encoded, err := json.Marshal(key)
			if err != nil {
				return err
			}
			out.Write(encoded)
			out.WriteByte(':')
			if err := writeValue(out, item); err != nil {
				return err
			}
			count++
		}
		out.WriteByte('}')
	case *list:
		out.WriteByte('[')
		for i, item := range v.values {
			if i > 0 {
				out.WriteByte(',')
			}
			if err := writeValue(out, item); err != nil {
				return err
			}
		}
		out.WriteByte(']')
	default:
		b, err := json.Marshal(plain(value))
		if err != nil {
			return err
		}
		out.Write(b)
	}
	return nil
}

func encodeValue(value V) (json.RawMessage, error) {
	var out bytes.Buffer
	err := writeValue(&out, value)
	return out.Bytes(), err
}

// Call executes one query or command against an isolated snapshot.
func Call(operation string, raw []json.RawMessage) (result json.RawMessage, err error) {
	if operation == "stateQueryNames" {
		return json.Marshal(stateQueryNames)
	}
	return callWithPrefix(operation, nil, raw)
}

func callWithPrefix(operation string, prefix []V, raw []json.RawMessage) (result json.RawMessage, err error) {
	defer func() {
		if v := recover(); v != nil {
			err = fmt.Errorf("%s: %v", operation, v)
		}
	}()
	args := make([]V, len(prefix)+len(raw))
	copy(args, prefix)
	for i, b := range raw {
		args[len(prefix)+i], err = readValue(json.NewDecoder(bytes.NewReader(b)))
		if err != nil {
			return nil, err
		}
	}
	value := dispatch(operation, args)
	if missing(value) {
		return json.RawMessage(`{"__salonMissing":true}`), nil
	}
	return encodeValue(value)
}
