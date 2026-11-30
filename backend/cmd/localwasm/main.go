//go:build js && wasm

package main

import (
	"encoding/json"
	"fmt"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame"
	"mingrensha/backend/internal/localgame/current"
	"strings"
	"syscall/js"
)

var bridge js.Func

func main() {
	engine := localgame.NewEngine(content.Templates().Characters)
	var queries current.StateQueries
	bridge = js.FuncOf(func(_ js.Value, args []js.Value) (value any) {
		response := map[string]any{}
		defer func() {
			if p := recover(); p != nil {
				b, _ := json.Marshal(map[string]string{"error": fmt.Sprint(p)})
				value = string(b)
			}
		}()
		var request struct {
			Snapshot json.RawMessage     `json:"snapshot"`
			Version  uint64              `json:"version"`
			Protocol int                 `json:"protocol"`
			Method   string              `json:"method"`
			Args     []json.RawMessage   `json:"args"`
			Catalog  []content.Character `json:"catalog"`
		}
		if len(args) != 1 {
			response["error"] = "本地引擎请求无效"
		} else if err := json.Unmarshal([]byte(args[0].String()), &request); err != nil {
			response["error"] = "本地引擎请求格式无效"
		} else if request.Protocol != 1 {
			response["error"] = "本地引擎版本不匹配，请刷新页面"
		} else {
			if request.Catalog != nil {
				engine = localgame.NewEngine(request.Catalog)
			}
			var value any
			var err error
			if request.Method == "package/decode-v2" {
				value, err = decodeRolePackage(request.Args)
			} else if request.Method == "package/validate-catalog" {
				value, err = validateRoleCatalog(request.Args)
			} else if request.Method == "package/resolve-release" {
				value, err = resolveRoomCatalog(request.Args)
			} else if operation, query := strings.CutPrefix(request.Method, "salon-query/"); query {
				value, err = queries.Call(operation, request.Version, request.Snapshot, request.Args)
			} else {
				value, err = engine.Call(request.Method, request.Args)
			}
			if err != nil {
				response["error"] = err.Error()
			} else {
				response["value"] = value
			}
		}
		encoded, err := json.Marshal(response)
		if err != nil {
			return `{"error":"本地引擎结果序列化失败"}`
		}
		return string(encoded)
	})
	js.Global().Set("__mrsLocalEngineCall", bridge)
	select {}
}
