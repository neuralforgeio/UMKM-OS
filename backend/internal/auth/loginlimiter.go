package auth

// PENJAGA LOGIN (v2.7.0 run-16, audit keamanan agen-1 temuan #1):
// POST /auth/login dulunya bisa dicoba tanpa batas — brute force
// password kasir/owner tinggal menunggu. Penjaga ini membatasi
// per identitas (email) DAN per IP:
//
//   - jendela 15 menit, maksimal 5 kegagalan;
//   - kegagalan ke-6 dst ditolak dengan tunda mundur (backoff) yang
//     tumbuh eksponensial: 15s, 30s, 60s, 120s, ... maks 15 menit;
//   - KEBERHASILAN login menghapus catatan (salah 4x lalu benar =
//     normal, tidak dendam);
//   - penjaga berbasis memori proses (satu instance backend — sama
//     seperti parkir kasir dan webhook dev); cukup untuk gerai,
//     tanpa dependensi baru.
//
// Sengaja dipisah ke paket auth supaya bisa diuji unit tanpa DB.

import (
	"fmt"
	"strings"
	"sync"
	"time"
)

const (
	// jendelaPenjaga: durasi ingatan kegagalan.
	jendelaPenjaga = 15 * time.Minute
	// maksGagal: percobaan gagal sebelum penundaan mulai.
	maksGagal = 5
	// tundaAwal: penundaan pertama setelah maksGagal terlewati.
	tundaAwal = 15 * time.Second
	// tundaMaks: batas atas penundaan (jangan ganti pemilik terkunci jam).
	tundaMaks = 15 * time.Minute
)

type catatanLogin struct {
	gagal    int
	terakhir time.Time // percobaan terakhir (gagal maupun ditolak)
}

// PenjagaLogin: thread-safe; kunci per identitas.
type PenjagaLogin struct {
	mu   sync.Mutex
	inci map[string]*catatanLogin
}

func PenjagaLoginBaru() *PenjagaLogin {
	return &PenjagaLogin{inci: map[string]*catatanLogin{}}
}

// kunciGabung: identitas ganda (email + IP) dipisah supaya penundaan
// email tidak memengaruhi IP bersama (warnet) dan sebaliknya.
func kunciGabung(email, ip string) string {
	return strings.ToLower(strings.TrimSpace(email)) + "|" + ip
}

// Izinkan: boleh mencoba login sekarang? bila tidak, kembalikan
// durasi yang harus ditunggu (0 bila boleh).
func (p *PenjagaLogin) Izinkan(email, ip string, kini time.Time) (bool, time.Duration) {
	p.mu.Lock()
	defer p.mu.Unlock()
	k := kunciGabung(email, ip)
	c, ada := p.inci[k]
	if !ada {
		return true, 0
	}
	// jendela lewat tanpa percobaan: reset (malas bersih total).
	if kini.Sub(c.terakhir) > jendelaPenjaga {
		delete(p.inci, k)
		return true, 0
	}
	if c.gagal < maksGagal {
		return true, 0
	}
	// tunda eksponensial dari kegagalan ke-(maksGagal+1)
	lebih := c.gagal - maksGagal // 1,2,3,... (>=1 karena gagal>=maksGagal)
	if lebih < 1 {
		lebih = 1
	}
	tunda := tundaAwal << (lebih - 1)
	if tunda > tundaMaks || tunda <= 0 { // overflow juga dipatok maks
		tunda = tundaMaks
	}
	sisa := tunda - kini.Sub(c.terakhir)
	if sisa <= 0 {
		return true, 0
	}
	return false, sisa
}

// CatatGagal: satu percobaan gagal tercatat.
func (p *PenjagaLogin) CatatGagal(email, ip string, kini time.Time) {
	p.mu.Lock()
	defer p.mu.Unlock()
	k := kunciGabung(email, ip)
	c := p.inci[k]
	if c == nil {
		c = &catatanLogin{}
		p.inci[k] = c
	}
	// jendela baru? mulai dari nol lagi.
	if kini.Sub(c.terakhir) > jendelaPenjaga {
		c.gagal = 0
	}
	c.gagal++
	c.terakhir = kini
}

// CatatSukses: login berhasil — semua catatan untuk identitas ini
// dihapus (email+IP dan juga kunci email|IP lain tak diketahui:
// cukup kunci persis ini; IP lain tetap dijaga).
func (p *PenjagaLogin) CatatSukses(email, ip string, kini time.Time) {
	p.mu.Lock()
	defer p.mu.Unlock()
	delete(p.inci, kunciGabung(email, ip))
}

// JumlahGagal: untuk tes dan pengamat (jumlah kegagalan aktif).
func (p *PenjagaLogin) JumlahGagal(email, ip string) int {
	p.mu.Lock()
	defer p.mu.Unlock()
	if c, ada := p.inci[kunciGabung(email, ip)]; ada {
		return c.gagal
	}
	return 0
}

// PesanTunda: kalimat penundaan yang ramah untuk pemilik warung.
func PesanTunda(sisa time.Duration) string {
	if sisa >= time.Minute {
		return fmt.Sprintf("Terlalu banyak percobaan gagal. Coba lagi dalam %d menit.", int(sisa.Minutes())+1)
	}
	return fmt.Sprintf("Terlalu banyak percobaan gagal. Coba lagi dalam %d detik.", int(sisa.Seconds())+1)
}
