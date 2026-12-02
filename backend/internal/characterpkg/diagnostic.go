package characterpkg

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"
)

// Issue is safe to display to a package author and does not disclose any host paths.
type Issue struct {
	Code    string `json:"code"`
	File    string `json:"file,omitempty"`
	Field   string `json:"field,omitempty"`
	Message string `json:"message"`
}

func (issue *Issue) Error() string {
	location := issue.File
	if issue.Field != "" {
		location += "/" + issue.Field
	}
	if location != "" {
		return location + ": " + issue.Message
	}
	return issue.Message
}
func issue(code, file, field string, err error) *Issue {
	return &Issue{Code: code, File: file, Field: field, Message: err.Error()}
}
func jsonIssue(file string, err error) *Issue {
	var mismatch *json.UnmarshalTypeError
	field := ""
	if errors.As(err, &mismatch) {
		field = mismatch.Field
	}
	if key, ok := strings.CutPrefix(err.Error(), "json: unknown field "); ok {
		field = strings.Trim(key, "\"")
	}
	return issue("INVALID_JSON", file, field, err)
}
func Diagnostic(err error) Issue {
	var typed *Issue
	if errors.As(err, &typed) {
		return *typed
	}
	result := Issue{Code: "INVALID_ARCHIVE", Message: err.Error()}
	if text, message, ok := strings.Cut(result.Message, ": "); ok && validName(text) && allowedV2(text) {
		result.Code = "INVALID_FILE"
		result.File = text
		result.Message = message
	}
	return result
}
func missing(name string) *Issue {
	return issue("MISSING_FILE", name, "", fmt.Errorf("缺少必需文件"))
}
