package main

import (
	"os/exec"
	"syscall"
)

func keepRunning(cmd *exec.Cmd) error {
	// Running a Windows-side WSL client keeps the distribution running after
	// the setup console closes. Terminating this dedicated distro stops it.
	const createNoWindow = 0x08000000
	cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: createNoWindow}
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}
