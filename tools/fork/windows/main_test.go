package main

import (
	"archive/zip"
	"encoding/binary"
	"io"
	"os"
	"path/filepath"
	"testing"
)

func TestDecodeWSLDistributionList(t *testing.T) {
	var output []byte
	for _, character := range "\uFEFFFreesfox-Appwrite\r\nUbuntu\r\n" {
		output = binary.LittleEndian.AppendUint16(output, uint16(character))
	}
	if got := decodeWSL(output); got != "Freesfox-Appwrite\r\nUbuntu\r\n" {
		t.Fatalf("unexpected WSL list %q", got)
	}
}

func TestBundleHasRequiredFiles(t *testing.T) {
	name := filepath.Join(t.TempDir(), "payload.exe")
	out, err := os.Create(name)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = io.WriteString(out, "example executable prefix")
	archive := zip.NewWriter(out)
	for _, name := range []string{"ubuntu.tar.gz", "source.tar.gz", "images.tar.gz", "wsl-x64.msi"} {
		file, err := archive.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		_, _ = io.WriteString(file, "fixture")
	}
	if err := archive.Close(); err != nil {
		t.Fatal(err)
	}
	if err := out.Close(); err != nil {
		t.Fatal(err)
	}
	reader, err := zip.OpenReader(name)
	if err != nil {
		t.Fatal(err)
	}
	defer reader.Close()
	app := installer{payload: reader}
	if !app.hasPayload() {
		t.Fatal("appended installation files were not found")
	}
	destination := filepath.Join(t.TempDir(), "source.tar.gz")
	if err := app.extract("source.tar.gz", destination); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(destination)
	if err != nil || string(data) != "fixture" {
		t.Fatalf("unexpected payload: %q %v", data, err)
	}
}
