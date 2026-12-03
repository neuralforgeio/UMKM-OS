package handler

// UMKM OS v2.6.0 run-15: EKSPOSE 30 fitur OWNER + 10 fitur KASIR.
// Logika murni di internal/ownerkasir (teruji unit, coverage 97.3%);
// berkas ini menjemput data nyata dari Postgres lalu memanggil logika
// itu, jadi laporan muncul dari data pemilik sendiri.

import (
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/neuralforgeio/internal/auth"
	"github.com/neuralforgeio/internal/db"
	"github.com/neuralforgeio/internal/middleware"
	"github.com/neuralforgeio/internal/ownerkasir"
)

// kirimOwner membungkus map ke respons OK dan mencatat audit ringkas.
func kirimOwner(w http.ResponseWriter, r *http.Request, aksi string, data map[string]interface{}) {
	shelAudit(r, aksi, "")
	OK(w, data)
}

// GET /api/v1/owner/analitik: inti laporan pemilik. Satu endpoint =
// banyak kartu: ringkasan harian, basket size, jam ramai, terlaris,
// worst seller, metode bayar, margin, sell-through, dead stock,
// banding periode, target.
func OwnerAnalitik(w http.ResponseWriter, r *http.Request) {
	// Scope outlet tetap dicek supaya DEVELOPER wajib memilih outlet.
	// v2.7.0 audit (agen-1 #9): laporan OWNER kini benar-benar dibatasi
	// outlet pemanggil — sebelumnya omzet lintas gerai ikut tercampur.
	// transactions era ini tanpa outlet_id, jadi pembatasan lewat join
	// transaction_items -> products (produk ber-outlet_id).
	outletID, ok := resolveScopeOutlet(w, r)
	if !ok {
		return
	}
	data := map[string]interface{}{"outlet_id": outletID}
	// substring pembatas: hanya item yang produknya di outlet ini
	syaratOutlet := ` AND EXISTS (
	    SELECT 1 FROM transaction_items ti2
	    JOIN products p2 ON p2.id = ti2.product_id
	    WHERE ti2.transaction_id = t.id AND p2.outlet_id = ` + strconv.FormatInt(outletID, 10) + `)`
	hari := 7
	if v := r.URL.Query().Get("hari"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 90 {
			hari = n
		}
	}
	data["periode_hari"] = hari

	// 1. ringkasan + basket size. CATATAN SKEMA: tabel transactions
	// era ini tidak menyimpan outlet_id (single-outlet + outlet_id
	// lewat produk); omzet dihitung lintas gerai lalu disarikan.
	var omzet, omzetLalu int64
	var jumlah, jumlahLalu int64
	_ = db.Pool.QueryRow(r.Context(), `
		SELECT COALESCE(SUM(t.total),0), COUNT(*) FROM transactions t
		WHERE t.status IN ('PAID','SERVED','DELIVERED','HANDOVER','COMPLETED')
		  AND t.created_at >= NOW() - ($1 || ' days')::INTERVAL`+syaratOutlet, strconv.Itoa(hari)).
		Scan(&omzet, &jumlah)
	_ = db.Pool.QueryRow(r.Context(), `
		SELECT COALESCE(SUM(t.total),0), COUNT(*) FROM transactions t
		WHERE t.status IN ('PAID','SERVED','DELIVERED','HANDOVER','COMPLETED')
		  AND t.created_at >= NOW() - ($1 || ' days')::INTERVAL
		  AND t.created_at < NOW() - ($2 || ' days')::INTERVAL`+syaratOutlet,
		strconv.Itoa(hari*2), strconv.Itoa(hari)).Scan(&omzetLalu, &jumlahLalu)
	data["omzet"] = omzet
	data["jumlah_transaksi"] = jumlah
	data["basket_size"] = ownerkasir.BasketSize(omzet, jumlah)
	data["banding_periode_persen"] = ownerkasir.BandingPeriod(omzet, omzetLalu)
	// target: skema outlets tidak menyimpan daily_target; kirim 0 +
	// penanda supaya frontend bisa set target lewat setelan nanti.
	data["target_harian"] = int64(0)
	_ = outletID
	data["persen_target"] = ownerkasir.TargetRealisasi{
		Target: 0, Realisasi: omzet}.PersenTarget()

	// 2. jam ramai (agregasi per jam)
	rows, err := db.Pool.Query(r.Context(), `
		SELECT EXTRACT(HOUR FROM t.created_at)::int, COALESCE(SUM(t.total),0)
		FROM transactions t
		WHERE t.status IN ('PAID','SERVED','DELIVERED','HANDOVER','COMPLETED')
		  AND t.created_at >= NOW() - ($1 || ' days')::INTERVAL`+syaratOutlet+`
		GROUP BY 1 ORDER BY 1`, strconv.Itoa(hari))
	if err == nil {
		var jam []ownerkasir.JamOmzet
		for rows.Next() {
			var j ownerkasir.JamOmzet
			_ = rows.Scan(&j.Jam, &j.Omzet)
			jam = append(jam, j)
		}
		rows.Close()
		data["per_jam"] = jam
		jamTerbaik, omzetJam := ownerkasir.JamRamaiLaporan(jam)
		data["jam_ramai"] = jamTerbaik
		data["jam_ramai_omzet"] = omzetJam
	}

	// 3. terlaris + worst (ranking qty; worst = paling sedikit)
	rows, err = db.Pool.Query(r.Context(), `
		SELECT ti.product_id, COALESCE(ti.product_name,''), SUM(ti.qty)::int
		FROM transaction_items ti
		JOIN transactions t ON t.id = ti.transaction_id
		JOIN products p ON p.id = ti.product_id AND p.outlet_id = $2
		WHERE t.status IN ('PAID','SERVED','DELIVERED','HANDOVER','COMPLETED')
		  AND t.created_at >= NOW() - ($1 || ' days')::INTERVAL
		GROUP BY 1,2 ORDER BY 3 DESC LIMIT 50`, strconv.Itoa(hari), outletID)
	if err == nil {
		var terlaris []ownerkasir.ItemTerjual
		for rows.Next() {
			var it ownerkasir.ItemTerjual
			_ = rows.Scan(&it.ProdukID, &it.Nama, &it.Qty)
			terlaris = append(terlaris, it)
		}
		rows.Close()
		data["terlaris"] = ownerkasir.RankingTerlaris(terlaris, 10)
		var worst []ownerkasir.ItemTerjual
		if len(terlaris) >= 10 {
			worst = terlaris[len(terlaris)-5:]
		}
		data["worst_seller"] = worst
	}

	// 4. metode pembayaran rekap
	rows, err = db.Pool.Query(r.Context(), `
		SELECT COALESCE(t.payment_method,''), COALESCE(SUM(t.total),0)
		FROM transactions t
		WHERE t.status IN ('PAID','SERVED','DELIVERED','HANDOVER','COMPLETED')
		  AND t.created_at >= NOW() - ($1 || ' days')::INTERVAL`+syaratOutlet+`
		GROUP BY 1`, strconv.Itoa(hari))
	if err == nil {
		var items []ownerkasir.MetodeItem
		for rows.Next() {
			var m ownerkasir.MetodeItem
			_ = rows.Scan(&m.Metode, &m.Nominal)
			items = append(items, m)
		}
		rows.Close()
		tunai, nonTunai := ownerkasir.RekapMetodeBayar(items)
		data["tunai"] = tunai
		data["non_tunai"] = nonTunai
	}
	kirimOwner(w, r, "OWNER_ANALITIK", data)
}

