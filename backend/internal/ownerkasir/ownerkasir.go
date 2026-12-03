// Package ownerkasir — LOGIKA MURNI 40 fitur owner+kasir (v1.9.0).
// Ditulis ulang di v2.7.0 run-16 karena berkas aslinya hilang bersama
// payload v1.1.1 yang terhapus; seluruh API dipetakan ulang dari
// pemakaian di internal/handler/ownerkasir.go dan tetap murni
// (tanpa database, tanpa network) sehingga bisa diuji unit.
package ownerkasir

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
)

// ===================== TIPE DATA =====================

type ItemKeranjang struct {
	ProdukID int64  `json:"produk_id,omitempty"`
	Nama     string `json:"nama"`
	Qty      int    `json:"qty"`
	Harga    int64  `json:"harga"`
	Catatan  string `json:"catatan,omitempty"`
}

type Parkir struct {
	ID    string          `json:"id"`
	Nama  string          `json:"nama,omitempty"`
	Items []ItemKeranjang `json:"items"`
	Waktu time.Time       `json:"waktu"`
}

type JamOmzet struct {
	Jam   int   `json:"jam"`
	Omzet int64 `json:"omzet"`
}

type ItemTerjual struct {
	ProdukID int64  `json:"produk_id"`
	Nama     string `json:"nama"`
	Qty      int64  `json:"qty"`
}

type MetodeItem struct {
	Metode  string `json:"metode"`
	Nominal int64  `json:"nominal"`
}

type ProdukJual struct {
	ProdukID     int64     `json:"produk_id"`
	Nama         string    `json:"nama"`
	Stok         int       `json:"stok"`
	HPP          int64     `json:"hpp"`
	Harga        int64     `json:"harga"`
	TerakhirJual time.Time `json:"terakhir_jual"`
}

type QuickKeyKandidat struct {
	ProdukID  int64     `json:"produk_id"`
	Nama      string    `json:"nama"`
	Frekuensi int64     `json:"frekuensi"`
	AkhirJual time.Time `json:"akhir_jual"`
}

type OpnameBaris struct {
	ProdukID int64  `json:"produk_id"`
	Nama     string `json:"nama,omitempty"`
	Fisik    int    `json:"fisik"`
	Sistem   int    `json:"sistem"`
}

type Rekonsiliasi struct {
	Tunai       int64 `json:"tunai"`
	RefundTunai int64 `json:"refund_tunai"`
}

func (r Rekonsiliasi) ExpectedCash() int64 {
	return r.Tunai - r.RefundTunai
}

type TargetRealisasi struct {
	Target    int64 `json:"target"`
	Realisasi int64 `json:"realisasi"`
}

func (t TargetRealisasi) PersenTarget() float64 {
	if t.Target <= 0 {
		return 0
	}
	return float64(t.Realisasi) / float64(t.Target) * 100
}

type ProdukRef struct {
	ID      int64  `json:"id"`
	Nama    string `json:"nama"`
	Barcode string `json:"barcode,omitempty"`
	Harga   int64  `json:"harga"`
	Stok    int    `json:"stok"`
}

// ===================== ANALITIK OWNER =====================

// BasketSize: nilai belanja rata-rata per transaksi.
func BasketSize(omzet int64, jumlah int64) float64 {
	if jumlah <= 0 {
		return 0
	}
	return float64(omzet) / float64(jumlah)
}

// BandingPeriod: persen perbandingan dua periode (mis. minggu ini vs
// minggu lalu); pembagi nol -> 0.
func BandingPeriod(kini int64, lalu int64) float64 {
	if lalu == 0 {
		return 0
	}
	return (float64(kini) - float64(lalu)) / float64(lalu) * 100
}

// JamRamaiLaporan: jam terbaik dari deret jam-omzet + omzetnya.
func JamRamaiLaporan(jam []JamOmzet) (int, int64) {
	var terbaik int
	var omzetTerbaik int64
	for _, j := range jam {
		if j.Omzet > omzetTerbaik {
			terbaik, omzetTerbaik = j.Jam, j.Omzet
		}
	}
	if omzetTerbaik == 0 && len(jam) > 0 {
		return jam[0].Jam, 0
	}
	return terbaik, omzetTerbaik
}

