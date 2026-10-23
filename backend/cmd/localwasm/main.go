//go:build js && wasm

package main

import (
	"encoding/json"
	"fmt"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame"
	"syscall/js"
)

var bridge js.Func

func main() {
	engine := localgame.NewEngine(content.Templates().Characters)
	bridge = js.FuncOf(func(_ js.Value, args []js.Value) (value any) {
		response := map[string]any{}
		defer func() {
			if p := recover(); p != nil {
				b, _ := json.Marshal(map[string]string{"error": fmt.Sprint(p)})
				value = string(b)
			}
		}()
		var request struct {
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
			value, err := engine.Call(request.Method, request.Args)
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
