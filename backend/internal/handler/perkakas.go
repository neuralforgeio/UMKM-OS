package handler

// PERKAKAS KONSOL DEVELOPER (v1.9.0 run-15; dipulihkan di v2.7.1 setelah
// berkas ini hilang bersama payload v1.1.1): jembatan HTTP untuk 20
// alat di tab Perkakas (/dev/shell). Seluruh logika murni — rate
// limiter, ring webhook, heartbeat, agregat profiler, CSV, rotasi
// kunci, maintenance, level log, sweep sesi, pencarian audit,
// validasi env, pembanding skema, bendera fitur, estimator backup,
// idempoten, verdict health — hidup di internal/shell/devtools.go dan
// teruji unit. Berkas ini hanya mengambil data nyata (Postgres,
// runtime, env) lalu memanggil logika itu, supaya yang tampil di
// kartu benar-benar keadaan server ini dan bukan angka tempelan.
//
// Kontrak pintu (23 endpoint, seluruhnya DEVELOPER, aksi tulis
// ber-jejak audit lewat shelAudit):
//
//	GET    /shell/perkakas/ikhtisar
//	GET    /shell/perkakas/profiler
//	GET    /shell/perkakas/rate?uji=
//	GET    /shell/perkakas/webhook
//	POST   /shell/perkakas/webhook
//	DELETE /shell/perkakas/webhook
//	POST   /shell/perkakas/heartbeat
//	GET    /shell/perkakas/heartbeat
//	POST   /shell/perkakas/heartbeat/{nama}/ping
//	GET    /shell/perkakas/export?tabel=&format=
//	POST   /shell/perkakas/kunci
//	GET    /shell/perkakas/kunci
//	PUT    /shell/perkakas/maintenance
//	GET    /shell/perkakas/maintenance
//	PUT    /shell/perkakas/loglevel
//	GET    /shell/perkakas/loglevel
//	POST   /shell/perkakas/sesi-sweep
//	GET    /shell/perkakas/env
//	GET    /shell/perkakas/skema
//	GET    /shell/perkakas/audit?aksi=&user_id=&dari=&sampai=
//	PUT    /shell/perkakas/bendera
//	GET    /shell/perkakas/bendera?fitur=&scope=
//	POST   /shell/perkakas/idempoten?kunci=

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"os"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/neuralforgeio/internal/auth"
	"github.com/neuralforgeio/internal/config"
	"github.com/neuralforgeio/internal/db"
	"github.com/neuralforgeio/internal/logger"
	"github.com/neuralforgeio/internal/schema"
	"github.com/neuralforgeio/internal/shell"
)

// ---- keadaan in-memory (satu proses backend; reset saat restart) ----

var (
	pkRate      = shell.RateLimiterBaru(60, time.Minute)
	pkWebhook   = shell.PenangkapWebhookBaru()
	pkBendera   = shell.BenderaBaru()
	pkIdempoten = shell.IdempotenBaru(10 * time.Minute)

	pkHeartbeatMu sync.Mutex
	pkHeartbeat   = map[string]shell.Heartbeat{}

	pkLevelMu      sync.Mutex
	pkLevelDiminta = "INFO"

	pkTabelExport = map[string]bool{
		"products": true, "transactions": true,
		"audit_logs": true, "stock_movements": true,
	}
	pkBatasExport   = 5000     // baris maksimum per export
	pkAmbangLambat  = 250.0    // ms — ambang verdict health & penanda query lambat
	pkWebhookMaksB  = 64 << 10 // byte — batas body yang dibaca
	pkWebhookSimpan = 4096     // karakter body yang disimpan per tangkapan
)

func pkCtx(r *http.Request, d time.Duration) (context.Context, context.CancelFunc) {
	return context.WithTimeout(r.Context(), d)
}

// pkTolakDB: pesan jujur bila pool belum terhubung.
func pkTolakDB(w http.ResponseWriter) bool {
	if db.Pool == nil {
		Err(w, http.StatusServiceUnavailable, "Database belum terhubung")
		return false
	}
	return true
}

// kutipIdent: nama tabel/kolom aman untuk ditempel ke SQL.
func kutipIdent(nama string) string {
	return `"` + strings.ReplaceAll(nama, `"`, `""`) + `"`
}

// ---- 1. IKHTISAR + PROFILER --------------------------------------------

