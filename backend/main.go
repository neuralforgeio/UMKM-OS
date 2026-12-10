package main

import (
	"context"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	// Data zona waktu tertanam di dalam binary: TZ=Asia/Jakarta
	// (dipasang docker-compose) tetap berfungsi di image runtime
	// minimal yang tidak membawa paket tzdata. Karena itu pula
	// "hari ini" di laporan mengikuti WIB, bukan UTC container.
	_ "time/tzdata"

	"github.com/go-chi/chi/v5"

	"github.com/neuralforgeio/internal/ai"
	"github.com/neuralforgeio/internal/backup"
	"github.com/neuralforgeio/internal/config"
	"github.com/neuralforgeio/internal/db"
	"github.com/neuralforgeio/internal/handler"
	"github.com/neuralforgeio/internal/logger"
	"github.com/neuralforgeio/internal/middleware"
)

func main() {
	logger.Success("=== UMKM-OS Backend API v%s ===", config.AppVersion)
	logger.Info("Mode development lokal — log harian aktif")

	db.Connect()

	// ERA GO MURNI: OSCAR (asisten AI), AI Developer, dan ramalan
	// statistik kini hidup di proses ini — pengganti layanan Python
	// yang dihapus. PasangAssistant membaca konfigurasi LLM (env +
	// volume aidata), memasang batas laju + cache, dan menyiapkan
	// store Mode Developer (PIN + laporan proaktif).
	handler.PasangAssistant()

	// Pelaporan PROAKTIF AI Developer (loop latar belakang tiap
	// interval; saklar darurat OSCAR_DEV_PROACTIVE=0).
	devStop := make(chan struct{})
	defer close(devStop)
	go ai.Dev.ProactiveLoop(devStop)

	// SALINAN DATABASE + CADANGAN OTOMATIS (run-7): satu kanal berhenti
	// untuk semua loop latar. Sinkron balik disuntik dari sini supaya
	// paket db tidak mengimpor paket backup (dependensi melingkar).
	// DATABASE_REPLICA_URL kosong = mode satu-node: PasangSalinan langsung
	// pulang tanpa loop kesehatan, cadangan tetap jalan.
	berhenti := make(chan struct{})
	defer close(berhenti)
	db.PasangSinkron(sinkronBalikAman)
	db.PasangSalinan(berhenti, config.DatabaseReplicaURL())
	go loopCadanganOtomatis(berhenti,
		time.Duration(config.BackupIntervalSeconds())*time.Second)

	r := chi.NewRouter()

	// Middleware global.
	// URUTAN PENTING: Logger paling luar supaya SEMUA request tercatat,
	// termasuk yang panic, 404, atau ditolak auth.
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.CORS)
	r.Use(middleware.JSON)

	// Public (tanpa login)
	r.Get("/health", handler.Health)

	r.Route("/api/v1", func(api chi.Router) {
		api.Get("/version", handler.Version)
		api.Post("/auth/login", handler.Login)
		// OAuth Login hanya boleh dipanggil oleh server frontend. Browser tidak boleh mengakses endpoint ini secara langsung
		api.Group(func(oAuthAPI chi.Router) {
			oAuthAPI.Use(middleware.RequireInternalKey)
			oAuthAPI.Post("/auth/oauth/login", handler.OAuthLogin)
		})

		// ERA GO MURNI — pintu OSCAR + ramalan untuk gateway
		// frontend Next.js (X-Internal-Key; kontrak JSON sama
		// persis dengan era ml-service supaya lib/assistant.ts
		// dan lib/forecast.ts tidak berubah bentuk panggilannya).
		api.Group(func(gw chi.Router) {
			gw.Use(middleware.RequireInternalKey)

			gw.Post("/assistant/chat", handler.AssistantChat)
			gw.Get("/assistant/history", handler.AssistantHistory)
			gw.Get("/assistant/llm-config", handler.GetLlmConfig)
			gw.Put("/assistant/llm-config", handler.PutLlmConfig)
			gw.Post("/assistant/llm-selftest", handler.LlmSelftest)

			gw.Get("/forecast/revenue", handler.ForecastRevenue)
			gw.Get("/forecast/products", handler.ForecastProducts)
		})

		// Status asisten PUBLIK tanpa key (kejujuran status lebih
		// berguna daripada menyembunyikannya) + laporan AI
		// Developer ber-PIN — dibuka langsung dari browser
		// developer, PIN adalah kuncinya.
		api.Get("/assistant/status", handler.AssistantStatus)
		api.Get("/assistant/oscar-developer-report", handler.OscarDeveloperReport)
		api.Get("/assistant/oscar-developer-report/run", handler.OscarDeveloperReportRun)

		// Foto produk: publik — struk & POS memuatnya via tag <img>
		// yang tidak bisa membawa header Authorization.
		api.Get("/images/{id}", handler.ServeImage)

		// Struk publik (v1.3.0): pembeli membuka QR dari HP TANPA login.
		// Nomor struk = alamat baca; kode klaim 8 karakter = kunci
		// interaksi (konfirmasi/bantah hanya lewat kode klaim).
		api.Get("/public/receipt/{code}", handler.PublicReceipt)
		api.Post("/public/receipt/{code}/confirm", handler.PublicConfirm)
		api.Post("/public/receipt/{code}/dispute", handler.PublicDispute)

		// Logo outlet (v1.4.0): publik — halaman & struk memuatnya
		// lewat tag <img> yang tidak bisa membawa Authorization.
		api.Get("/outlets/{id}/logo", handler.ServeOutletLogo)

		// Butuh login (OWNER, CASHIER, DEVELOPER)
		api.Group(func(priv chi.Router) {
			priv.Use(middleware.RequireAuth)

			priv.Get("/auth/me", handler.Me)
			priv.Post("/auth/change-password", handler.ChangePassword)
			priv.Group(func(oauthPrivate chi.Router) {
				oauthPrivate.Use(middleware.RequireInternalKey)

				oauthPrivate.Get(
					"/auth/oauth/identities",
					handler.ListOAuthIdentities,
				)

				oauthPrivate.Post(
					"/auth/oauth/link",
					handler.LinkOAuthIdentity,
				)

				oauthPrivate.Delete(
					"/auth/oauth/link",
					handler.UnlinkOAuthIdentity,
				)
			})
			// v2.7.4: GET /auth/switch-accounts DICABUT — daftar
			// ganti akun kembali LOKAL per perangkat (laporan
			// pemilik v1.1.9: hanya akun yang pernah login di
			// perangkat ini dan belum di-logout yang boleh tampil;
			// daftar server memunculkan semua akun warung dan
			// membuat menu menjulur ke bawah).

			// Profil mandiri (v1.7.0): semua peran mengelola
			// nama/email/foto akunnya SENDIRI. Terpisah dari
			// PUT /users/{id} konsol — pintu ini hanya bisa
			// menyentuh baris pemanggil, jadi developer pun
			// aman mengubah profilnya tanpa pintu eskalasi.
			priv.Put("/me", handler.UpdateMe)
			priv.Post("/me/photo", handler.UploadMyPhoto)
			priv.Delete("/me/photo", handler.DeleteMyPhoto)

			// Foto profil PEMANGGIL (v1.7.0): butuh Bearer token
			// karena foto wajah staf bersifat pribadi — frontend
			// mem-proxynya lewat route /api/user/photo.
			priv.Get("/me/photo", handler.ServeMyPhoto)

			// Outlet konteks pemanggil (v1.5.0): satu pintu identitas
			// outlet untuk semua peran — frontend berhenti memakai fallback
			// prisma.findFirst era single-outlet.
			priv.Get("/my/outlet", handler.MyOutlet)

			priv.Get("/products", handler.ListProducts)
			priv.Get("/products/{id}", handler.GetProduct)

			priv.Post("/transactions", handler.CreateTransaction)
			priv.Get("/transactions", handler.ListTransactions)
			priv.Get("/transactions/{id}", handler.GetTransaction)

			// Serah terima (v1.3.0): antrean penyajian + aksi staf
			// (OWNER / CASHIER / DEVELOPER — semua peran yang jualan).
			priv.Get("/queue", handler.ServeQueue)
			priv.Post("/transactions/{id}/serve", handler.MarkServed)
			priv.Post("/transactions/{id}/confirm", handler.ConfirmHandover)
			priv.Post("/transactions/{id}/claim", handler.ClaimDelivered)

			// Konsol verifikasi (v1.6.0): statistik hari ini +
			// pencarian struk outlet-wide — kasir boleh mencari
			// struk kasir lain di shiftnya (bukan hanya miliknya).
			priv.Get("/verify/today", handler.VerifyToday)
			priv.Get("/verify/lookup", handler.VerifyLookup)

			priv.Get("/reports/dashboard", handler.Dashboard)

			// Perkakas kasir (v1.9.0): parkir transek, split bill,
			// validasi diskon/keranjang, struk digital, quick keys,
			// scan barcode. Dipanggil panel POS lewat proxy /api/go
			// dengan token KASIR — karena itu di grup ini (semua
			// peran ter-login), bukan grup owner/mgr.
			priv.Route("/kasir", func(ks chi.Router) {
				ks.Post("/parkir", handler.KasirParkirSimpan)
				ks.Get("/parkir", handler.KasirParkirDaftar)
				ks.Delete("/parkir/{id}", handler.KasirParkirAmbil)
				ks.Post("/split-bill", handler.KasirSplitBill)
				ks.Post("/diskon-validasi", handler.KasirDiskonValidasi)
				ks.Post("/validasi-keranjang", handler.KasirValidasiKeranjang)
				ks.Get("/struk-digital", handler.KasirStrukDigital)
				ks.Get("/quick-keys", handler.KasirQuickKeys)
				ks.Get("/barcode/{kode}", handler.KasirBarcodeLookup)
			})
		})

		// Khusus OWNER & DEVELOPER (era pra-multi-outlet — 1.1.0
		// akan memisahkan developer bersama konsep outlet).
		api.Group(func(mgr chi.Router) {
			mgr.Use(middleware.RequireAuth)
			mgr.Use(middleware.RequireRoleIn("OWNER", "DEVELOPER"))

			mgr.Get("/users", handler.ListUsers)
			mgr.Post("/users", handler.CreateUser)
			mgr.Put("/users/{id}", handler.UpdateUser)
			mgr.Delete("/users/{id}", handler.DeleteUser)

			// Outlet (v1.4.0): identitas warung milik Go — dibaca
			// konsol dev, form akun, dan pengaturan outlet.
			mgr.Get("/outlets", handler.ListOutlets)
			mgr.Get("/outlets/{id}", handler.GetOutlet)
			mgr.Put("/outlets/{id}", handler.UpdateOutlet)
			mgr.Post("/outlets/{id}/logo", handler.UploadOutletLogo)
			mgr.Delete("/outlets/{id}/logo", handler.DeleteOutletLogo)

			mgr.Post("/products", handler.CreateProduct)
			mgr.Put("/products/{id}", handler.UpdateProduct)
			mgr.Delete("/products/{id}", handler.DeleteProduct)
			mgr.Put("/products/{id}/active", handler.SetProductActive)
			mgr.Post("/products/{id}/stock", handler.AdjustStock)
			mgr.Post("/products/{id}/images", handler.AddProductImage)

			mgr.Delete("/images/{id}", handler.DeleteImage)
			mgr.Put("/images/{id}/thumb", handler.SetImageThumb)
			mgr.Put("/images/{id}/move", handler.MoveImage)

			mgr.Get("/stock-movements", handler.ListStockMovements)

			mgr.Get("/reports/sales", handler.SalesReport)
			mgr.Get("/reports/top-products", handler.TopProducts)
			mgr.Get("/reports/low-stock", handler.LowStock)
			mgr.Get("/reports/profit", handler.Profit)

			// Statistik lintas outlet (v1.5.0) untuk kartu konsol developer.
			mgr.Get("/reports/by-outlet", handler.ReportByOutlet)

			// Refund (v1.3.0): aksi paling sensitif — uang kembali +
			// stok naik; hanya OWNER / DEVELOPER, atomik, berjejak.
			mgr.Post("/transactions/{id}/refund", handler.RefundTransaction)

			// Log sistem (untuk dibaca di frontend nanti)
			mgr.Get("/logs", handler.ListLogFiles)
			mgr.Get("/logs/{date}", handler.ReadLogFile)

			// Jejak audit (v1.4.0 developer; v1.6.0 owner ikut
			// membaca — ter-scope paksa ke outletnya untuk export
			// spreadsheet dari Pengaturan).
			mgr.Get("/audit-logs", handler.ListAuditLogs)

			// Cadangan & failover database (v2.2.0): halaman Pengaturan
			// PEMILIK memanggil ini dengan token sesi OWNER (server
			// action backup-actions.ts), jadi pintunya di grup ini.
			// Nama jalur = persis yang dipanggil frontend; unduh berkas
			// cadangan tetap dikunci DEVELOPER di dalam handler.
			mgr.Get("/admin/db-status", handler.DbStatus)
			mgr.Post("/admin/db/failover", handler.DbFailover)
			mgr.Get("/admin/backup", handler.BackupList)
			mgr.Post("/admin/backup/run", handler.BackupRun)
			mgr.Post("/admin/backup/{nama}/restore", handler.BackupRestore)
			mgr.Get("/admin/backup/{nama}/download", handler.BackupDownload)

			// Laporan pemilik (v1.9.0): analitik, stok/margin, kas
			// laci, pelanggan, opname. Outlet dibatasi ke outlet
			// pemanggil di dalam handler (resolveScopeOutlet).
			mgr.Route("/owner", func(ow chi.Router) {
				ow.Get("/analitik", handler.OwnerAnalitik)
				ow.Get("/stok", handler.OwnerStok)
				ow.Get("/kas", handler.OwnerKas)
				ow.Post("/kas-catat", handler.OwnerKasCatat)
				ow.Get("/pelanggan", handler.OwnerPelanggan)
				ow.Post("/opname", handler.OwnerOpname)
			})
		})

		// Khusus DEVELOPER (v1.4.0): membuat outlet dan jejak masuk/keluar
		// mode maintenance. Query audit log pindah ke grup mgr sejak
		// v1.6.0 (owner ikut membaca, ter-scope ke outletnya).
		api.Group(func(dev chi.Router) {
			dev.Use(middleware.RequireAuth)
			dev.Use(middleware.RequireRoleIn("DEVELOPER"))

			// Konsol shell (v2.2.0): berkas, env, perintah, jaringan,
			// proses, server — lihat handler/shell.go (keamanan: blocklist
			// SSRF, mask nilai rahasia, audit tiap aksi).
			dev.Route("/shell", func(sh chi.Router) {
				sh.Get("/fs", handler.ShellFsLs)
				sh.Post("/fs", handler.ShellFsTulis)
				sh.Get("/fs/cat", handler.ShellFsCat)
				sh.Get("/fs/unduh", handler.ShellFsUnduh)
				sh.Post("/fs/hapus", handler.ShellFsHapus)
				sh.Post("/fs/ganti-nama", handler.ShellFsGantiNama)
				sh.Get("/env", handler.ShellEnv)
				sh.Post("/cmd", handler.ShellCmdJalankan)
				sh.Get("/cmd", handler.ShellCmdDaftar)
				sh.Get("/cmd/sejarah", handler.ShellCmdSejarah)
				sh.Get("/cmd/tersedia", handler.ShellCmdTersedia)
				sh.Post("/cmd/validasi", handler.ShellCmdValidasi)
				sh.Post("/cmd/interupsi", handler.ShellCmdInterupsi)
				sh.Get("/net/saran", handler.ShellNetSaran)
				sh.Post("/net/http", handler.ShellNetHttp)
				sh.Post("/net/ping", handler.ShellNetPing)
				sh.Get("/proc", handler.ShellProcList)
				sh.Post("/proc/sinyal", handler.ShellProcSinyal)
				sh.Get("/server/status", handler.ShellServerStatus)
				sh.Get("/server/kesehatan", handler.ShellServerKesehatan)
				sh.Post("/server/matikan", handler.ShellServerMatikan)
				sh.Get("/server/prediksi", handler.ShellServerPrediksi)

				// Tab Perkakas (v1.9.0): 23 pintu untuk 20 alat —
				// logika murni di internal/shell/devtools.go, jembatan
				// HTTP di handler/perkakas.go.
				sh.Route("/perkakas", func(pk chi.Router) {
					pk.Get("/ikhtisar", handler.PerkakasIkhtisar)
					pk.Get("/profiler", handler.PerkakasProfiler)
					pk.Get("/rate", handler.PerkakasRate)
					pk.Get("/webhook", handler.PerkakasWebhookDaftar)
					pk.Post("/webhook", handler.PerkakasWebhookTangkap)
					pk.Delete("/webhook", handler.PerkakasWebhookKosongkan)
					pk.Post("/heartbeat", handler.PerkakasHeartbeatDaftar)
					pk.Get("/heartbeat", handler.PerkakasHeartbeatStatus)
					pk.Post("/heartbeat/{nama}/ping", handler.PerkakasHeartbeatPing)
					pk.Get("/export", handler.PerkakasExport)
					pk.Post("/kunci", handler.PerkakasKunciRotasi)
					pk.Get("/kunci", handler.PerkakasKunciDaftar)
					pk.Put("/maintenance", handler.PerkakasMaintenanceSet)
					pk.Get("/maintenance", handler.PerkakasMaintenanceStatus)
					pk.Put("/loglevel", handler.PerkakasLogLevelSet)
					pk.Get("/loglevel", handler.PerkakasLogLevel)
					pk.Post("/sesi-sweep", handler.PerkakasSesiSweep)
					pk.Get("/env", handler.PerkakasEnv)
					pk.Get("/skema", handler.PerkakasSkema)
					pk.Get("/audit", handler.PerkakasAudit)
					pk.Put("/bendera", handler.PerkakasBenderaSet)
					pk.Get("/bendera", handler.PerkakasBenderaBaca)
					pk.Post("/idempoten", handler.PerkakasIdempoten)
				})
			})

			// Gerbang Developer (v2.2.0): sesi login, bendera (flags),
			// pengaturan terdaftar, konsol SQL hanya-baca, potret
			// kesehatan, metrik. Nama jalur = persis yang dipanggil
			// halaman /dev/* (goFetch + proxy /api/go).
			dev.Get("/admin/sessions", handler.ListSessions)
			dev.Delete("/admin/sessions/{sid}", handler.RevokeSession)
			dev.Get("/admin/flags", handler.ListFlags)
			dev.Put("/admin/flags", handler.PutFlag)
			dev.Get("/admin/settings", handler.ListSettings)
			dev.Put("/admin/settings", handler.PutSetting)
			dev.Post("/admin/sql", handler.SqlConsole)
			dev.Get("/admin/health", handler.SystemHealth)
			dev.Get("/admin/metrics", handler.SystemMetrics)

			dev.Post("/outlets", handler.CreateOutlet)
			dev.Post("/outlets/{id}/maintenance-session", handler.EnterMaintenanceSession)
			dev.Delete("/outlets/{id}/maintenance-session", handler.ExitMaintenanceSession)
		})
	})

	addr := ":" + config.Port()
	srv := &http.Server{
		Addr:              addr,
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
	}

	// Server jalan di background supaya main() bisa mendengarkan sinyal berhenti.
	errCh := make(chan error, 1)
	go func() {
		logger.Success("Server jalan di http://localhost%s", addr)
		logger.Info("Log harian tersimpan otomatis di folder %s/ (file .log + .csv per hari)", logger.Dir())
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			errCh <- err
		}
	}()

	// Tunggu: Ctrl+C / sinyal berhenti, ATAU error fatal saat start.
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, os.Interrupt, syscall.SIGTERM)

	select {
	case err := <-errCh:
		logger.Error("Server gagal jalan: %v", err)
		logger.Close()
		os.Exit(1)
	case <-quit:
	}

	// ===== GRACEFUL SHUTDOWN =====
	// Ctrl+C ditangkap di sini — server tidak lagi mati paksa,
	// jadi tidak ada lagi "exit status 0xc000013a".
	logger.Warn("Sinyal berhenti diterima — menutup server dengan rapi...")

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		logger.Error("Proses shutdown tidak sempurna: %v", err)
	} else {
		logger.Success("Semua koneksi HTTP sudah ditutup")
	}

	if db.Pool != nil {
		db.Pool.Close()
		logger.Success("Koneksi database ditutup")
	}

	logger.Success("Server berhenti dengan rapi (clean shutdown). Terima kasih, sampai jumpa!")
	logger.Close()
}

