package auth

// KUNCI INTERNAL TERBIT (alat 7 konsol perkakas — rotasi kunci API
// ber-overlap, v1.9.0). INTERNAL_API_KEY dari env tetap akar
// kepercayaan dan tidak pernah dicabut oleh konsol. Konsol developer
// bisa menerbitkan kunci TAMBAHAN ber-masa: kunci baru langsung sah,
// kunci terbitan sebelumnya tetap sah sampai masa overlap-nya habis,
// sehingga integrasi tidak pernah putus di tengah rotasi.
//
// Nilai asli kunci hanya dikirim sekali kepada pemanggil. Di sini
// disimpan hash SHA-256-nya saja — konsol tidak bisa membaca ulang
// kunci lama, dan isi memori tidak menyimpan rahasia mentah.
// Aturan masa/overlap = RotasiKunci murni di internal/shell.

import (
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"errors"
	"fmt"
	"sync"
	"time"

	"github.com/neuralforgeio/internal/shell"
)

// OverlapKunciInternal: masa sah satu kunci terbitan sejak diterbitkan
// (sekaligus panjang overlap dengan kunci yang lebih baru).
const OverlapKunciInternal = 7 * 24 * time.Hour

// KunciTerbit: metadata kunci yang boleh ditampilkan (tanpa nilai).
type KunciTerbit struct {
	Label      string    `json:"label"`
	Terbit     time.Time `json:"terbit"`
	Kadaluarsa time.Time `json:"kadaluarsa"`
	Aktif      bool      `json:"aktif"`
}

type kunciInternal struct {
	sha  string
	meta shell.KunciApi
}

var (
	kunciMu     sync.Mutex
	kunciTerbit []kunciInternal
)

// ErrKunciAcak: sumber angka acak sistem tidak tersedia (sangat jarang).
var ErrKunciAcak = errors.New("sumber angka acak sistem tidak tersedia")

// TerbitkanKunciInternal: rotasi. Kunci yang diterbitkan kini aktif;
// kunci terbitan lama tetap aktif sampai kadaluwarsanya sendiri.
// Mengembalikan nilai kunci (SATU-SATUNYA kali), metadata, dan jumlah
// kunci terbitan yang masih sah.
func TerbitkanKunciInternal(kini time.Time) (nilai string, info KunciTerbit, sah int, err error) {
	acak := make([]byte, 24)
	if _, err = rand.Read(acak); err != nil {
		return "", KunciTerbit{}, 0, ErrKunciAcak
	}
	nilai = "umkm_" + hex.EncodeToString(acak)

	kunciMu.Lock()
	defer kunciMu.Unlock()

	var lama []shell.KunciApi
	for _, k := range kunciTerbit {
		lama = append(lama, k.meta)
	}
	dirotasi := shell.RotasiKunci(lama, kini, OverlapKunciInternal)

	// meta lama dipertahankan per posisi; kunci baru = elemen terakhir.
	for i := range kunciTerbit {
		if i < len(dirotasi)-1 {
			kunciTerbit[i].meta = dirotasi[i]
		}
	}
	terbaru := dirotasi[len(dirotasi)-1]
	kunciTerbit = append(kunciTerbit, kunciInternal{
		sha:  hashKunci(nilai),
		meta: terbaru,
	})

	// Buang kunci yang masaOverlap-nya sudah lewat lama (tidak bisa sah lagi).
	sisa := kunciTerbit[:0]
	for _, k := range kunciTerbit {
		if kini.Before(k.meta.Kadaluarsa.Add(24 * time.Hour)) {
			sisa = append(sisa, k)
		}
	}
	kunciTerbit = sisa

	sah = 0
	for _, k := range kunciTerbit {
		if kini.Before(k.meta.Kadaluarsa) {
			sah++
		}
	}
	return nilai, KunciTerbit{
		Label:      terbaru.Label,
		Terbit:     terbaru.Terbit,
		Kadaluarsa: terbaru.Kadaluarsa,
		Aktif:      true,
	}, sah, nil
}

// KunciInternalSah: apakah nilai ini kunci terbitan yang masih dalam masa.
func KunciInternalSah(nilai string) bool {
	if nilai == "" {
		return false
	}
	kunciMu.Lock()
	defer kunciMu.Unlock()
	if len(kunciTerbit) == 0 {
		return false
	}
	sha := hashKunci(nilai)
	kini := time.Now()
	for _, k := range kunciTerbit {
		if kini.Before(k.meta.Kadaluarsa) && !kini.Before(k.meta.Terbit) &&
			subtle.ConstantTimeCompare([]byte(sha), []byte(k.sha)) == 1 {
			return true
		}
	}
	return false
}

// DaftarKunciInternal: metadata kunci terbitan (tanpa nilai).
func DaftarKunciInternal(kini time.Time) []KunciTerbit {
	kunciMu.Lock()
	defer kunciMu.Unlock()
	out := make([]KunciTerbit, 0, len(kunciTerbit))
	for _, k := range kunciTerbit {
		out = append(out, KunciTerbit{
			Label:      k.meta.Label,
			Terbit:     k.meta.Terbit,
			Kadaluarsa: k.meta.Kadaluarsa,
			Aktif:      kini.Before(k.meta.Kadaluarsa),
		})
	}
	return out
}

func hashKunci(nilai string) string {
	h := sha256.Sum256([]byte("umkm-os/kunci-internal:v1:" + nilai))
	return hex.EncodeToString(h[:])
}

// SamarkanKunci: bentuk aman untuk ditampilkan setelah disalin
// (8 karakter pertama + panjang), bukan nilai utuh.
func SamarkanKunci(nilai string) string {
	if len(nilai) <= 10 {
		return "****"
	}
	return fmt.Sprintf("%s…(%d karakter)", nilai[:10], len(nilai))
}
