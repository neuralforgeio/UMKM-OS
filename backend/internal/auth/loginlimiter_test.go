package auth

// UJI PENJAGA LOGIN (run-16): 5 gagal masih boleh, ke-6 ditunda
// eksponensial, sukses menghapus catatan, jendela lewati = reset.
// Murni waktu — tidak butuh database.

import (
	"testing"
	"time"
)

func TestPenjagaLoginLimaGagalLaluTunda(t *testing.T) {
	p := PenjagaLoginBaru()
	kini := time.Now()
	email, ip := "kasir@umkm.local", "10.1.2.3"

	for i := 1; i <= 5; i++ {
		if boleh, _ := p.Izinkan(email, ip, kini); !boleh {
			t.Fatalf("percobaan %d harusnya masih diizinkan", i)
		}
		p.CatatGagal(email, ip, kini)
	}
	// ke-6: ditolak dengan tunda ~15 detik
	boleh, tunda := p.Izinkan(email, ip, kini)
	if boleh {
		t.Fatal("percobaan ke-6 harusnya ditolak")
	}
	if tunda < 10*time.Second || tunda > 20*time.Second {
		t.Fatalf("tunda pertama harus ~15 detik, dapat %v", tunda)
	}

	// setelah tunda lewat: boleh lagi; gagal ke-6 (masih periode tunda
	// 15s terhitung dari terakhir) -> tunda berikutnya 30 detik
	kini2 := kini.Add(16 * time.Second)
	if boleh, _ = p.Izinkan(email, ip, kini2); !boleh {
		t.Fatal("setelah tunda lewat harus diizinkan lagi")
	}
	p.CatatGagal(email, ip, kini2)
	// ke-7 gagal -> eksponensial naik satu tingkat
	p.CatatGagal(email, ip, kini2)
	_, tunda2 := p.Izinkan(email, ip, kini2)
	if tunda2 < 25*time.Second || tunda2 > 35*time.Second {
		t.Fatalf("tunda kedua harus ~30 detik, dapat %v", tunda2)
	}
}

func TestPenjagaLoginSuksesReset(t *testing.T) {
	p := PenjagaLoginBaru()
	kini := time.Now()
	email, ip := "owner@umkm.local", "10.1.2.9"
	for i := 0; i < 5; i++ {
		p.CatatGagal(email, ip, kini)
	}
	if p.JumlahGagal(email, ip) != 5 {
		t.Fatal("hitungan gagal salah")
	}
	// sukses pada percobaan terakhir yang diizinkan
	p.CatatSukses(email, ip, kini)
	if p.JumlahGagal(email, ip) != 0 {
		t.Fatal("sukses harus menghapus catatan")
	}
	if boleh, _ := p.Izinkan(email, ip, kini); !boleh {
		t.Fatal("setelah sukses harus bebas")
	}
}

func TestPenjagaLoginJendelaLewat(t *testing.T) {
	p := PenjagaLoginBaru()
	kini := time.Now()
	email, ip := "a@b.local", "1.2.3.4"
	p.CatatGagal(email, ip, kini)
	// 6 gagal penuh
	for i := 0; i < 6; i++ {
		p.CatatGagal(email, ip, kini)
	}
	lalu := kini.Add(16 * time.Minute) // > jendela 15 menit
	if boleh, _ := p.Izinkan(email, ip, lalu); !boleh {
		t.Fatal("jendela lewat: penjaga harus reset")
	}
}

func TestPenjagaLoginEmailTerpisahDariIP(t *testing.T) {
	p := PenjagaLoginBaru()
	kini := time.Now()
	// email sama, IP berbeda (warnet pindah PC): tidak terdampak
	for i := 0; i < 6; i++ {
		p.CatatGagal("x@y.local", "8.8.8.8", kini)
	}
	if boleh, _ := p.Izinkan("x@y.local", "9.9.9.9", kini); !boleh {
		t.Fatal("IP lain tidak boleh terdampak penundaan IP berbeda")
	}
	// IP sama, email berbeda (kasir lain satu PC): tetap boleh
	if boleh, _ := p.Izinkan("z@y.local", "8.8.8.8", kini); !boleh {
		t.Fatal("email lain di IP sama tetap boleh mencoba (penjaga per identitas ganda)")
	}
}
