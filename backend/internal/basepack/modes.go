package basepack

import "slices"

// PlayableModes describes normal entrypoints. Practice presets stay internal to the host.
func PlayableModes(platform string) []string {
	switch platform {
	case "online":
		return []string{"identity5", "team4", "landlord3"}
	case "local":
		return []string{"identity5", "identity8", "team4", "landlord3"}
	default:
		return nil
	}
}

func SupportsMode(platform, mode string) bool { return slices.Contains(PlayableModes(platform), mode) }
