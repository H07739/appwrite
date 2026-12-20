package main

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"time"
	"unicode/utf16"
)

//go:embed bootstrap.sh
var bootstrap []byte

const (
	distroName = "Freesfox-Appwrite"
	consoleURL = "http://localhost:8080/console"
	healthURL  = "http://localhost:8080/v1/health/version"
	rootfsBase = "https://cloud-images.ubuntu.com/wsl/releases/24.04/current/"
	rootfsName = "ubuntu-noble-wsl-amd64-wsl.rootfs.tar.gz"
)

// Injected by the reproducible build command.
var revision = ""

type installer struct {
	dir        string
	executable string
	wsl        string
	payload    *zip.ReadCloser
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "Freesfox Appwrite:", err)
		if len(os.Args) == 1 {
			fmt.Fprint(os.Stderr, "Press Enter to close this window.")
			_, _ = fmt.Scanln()
		}
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) == 1 && (args[0] == "--help" || args[0] == "-h") {
		fmt.Println("Freesfox Appwrite [start | stop | status | version | setup-wsl | install-online | install-offline]")
		return nil
	}
	if len(args) == 1 && args[0] == "version" {
		fmt.Println("Freesfox Appwrite Windows x64", revision)
		return nil
	}
	if len(args) > 1 {
		return errors.New("use --help to list available commands")
	}
	if !regexp.MustCompile(`^[0-9a-f]{40}$`).MatchString(revision) {
		return errors.New("this launcher was built without an Appwrite commit")
	}
	path, err := os.Executable()
	if err != nil {
		return err
	}
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		return errors.New("LOCALAPPDATA is unavailable")
	}
	app := installer{
		dir:        filepath.Join(local, "Freesfox", "Appwrite"),
		executable: path,
		wsl:        filepath.Join(os.Getenv("SystemRoot"), "System32", "wsl.exe"),
	}
	if payload, err := zip.OpenReader(path); err == nil {
		app.payload = payload
		defer payload.Close()
	}
	mode := "start"
	if len(args) == 1 {
		mode = args[0]
	}
	if mode == "enable-wsl" {
		return app.enableWSL()
	}
	if mode == "setup-wsl" {
		if err := os.MkdirAll(app.dir, 0700); err != nil {
			return err
		}
		return app.elevate()
	}
	switch mode {
	case "start", "stop", "status", "install-online", "install-offline":
	default:
		return errors.New("use --help to list available commands")
	}
	fmt.Println("Freesfox Appwrite • Windows 11 x64")
	if err := os.MkdirAll(app.dir, 0700); err != nil {
		return err
	}
	if err := app.start(mode); err != nil {
		return err
	}
	if mode != "stop" && mode != "status" {
		fmt.Println("Appwrite Console:", consoleURL)
		_ = exec.Command("explorer.exe", consoleURL).Start()
	}
	return nil
}

func (a *installer) start(mode string) error {
	if mode == "install-offline" && !a.hasPayload() {
		return errors.New("this executable does not include the offline installation files")
	}
	exists, err := a.distroExists()
	if err != nil {
		if mode == "status" || mode == "stop" {
			return err
		}
		fmt.Println("Windows needs to enable WSL 2. Accept the Windows administrator prompt.")
		return a.elevate()
	}
	if !exists {
		if mode == "status" || mode == "stop" {
			return errors.New("Appwrite is not installed")
		}
		if mode == "start" {
			mode = "install-online"
			if a.hasPayload() {
				mode = "install-offline"
			}
		}
		if err := a.importDistro(mode); err != nil {
			return err
		}
	} else if mode == "start" {
		ready := a.wslCommand("test", "-f", "/var/lib/freesfox/ready").Run() == nil
		if !ready {
			mode = "install-online"
			if a.hasPayload() {
				mode = "install-offline"
			}
		}
	}
	if (mode == "install-online" || mode == "install-offline") &&
		a.wslCommand("test", "-f", "/var/lib/freesfox/ready").Run() == nil {
		mode = "start"
	}
	if mode == "install-offline" {
		if !a.hasPayload() {
			return errors.New("a complete offline installer package is required for a first offline installation")
		}
		if err := a.copyOfflinePayload(); err != nil {
			return err
		}
	}
	process := a.wslCommand("bash", "-s", "--", mode, revision)
	process.Stdin = bytes.NewReader(bootstrap)
	process.Stdout, process.Stderr = os.Stdout, os.Stderr
	if err := process.Run(); err != nil {
		return fmt.Errorf("%s did not complete: %w", mode, err)
	}
	if mode == "stop" {
		return exec.Command(a.wsl, "--terminate", distroName).Run()
	}
	if mode == "status" {
		return nil
	}
	if err := keepRunning(a.wslCommand("sleep", "infinity")); err != nil {
		return err
	}
	return waitForHealth()
}