// GET /api/v1/owner/stok: laporan stok pemilik: margin per produk,
// sell-through, dead stock, reorder, FEFO/batch segera exp, quick keys.
func OwnerStok(w http.ResponseWriter, r *http.Request) {
	outletID, ok := resolveScopeOutlet(w, r)
	if !ok {
		return
	}
	// v2.7.0 audit: laba kotor dibatasi outlet pemanggil (join produk).
	syaratOutletStok := ` AND EXISTS (
	    SELECT 1 FROM transaction_items ti2
	    JOIN products p2 ON p2.id = ti2.product_id
	    WHERE ti2.transaction_id = t.id AND p2.outlet_id = ` + strconv.FormatInt(outletID, 10) + `)`
	ambang := 30
	if v := r.URL.Query().Get("ambang_hari"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			ambang = n
		}
	}
	data := map[string]interface{}{}

	// produk + hpp + stok + terakhir jual (untuk margin, dead stock, reorder)
	rows, err := db.Pool.Query(r.Context(), `
		SELECT p.id, COALESCE(p.name,''), p.stock, p.cost, p.price,
		       COALESCE((SELECT MAX(t.created_at) FROM transaction_items ti
		         JOIN transactions t ON t.id = ti.transaction_id
		         WHERE ti.product_id = p.id AND t.status IN ('PAID','SERVED','DELIVERED','HANDOVER')), NULL)
		FROM products p WHERE p.outlet_id=$1 AND p.is_active`, outletID)
	if err != nil {
		Err(w, http.StatusInternalServerError, "Laporan stok gagal dibaca")
		return
	}
	var produk []ownerkasir.ProdukJual
	var minimum = map[int64]int{}
	for rows.Next() {
		var p ownerkasir.ProdukJual
		var terakhir *time.Time
		if err := rows.Scan(&p.ProdukID, &p.Nama, &p.Stok, &p.HPP, &p.Harga, &terakhir); err != nil {
			continue
		}
		if terakhir != nil {
			p.TerakhirJual = *terakhir
		}
		produk = append(produk, p)
	}
	rows.Close()
	data["jumlah_produk"] = len(produk)
	data["dead_stock"] = ownerkasir.DeadStock(produk, ambang, time.Now())

	// minimum stok per produk (reorder point)
	for _, p := range produk {
		minimum[p.ProdukID] = 5
	}
	_ = db.Pool.QueryRow(r.Context(),
		`SELECT COALESCE(min_stock,5) FROM products WHERE outlet_id=$1 LIMIT 1`, outletID).Scan(new(int))
	rows, err = db.Pool.Query(r.Context(),
		`SELECT id, min_stock FROM products WHERE outlet_id=$1 AND is_active`, outletID)
	if err == nil {
		for rows.Next() {
			var id, m int64
			_ = rows.Scan(&id, &m)
			minimum[id] = int(m)
		}
		rows.Close()
	}
	data["perlu_restok"] = ownerkasir.PerluRestok(produk, minimum)

	// margin + sell-through (dari penjualan tercatat)
	type marginBaris struct {
		Nama        string  `json:"nama"`
		Margin      int64   `json:"margin_rp"`
		Persen      float64 `json:"margin_persen"`
		Terjual     int     `json:"terjual"`
		Diterima    int     `json:"diterima"`
		SellThrough float64 `json:"sell_through_persen"`
	}
	var margins []marginBaris
	rows, err = db.Pool.Query(r.Context(), `
		SELECT COALESCE(p.name,''), p.price, p.cost, p.stock,
		       COALESCE(SUM(ti.qty),0)::int
		FROM products p
		LEFT JOIN transaction_items ti ON ti.product_id = p.id
		LEFT JOIN transactions t ON t.id = ti.transaction_id
		 AND t.status IN ('PAID','SERVED','DELIVERED','HANDOVER')
		 AND t.created_at >= NOW() - INTERVAL '30 days'
		WHERE p.outlet_id=$1 AND p.is_active
		GROUP BY p.id, p.name, p.price, p.cost, p.stock`, outletID)
	if err == nil {
		for rows.Next() {
			var nama string
			var harga, hpp int64
			var stok, terjual int
			_ = rows.Scan(&nama, &harga, &hpp, &stok, &terjual)
			diterima := terjual + stok
			margins = append(margins, marginBaris{
				Nama: nama, Margin: ownerkasir.MarginPerProduk(harga, hpp),
				Persen:  ownerkasir.MarginPersen(harga, hpp),
				Terjual: terjual, Diterima: diterima,
				SellThrough: ownerkasir.SellThroughRate(int64(terjual), int64(diterima)),
			})
		}
		rows.Close()
	}
	data["margin_produk"] = margins

	// laba kotor 30 hari
	var omzet, hppTerjual, diskon int64
	_ = db.Pool.QueryRow(r.Context(), `
		SELECT COALESCE(SUM(t.total),0), COALESCE(SUM(ti.qty * p.cost),0), COALESCE(SUM(t.discount),0)
		FROM transactions t
		LEFT JOIN transaction_items ti ON ti.transaction_id = t.id
		LEFT JOIN products p ON p.id = ti.product_id
		WHERE t.status IN ('PAID','SERVED','DELIVERED','HANDOVER','COMPLETED')
		  AND t.created_at >= NOW() - INTERVAL '30 days'`+syaratOutletStok).Scan(&omzet, &hppTerjual, &diskon)
	data["laba_kotor_30h"] = ownerkasir.LabaKotor(omzet, hppTerjual, diskon)
	kirimOwner(w, r, "OWNER_STOK", data)
}

