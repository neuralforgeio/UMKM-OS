// FITUR 5 UMKM2Shell: PERKAKAS JARINGAN (net.go).
//
// Dari panel developer klasik kita ambil dua yang benar-benar
// dipakai mengoperasikan warung: ping TCP (apakah port Postgres
// di node salinan hidup?) dan tarik HTTP HEAD (apakah layanan
// luar menjawab?). Keduanya dengan timeout keras 5 detik —
// jangan sampai panel menggantung menunggu jaringan mati.
package shell

import (
	"bytes"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"
)

// PingTCP: coba sambung TCP host:port dalam 5 detik.
// Mengembalikan status + latensi milidetik.
func PingTCP(host, port string) (bool, float64, error) {
	// v2.7.0 audit (agen-2 #4): host internal/metadata cloud tidak
	// boleh dipindai dari konsol (recon layanan internal).
	if AlamatDilarang(host) {
		return false, 0, fmt.Errorf("alamat %s berada di jaringan internal — tidak boleh dipindai dari konsol", host)
	}
	alamat := net.JoinHostPort(host, port)
	mulai := time.Now()
	koneksi, err := net.DialTimeout("tcp", alamat, 5*time.Second)
	if err != nil {
		return false, 0, fmt.Errorf("sambungan gagal: %v", err)
	}
	latensi := float64(time.Since(mulai).Microseconds()) / 1000.0
	_ = koneksi.Close()
	return true, latensi, nil
}

// HttpHead: HEAD ke URL (atau GET bila HEAD ditolak) dengan
// client timeout 5 detik. Mengembalikan status + latensi.
// Redirect TIDAK diikuti (jangan biarkan panel dipakai sebagai
// proxy).
func HttpHead(alamatURL string) (int, float64, error) {
	if !strings.HasPrefix(alamatURL, "http://") && !strings.HasPrefix(alamatURL, "https://") {
		return 0, 0, fmt.Errorf("URL harus diawali http:// atau https://")
	}
	// skema & host harus terurai — tolak URL aneh sebelum menyentuh net
	u, err := url.Parse(alamatURL)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return 0, 0, fmt.Errorf("URL tidak terurai")
	}
	klien := &http.Client{
		Timeout: 5 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			return http.ErrUseLastResponse // jangan ikut redirect
		},
	}
	mulai := time.Now()
	res, err := klien.Head(alamatURL)
	if err != nil {
		// beberapa server menolak HEAD — coba GET ringan
		res2, err2 := klien.Get(alamatURL)
		if err2 != nil {
			return 0, 0, fmt.Errorf("permintaan gagal: %v", err)
		}
		defer res2.Body.Close()
		return res2.StatusCode, float64(time.Since(mulai).Microseconds()) / 1000.0, nil
	}
	defer res.Body.Close()
	return res.StatusCode, float64(time.Since(mulai).Microseconds()) / 1000.0, nil
}

// DiDocker: true bila proses ini berjalan dalam kontainer (file
// /.dockerenv atau cgroup v1/v2 menyebut docker/containerd).
// Dipakai tab Jaringan supaya saran alamat mengikuti perspektif
// nyata: DI DALAM compose, Postgres = db:5432 (bukan 127.0.0.1:5433
// yang hanya benar dari HOST).
func DiDocker() bool {
	if _, err := os.Stat("/.dockerenv"); err == nil {
		return true
	}
	for _, berkas := range []string{"/proc/self/cgroup", "/proc/self/mountinfo"} {
		isi, err := os.ReadFile(berkas)
		if err == nil && (bytes.Contains(isi, []byte("docker")) ||
			bytes.Contains(isi, []byte("containerd"))) {
			return true
		}
	}
	return false
}

// SaranNet: daftar alamat ping cepat yang BENAR untuk perspektif
// proses saat ini (host vs dalam-kontainer).
type SaranNetItem struct {
	Label string `json:"label"`
	Host  string `json:"host"`
	Port  string `json:"port"`
}

func SaranNet() []SaranNetItem {
	if DiDocker() {
		return []SaranNetItem{
			{Label: "DB pusat (db:5432)", Host: "db", Port: "5432"},
			{Label: "DB salinan (db-salinan:5432)", Host: "db-salinan", Port: "5432"},
			{Label: "Frontend (frontend:3000)", Host: "frontend", Port: "3000"},
			{Label: "Backend sendiri (8080)", Host: "127.0.0.1", Port: "8080"},
		}
	}
	return []SaranNetItem{
		{Label: "DB pusat (host 5433)", Host: "127.0.0.1", Port: "5433"},
		{Label: "DB salinan (host 5434)", Host: "127.0.0.1", Port: "5434"},
		{Label: "Backend Go (8080)", Host: "127.0.0.1", Port: "8080"},
		{Label: "DB lokal (5432)", Host: "127.0.0.1", Port: "5432"},
	}
}