func (a *installer) wslCommand(args ...string) *exec.Cmd {
	initial := []string{"--distribution", distroName, "--user", "root", "--exec"}
	return exec.Command(a.wsl, append(initial, args...)...)
}

func (a *installer) distroExists() (bool, error) {
	data, err := exec.Command(a.wsl, "--list", "--quiet").Output()
	if err != nil {
		// An operational WSL installation with no registered distro can return
		// an error for list. A successful version check lets import handle it.
		if exec.Command(a.wsl, "--version").Run() == nil {
			return false, nil
		}
		return false, fmt.Errorf("WSL is unavailable: %w", err)
	}
	for _, name := range strings.Fields(decodeWSL(data)) {
		if strings.EqualFold(name, distroName) {
			return true, nil
		}
	}
	return false, nil
}

func decodeWSL(data []byte) string {
	if !bytes.Contains(data, []byte{0}) {
		return string(data)
	}
	codeUnits := make([]uint16, 0, len(data)/2)
	for i := 0; i+1 < len(data); i += 2 {
		codeUnits = append(codeUnits, uint16(data[i])|uint16(data[i+1])<<8)
	}
	return strings.TrimPrefix(string(utf16.Decode(codeUnits)), "\uFEFF")
}

func (a *installer) importDistro(mode string) error {
	archive := filepath.Join(a.dir, "ubuntu.tar.gz")
	if mode == "install-offline" {
		if !a.hasPayload() {
			return errors.New("no offline payload was included with this executable")
		}
		if err := a.extract("ubuntu.tar.gz", archive); err != nil {
			return err
		}
	} else {
		fmt.Println("Downloading the Ubuntu base system for the first setup.")
		if err := downloadUbuntu(archive); err != nil {
			return err
		}
	}
	defer os.Remove(archive)
	fmt.Println("Registering a dedicated WSL distribution.")
	process := exec.Command(a.wsl, "--import", distroName, filepath.Join(a.dir, "Linux"), archive, "--version", "2")
	process.Stdout, process.Stderr = os.Stdout, os.Stderr
	if err := process.Run(); err != nil {
		fmt.Println("If Windows asks for a restart, restart it and open this EXE again.")
		return fmt.Errorf("could not import the WSL distribution: %w (try setup-wsl if Windows features are missing)", err)
	}
	config := a.wslCommand("sh", "-c", "cat > /etc/wsl.conf")
	config.Stdin = strings.NewReader("[automount]\nenabled=false\n[interop]\nenabled=false\n")
	if err := config.Run(); err != nil {
		return fmt.Errorf("could not configure the dedicated WSL distribution: %w", err)
	}
	return exec.Command(a.wsl, "--terminate", distroName).Run()
}

func (a *installer) enableWSL() error {
	if a.hasPayload() {
		for _, feature := range []string{"Microsoft-Windows-Subsystem-Linux", "VirtualMachinePlatform"} {
			cmd := exec.Command("dism.exe", "/online", "/enable-feature", "/featurename:"+feature, "/all", "/norestart")
			cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
			if err := cmd.Run(); err != nil && exitCode(err) != 3010 {
				return err
			}
		}
		path := filepath.Join(a.dir, "wsl-x64.msi")
		if err := a.extract("wsl-x64.msi", path); err != nil {
			return err
		}
		defer os.Remove(path)
		// Install only a WSL MSI signed by Microsoft and trusted by Windows.
		verify := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
			`$s = Get-AuthenticodeSignature -LiteralPath $env:FREESFOX_WSL_MSI; if ($s.Status -ne 'Valid' -or $s.SignerCertificate.Subject -notmatch 'Microsoft Corporation') { exit 1 }`)
		verify.Env = append(os.Environ(), "FREESFOX_WSL_MSI="+path)
		if err := verify.Run(); err != nil {
			return errors.New("Windows could not verify the Microsoft WSL installer signature")
		}
		cmd := exec.Command("msiexec.exe", "/i", path, "/passive", "/norestart")
		if err := cmd.Run(); err != nil && exitCode(err) != 3010 {
			return err
		}
	} else {
		cmd := exec.Command(a.wsl, "--install", "--no-distribution", "--web-download")
		cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
		if err := cmd.Run(); err != nil && exitCode(err) != 3010 {
			return err
		}
	}
	fmt.Println("WSL setup finished. Restart Windows if prompted, then open the Appwrite EXE again.")
	return nil
}

func exitCode(err error) int {
	var exitErr *exec.ExitError
	if errors.As(err, &exitErr) {
		return exitErr.ExitCode()
	}
	return -1
}

