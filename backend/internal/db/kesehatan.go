package db

// UKUR NODE PASANGAN (konsol perkakas, v1.9.0): satu ping pendek ke
// node yang SEDANG TIDAK aktif (salinan saat pusat melayani, pusat
// saat salinan melayani) untuk kartu verdict kesehatan. Bila tidak ada
// DATABASE_REPLICA_URL (dev lokal), pelaporannya "tidak dikonfigurasi"
// — bukan "mati" — supaya verdict tidak menakut-nakuti tanpa alasan.

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

// UkurNodeLain: nama, hidup?, durasi ms, dan apakah node pasangan
// memang dikonfigurasi. Waktu tunggu dibatasi `timeout`.
func UkurNodeLain(timeout time.Duration) (nama string, hidup bool, ms float64, dikonfigurasi bool) {
	if timeout <= 0 {
		timeout = 2 * time.Second
	}
	foMu.Lock()
	urlLain, nama := urlSalinanV, "salinan"
	if nodeAktif == "salinan" {
		urlLain, nama = urlPusat, "pusat"
	}
	foMu.Unlock()
	if urlLain == "" {
		return nama, false, 0, false
	}

	mulai := time.Now()
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()

	cfg, err := pgx.ParseConfig(urlLain)
	if err != nil {
		return nama, false, durasiMs(mulai), true
	}
	cfg.ConnectTimeout = timeout
	kon, err := pgx.ConnectConfig(ctx, cfg)
	if err != nil {
		return nama, false, durasiMs(mulai), true
	}
	defer kon.Close(ctx)
	if err = kon.Ping(ctx); err != nil {
		return nama, false, durasiMs(mulai), true
	}
	return nama, true, durasiMs(mulai), true
}

func durasiMs(mulai time.Time) float64 {
	return float64(time.Since(mulai).Microseconds()) / 1000.0
}
