package ruleprogram

import "slices"

// Language exposes the exact finite sets used by validation and runtime dispatch.
func Language() map[string][]string {
	return map[string][]string{
		"events":       slices.Clone(events),
		"operations":   slices.Clone(operations),
		"modifiers":    slices.Clone(modifierKinds),
		"capabilities": slices.Clone(Capabilities),
	}
}