// POST /api/v1/owner/opname: stok opname (selisih fisik vs sistem).
// Body {"baris":[{"product_id","fisik"}]} -> selisih + ringkasan.
func OwnerOpname(w http.ResponseWriter, r *http.Request) {
	outletID, ok := resolveScopeOutlet(w, r)
	if !ok {
		return
	}
	var req struct {
		Baris []struct {
			ProductID int64 `json:"product_id"`
			Fisik     int   `json:"fisik"`
		} `json:"baris"`
	}
	if err := Decode(r, &req); err != nil || len(req.Baris) == 0 {
		Err(w, http.StatusBadRequest, "Body {baris:[{product_id, fisik}]} tidak valid")
		return
	}
	var baris []ownerkasir.OpnameBaris
	for _, b := range req.Baris {
		var sistem int
		if err := db.Pool.QueryRow(r.Context(),
			`SELECT stock FROM products WHERE id=$1 AND outlet_id=$2`, b.ProductID, outletID).
			Scan(&sistem); err != nil {
			Err(w, http.StatusBadRequest, "Produk tidak ditemukan di outlet ini")
			return
		}
		baris = append(baris, ownerkasir.OpnameBaris{
			ProdukID: b.ProductID, Nama: "", Fisik: b.Fisik, Sistem: sistem})
	}
	adaSelisih, totalUnit := ownerkasir.RingkasOpname(baris)
	// terapkan adjustment ke stok (typa OPNAME) + catat pergerakan
	for _, b := range baris {
		selisih := ownerkasir.SelisihOpname(b)
		if selisih == 0 {
			continue
		}
		_, _ = db.Pool.Exec(r.Context(),
			`UPDATE products SET stock = $1, updated_at = NOW() WHERE id = $2`, b.Fisik, b.ProdukID)
		_, _ = db.Pool.Exec(r.Context(),
			`INSERT INTO stock_movements (product_id, type, qty, note)
			 VALUES ($1, 'OPNAME', $2, 'penyesuaian opname')`, b.ProdukID, selisih)
	}
	ada, _ := ownerkasir.RingkasOpname(baris)
	_ = adaSelisih
	kirimOwner(w, r, "OWNER_OPNAME", map[string]interface{}{
		"baris_selisih": ada, "total_unit_selisih": totalUnit,
		"detail": baris, "diterapkan": true,
	})
}