// RankingTerlaris: n teratas berdasarkan qty (sort stabil).
func RankingTerlaris(items []ItemTerjual, n int) []ItemTerjual {
	salin := make([]ItemTerjual, len(items))
	copy(salin, items)
	sort.SliceStable(salin, func(i, j int) bool {
		if salin[i].Qty != salin[j].Qty {
			return salin[i].Qty > salin[j].Qty
		}
		return salin[i].Nama < salin[j].Nama
	})
	if n > len(salin) {
		n = len(salin)
	}
	return salin[:n]
}

// RekapMetodeBayar: pemisahan tunai vs non-tunai dari daftar metode.
func RekapMetodeBayar(items []MetodeItem) (tunai int64, nonTunai int64) {
	for _, m := range items {
		if strings.EqualFold(m.Metode, "CASH") {
			tunai += m.Nominal
		} else {
			nonTunai += m.Nominal
		}
	}
	return
}

// DeadStock: produk tanpa penjualan dalam ambang hari.
func DeadStock(produk []ProdukJual, ambangHari int, kini time.Time) []ProdukJual {
	var hasil []ProdukJual
	for _, p := range produk {
		if p.TerakhirJual.IsZero() || kini.Sub(p.TerakhirJual) > time.Duration(ambangHari)*24*time.Hour {
			hasil = append(hasil, p)
		}
	}
	return hasil
}

// PerluRestok: produk dengan stok <= minimum (map produkID->minimum).
func PerluRestok(produk []ProdukJual, minimum map[int64]int) []ProdukJual {
	var hasil []ProdukJual
	for _, p := range produk {
		min, ada := minimum[p.ProdukID]
		if !ada {
			min = 5
		}
		if p.Stok <= min {
			hasil = append(hasil, p)
		}
	}
	return hasil
}

// MarginPerProduk: harga - hpp.
func MarginPerProduk(harga int64, hpp int64) int64 {
	return harga - hpp
}

// MarginPersen: margin relatif harga (pembagi 0 -> 0).
func MarginPersen(harga int64, hpp int64) float64 {
	if harga <= 0 {
		return 0
	}
	return float64(harga-hpp) / float64(harga) * 100
}

// SellThroughRate: terjual/diterima (persen, pembagi 0 -> 0).
func SellThroughRate(terjual int64, diterima int64) float64 {
	if diterima <= 0 {
		return 0
	}
	return float64(terjual) / float64(diterima) * 100
}

// LabaKotor: omzet - HPP terjual + diskon (diskon mengurangi laba).
func LabaKotor(omzet int64, hppTerjual int64, diskon int64) int64 {
	return omzet - hppTerjual - diskon
}

// KlasifikasiPelanggan: kategori dari hari sejak transaksi terakhir.
func KlasifikasiPelanggan(hari int) string {
	switch {
	case hari <= 7:
		return "AKTIF"
	case hari <= 30:
		return "SEMI-AKTIF"
	default:
		return "HILANG"
	}
}

// PoinDariBelanja: 1 poin tiap kelipatan denominasi.
func PoinDariBelanja(total int64, denominasi int64) int {
	if denominasi <= 0 {
		return 0
	}
	return int(total / denominasi)
}

// ===================== OPNAME & REKONSILIASI =====================

// RingkasOpname: (adaSelisih, totalUnitSelisih) dari baris opname.
func RingkasOpname(baris []OpnameBaris) (bool, int) {
	total := 0
	ada := false
	for _, b := range baris {
		s := b.Fisik - b.Sistem
		if s != 0 {
			ada = true
		}
		total += s
	}
	return ada, total
}

// SelisihOpname: selisih satu baris (fisik - sistem).
func SelisihOpname(b OpnameBaris) int {
	return b.Fisik - b.Sistem
}

// SelisihLaci: fisik - expected cash.
func SelisihLaci(rek Rekonsiliasi, fisik int64) int64 {
	return fisik - rek.ExpectedCash()
}

// SaranCashDrop: kembalikan kelebihan di atas plafon laci.
func SaranCashDrop(expected, plafon int64) int64 {
	if expected <= plafon {
		return 0
	}
	return expected - plafon
}

// ValidasiKasKeluar: aturan kas keluar warung.
func ValidasiKasKeluar(nominal int64, kategori string, alasan string) error {
	if nominal <= 0 {
		return errors.New("nominal harus lebih dari 0")
	}
	if nominal > 50000000 {
		return errors.New("kas keluar di atas Rp50.000.000 harus lewat persetujuan pemilik")
	}
	kat := strings.ToUpper(strings.TrimSpace(kategori))
	if kat == "" {
		return errors.New("kategori wajib diisi")
	}
	switch kat {
	case "OPERASIONAL", "BELANJA", "GAJI", "UTILITAS", "LAIN":
	default:
		return fmt.Errorf("kategori %s tidak dikenal", kategori)
	}
	if len(strings.TrimSpace(alasan)) < 5 {
		return errors.New("alasan minimal 5 karakter")
	}
	return nil
}

