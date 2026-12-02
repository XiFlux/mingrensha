//go:build js && wasm

package main

import (
	"encoding/base64"
	"encoding/json"
	"errors"

	"mingrensha/backend/internal/characterpkg"
	"mingrensha/backend/internal/content"
	"mingrensha/backend/internal/localgame/current"
)

func decodeRolePackage(args []json.RawMessage) (any, error) {
	if len(args) != 1 {
		return nil, errors.New("请选择一个角色包")
	}
	var archive string
	if err := json.Unmarshal(args[0], &archive); err != nil {
		return nil, err
	}
	raw, err := base64.StdEncoding.DecodeString(archive)
	if err != nil {
		return nil, errors.New("角色包数据无效")
	}
	return characterpkg.DecodeV2(raw)
}

func validateRoleCatalog(args []json.RawMessage) (any, error) {
	if len(args) < 1 || len(args) > 2 {
		return nil, errors.New("角色目录无效")
	}
	var characters []content.Character
	if err := json.Unmarshal(args[0], &characters); err != nil {
		return nil, err
	}
	if err := content.ValidateSalonPackages(characters, args[1:]...); err != nil {
		return nil, err
	}
	return content.RulesDigest(characters), nil
}

func resolveRoomCatalog(args []json.RawMessage) (any, error) {
	if len(args) != 2 {
		return nil, errors.New("本桌角色目录参数无效")
	}
	release, err := current.NewCatalog(args[0])
	if err != nil {
		return nil, err
	}
	return release.Call("roomCatalog", args[1:])
}