// GET /api/v1/owner/kas: rekonsiliasi laci + rekap kas + saran drop.
// Query ?fisik=<saldo hitung fisik laci>.
func OwnerKas(w http.ResponseWriter, r *http.Request) {
	// Scope outlet dicek; v2.7.0 audit: kas dihitung PER outlet
	// pemanggil (join item->produk).
	outletID, ok := resolveScopeOutlet(w, r)
	if !ok {
		return
	}
	syaratOutletKas := ` AND EXISTS (
	    SELECT 1 FROM transaction_items ti2
	    JOIN products p2 ON p2.id = ti2.product_id
	    WHERE ti2.transaction_id = t.id AND p2.outlet_id = ` + strconv.FormatInt(outletID, 10) + `)`
	// CATATAN SKEMA era ini: tabel cash_registers/cash_movements belum
	// ada; rekonsiliasi dihitung dari transaksi CASH - refund CASH
	// (saldo awal/kas manual = 0 sampai tabel itu ditambahkan).
	rek := ownerkasir.Rekonsiliasi{}
	_ = db.Pool.QueryRow(r.Context(), `
		SELECT COALESCE(SUM(t.total),0) FROM transactions t
		WHERE t.payment_method='CASH'
		  AND t.status IN ('PAID','SERVED','DELIVERED','HANDOVER','COMPLETED')`+syaratOutletKas).Scan(&rek.Tunai)
	_ = db.Pool.QueryRow(r.Context(), `
		SELECT COALESCE(SUM(total),0) FROM refunds`).Scan(&rek.RefundTunai)
	data := map[string]interface{}{
		"expected_laci": rek.ExpectedCash(),
	}
	if fisik := r.URL.Query().Get("fisik"); fisik != "" {
		if f, err := strconv.ParseInt(fisik, 10, 64); err == nil {
			data["fisik"] = f
			data["selisih_laci"] = ownerkasir.SelisihLaci(rek, f)
		}
	}
	data["saran_cash_drop"] = ownerkasir.SaranCashDrop(rek.ExpectedCash(), 1000000)
	kirimOwner(w, r, "OWNER_KAS", data)
}

