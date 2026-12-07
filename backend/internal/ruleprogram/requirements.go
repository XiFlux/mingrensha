package ruleprogram

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"slices"
)

//go:embed engine_requirements.json
var engineRequirements []byte

var language = func() (spec struct {
	Core                string
	Capabilities        []string
	Events              []string
	Operations          []string
	Modifiers           []string
	UsableZones         []string
	Requirements        struct{ Events, Operations, Modifiers, UsableZones map[string]string }
	BindingDependencies map[string]string
}) {
	if err := json.Unmarshal(engineRequirements, &spec); err != nil {
		panic(err)
	}
	return spec
}()

var CoreCapability = language.Core
var Capabilities = language.Capabilities
var events = language.Events
var operations = language.Operations
var modifierKinds = language.Modifiers

// RequiredCapabilities maps a validated program to host requirements. All
// ordinary operations, events and modifiers are supplied by the core engine.
func RequiredCapabilities(p Program) []string {
	needed := []string{CoreCapability}
	add := func(capability string) {
		if capability != "" && !slices.Contains(needed, capability) {
			needed = append(needed, capability)
		}
	}
	for _, capability := range p.Capabilities {
		add(capability)
	}
	for _, zone := range p.UsableZones {
		add(language.Requirements.UsableZones[zone])
	}
	for modifier := range p.Modifiers {
		add(language.Requirements.Modifiers[modifier])
	}
	for _, adjustment := range p.Adjustments {
		add(language.Requirements.Modifiers[adjustment.Stat])
	}
	addOperations := func(steps []Step) {
		for _, step := range steps {
			add(language.Requirements.Operations[step.Op])
		}
	}
	for _, trigger := range p.Triggers {
		add(language.Requirements.Events[trigger.Event])
		addOperations(trigger.Effects)
	}
	for _, procedure := range p.Procedures {
		addOperations(procedure)
	}
	slices.Sort(needed)
	return needed
}

func ValidateBindings(bound map[string]bool) error {
	for _, capability := range Capabilities {
		if dependency := language.BindingDependencies[capability]; dependency != "" && bound[capability] && !bound[dependency] {
			return fmt.Errorf("%s 需要同一技能表绑定 %s", capability, dependency)
		}
	}
	return nil
}
