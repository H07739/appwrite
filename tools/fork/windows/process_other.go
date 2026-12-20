//go:build !windows

package main

import (
	"errors"
	"os/exec"
)

func keepRunning(*exec.Cmd) error {
	return errors.New("this installer runs on Windows")
}