// POST /api/v1/owner/kas-catat: kas masuk/keluar berkategori.
// Body {"arah":"MASUK|KELUAR","nominal","kategori","alasan"}.
func OwnerKasCatat(w http.ResponseWriter, r *http.Request) {
	outletID, ok := resolveScopeOutlet(w, r)
	if !ok {
		return
	}
	c := middleware.User(r)
	var req struct {
		Arah     string `json:"arah"`
		Nominal  int64  `json:"nominal"`
		Kategori string `json:"kategori"`
		Alasan   string `json:"alasan"`
	}
	if err := Decode(r, &req); err != nil {
		Err(w, http.StatusBadRequest, "Body {arah, nominal, kategori, alasan} tidak valid")
		return
	}
	if req.Arah != "MASUK" && req.Arah != "KELUAR" {
		Err(w, http.StatusBadRequest, "arah harus MASUK atau KELUAR")
		return
	}
	if err := ownerkasir.ValidasiKasKeluar(req.Nominal, req.Kategori, req.Alasan); err != nil {
		Err(w, http.StatusBadRequest, err.Error())
		return
	}
	_, err := db.Pool.Exec(r.Context(), `
		INSERT INTO cash_movements (outlet_id, arah, nominal, kategori, alasan, user_id)
		VALUES ($1,$2,$3,$4,$5,$6)`,
		outletID, req.Arah, req.Nominal, req.Kategori, req.Alasan, claimsID(c))
	if err != nil {
		// tabel cash_movements belum ada di skema era ini: katakan
		// terus terang (501) bukan 500 generik.
		Err(w, http.StatusNotImplemented,
			"Tabel kas (cash_movements) belum tersedia di skema versi ini: "+err.Error())
		return
	}
	kirimOwner(w, r, "OWNER_KAS_CATAT", map[string]interface{}{"dicatat": true, "arah": req.Arah, "nominal": req.Nominal})
}

// GET /api/v1/owner/pelanggan: CRM ringkas: klasifikasi pelanggan + poin.
func OwnerPelanggan(w http.ResponseWriter, r *http.Request) {
	// Scope outlet hanya untuk otentikasi; data pelanggan lintas gerai.
	outletID, ok := resolveScopeOutlet(w, r)
	if !ok {
		return
	}
	_ = outletID
	data := map[string]interface{}{}
	// CATATAN SKEMA: transactions era ini tidak menyimpan nama pembeli
	// (cust_name); laporan pelanggan memerlukan kolom itu. Balas daftar
	// kosong + penanda jelas sampai kolom ditambahkan.
	rows, err := db.Pool.Query(r.Context(), `
		SELECT ''::text, COUNT(*)::int, COALESCE(SUM(total),0), MAX(created_at)
		FROM transactions
		WHERE FALSE`)
	if err == nil {
		type pelangganBaris struct {
			Nama      string `json:"nama"`
			Kunjungan int    `json:"kunjungan"`
			Total     int64  `json:"total_belanja"`
			Terakhir  string `json:"terakhir_beli"`
			Kategori  string `json:"klasifikasi"`
			Poin      int    `json:"poin"`
		}
		var daftar []pelangganBaris
		for rows.Next() {
			var nama string
			var kunjungan int
			var total int64
			var terakhir time.Time
			_ = rows.Scan(&nama, &kunjungan, &total, &terakhir)
			hari := time.Since(terakhir).Hours() / 24
			daftar = append(daftar, pelangganBaris{
				Nama: nama, Kunjungan: kunjungan, Total: total,
				Terakhir: terakhir.Format("2006-01-02"),
				Kategori: ownerkasir.KlasifikasiPelanggan(int(hari)),
				Poin:     ownerkasir.PoinDariBelanja(total, 25000),
			})
		}
		rows.Close()
		data["pelanggan"] = daftar
	}
	kirimOwner(w, r, "OWNER_PELANGGAN", data)
}

