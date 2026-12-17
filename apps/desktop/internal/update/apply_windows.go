package update

import (
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows"
)

// Apply runs in a copy of the old executable, outside the file being replaced.
func Apply(target string, pid uint32) error {
	helper, err := os.Executable()
	if err != nil {
		return err
	}
	stage := filepath.Dir(helper)
	if !strings.EqualFold(filepath.Dir(stage), filepath.Dir(target)) ||
		!strings.HasPrefix(filepath.Base(stage), ".incident-update-") {
		return errors.New("invalid update directory")
	}
	payload, err := os.ReadFile(filepath.Join(stage, manifestName))
	if err != nil {
		return err
	}
	release, err := parse(payload)
	if err != nil {
		return err
	}
	if !newer(release.Version) {
		return errors.New("refusing an older update")
	}
	binary := filepath.Join(stage, assetName)
	file, err := os.Open(binary)
	if err != nil {
		return err
	}
	err = verifyBinary(io.Discard, file, release)
	file.Close()
	if err != nil {
		return err
	}
	if err := waitForExit(pid); err != nil {
		return err
	}
	backup := filepath.Join(stage, "previous.exe")
	if err := os.Rename(target, backup); err != nil {
		_ = start(target)
		return fmt.Errorf("could not move the installed app: %w", err)
	}
	if err := os.Rename(binary, target); err != nil {
		if restore := os.Rename(backup, target); restore != nil {
			return errors.Join(err, restore)
		}
		_ = start(target)
		return err
	}
	if err := start(target); err != nil {
		if move := os.Rename(target, binary); move != nil {
			return errors.Join(err, move)
		}
		if restore := os.Rename(backup, target); restore != nil {
			return errors.Join(err, restore)
		}
		_ = start(target)
		return err
	}
	// Keep the previous executable available for recovery.
	return nil
}

func waitForExit(pid uint32) error {
	process, err := windows.OpenProcess(windows.SYNCHRONIZE, false, pid)
	if errors.Is(err, windows.ERROR_INVALID_PARAMETER) {
		return nil
	}
	if err != nil {
		return err
	}
	defer windows.CloseHandle(process)
	status, err := windows.WaitForSingleObject(process, 30000)
	if err != nil {
		return err
	}
	if status != windows.WAIT_OBJECT_0 {
		return errors.New("app did not close before update")
	}
	return nil
}

func start(target string) error {
	cmd := exec.Command(target)
	cmd.Dir = filepath.Dir(target)
	if err := cmd.Start(); err != nil {
		return err
	}
	return cmd.Process.Release()
}