// ukuranTabel: data vs index tiap tabel di skema aktif (KB) + jumlah
// baris persis (basis data warung kecil — COUNT tetap murah).
func ukuranTabel(ctx context.Context) []shell.UkuranTabel {
	rows, err := db.Pool.Query(ctx, `
		SELECT c.relname,
		       pg_relation_size(c.oid) / 1024,
		       (pg_total_relation_size(c.oid) - pg_relation_size(c.oid)) / 1024,
		       pg_total_relation_size(c.oid) / 1024
		FROM pg_class c
		JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE c.relkind = 'r' AND n.nspname = current_schema()
		ORDER BY pg_total_relation_size(c.oid) DESC, c.relname
		LIMIT 40`)
	if err != nil {
		return nil
	}
	var daftar []shell.UkuranTabel
	for rows.Next() {
		var t shell.UkuranTabel
		if err := rows.Scan(&t.Nama, &t.DataKB, &t.IndexKB, &t.TotalKB); err != nil {
			continue
		}
		daftar = append(daftar, t)
	}
	rows.Close()
	for i := range daftar {
		var n int64
		if err := db.Pool.QueryRow(ctx, "SELECT COUNT(*) FROM "+kutipIdent(daftar[i].Nama)).Scan(&n); err == nil {
			daftar[i].Baris = n
		}
	}
	return daftar
}

// kesehatanNode: node aktif (ping) + node pasangan bila dikonfigurasi.
func kesehatanNode(ctx context.Context) (daftar []shell.HasilHealth, pasanganDikonfigurasi bool) {
	mulai := time.Now()
	err := db.Pool.Ping(ctx)
	daftar = append(daftar, shell.HasilHealth{
		Nama: db.NodeAktif(), Hidup: err == nil,
		Ms: float64(time.Since(mulai).Microseconds()) / 1000.0,
	})
	nama, hidup, ms, dikonfigurasi := db.UkurNodeLain(2 * time.Second)
	if dikonfigurasi {
		daftar = append(daftar, shell.HasilHealth{Nama: nama, Hidup: hidup, Ms: ms})
	}
	return daftar, dikonfigurasi
}

// GET /shell/perkakas/ikhtisar — satu panggilan untuk kartu ikhtisar:
// runtime, estimator backup, tabel terbesar, profiler, verdict health.
func PerkakasIkhtisar(w http.ResponseWriter, r *http.Request) {
	if !pkTolakDB(w) {
		return
	}
	var mem runtime.MemStats
	runtime.ReadMemStats(&mem)
	stat := shell.StatRuntime{
		Goroutine:      runtime.NumGoroutine(),
		NumCPU:         runtime.NumCPU(),
		GCPauseMs:      float64(mem.PauseTotalNs) / 1e6,
		HeapAllocKB:    int64(mem.HeapAlloc / 1024),
		HeapIdleKB:     int64(mem.HeapIdle / 1024),
		HeapInUseKB:    int64(mem.HeapInuse / 1024),
		UptimeEpochSec: time.Now().Unix() - MulaiServer.Unix(),
	}

	ctx, cancel := pkCtx(r, 8*time.Second)
	defer cancel()

	tabel := ukuranTabel(ctx)
	atas := shell.UrutTotalTerbesar(tabel)
	if len(atas) > 6 {
		atas = atas[:6]
	}
	tabelTop := make([]map[string]interface{}, 0, len(atas))
	for _, t := range atas {
		tabelTop = append(tabelTop, map[string]interface{}{
			"nama": t.Nama, "baris": t.Baris, "total_kb": t.TotalKB,
		})
	}

	est := shell.EstimasiBackupDari(tabel, 10)
	prof := db.ProfilerRingkas()
	health, pasangan := kesehatanNode(ctx)

	OK(w, map[string]interface{}{
		"runtime": map[string]interface{}{
			"goroutine":          stat.Goroutine,
			"heap_in_use_kb":     stat.HeapInUseKB,
			"heap_alloc_kb":      stat.HeapAllocKB,
			"gc_pause_ms":        stat.GCPauseMs,
			"uptime_s":           stat.UptimeEpochSec,
			"persen_heap_in_use": stat.PersenHeapInUse(),
			"cpu":                stat.NumCPU,
			"versi":              config.AppVersion,
		},
		"backup": map[string]interface{}{
			"total_kb": est.TotalKB, "dump_kb": est.DumpKB, "menit": est.Menit,
		},
		"tabel_top":    tabelTop,
		"tabel_jumlah": len(tabel),
		"profiler": map[string]interface{}{
			"jumlah": prof.Jumlah, "lambat": prof.Lambat,
			"rata_ms": prof.RataMs, "max_ms": prof.MaxMs, "total_ms": prof.TotalMs,
		},
		"health": map[string]interface{}{
			"verdict":                shell.VerdictHealth(health, pkAmbangLambat),
			"node":                   health,
			"pasangan_dikonfigurasi": pasangan,
		},
	})
}