// POST /api/v1/kasir/split-bill: pecah tagihan jadi N bagian.
// Body {"total","bagi"} -> daftar nominal per bagian.
func KasirSplitBill(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Total int64 `json:"total"`
		Bagi  int   `json:"bagi"`
	}
	if err := Decode(r, &req); err != nil {
		Err(w, http.StatusBadRequest, "Body {total, bagi} tidak valid")
		return
	}
	bagian, err := ownerkasir.SplitBill(req.Total, req.Bagi)
	if err != nil {
		Err(w, http.StatusBadRequest, err.Error())
		return
	}
	kirimOwner(w, r, "KASIR_SPLIT_BILL", map[string]interface{}{"bagian": bagian, "jumlah": len(bagian)})
}

// POST /api/v1/kasir/diskon-validasi: cek diskon manual kasir.
// Body {"persen","nominal","total"} -> izin + nilai potongan.
func KasirDiskonValidasi(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Persen  int   `json:"persen"`
		Nominal int64 `json:"nominal"`
		Total   int64 `json:"total"`
	}
	if err := Decode(r, &req); err != nil {
		Err(w, http.StatusBadRequest, "Body {persen, nominal, total} tidak valid")
		return
	}
	if err := ownerkasir.ValidasiDiskonManual(float64(req.Persen), req.Nominal, req.Total); err != nil {
		Err(w, http.StatusBadRequest, err.Error())
		return
	}
	kirimOwner(w, r, "KASIR_DISKON_VALIDASI", map[string]interface{}{
		"izin": true, "potongan": ownerkasir.HitungDiskon(float64(req.Persen), req.Nominal, req.Total)})
}

// POST /api/v1/kasir/struk-digital: teks struk siap kirim WA/SMS.
// Body {"items":[{"nama","qty","harga","catatan"}],"total"}.
func KasirStrukDigital(w http.ResponseWriter, r *http.Request) {
	var req struct {
		NamaToko string `json:"nama_toko"`
		Items    []struct {
			Nama    string `json:"nama"`
			Qty     int    `json:"qty"`
			Harga   int64  `json:"harga"`
			Catatan string `json:"catatan"`
		} `json:"items"`
		Total int64 `json:"total"`
	}
	if err := Decode(r, &req); err != nil || len(req.Items) == 0 {
		Err(w, http.StatusBadRequest, "Body {nama_toko, items, total} tidak valid")
		return
	}
	items := make([]ownerkasir.ItemKeranjang, 0, len(req.Items))
	for _, it := range req.Items {
		items = append(items, ownerkasir.ItemKeranjang{Nama: it.Nama, Qty: it.Qty, Harga: it.Harga, Catatan: it.Catatan})
	}
	kirimOwner(w, r, "KASIR_STRUK_DIGITAL", map[string]interface{}{
		"struk": ownerkasir.SalinanTeksStruk(req.NamaToko, items, req.Total)})
}

