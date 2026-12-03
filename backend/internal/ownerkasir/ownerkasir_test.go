package ownerkasir

// UJI LOGIKA MURNI ownerkasir (run-16 v2.7.0, paket ditulis ulang):
// semua fungsi diuji langsung tanpa database — sama seperti era v1.9.0.

import (
	"testing"
	"time"
)

func TestSplitBillRataDanSisa(t *testing.T) {
	b, err := SplitBill(10000, 3)
	if err != nil {
		t.Fatal(err)
	}
	if len(b) != 3 {
		t.Fatal("harus 3 bagian")
	}
	if b[0] != 3334 || b[1] != 3333 || b[2] != 3333 {
		t.Fatalf("pembagian salah: %v", b)
	}
	if _, err := SplitBill(1000, 0); err == nil {
		t.Fatal("bagi 0 harus error")
	}
	if _, err := SplitBill(1000, 21); err == nil {
		t.Fatal("bagi 21 harus error (plafon 20)")
	}
}

func TestValidasiDiskonManualPlafon(t *testing.T) {
	if err := ValidasiDiskonManual(5, 0, 100000); err != nil {
		t.Fatalf("5%% harus boleh: %v", err)
	}
	if err := ValidasiDiskonManual(15, 0, 100000); err == nil {
		t.Fatal("15% harus ditolak (plafon kasir 10%)")
	}
	if err := ValidasiDiskonManual(0, 500000, 100000); err == nil {
		t.Fatal("nominal melebihi total harus ditolak")
	}
}

func TestHitungDiskonPersenMenang(t *testing.T) {
	if d := HitungDiskon(10, 5000, 100000); d != 10000 {
		t.Fatalf("persen harus menang: %d", d)
	}
	if d := HitungDiskon(0, 5000, 100000); d != 5000 {
		t.Fatalf("nominal murni salah: %d", d)
	}
	if d := HitungDiskon(0, 900000, 100000); d != 100000 {
		t.Fatalf("potongan dibatasi total: %d", d)
	}
}

func TestTotalDanValidasiKeranjang(t *testing.T) {
	items := []ItemKeranjang{
		{ProdukID: 1, Nama: "kopi", Qty: 2, Harga: 3000},
		{ProdukID: 2, Nama: "roti", Qty: 1, Harga: 5000},
	}
	if TotalKeranjang(items) != 11000 {
		t.Fatal("total salah")
	}
	if err := ValidasiKeranjang(items, map[int64]int{1: 5, 2: 5}); err != nil {
		t.Fatalf("stok cukup harus lolos: %v", err)
	}
	if err := ValidasiKeranjang(items, map[int64]int{1: 1, 2: 5}); err == nil {
		t.Fatal("stok kurang harus ditolak")
	}
	items[0].Qty = 0
	if err := ValidasiKeranjang(items, nil); err == nil {
		t.Fatal("qty 0 harus ditolak")
	}
}

func TestRingkasOpnameSelisih(t *testing.T) {
	ada, total := RingkasOpname([]OpnameBaris{
		{ProdukID: 1, Fisik: 10, Sistem: 9},
		{ProdukID: 2, Fisik: 5, Sistem: 5},
	})
	if !ada || total != 1 {
		t.Fatalf("ada=%v total=%d", ada, total)
	}
	if s := SelisihOpname(OpnameBaris{Fisik: 3, Sistem: 5}); s != -2 {
		t.Fatalf("selisih baris salah: %d", s)
	}
}

func TestRekonsiliasiLaci(t *testing.T) {
	rek := Rekonsiliasi{Tunai: 1000000, RefundTunai: 250000}
	if rek.ExpectedCash() != 750000 {
		t.Fatal("expected cash salah")
	}
	if s := SelisihLaci(rek, 700000); s != -50000 {
		t.Fatalf("selisih laci salah: %d", s)
	}
	if d := SaranCashDrop(750000, 500000); d != 250000 {
		t.Fatalf("cash drop salah: %d", d)
	}
	if d := SaranCashDrop(400000, 500000); d != 0 {
		t.Fatal("di bawah plafon tidak ada saran")
	}
}

