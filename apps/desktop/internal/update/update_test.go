package update

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io"
	"runtime"
	"testing"
)

func TestSignedRelease(t *testing.T) {
	key, private, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	oldKey := publicKey
	publicKey = base64.StdEncoding.EncodeToString(key)
	t.Cleanup(func() { publicKey = oldKey })
	binary := []byte("verified release binary")
	digest := sha256.Sum256(binary)
	release := manifest{Version: 1, Platform: runtime.GOOS + "-" + runtime.GOARCH, Size: int64(len(binary)), SHA256: hex.EncodeToString(digest[:])}
	payload, err := json.Marshal(release)
	if err != nil {
		t.Fatal(err)
	}
	sig := ed25519.Sign(private, payload)
	envelope := func(signature []byte) []byte {
		data, err := json.Marshal(map[string][]byte{"manifest": payload, "signature": signature})
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	verified, err := parse(envelope(sig))
	if err != nil || verified != release {
		t.Fatalf("parse: %v, %v", verified, err)
	}
	if err := verifyBinary(io.Discard, bytes.NewReader(binary), verified); err != nil {
		t.Fatal(err)
	}
	binary[0] ^= 1
	if err := verifyBinary(io.Discard, bytes.NewReader(binary), verified); err == nil {
		t.Fatal("accepted corrupt binary")
	}
	sig[0] ^= 1
	if _, err := parse(envelope(sig)); err == nil {
		t.Fatal("accepted invalid signature")
	}
	if newer(0) {
		t.Fatal("accepted downgrade")
	}
}