func (a *installer) elevate() error {
	// Send the executable filename through the environment to avoid interpolating paths in PowerShell.
	cmd := exec.Command("powershell.exe", "-NoProfile", "-NonInteractive", "-Command",
		`$ErrorActionPreference='Stop'; $process = Start-Process -FilePath $env:FREESFOX_SETUP_EXE -ArgumentList 'enable-wsl' -Verb RunAs -Wait -PassThru; exit $process.ExitCode`)
	cmd.Env = append(os.Environ(), "FREESFOX_SETUP_EXE="+a.executable)
	cmd.Stdout, cmd.Stderr = os.Stdout, os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("Windows could not enable WSL: %w", err)
	}
	return errors.New("WSL is enabled. Restart Windows if required, then run the same EXE again")
}

func (a *installer) hasPayload() bool {
	return a.file("ubuntu.tar.gz") != nil && a.file("images.tar.gz") != nil && a.file("source.tar.gz") != nil && a.file("wsl-x64.msi") != nil
}

func (a *installer) file(name string) *zip.File {
	if a.payload != nil {
		for _, f := range a.payload.File {
			if f.Name == name {
				return f
			}
		}
	}
	return nil
}

func (a *installer) extract(name, destination string) error {
	f := a.file(name)
	if f == nil {
		return fmt.Errorf("offline package is missing %s", name)
	}
	src, err := f.Open()
	if err != nil {
		return err
	}
	defer src.Close()
	return writeFile(destination, src)
}

func (a *installer) copyOfflinePayload() error {
	if err := a.wslCommand("mkdir", "-p", "/opt/freesfox/appwrite", "/var/lib/freesfox").Run(); err != nil {
		return err
	}
	for _, item := range []struct {
		name string
		args []string
	}{
		{"source.tar.gz", []string{"tar", "-xzf", "-", "-C", "/opt/freesfox/appwrite"}},
		{"images.tar.gz", []string{"sh", "-c", "umask 077; cat > /var/lib/freesfox/images.tar.gz"}},
	} {
		src, err := a.file(item.name).Open()
		if err != nil {
			return err
		}
		fmt.Println("Preparing", item.name)
		process := a.wslCommand(item.args...)
		process.Stdin, process.Stdout, process.Stderr = src, os.Stdout, os.Stderr
		err = process.Run()
		_ = src.Close()
		if err != nil {
			return err
		}
	}
	return a.wslCommand("bash", "-c", "cd /opt/freesfox/appwrite && git init -q && git add -f .env && (git rev-parse --verify HEAD >/dev/null 2>&1 || git -c user.name=Freesfox -c user.email=setup@freesfox.online commit -qm 'Offline installation defaults')").Run()
}

func downloadUbuntu(destination string) error {
	client := &http.Client{Timeout: 25 * time.Minute}
	sums, err := client.Get(rootfsBase + "SHA256SUMS")
	if err != nil {
		return err
	}
	defer sums.Body.Close()
	if sums.StatusCode != http.StatusOK {
		return fmt.Errorf("Ubuntu checksum request returned %s", sums.Status)
	}
	data, err := io.ReadAll(io.LimitReader(sums.Body, 1<<20))
	if err != nil {
		return err
	}
	checksum := ""
	for _, line := range strings.Split(string(data), "\n") {
		fields := strings.Fields(line)
		if len(fields) == 2 && strings.TrimPrefix(fields[1], "*") == rootfsName {
			checksum = strings.ToLower(fields[0])
			break
		}
	}
	if len(checksum) != 64 {
		return errors.New("Ubuntu did not publish a checksum for the requested x64 file")
	}
	res, err := client.Get(rootfsBase + rootfsName)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("Ubuntu download returned %s", res.Status)
	}
	hash := sha256.New()
	if err := writeFile(destination, io.TeeReader(res.Body, hash)); err != nil {
		return err
	}
	if checksum != hex.EncodeToString(hash.Sum(nil)) {
		_ = os.Remove(destination)
		return errors.New("downloaded Ubuntu image failed checksum verification")
	}
	return nil
}

func writeFile(destination string, src io.Reader) error {
	out, err := os.CreateTemp(filepath.Dir(destination), "appwrite-*.part")
	if err != nil {
		return err
	}
	defer os.Remove(out.Name())
	_, copyErr := io.Copy(out, src)
	closeErr := out.Close()
	if err := errors.Join(copyErr, closeErr); err != nil {
		return err
	}
	return os.Rename(out.Name(), destination)
}

func waitForHealth() error {
	client := &http.Client{Timeout: 2 * time.Second}
	for i := 0; i < 35; i++ {
		res, err := client.Get(healthURL)
		if err == nil {
			_ = res.Body.Close()
			if res.StatusCode == http.StatusOK {
				return nil
			}
		}
		time.Sleep(2 * time.Second)
	}
	return errors.New("Appwrite did not respond at localhost:8080. Check WSL localhost forwarding and available ports")
}