// ---- salinan database + cadangan otomatis (loop latar, dipasang main) ----

// jedaCadanganPertama: cadangan otomatis PERTAMA tidak menunggu satu
// interval penuh (default 1 jam). Dua alasan: pemilik baru selesai
// memasang langsung punya berkas cadangan, dan dbkeep mengisi salinan
// yang masih kosong dari berkas cadangan TERBARU — jadi jendela "salinan
// belum berisi" setelah pasang baru tertutup dalam hitungan menit, bukan
// satu jam.
const jedaCadanganPertama = 45 * time.Second

// sinkronBalikAman: callback db.PasangSinkron — pulangkan zaman-salinan
// ke pusat (dump node aktif -> terapkan ke pusat). Terkunci di sisi db
// (sinkronMu); tenggat 10 menit sama dengan pemulihan manual.
func sinkronBalikAman(dari, ke string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	return backup.SinkronBalik(ctx, dari, ke)
}

// loopCadanganOtomatis: cadangan berkala dari NODE AKTIF saat itu —
// bukan URL yang dibekukan saat boot, karena node aktif berganti saat
// failover (backup.Loop memakai URL tetap, jadi loop ini dipasang di
// sini). interval <= 0 = mati.
func loopCadanganOtomatis(berhenti <-chan struct{}, interval time.Duration) {
	if interval <= 0 {
		return
	}
	tik := time.NewTicker(interval)
	defer tik.Stop()
	awal := time.NewTimer(jedaCadanganPertama)
	defer awal.Stop()
	for {
		select {
		case <-berhenti:
			return
		case <-awal.C:
			cadanganSatuPutaran()
		case <-tik.C:
			cadanganSatuPutaran()
		}
	}
}

// cadanganSatuPutaran: dump + retensi, identik dengan tombol Cadangkan
// Data (backup.Jalankan) sehingga berkas otomatis dan manual bentuknya
// sama dan saling bisa dipulihkan.
func cadanganSatuPutaran() {
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	nama, ukuran, terhapus, err := backup.Jalankan(ctx, config.BackupDir(), db.URLAktif(), config.BackupKeep())
	if err != nil {
		logger.Error("[backup] otomatis gagal: %v", err)
		return
	}
	logger.Info("[backup] otomatis: %s (%d byte) dari node %s, retensi menghapus %d berkas",
		nama, ukuran, db.NodeAktif(), terhapus)
}
