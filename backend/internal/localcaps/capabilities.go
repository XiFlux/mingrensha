// Package localcaps lists compiled browser-local abilities. It is shared by
// package publishing, the local engine, and the generated browser manifest.
package localcaps

var native = []string{"lianmou", "huidi", "chongyan", "yuhuo", "lizhi", "wanzun", "ciyou", "anliu", "juqiang", "bangzhu", "fudi", "huobi", "hengmei", "xuni", "fenggong", "weian", "xigu", "luanquan", "chujian", "shouxi", "dafen", "qibi", "huomo", "moshui", "chaocuo", "guilu", "kaige"}
var templates = []string{"start_draw", "hand_limit", "immune_sha", "immune_ansha", "immune_juedou", "immune_nanman", "immune_wanjian"}

func Handlers() []string {
	out := []string{}
	for _, key := range native {
		out = append(out, "builtin/"+key+"@1")
	}
	out = append(out, "builtin/fenggong@2")
	for _, key := range templates {
		out = append(out, "template/"+key+"@1")
	}
	return out
}
func Supports(handler string) bool {
	for _, h := range Handlers() {
		if h == handler {
			return true
		}
	}
	return false
}
