// Kleine Windows-EXE: bringt das ganze Programm mit, stellt es nur auf diesem Rechner bereit
// und öffnet es in einem eigenen Fenster von Microsoft Edge oder Google Chrome.
package main

import (
	"archive/zip"
	"bytes"
	_ "embed"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"time"
)

//go:embed app.zip
var paket []byte

// Der Port bleibt fest, weil der Browser Würfe und Profile je Adresse speichert.
const (
	adresse = "127.0.0.1:47836"
	seite   = "http://" + adresse + "/index.html"
	kennung = "dartwurf-analysator"
)

// Nicht aus der Registry lesen: dort steht für .js manchmal ein falscher Typ.
var typen = map[string]string{
	".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
	".json": "application/json", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm",
	".png": "image/png", ".svg": "image/svg+xml", ".txt": "text/plain; charset=utf-8",
}

func dateien() (map[string][]byte, error) {
	z, err := zip.NewReader(bytes.NewReader(paket), int64(len(paket)))
	if err != nil {
		return nil, err
	}
	m := map[string][]byte{}
	for _, f := range z.File {
		if f.FileInfo().IsDir() {
			continue
		}
		r, err := f.Open()
		if err != nil {
			return nil, err
		}
		b, err := io.ReadAll(r)
		r.Close()
		if err != nil {
			return nil, err
		}
		m["/"+f.Name] = b
	}
	return m, nil
}

func dienst(m map[string][]byte) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Nur Aufrufe an genau diese Adresse, damit keine fremde Webseite über einen Namenstrick hineinkommt
		if r.Host != adresse || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
			http.Error(w, "", http.StatusForbidden)
			return
		}
		p := path.Clean(r.URL.Path)
		if p == "/kennung" {
			io.WriteString(w, kennung)
			return
		}
		if p == "/" {
			p = "/index.html"
		}
		b, ok := m[p]
		if !ok {
			http.NotFound(w, r)
			return
		}
		t := typen[path.Ext(p)]
		if t == "" {
			t = "application/octet-stream"
		}
		w.Header().Set("Content-Type", t)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "no-cache")
		http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(b))
	})
}

func laeuftSchon() bool {
	c := http.Client{Timeout: 2 * time.Second}
	r, err := c.Get("http://" + adresse + "/kennung")
	if err != nil {
		return false
	}
	defer r.Body.Close()
	b, _ := io.ReadAll(io.LimitReader(r.Body, 100))
	return string(b) == kennung
}

func browser() string {
	for _, rel := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`} {
		for _, v := range []string{"ProgramFiles(x86)", "ProgramFiles", "LocalAppData"} {
			if d := os.Getenv(v); d != "" {
				if p := filepath.Join(d, rel); vorhanden(p) {
					return p
				}
			}
		}
	}
	return ""
}

func vorhanden(p string) bool { s, err := os.Stat(p); return err == nil && !s.IsDir() }

func main() {
	schon := false
	l, err := net.Listen("tcp", adresse)
	if err != nil {
		if schon = laeuftSchon(); !schon {
			meldung("Das Programm kann nicht starten, weil ein anderes Programm den Anschluss 47836 benutzt. Starte den Rechner neu und versuch es noch einmal.")
			return
		}
	} else {
		m, err := dateien()
		if err != nil {
			meldung("Die Datei ist beschädigt. Lade sie bitte noch einmal herunter.")
			return
		}
		go http.Serve(l, dienst(m))
	}
	if len(os.Args) > 1 && os.Args[1] == "--nur-dienst" { // zum Testen ohne Fenster
		select {}
	}

	if b := browser(); b != "" {
		profil := filepath.Join(os.Getenv("LocalAppData"), "Dartwurf-Analysator")
		if err := exec.Command(b, "--app="+seite, "--user-data-dir="+profil, "--no-first-run", "--no-default-browser-check", "--disable-background-mode", "--force_high_performance_gpu", "--window-size=1360,900").Run(); err != nil {
			if _, ende := err.(*exec.ExitError); !ende {
				meldung("Das Fenster lässt sich nicht öffnen: " + err.Error())
				return
			}
		}
		// Meist endet der Browser erst mit dem Fenster. Gibt er es an einen laufenden Prozess ab, zeigt dessen Sperrdatei, wie lange es offen ist.
		for !schon && vorhanden(filepath.Join(profil, "lockfile")) {
			time.Sleep(3 * time.Second)
		}
	} else if err := exec.Command("rundll32", "url.dll,FileProtocolHandler", seite).Run(); err != nil {
		meldung("Es wurde kein Browser gefunden. Installiere bitte Microsoft Edge oder Google Chrome.")
	} else if !schon {
		time.Sleep(4 * time.Hour) // Beim Standardbrowser ist nicht zu erkennen, wann das Fenster zugeht
	}
}