// GET /shell/perkakas/profiler — ring query terakhir + agregat.
// Hanya teks SQL (dipendekkan) dan durasi; argumen tidak pernah dicatat.
func PerkakasProfiler(w http.ResponseWriter, r *http.Request) {
	daftar := db.ProfilerDaftar()
	terbaru := daftar
	if len(terbaru) > 25 {
		terbaru = terbaru[len(terbaru)-25:]
	}
	barisan := make([]map[string]interface{}, 0, len(terbaru))
	for i := len(terbaru) - 1; i >= 0; i-- {
		barisan = append(barisan, map[string]interface{}{
			"sql": terbaru[i].SQL, "ms": terbaru[i].Ms,
			"lambat": terbaru[i].Ms >= pkAmbangLambat,
		})
	}
	prof := shell.RingkasQueryStat(shell.TandaiLambat(daftar, pkAmbangLambat))
	OK(w, map[string]interface{}{
		"jumlah": prof.Jumlah, "lambat": prof.Lambat,
		"rata_ms": prof.RataMs, "max_ms": prof.MaxMs, "total_ms": prof.TotalMs,
		"ambang_lambat_ms": pkAmbangLambat,
		"terbaru":          barisan,
	})
}

// ---- 2. RATE LIMITER ---------------------------------------------------

// GET /shell/perkakas/rate?uji= — uji kuota 60/menit per kunci.
func PerkakasRate(w http.ResponseWriter, r *http.Request) {
	kunci := strings.TrimSpace(r.URL.Query().Get("uji"))
	if kunci == "" {
		Err(w, http.StatusBadRequest, "parameter uji wajib diisi (kunci yang diuji)")
		return
	}
	if len(kunci) > 64 {
		kunci = kunci[:64]
	}
	diizinkan, tunggu := pkRate.Izinkan("perkakas:"+kunci, time.Now())
	OK(w, map[string]interface{}{
		"dizinkan": diizinkan, "tunggu_detik": tunggu,
		"batas": 60, "jendela_detik": 60, "kunci": kunci,
	})
}

// ---- 3. PENANGKAP WEBHOOK ----------------------------------------------

// GET /shell/perkakas/webhook — riwayat tangkapan (terbaru dulu).
func PerkakasWebhookDaftar(w http.ResponseWriter, r *http.Request) {
	sumber := pkWebhook.Daftar()
	riwayat := make([]map[string]interface{}, 0, len(sumber))
	for i := len(sumber) - 1; i >= 0; i-- {
		t := sumber[i]
		riwayat = append(riwayat, map[string]interface{}{
			"waktu":  t.Waktu.Format(time.RFC3339),
			"metode": t.Metode,
			"path":   t.Path,
			"header": t.Header,
			"body":   t.Body,
		})
	}
	OK(w, map[string]interface{}{"riwayat": riwayat, "jumlah": len(riwayat), "kapasitas": 50})
}

// POST /shell/perkakas/webhook — tangkap request apa pun yang dikirim
// ke sini (menguji integrasi tanpa layanan luar). Hanya header
// deskriptif yang disimpan — Authorization TIDAK pernah dicatat.
func PerkakasWebhookTangkap(w http.ResponseWriter, r *http.Request) {
	terbaca, err := io.ReadAll(io.LimitReader(r.Body, int64(pkWebhookMaksB)+1))
	if err != nil {
		Err(w, http.StatusBadRequest, "body tidak bisa dibaca: "+err.Error())
		return
	}
	terpotong := len(terbaca) > pkWebhookMaksB
	if terpotong {
		terbaca = terbaca[:pkWebhookMaksB]
	}
	header := map[string]string{}
	for _, k := range []string{"Content-Type", "User-Agent", "X-Webhook-Event", "X-Github-Event", "X-Hub-Signature-256", "X-Delivery"} {
		if v := r.Header.Get(k); v != "" {
			header[k] = v
		}
	}
	isi := string(terbaca)
	if len(isi) > pkWebhookSimpan {
		isi = isi[:pkWebhookSimpan] + "…(dipotong)"
	} else if terpotong {
		isi += "…(dipotong)"
	}
	pkWebhook.Tangkap(shell.WebhookTangkapan{
		Waktu: time.Now(), Metode: r.Method, Path: r.URL.Path,
		Header: header, Body: isi,
	})
	shelAudit(r, "PERKAKAS_WEBHOOK", fmt.Sprintf("metode=%s ukuran=%d", r.Method, len(terbaca)))
	OK(w, map[string]interface{}{
		"tertangkap": true,
		"jumlah":     len(pkWebhook.Daftar()),
		"ukuran":     len(terbaca),
	})
}