func TestValidasiKasKeluar(t *testing.T) {
	if err := ValidasiKasKeluar(50000, "OPERASIONAL", "beli galon"); err != nil {
		t.Fatalf("sah ditolak: %v", err)
	}
	if err := ValidasiKasKeluar(0, "OPERASIONAL", "beli galon"); err == nil {
		t.Fatal("nominal 0 ditolak")
	}
	if err := ValidasiKasKeluar(50000, "NGACO", "beli galon"); err == nil {
		t.Fatal("kategori tak dikenal ditolak")
	}
	if err := ValidasiKasKeluar(50000, "OPERASIONAL", "a"); err == nil {
		t.Fatal("alasan pendek ditolak")
	}
}

func TestKlasifikasiPoinBasket(t *testing.T) {
	if KlasifikasiPelanggan(3) != "AKTIF" || KlasifikasiPelanggan(14) != "SEMI-AKTIF" || KlasifikasiPelanggan(60) != "HILANG" {
		t.Fatal("klasifikasi salah")
	}
	if PoinDariBelanja(100000, 25000) != 4 {
		t.Fatal("poin salah")
	}
	if BasketSize(1000000, 40) != 25000 {
		t.Fatal("basket size salah")
	}
	if BandingPeriod(150, 100) != 50 {
		t.Fatal("banding periode salah")
	}
	if BandingPeriod(100, 0) != 0 {
		t.Fatal("pembagi nol harus 0")
	}
}

func TestJamRamaiDanTerlaris(t *testing.T) {
	jam, om := JamRamaiLaporan([]JamOmzet{{Jam: 9, Omzet: 100}, {Jam: 13, Omzet: 950}, {Jam: 15, Omzet: 300}})
	if jam != 13 || om != 950 {
		t.Fatalf("jam ramai salah: %d %d", jam, om)
	}
	top := RankingTerlaris([]ItemTerjual{
		{Nama: "a", Qty: 3}, {Nama: "b", Qty: 9}, {Nama: "c", Qty: 5},
	}, 2)
	if len(top) != 2 || top[0].Nama != "b" || top[1].Nama != "c" {
		t.Fatalf("ranking salah: %v", top)
	}
}

func TestRekapMetodeDeadStockMargin(t *testing.T) {
	tunai, non := RekapMetodeBayar([]MetodeItem{{"CASH", 100}, {"QRIS", 60}, {"cash", 40}})
	if tunai != 140 || non != 60 {
		t.Fatalf("rekap salah: %d %d", tunai, non)
	}
	kini := time.Date(2026, 11, 22, 10, 0, 0, 0, time.UTC)
	ds := DeadStock([]ProdukJual{
		{ProdukID: 1, TerakhirJual: kini.Add(-3 * 24 * time.Hour)},
		{ProdukID: 2, TerakhirJual: kini.Add(-40 * 24 * time.Hour)},
	}, 30, kini)
	if len(ds) != 1 || ds[0].ProdukID != 2 {
		t.Fatalf("dead stock salah: %v", ds)
	}
	if MarginPerProduk(10000, 7000) != 3000 || MarginPersen(10000, 7000) != 30 {
		t.Fatal("margin salah")
	}
	if SellThroughRate(80, 100) != 80 || SellThroughRate(10, 0) != 0 {
		t.Fatal("sell through salah")
	}
	if LabaKotor(1000000, 700000, 50000) != 250000 {
		t.Fatal("laba kotor salah")
	}
}

func TestSusunQuickKeysSalinanStruk(t *testing.T) {
	kini := time.Now()
	ks := SusunQuickKeys([]QuickKeyKandidat{
		{Nama: "teh", Frekuensi: 10, AkhirJual: kini.Add(-1 * time.Hour)},
		{Nama: "kopi", Frekuensi: 40, AkhirJual: kini.Add(-2 * time.Hour)},
		{Nama: "susu", Frekuensi: 40, AkhirJual: kini},
	}, kini, 2)
	if len(ks) != 2 || ks[0].Nama != "susu" || ks[1].Nama != "kopi" {
		t.Fatalf("quick keys salah: %v", ks)
	}
	struk := SalinanTeksStruk("Warung Uji", []ItemKeranjang{{Nama: "kopi", Qty: 2, Harga: 3000}}, 6000)
	if !contains(struk, "Warung Uji") || !contains(struk, "TOTAL: Rp6000") {
		t.Fatalf("struk salah:\n%s", struk)
	}
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || len(sub) == 0 || indexOf(s, sub) >= 0)
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}
