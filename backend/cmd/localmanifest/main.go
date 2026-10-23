package main

import (
	"encoding/json"
	"mingrensha/backend/internal/localcaps"
	"mingrensha/backend/internal/localgame"
	"os"
)

func main() {
	if err := json.NewEncoder(os.Stdout).Encode(map[string]any{"protocol": 1, "handlers": localcaps.Handlers(), "presets": localgame.PresetConfigs}); err != nil {
		panic(err)
	}
}