// ===================== KASIR =====================

// SplitBill: bagi total rata; sisanya ke bagian pertama.
func SplitBill(total int64, bagi int) ([]int64, error) {
	if bagi < 1 {
		return nil, errors.New("jumlah bagian minimal 1")
	}
	if bagi > 20 {
		return nil, errors.New("maksimal 20 bagian")
	}
	if total < 0 {
		return nil, errors.New("total tidak boleh negatif")
	}
	dasar := total / int64(bagi)
	sisa := total % int64(bagi)
	bagian := make([]int64, bagi)
	for i := range bagian {
		bagian[i] = dasar
	}
	for i := 0; i < int(sisa); i++ {
		bagian[i]++
	}
	return bagian, nil
}

// ValidasiDiskonManual: batas diskon manual kasir.
func ValidasiDiskonManual(persen float64, nominal int64, total int64) error {
	if total <= 0 {
		return errors.New("total transaksi harus lebih dari 0")
	}
	if persen < 0 || nominal < 0 {
		return errors.New("diskon tidak boleh negatif")
	}
	if persen > 100 {
		return errors.New("diskon melebihi 100 persen")
	}
	batas := total / 10 // 10% plafon kasir
	if persen > 10 {
		return errors.New("diskon kasir maksimal 10% — lebih harus persetujuan owner")
	}
	if nominal > batas {
		return errors.New("diskon kasir maksimal 10% dari total — lebih harus persetujuan owner")
	}
	return nil
}

// HitungDiskon: potongan dari persen ATAU nominal (persen menang bila dua-duanya).
func HitungDiskon(persen float64, nominal int64, total int64) int64 {
	if persen > 0 {
		return int64(float64(total) * persen / 100)
	}
	if nominal > 0 {
		if nominal > total {
			return total
		}
		return nominal
	}
	return 0
}

// TotalKeranjang: jumlah baris*qty*harga.
func TotalKeranjang(items []ItemKeranjang) int64 {
	var total int64
	for _, it := range items {
		total += int64(it.Qty) * it.Harga
	}
	return total
}

// ValidasiKeranjang: qty>0, stok cukup (map produkID->stok tersedia).
func ValidasiKeranjang(items []ItemKeranjang, stok map[int64]int) error {
	for _, it := range items {
		if it.Qty < 1 {
			return fmt.Errorf("jumlah %s minimal 1", it.Nama)
		}
		if it.Harga < 0 {
			return fmt.Errorf("harga %s tidak boleh negatif", it.Nama)
		}
		s, ada := stok[it.ProdukID]
		if ada && it.Qty > s {
			return fmt.Errorf("stok %s tinggal %d (diminta %d)", it.Nama, s, it.Qty)
		}
	}
	return nil
}

// SusunQuickKeys: n kandidat teratas (frekuensi + kesegaran akhir jual).
func SusunQuickKeys(kandidat []QuickKeyKandidat, kini time.Time, n int) []QuickKeyKandidat {
	salin := make([]QuickKeyKandidat, len(kandidat))
	copy(salin, kandidat)
	sort.SliceStable(salin, func(i, j int) bool {
		// frekuensi tinggi dulu; sama -> yang lebih baru jual dulu
		if salin[i].Frekuensi != salin[j].Frekuensi {
			return salin[i].Frekuensi > salin[j].Frekuensi
		}
		return salin[i].AkhirJual.After(salin[j].AkhirJual)
	})
	if n > len(salin) {
		n = len(salin)
	}
	return salin[:n]
}

// SalinanTeksStruk: struk digital teks (nama toko + items + total).
func SalinanTeksStruk(namaToko string, items []ItemKeranjang, total int64) string {
	var b strings.Builder
	b.WriteString(namaToko + "\n")
	b.WriteString(strings.Repeat("=", 28) + "\n")
	for _, it := range items {
		b.WriteString(fmt.Sprintf("%-18s x%-3d %d\n", it.Nama, it.Qty, int64(it.Qty)*it.Harga))
	}
	b.WriteString(strings.Repeat("=", 28) + "\n")
	b.WriteString(fmt.Sprintf("TOTAL: Rp%d\n", total))
	b.WriteString("Terima kasih!\n")
	return b.String()
}