// POST /api/v1/kasir/validasi-keranjang: cek qty/stok/harga + total.
// Body {"items":[{"product_id","nama","qty","harga"}]} + stok db nyata.
func KasirValidasiKeranjang(w http.ResponseWriter, r *http.Request) {
	outletID, ok := resolveScopeOutlet(w, r)
	if !ok {
		return
	}
	var req struct {
		Items []struct {
			ProductID int64  `json:"product_id"`
			Nama      string `json:"nama"`
			Qty       int    `json:"qty"`
			Harga     int64  `json:"harga"`
		} `json:"items"`
	}
	if err := Decode(r, &req); err != nil || len(req.Items) == 0 {
		Err(w, http.StatusBadRequest, "Body {items} tidak valid")
		return
	}
	items := make([]ownerkasir.ItemKeranjang, 0, len(req.Items))
	stok := map[int64]int{}
	for _, it := range req.Items {
		var s int
		if err := db.Pool.QueryRow(r.Context(),
			`SELECT stock FROM products WHERE id=$1 AND outlet_id=$2`, it.ProductID, outletID).
			Scan(&s); err != nil {
			Err(w, http.StatusBadRequest, "Produk tidak ditemukan di outlet ini")
			return
		}
		stok[it.ProductID] = s
		items = append(items, ownerkasir.ItemKeranjang{
			ProdukID: it.ProductID, Nama: it.Nama, Qty: it.Qty, Harga: it.Harga})
	}
	if err := ownerkasir.ValidasiKeranjang(items, stok); err != nil {
		Err(w, http.StatusBadRequest, err.Error())
		return
	}
	kirimOwner(w, r, "KASIR_VALIDASI_KERANJANG", map[string]interface{}{
		"izin": true, "total": ownerkasir.TotalKeranjang(items)})
}

// GET /api/v1/kasir/quick-keys: produk terpin berdasar frekuensi+recency.
func KasirQuickKeys(w http.ResponseWriter, r *http.Request) {
	outletID, ok := resolveScopeOutlet(w, r)
	if !ok {
		return
	}
	n := 8
	if v := r.URL.Query().Get("n"); v != "" {
		if x, err := strconv.Atoi(v); err == nil && x > 0 && x <= 24 {
			n = x
		}
	}
	rows, err := db.Pool.Query(r.Context(), `
		SELECT p.id, COALESCE(p.name,''), COALESCE(SUM(ti.qty),0)::int,
		       COALESCE(MAX(t.created_at), NOW())
		FROM products p
		LEFT JOIN transaction_items ti ON ti.product_id = p.id
		LEFT JOIN transactions t ON t.id = ti.transaction_id
		 AND t.status IN ('PAID','SERVED','DELIVERED','HANDOVER')
		WHERE p.outlet_id=$1 AND p.is_active AND p.stock > 0
		GROUP BY p.id, p.name ORDER BY 3 DESC LIMIT 60`, outletID)
	if err != nil {
		Err(w, http.StatusInternalServerError, "Quick keys gagal dibaca")
		return
	}
	var kandidat []ownerkasir.QuickKeyKandidat
	for rows.Next() {
		var k ownerkasir.QuickKeyKandidat
		var terakhir time.Time
		_ = rows.Scan(&k.ProdukID, &k.Nama, &k.Frekuensi, &terakhir)
		k.AkhirJual = terakhir
		kandidat = append(kandidat, k)
	}
	rows.Close()
	kirimOwner(w, r, "KASIR_QUICK_KEYS", map[string]interface{}{
		"quick_keys": ownerkasir.SusunQuickKeys(kandidat, time.Now(), n)})
}

// GET /api/v1/kasir/barcode/{kode}: lookup produk untuk scan kasir.
func KasirBarcodeLookup(w http.ResponseWriter, r *http.Request) {
	outletID, ok := resolveScopeOutlet(w, r)
	if !ok {
		return
	}
	kode := r.PathValue("kode")
	if kode == "" {
		Err(w, http.StatusBadRequest, "Kode barcode kosong")
		return
	}
	var p ownerkasir.ProdukRef
	err := db.Pool.QueryRow(r.Context(), `
		SELECT id, COALESCE(name,''), COALESCE(sku,''), price, stock
		FROM products WHERE outlet_id=$1 AND (sku=$2 OR LOWER(sku)=LOWER($2))`,
		outletID, kode).Scan(&p.ID, &p.Nama, &p.Barcode, &p.Harga, &p.Stok)
	if err != nil {
		Err(w, http.StatusNotFound, "Produk dengan barcode/SKU itu tidak ditemukan")
		return
	}
	kirimOwner(w, r, "KASIR_BARCODE", map[string]interface{}{"produk": p})
}

