package ruleprogram

import (
	"fmt"
	"sort"
)

const MaxCallDepth = 6
const MaxProgramSteps = 512
const MaxLoopSeats = 16

// Check every routine, even if not referenced by the current triggers.
// Bounds are computed before installation and survive waiting for a human.
func validateCalls(p Program) error {
	if len(p.Procedures) > 16 {
		return fmt.Errorf("一个技能最多声明 16 个子过程")
	}
	keys := make([]string, 0, len(p.Procedures))
	for k, steps := range p.Procedures {
		if !name.MatchString(k) || len(steps) == 0 || len(steps) > 32 {
			return fmt.Errorf("子过程 %q 的名称或长度无效", k)
		}
		keys = append(keys, k)
	}
	sort.Strings(keys)
	type size struct{ cost, depth int }
	memo := map[string]size{}
	active := map[string]bool{}
	var measure func([]Step) (size, error)
	var procedure func(string) (size, error)
	procedure = func(id string) (size, error) {
		if x, ok := memo[id]; ok {
			return x, nil
		}
		if active[id] {
			return size{}, fmt.Errorf("子过程循环引用 %q", id)
		}
		body, ok := p.Procedures[id]
		if !ok {
			return size{}, fmt.Errorf("未声明的子过程 %q", id)
		}
		active[id] = true
		v, e := measure(body)
		delete(active, id)
		if e == nil {
			memo[id] = v
		}
		return v, e
	}
	measure = func(steps []Step) (size, error) {
		v := size{}
		for _, s := range steps {
			v.cost++
			if s.Op != "call" && s.Op != "forEach" {
				continue
			}
			inner, e := procedure(s.Procedure)
			if e != nil {
				return v, e
			}
			repeat := 1
			if s.Op == "forEach" {
				repeat = 8
				if s.Bound != nil {
					repeat = *s.Bound
				}
				if repeat < 1 || repeat > MaxLoopSeats {
					return v, fmt.Errorf("席位遍历上限须在 1 至 %d 之间", MaxLoopSeats)
				}
			}
			v.cost += repeat * (inner.cost + 1)
			v.depth = max(v.depth, 1+inner.depth)
			if v.depth > MaxCallDepth || v.cost > MaxProgramSteps {
				return v, fmt.Errorf("规则超过 %d 层调用或 %d 步执行上限", MaxCallDepth, MaxProgramSteps)
			}
		}
		if v.cost > MaxProgramSteps {
			return v, fmt.Errorf("规则超过 %d 步执行上限", MaxProgramSteps)
		}
		return v, nil
	}
	for _, id := range keys {
		if _, e := procedure(id); e != nil {
			return e
		}
	}
	for _, t := range p.Triggers {
		if _, e := measure(t.Effects); e != nil {
			return e
		}
	}
	return nil
}
