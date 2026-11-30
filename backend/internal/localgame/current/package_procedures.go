package current

import "mingrensha/backend/internal/ruleprogram"

func frameStep(sk, trigger, f V) V {
	block := field(trigger, "effects")
	if name := field(f, "procedure"); !missing(name) {
		block = field(field(field(sk, "program"), "procedures"), name)
	}
	return field(block, field(f, "pc"))
}
func advanceFrame(f V) V {
	return object(spread{f}, pair{"pc", number(field(f, "pc")) + 1}, pair{"spent", number(packField(f, "spent", 0.)) + 1})
}
func packageSeats(s, f, step V) V {
	source := field(step, "in")
	owner := field(f, "owner")
	var candidates V
	switch source {
	case "clockwise":
		candidates = clockwise(s, owner)
	case "alive", "others":
		a := array()
		for _, p := range items(field(s, "players")) {
			a.values = append(a.values, field(p, "id"))
		}
		candidates = a
	default:
		candidates = packageValue(s, f, source)
	}
	maxSeats := bounded(field(step, "bound"), 8, ruleprogram.MaxLoopSeats)
	out := array()
	seen := map[int]bool{}
	for _, id := range items(candidates) {
		if len(out.values) >= maxSeats {
			break
		}
		pid := seatValue(id)
		n, ok := pid.(float64)
		if !ok || n != float64(int(n)) || n < 0 || n >= float64(len(items(field(s, "players")))) {
			continue
		}
		if seen[int(n)] || !truth(field(field(field(s, "players"), pid), "alive")) || (source == "others" && pid == owner) {
			continue
		}
		seen[int(n)] = true
		out.values = append(out.values, pid)
	}
	return out
}
func callLocals(s, f, with V, as, seat V) V {
	vars := object(spread{field(f, "vars")})
	if !missing(as) {
		setField(vars, as, seat)
	}
	context := object(spread{f}, pair{"vars", vars})
	if args, ok := with.(*record); ok {
		values := object()
		for _, k := range args.keys {
			setField(values, k, packageValue(s, context, field(args, k)))
		}
		vars = object(spread{vars}, spread{values})
	}
	return vars
}
func enterCall(s, parent, step V) V {
	stack := array(spread{packField(parent, "calls", array())})
	if len(stack.values) >= ruleprogram.MaxCallDepth {
		return finishPackageFrame(s, parent)
	}
	c := object(pair{"procedure", field(parent, "procedure")}, pair{"pc", field(parent, "pc")}, pair{"vars", field(parent, "vars")}, pair{"save", field(step, "save")}, pair{"callee", field(step, "procedure")}, pair{"with", field(step, "with")})
	var seat V = undef
	if field(step, "op") == "forEach" {
		seats := packageSeats(s, parent, step)
		if len(items(seats)) == 0 {
			if save := field(step, "save"); !missing(save) {
				parent = object(spread{parent}, pair{"vars", object(spread{field(parent, "vars")}, pair{save, array()})})
			}
			return replacePackage(s, parent)
		}
		setField(c, "seats", seats)
		setField(c, "cursor", 0.)
		setField(c, "as", field(step, "as"))
		setField(c, "results", array())
		seat = field(seats, 0.)
	}
	stack.values = append(stack.values, c)
	child := object(spread{parent}, pair{"pc", 0.}, pair{"calls", stack}, pair{"procedure", field(step, "procedure")}, pair{"vars", callLocals(s, parent, field(step, "with"), field(c, "as"), seat)})
	return replacePackage(s, child)
}

// A return unwinds one lexical frame. Each loop cursor and its results are
// snapshot values, so reconnecting neither repeats a prior effect nor skips a seat.
func leaveCall(s, f, value V) V {
	frames := items(field(f, "calls"))
	if len(frames) == 0 {
		return finishPackageFrame(s, f)
	}
	last := len(frames) - 1
	c := frames[last]
	vars := field(c, "vars")
	next := object(spread{f}, pair{"spent", number(packField(f, "spent", 0.)) + 1})
	if seats := field(c, "seats"); !missing(seats) {
		values := array(spread{field(c, "results")}, value)
		i := idx(field(c, "cursor")) + 1
		for i < len(items(seats)) && !truth(field(field(field(s, "players"), field(seats, float64(i))), "alive")) {
			values.values = append(values.values, nil)
			i++
		}
		if i < len(items(seats)) {
			c = object(spread{c}, pair{"cursor", float64(i)}, pair{"results", values})
			frameStack := array(frames[:last]...)
			frameStack.values = append(frameStack.values, c)
			base := object(spread{f}, pair{"vars", vars})
			locals := callLocals(s, base, field(c, "with"), field(c, "as"), field(seats, float64(i)))
			return replacePackage(s, object(spread{next}, pair{"pc", 0.}, pair{"vars", locals}, pair{"calls", frameStack}, pair{"procedure", field(c, "callee")}))
		}
		value = values
	}
	if save := field(c, "save"); !missing(save) {
		vars = object(spread{vars}, pair{save, value})
	}
	return replacePackage(s, object(spread{next}, pair{"pc", field(c, "pc")}, pair{"procedure", field(c, "procedure")}, pair{"vars", vars}, pair{"calls", array(frames[:last]...)}))
}
func finishPackageFrame(s, f V) V {
	s = popPackage(s)
	if origin := field(f, "discardOrigin"); !missing(origin) {
		s = dafen(origin, s)
	}
	return s
}
func skipPackageChoice(s, f, step V) V {
	switch field(step, "onPass") {
	case "return":
		return leaveCall(s, f, nil)
	case "continue":
		next := advanceFrame(f)
		setField(next, "vars", object(spread{field(f, "vars")}, pair{field(step, "save"), nil}))
		return replacePackage(s, next)
	default:
		return finishPackageFrame(s, f)
	}
}