// DELETE /shell/perkakas/webhook — kosongkan riwayat.
func PerkakasWebhookKosongkan(w http.ResponseWriter, r *http.Request) {
	sebelum := len(pkWebhook.Daftar())
	pkWebhook.Kosongkan()
	shelAudit(r, "PERKAKAS_WEBHOOK_KOSONG", "dibuang="+strconv.Itoa(sebelum))
	OK(w, map[string]interface{}{"dikosongkan": true, "dibuang": sebelum})
}

// ---- 4. HEARTBEAT CRON -------------------------------------------------

type tubuhHeartbeat struct {
	Nama     string  `json:"nama"`
	PeriodeS float64 `json:"periode_s"`
	GraceS   float64 `json:"grace_s"`
}

func barisHeartbeat(h shell.Heartbeat, kini time.Time) map[string]interface{} {
	down, telat := shell.StatusHeartbeat(h, kini)
	status := "OK"
	if down {
		status = "DOWN"
	}
	return map[string]interface{}{
		"nama":      h.Nama,
		"periode_s": h.Periode.Seconds(),
		"grace_s":   h.Grace.Seconds(),
		"terakhir":  h.Terakhir.Format(time.RFC3339),
		"status":    status,
		"down":      down,
		"telat_s":   telat.Seconds(),
	}
}

// POST /shell/perkakas/heartbeat — daftarkan cron (nama, periode, grace).
func PerkakasHeartbeatDaftar(w http.ResponseWriter, r *http.Request) {
	var t tubuhHeartbeat
	if err := Decode(r, &t); err != nil {
		Err(w, http.StatusBadRequest, "tubuh harus JSON: {\"nama\":..., \"periode_s\":..., \"grace_s\":...}")
		return
	}
	t.Nama = strings.TrimSpace(t.Nama)
	if t.Nama == "" || len(t.Nama) > 64 || strings.ContainsAny(t.Nama, " \t\n/\\") {
		Err(w, http.StatusBadRequest, "nama heartbeat 1-64 karakter tanpa spasi/garis miring")
		return
	}
	if t.PeriodeS < 1 || t.PeriodeS > 7*24*3600 {
		Err(w, http.StatusBadRequest, "periode_s harus 1..604800 detik")
		return
	}
	if t.GraceS < 0 || t.GraceS > t.PeriodeS*10 {
		Err(w, http.StatusBadRequest, "grace_s harus 0..10x periode")
		return
	}
	h := shell.Heartbeat{
		Nama:     t.Nama,
		Periode:  time.Duration(t.PeriodeS * float64(time.Second)),
		Grace:    time.Duration(t.GraceS * float64(time.Second)),
		Terakhir: time.Now(),
	}
	pkHeartbeatMu.Lock()
	_, sudahAda := pkHeartbeat[t.Nama]
	pkHeartbeat[t.Nama] = h
	pkHeartbeatMu.Unlock()

	aksi := "PERKAKAS_HEARTBEAT_DAFTAR"
	if sudahAda {
		aksi = "PERKAKAS_HEARTBEAT_UBAH"
	}
	shelAudit(r, aksi, fmt.Sprintf("nama=%s periode_s=%.0f grace_s=%.0f", t.Nama, t.PeriodeS, t.GraceS))
	OK(w, map[string]interface{}{
		"terdaftar": true,
		"nama":      t.Nama,
		"status":    barisHeartbeat(h, time.Now()),
	})
}

// GET /shell/perkakas/heartbeat — status semua cron terdaftar.
func PerkakasHeartbeatStatus(w http.ResponseWriter, r *http.Request) {
	kini := time.Now()
	pkHeartbeatMu.Lock()
	daftar := make([]shell.Heartbeat, 0, len(pkHeartbeat))
	for _, h := range pkHeartbeat {
		daftar = append(daftar, h)
	}
	pkHeartbeatMu.Unlock()
	sort.Slice(daftar, func(i, j int) bool { return daftar[i].Nama < daftar[j].Nama })
	barisan := make([]map[string]interface{}, 0, len(daftar))
	down := 0
	for _, h := range daftar {
		barisan = append(barisan, barisHeartbeat(h, kini))
		if d, _ := shell.StatusHeartbeat(h, kini); d {
			down++
		}
	}
	OK(w, map[string]interface{}{"heartbeat": barisan, "jumlah": len(barisan), "down": down})
}

// POST /shell/perkakas/heartbeat/{nama}/ping — cron menyapa.
func PerkakasHeartbeatPing(w http.ResponseWriter, r *http.Request) {
	nama := r.PathValue("nama")
	pkHeartbeatMu.Lock()
	h, ada := pkHeartbeat[nama]
	if ada {
		h.Terakhir = time.Now()
		pkHeartbeat[nama] = h
	}
	pkHeartbeatMu.Unlock()
	if !ada {
		Err(w, http.StatusNotFound, "heartbeat belum terdaftar: "+nama)
		return
	}
	OK(w, map[string]interface{}{"nama": nama, "status": barisHeartbeat(h, time.Now())})
}