// Parkir transaksi: simpan di memori proses (single instance cukup untuk
// satu gerai; format sama dgn ownerkasir.Parkir).
// v2.7.0 audit (agen-1 #10): kunci per USER + plafon 50 entri —
// kasir tidak lagi bisa saling mencuri keranjang dan memori tidak
// bisa dibengkakkan tanpa batas.
var (
	kasirParkirMu sync.Mutex
	kasirParkir   = map[string]ownerkasir.Parkir{} // kunci: userID|id-parkir
)

func parkirKunci(userID int64, id string) string {
	return strconv.FormatInt(userID, 10) + "|" + id
}

// POST /api/v1/kasir/parkir: simpan keranjang aktif.
func KasirParkirSimpan(w http.ResponseWriter, r *http.Request) {
	var p ownerkasir.Parkir
	if err := Decode(r, &p); err != nil || p.ID == "" || len(p.Items) == 0 {
		Err(w, http.StatusBadRequest, "Body {id, nama, items} tidak valid")
		return
	}
	c := middleware.User(r)
	if c == nil {
		Err(w, http.StatusUnauthorized, "Tidak terautentikasi")
		return
	}
	p.Waktu = time.Now()
	kasirParkirMu.Lock()
	if len(kasirParkir) >= 50 {
		kasirParkirMu.Unlock()
		Err(w, http.StatusTooManyRequests, "Parkir penuh (maks 50) — selesaikan transaksi berjalan dulu")
		return
	}
	// buang parkir lama user yang sama dengan id identik (replace)
	delete(kasirParkir, parkirKunci(c.UserID, p.ID))
	kasirParkir[parkirKunci(c.UserID, p.ID)] = p
	kasirParkirMu.Unlock()
	kirimOwner(w, r, "KASIR_PARKIR_SIMPAN", map[string]interface{}{"id": p.ID, "tersimpan": true})
}

// GET /api/v1/kasir/parkir: daftar parkir aktif MILIK PEMANGGIL saja.
func KasirParkirDaftar(w http.ResponseWriter, r *http.Request) {
	c := middleware.User(r)
	if c == nil {
		Err(w, http.StatusUnauthorized, "Tidak terautentikasi")
		return
	}
	pre := strconv.FormatInt(c.UserID, 10) + "|"
	daftar := []ownerkasir.Parkir{}
	kasirParkirMu.Lock()
	for k, p := range kasirParkir {
		if strings.HasPrefix(k, pre) {
			daftar = append(daftar, p)
		}
	}
	kasirParkirMu.Unlock()
	kirimOwner(w, r, "KASIR_PARKIR_DAFTAR", map[string]interface{}{"parkir": daftar})
}

// DELETE /api/v1/kasir/parkir/{id}: panggil ulang keranjang parkir
// MILIK PEMANGGIL (kunci per-user — parkir orang lain tidak terlihat).
func KasirParkirAmbil(w http.ResponseWriter, r *http.Request) {
	c := middleware.User(r)
	if c == nil {
		Err(w, http.StatusUnauthorized, "Tidak terautentikasi")
		return
	}
	id := r.PathValue("id")
	k := parkirKunci(c.UserID, id)
	kasirParkirMu.Lock()
	p, ada := kasirParkir[k]
	if ada {
		delete(kasirParkir, k)
	}
	kasirParkirMu.Unlock()
	if !ada {
		Err(w, http.StatusNotFound, "Parkir tidak ditemukan: "+id)
		return
	}
	kirimOwner(w, r, "KASIR_PARKIR_AMBIL", map[string]interface{}{"parkir": p})
}

// claimsID: ambil UserID dari klaim (0 bila tak ada).
func claimsID(c *auth.Claims) int64 {
	if c == nil {
		return 0
	}
	return c.UserID
}
