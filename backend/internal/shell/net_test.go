package shell

// TES FITUR 5 UMKM2Shell: PERKAKAS JARINGAN (net_test.go) —
// ping TCP ke server uji lokal + HttpHead ke handler uji.

import (
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestPingTCPKeServerUji(t *testing.T) {
	// v2.7.0 audit: alamat loopback/internal kini DITOLAK blocklist.
	if _, _, err := PingTCP("127.0.0.1", "8080"); err == nil {
		t.Fatal("127.0.0.1 harus DITOLAK (blocklist internal)")
	}
	if _, _, err := PingTCP("169.254.169.254", "80"); err == nil {
		t.Fatal("169.254.169.254 harus DITOLAK (metadata cloud)")
	}
	if _, _, err := PingTCP("10.1.2.3", "5432"); err == nil {
		t.Fatal("IP privat harus DITOLAK")
	}
}

func itoaPort(p int) string {
	if p == 0 {
		return "0"
	}
	s := ""
	for p > 0 {
		s = string(rune('0'+p%10)) + s
		p /= 10
	}
	return s
}

func TestPingTCPPortTutup(t *testing.T) {
	// cari port yang pasti tertutup: listen lalu tutup
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Skipf("listen gagal: %v", err)
	}
	port := ln.Addr().(*net.TCPAddr).Port
	ln.Close()
	// beri jeda supaya kernel benar-benar melepas
	time.Sleep(50 * time.Millisecond)
	hidup, _, err := PingTCP("example.com", itoaPort(port))
	if err == nil && hidup {
		t.Fatal("port tertutup seharusnya gagal")
	}
}

func TestHttpHeadKeServerUji(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusTeapot) // 418 — penanda unik
	}))
	defer srv.Close()
	status, ms, err := HttpHead(srv.URL)
	if err != nil {
		t.Fatalf("HttpHead: %v", err)
	}
	if status != 418 {
		t.Fatalf("status seharusnya 418: %d", status)
	}
	if ms < 0 {
		t.Fatalf("latensi negatif: %f", ms)
	}
}

func TestHttpHeadTolakSkemaAneh(t *testing.T) {
	for _, u := range []string{"file:///etc/passwd", "ftp://x", "gopher://x", "javascript:alert(1)"} {
		if _, _, err := HttpHead(u); err == nil {
			t.Errorf("skema %q seharusnya ditolak", u)
		}
	}
}

func TestHttpHeadTidakIkutRedirect(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Location", "http://127.0.0.1:9/")
		w.WriteHeader(302)
	}))
	defer srv.Close()
	status, _, err := HttpHead(srv.URL)
	if err != nil {
		t.Fatalf("HttpHead redirect: %v", err)
	}
	if status != 302 {
		t.Fatalf("redirect seharusnya TIDAK diikuti (status 302): %d", status)
	}
}