// ---- 5. EXPORT CSV/JSON (server-side) ----------------------------------

// GET /shell/perkakas/export?tabel=&format= — hanya tabel daftar-putih,
// maksimum 5000 baris, urut kolom pertama menurun. Kolom dibaca dari
// katalog lalu masing-masing dicor ke teks oleh Postgres, jadi tipe apa
// pun (timestamp, boolean, numeric) keluar dengan bentuk yang benar.
func PerkakasExport(w http.ResponseWriter, r *http.Request) {
	if !pkTolakDB(w) {
		return
	}
	q := r.URL.Query()
	tabel := q.Get("tabel")
	if !pkTabelExport[tabel] {
		Err(w, http.StatusBadRequest, "tabel tidak boleh diexport: "+tabel)
		return
	}
	format := strings.ToLower(q.Get("format"))
	if format == "" {
		format = "csv"
	}
	if format != "csv" && format != "json" {
		Err(w, http.StatusBadRequest, "format harus csv atau json")
		return
	}

	ctx, cancel := pkCtx(r, 30*time.Second)
	defer cancel()

	rows, err := db.Pool.Query(ctx, `
		SELECT column_name FROM information_schema.columns
		WHERE table_schema = current_schema() AND table_name = $1
		ORDER BY ordinal_position`, tabel)
	if err != nil {
		Err(w, http.StatusInternalServerError, "gagal membaca kolom tabel: "+err.Error())
		return
	}
	var kolom []string
	for rows.Next() {
		var k string
		if err := rows.Scan(&k); err == nil {
			kolom = append(kolom, k)
		}
	}
	rows.Close()
	if len(kolom) == 0 {
		Err(w, http.StatusNotFound, "tabel tidak ditemukan: "+tabel)
		return
	}

	pilihan := make([]string, 0, len(kolom))
	for _, k := range kolom {
		pilihan = append(pilihan, kutipIdent(k)+`::text AS `+kutipIdent(k))
	}
	sql := "SELECT " + strings.Join(pilihan, ", ") + " FROM " + kutipIdent(tabel) +
		" ORDER BY 1 DESC LIMIT " + strconv.Itoa(pkBatasExport+1)
	barisan, err := db.Pool.Query(ctx, sql)
	if err != nil {
		Err(w, http.StatusInternalServerError, "gagal membaca tabel: "+err.Error())
		return
	}
	defer barisan.Close()

	kolomHasil := make([]string, 0, len(barisan.FieldDescriptions()))
	for _, fd := range barisan.FieldDescriptions() {
		kolomHasil = append(kolomHasil, fd.Name)
	}
	baris := make([]map[string]interface{}, 0, 512)
	for barisan.Next() {
		nilai, err := barisan.Values()
		if err != nil {
			continue
		}
		b := make(map[string]interface{}, len(nilai))
		for i, v := range nilai {
			if i >= len(kolomHasil) {
				continue
			}
			teks := ""
			if s, ok := v.(string); ok {
				teks = s
			}
			b[kolomHasil[i]] = teks
		}
		baris = append(baris, b)
	}
	dipotong := false
	if len(baris) > pkBatasExport {
		baris = baris[:pkBatasExport]
		dipotong = true
	}

	shelAudit(r, "PERKAKAS_EXPORT", fmt.Sprintf("tabel=%s format=%s baris=%d", tabel, format, len(baris)))

	if format == "json" {
		OK(w, map[string]interface{}{
			"tabel": tabel, "kolom": kolomHasil, "baris": baris,
			"jumlah": len(baris), "dipotong": dipotong,
		})
		return
	}
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="`+tabel+`.csv"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(shell.BuatCSV(kolomHasil, baris)))
}

// ---- 6. ROTASI KUNCI API (overlap 7 hari) ------------------------------

// POST /shell/perkakas/kunci — terbitkan kunci internal baru. Nilai
// kunci dikembalikan SATU KALI ini saja; server hanya menyimpan hash.
// Kunci terbitan sebelumnya tetap sah sampai masa overlapnya habis;
// INTERNAL_API_KEY dari env selalu sah dan tidak tersentuh.
func PerkakasKunciRotasi(w http.ResponseWriter, r *http.Request) {
	nilai, info, sah, err := auth.TerbitkanKunciInternal(time.Now())
	if err != nil {
		Err(w, http.StatusInternalServerError, "kunci baru gagal diterbitkan: "+err.Error())
		return
	}
	// Nilai kunci TIDAK masuk jejak audit — hanya label + jumlah.
	shelAudit(r, "PERKAKAS_KUNCI_ROTASI", fmt.Sprintf("label=%s sah=%d", info.Label, sah))
	OK(w, map[string]interface{}{
		"kunci":        nilai,
		"label":        info.Label,
		"terbit":       info.Terbit.Format(time.RFC3339),
		"kadaluarsa":   info.Kadaluarsa.Format(time.RFC3339),
		"aktif":        sah,
		"overlap_hari": int(auth.OverlapKunciInternal / (24 * time.Hour)),
	})
}

// GET /shell/perkakas/kunci — metadata kunci terbitan (tanpa nilai).
func PerkakasKunciDaftar(w http.ResponseWriter, r *http.Request) {
	daftar := auth.DaftarKunciInternal(time.Now())
	OK(w, map[string]interface{}{
		"kunci":         daftar,
		"jumlah":        len(daftar),
		"env_terpasang": config.InternalAPIKey() != "",
	})
}

// ---- 7. MODE MAINTENANCE -----------------------------------------------

type tubuhMaintenance struct {
	Aktif bool   `json:"aktif"`
	Pesan string `json:"pesan"`
}

func statusMaintenance() map[string]interface{} {
	aktif, pesan, izin := shell.StatusMaintenanceSekarang()
	return map[string]interface{}{"aktif": aktif, "pesan": pesan, "peran_izin": izin}
}

// PUT /shell/perkakas/maintenance — saklar global: saat aktif pemilik
// & kasir menerima 503 + pesan, hanya DEVELOPER lewat. Tidak persist:
// hilang saat backend restart.
func PerkakasMaintenanceSet(w http.ResponseWriter, r *http.Request) {
	var t tubuhMaintenance
	if err := Decode(r, &t); err != nil {
		Err(w, http.StatusBadRequest, "tubuh harus JSON: {\"aktif\":true|false, \"pesan\":\"...\"}")
		return
	}
	t.Pesan = strings.TrimSpace(t.Pesan)
	if len(t.Pesan) > 200 {
		t.Pesan = t.Pesan[:200]
	}
	shell.SetMaintenance(t.Aktif, t.Pesan)
	aksi := "PERKAKAS_MAINTENANCE_OFF"
	if t.Aktif {
		aksi = "PERKAKAS_MAINTENANCE_ON"
	}
	shelAudit(r, aksi, "pesan="+t.Pesan)
	OK(w, statusMaintenance())
}

// GET /shell/perkakas/maintenance — status saklar.
func PerkakasMaintenanceStatus(w http.ResponseWriter, r *http.Request) {
	OK(w, statusMaintenance())
}

// ---- 8. LEVEL LOG DINAMIS ----------------------------------------------

type tubuhLogLevel struct {
	Level string `json:"level"`
}

// PUT /shell/perkakas/loglevel — DEBUG/INFO = semua, WARN = WARN+ERROR,
// ERROR = hanya ERROR. Berlaku seketika untuk console + berkas log;
// tidak persist (kembali ke INFO saat restart).
func PerkakasLogLevelSet(w http.ResponseWriter, r *http.Request) {
	var t tubuhLogLevel
	if err := Decode(r, &t); err != nil {
		Err(w, http.StatusBadRequest, "tubuh harus JSON: {\"level\":\"DEBUG|INFO|WARN|ERROR\"}")
		return
	}
	level := strings.ToUpper(strings.TrimSpace(t.Level))
	switch level {
	case "DEBUG", "INFO", "WARN", "ERROR":
	default:
		Err(w, http.StatusBadRequest, "level harus DEBUG, INFO, WARN, atau ERROR")
		return
	}
	ambang := logger.LevelInfo
	switch shell.ParseLevelLog(level) {
	case shell.LevelWarn:
		ambang = logger.LevelWarn
	case shell.LevelError:
		ambang = logger.LevelError
	}
	logger.SetAmbang(ambang)
	pkLevelMu.Lock()
	pkLevelDiminta = level
	pkLevelMu.Unlock()
	shelAudit(r, "PERKAKAS_LOGLEVEL", "level="+level)
	OK(w, map[string]interface{}{"level": level, "ambang": string(logger.Ambang())})
}

// GET /shell/perkakas/loglevel
func PerkakasLogLevel(w http.ResponseWriter, r *http.Request) {
	pkLevelMu.Lock()
	level := pkLevelDiminta
	pkLevelMu.Unlock()
	OK(w, map[string]interface{}{"level": level, "ambang": string(logger.Ambang())})
}

// ---- 9. SWEEP SESI KEDALUWARSA -----------------------------------------

// POST /shell/perkakas/sesi-sweep — hapus baris sesi yang sudah
// kedaluwarsa atau dicabut. Sesi aktif tidak tersentuh.
func PerkakasSesiSweep(w http.ResponseWriter, r *http.Request) {
	if !pkTolakDB(w) {
		return
	}
	ctx, cancel := pkCtx(r, 10*time.Second)
	defer cancel()
	ct, err := db.Pool.Exec(ctx,
		`DELETE FROM sessions WHERE expires_at <= NOW() OR revoked_at IS NOT NULL`)
	if err != nil {
		Err(w, http.StatusInternalServerError, "sapu sesi gagal: "+err.Error())
		return
	}
	var tersisa int64
	_ = db.Pool.QueryRow(ctx,
		`SELECT COUNT(*) FROM sessions WHERE revoked_at IS NULL AND expires_at > NOW()`).Scan(&tersisa)
	shelAudit(r, "PERKAKAS_SESI_SWEEP", "disapu="+strconv.FormatInt(ct.RowsAffected(), 10))
	OK(w, map[string]interface{}{"disapu": ct.RowsAffected(), "tersisa": tersisa})
}

// ---- 10. VALIDASI ENV (tanpa menampilkan nilai) ------------------------

// GET /shell/perkakas/env — temuan aturan (wajib/angka/default lunak).
// Nilai env — apalagi rahasia — TIDAK pernah ikut respons; hanya
// penanda "terisi/tidak" per kunci.
func PerkakasEnv(w http.ResponseWriter, r *http.Request) {
	env := map[string]string{}
	terisi := map[string]bool{}
	for _, k := range []string{"DATABASE_URL", "JWT_SECRET", "PORT", "JWT_EXPIRES_H"} {
		v := os.Getenv(k)
		env[k] = v
		terisi[k] = strings.TrimSpace(v) != ""
	}
	temuan := shell.ValidasiEnv(env)
	barisan := make([]map[string]interface{}, 0, len(temuan))
	for _, t := range temuan {
		barisan = append(barisan, map[string]interface{}{"kunci": t.Kunci, "masalah": t.Masalah})
	}
	OK(w, map[string]interface{}{
		"temuan": barisan,
		"jumlah": len(barisan),
		"sehat":  len(barisan) == 0,
		"terisi": terisi,
	})
}

// ---- 11. PEMBANDING SKEMA (drift) --------------------------------------

// GET /shell/perkakas/skema — kolom di DB vs kolom menurut DDL kode.
func PerkakasSkema(w http.ResponseWriter, r *http.Request) {
	if !pkTolakDB(w) {
		return
	}
	ctx, cancel := pkCtx(r, 10*time.Second)
	defer cancel()
	rows, err := db.Pool.Query(ctx, `
		SELECT table_name, column_name FROM information_schema.columns
		WHERE table_schema = current_schema()
		ORDER BY table_name, ordinal_position`)
	if err != nil {
		Err(w, http.StatusInternalServerError, "gagal membaca skema: "+err.Error())
		return
	}
	defer rows.Close()
	aktual := map[string][]string{}
	for rows.Next() {
		var t, k string
		if err := rows.Scan(&t, &k); err == nil {
			aktual[t] = append(aktual[t], k)
		}
	}
	ekspektasi := schema.KolomDiharapkan()
	beda := shell.BandingkanSkema(aktual, ekspektasi)
	barisan := make([]map[string]interface{}, 0, len(beda))
	for _, b := range beda {
		barisan = append(barisan, map[string]interface{}{
			"tabel": b.Tabel, "kolom": b.Kolom, "masalah": b.Masalah,
		})
	}
	OK(w, map[string]interface{}{
		"beda":             barisan,
		"jumlah":           len(barisan),
		"cocok":            len(barisan) == 0,
		"tabel_diharapkan": len(ekspektasi),
		"tabel_di_db":      len(aktual),
	})
}

// ---- 12. PENCARIAN AUDIT -----------------------------------------------

// GET /shell/perkakas/audit?aksi=&user_id=&dari=&sampai= — 500 baris
// terakhir disaring logika murni CariAudit (subkasus aksi, user, rentang).
func PerkakasAudit(w http.ResponseWriter, r *http.Request) {
	if !pkTolakDB(w) {
		return
	}
	q := r.URL.Query()
	aksi := strings.TrimSpace(q.Get("aksi"))
	userID, _ := strconv.ParseInt(strings.TrimSpace(q.Get("user_id")), 10, 64)
	dari := strings.TrimSpace(q.Get("dari"))
	sampai := strings.TrimSpace(q.Get("sampai"))

	ctx, cancel := pkCtx(r, 10*time.Second)
	defer cancel()
	rows, err := db.Pool.Query(ctx, `
		SELECT a.id, a.user_id, COALESCE(u.name, ''), a.action, a.created_at, a.detail
		FROM audit_logs a
		LEFT JOIN users u ON u.id = a.user_id
		WHERE ($1 = '' OR a.action ILIKE $2)
		ORDER BY a.id DESC
		LIMIT 500`, aksi, "%"+aksi+"%")
	if err != nil {
		Err(w, http.StatusInternalServerError, "gagal membaca audit: "+err.Error())
		return
	}
	defer rows.Close()
	var daftar []shell.BarisAudit
	for rows.Next() {
		var b shell.BarisAudit
		if err := rows.Scan(&b.ID, &b.UserID, &b.Nama, &b.Aksi, &b.Waktu, &b.Detail); err != nil {
			continue
		}
		daftar = append(daftar, b)
	}
	hasil := shell.CariAudit(daftar, userID, aksi, dari, sampai)
	barisan := make([]map[string]interface{}, 0, len(hasil))
	for _, b := range hasil {
		barisan = append(barisan, map[string]interface{}{
			"id": b.ID, "user_id": b.UserID, "nama": b.Nama, "aksi": b.Aksi,
			"waktu": b.Waktu.Format(time.RFC3339), "detail": b.Detail,
		})
	}
	OK(w, map[string]interface{}{"audit": barisan, "jumlah": len(barisan)})
}

// ---- 13. BENDERA FITUR -------------------------------------------------

type tubuhBendera struct {
	Fitur string `json:"fitur"`
	Scope string `json:"scope"`
	Nyala bool   `json:"nyala"`
}

// PUT /shell/perkakas/bendera — nyalakan/matikan fitur per scope
// (in-memory; percobaan dari konsol, bukan pengganti tabel flags).
func PerkakasBenderaSet(w http.ResponseWriter, r *http.Request) {
	var t tubuhBendera
	if err := Decode(r, &t); err != nil {
		Err(w, http.StatusBadRequest, "tubuh harus JSON: {\"fitur\":..., \"scope\":..., \"nyala\":true|false}")
		return
	}
	t.Fitur = strings.TrimSpace(t.Fitur)
	if t.Fitur == "" || len(t.Fitur) > 64 {
		Err(w, http.StatusBadRequest, "nama fitur 1-64 karakter")
		return
	}
	t.Scope = strings.TrimSpace(t.Scope)
	if t.Scope == "" {
		t.Scope = "global"
	}
	if len(t.Scope) > 64 {
		t.Scope = t.Scope[:64]
	}
	pkBendera.Set(t.Fitur, t.Scope, t.Nyala)
	shelAudit(r, "PERKAKAS_BENDERA", fmt.Sprintf("fitur=%s scope=%s nyala=%t", t.Fitur, t.Scope, t.Nyala))
	OK(w, map[string]interface{}{
		"fitur": t.Fitur, "scope": t.Scope,
		"nyala": pkBendera.Resolusi(t.Fitur, t.Scope, false),
	})
}

// GET /shell/perkakas/bendera?fitur=&scope= — resolusi bendera.
func PerkakasBenderaBaca(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	fitur := strings.TrimSpace(q.Get("fitur"))
	scope := strings.TrimSpace(q.Get("scope"))
	if fitur == "" {
		Err(w, http.StatusBadRequest, "parameter fitur wajib diisi")
		return
	}
	if scope == "" {
		scope = "global"
	}
	OK(w, map[string]interface{}{
		"fitur": fitur, "scope": scope,
		"nyala": pkBendera.Resolusi(fitur, scope, false),
	})
}

// ---- 14. IDEMPOTEN -----------------------------------------------------

// POST /shell/perkakas/idempoten?kunci= — klaim kunci aksi. Klaim
// pertama 200; ulangan dalam 10 menit ditolak 409 (dobel klik aman).
func PerkakasIdempoten(w http.ResponseWriter, r *http.Request) {
	kunci := strings.TrimSpace(r.URL.Query().Get("kunci"))
	if kunci == "" || len(kunci) > 128 {
		Err(w, http.StatusBadRequest, "parameter kunci wajib diisi (maks 128 karakter)")
		return
	}
	if !pkIdempoten.Klaim(kunci, time.Now()) {
		JSON(w, http.StatusConflict, Envelope{Success: false,
			Error: &APIError{Message: "kunci sudah diklaim dalam 10 menit terakhir"}})
		return
	}
	OK(w, map[string]interface{}{"diklaim": true, "kunci": kunci, "ttl_detik": 600})
}
