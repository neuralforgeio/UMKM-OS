package db

// PROFILER QUERY (alat 4 konsol perkakas, v1.9.0): tracer pgx yang
// mencatat durasi tiap query ke ring di memori, dipasang otomatis di
// setiap pool yang dibuat paket ini (pool utama + pool sementara
// failover). Ring menyimpan teks SQL yang dipendekkan dan durasinya
// saja — argumen/nilai data TIDAK pernah dicatat, jadi profilernya
// aman dibuka di konsol. Agregasi (jumlah/lambat/rata/max) memakai
// logika murni internal/shell supaya teruji unit.

import (
	"context"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/neuralforgeio/internal/shell"
)

const (
	profilerMaks         = 200 // jumlah query terakhir yang disimpan
	profilerSQLMaks      = 160 // karakter; sisanya dipotong
	profilerAmbangLambat = 200 // ms; query selambat ini ditandai
)

// TracerProfiler: implements pgx.QueryTracer.
type TracerProfiler struct{}

type kunciAwalQuery struct{}

type awalQuery struct {
	mulai time.Time
	sql   string
}

var (
	profilerMu   sync.Mutex
	profilerRing []shell.QueryStat

	profilerSpasi = regexp.MustCompile(`\s+`)
)

// TraceQueryStart: catat jam mulai + teks SQL ke context.
func (TracerProfiler) TraceQueryStart(ctx context.Context, _ *pgx.Conn, data pgx.TraceQueryStartData) context.Context {
	return context.WithValue(ctx, kunciAwalQuery{}, awalQuery{mulai: time.Now(), sql: data.SQL})
}

// TraceQueryEnd: durasi masuk ke ring.
func (TracerProfiler) TraceQueryEnd(ctx context.Context, _ *pgx.Conn, _ pgx.TraceQueryEndData) {
	awal, ok := ctx.Value(kunciAwalQuery{}).(awalQuery)
	if !ok {
		return
	}
	ms := float64(time.Since(awal.mulai).Microseconds()) / 1000.0
	CatatQuery(awal.sql, ms)
}

// pendekSQL: rapikan spasi dan potong supaya ring hemat + mudah dibaca.
func pendekSQL(sql string) string {
	s := strings.TrimSpace(profilerSpasi.ReplaceAllString(sql, " "))
	if len(s) > profilerSQLMaks {
		s = s[:profilerSQLMaks] + "…"
	}
	return s
}

// CatatQuery: satu entri profiler (dipanggil tracer; boleh juga dari
// tes atau jalur non-pgx).
func CatatQuery(sql string, ms float64) {
	s := pendekSQL(sql)
	if s == "" {
		return
	}
	profilerMu.Lock()
	profilerRing = append(profilerRing, shell.QueryStat{SQL: s, Ms: ms})
	if len(profilerRing) > profilerMaks {
		profilerRing = profilerRing[len(profilerRing)-profilerMaks:]
	}
	profilerMu.Unlock()
}

// ProfilerDaftar: salinan ring (terlama dulu).
func ProfilerDaftar() []shell.QueryStat {
	profilerMu.Lock()
	defer profilerMu.Unlock()
	out := make([]shell.QueryStat, len(profilerRing))
	copy(out, profilerRing)
	return out
}

// ProfilerRingkas: agregat untuk kartu ikhtisar.
func ProfilerRingkas() shell.RingkasQuery {
	return shell.RingkasQueryStat(shell.TandaiLambat(ProfilerDaftar(), profilerAmbangLambat))
}

// pasangProfiler: pasang tracer ke konfigurasi pool bila belum ada.
func pasangProfiler(cfg *pgxpool.Config) {
	if cfg != nil && cfg.ConnConfig != nil && cfg.ConnConfig.Tracer == nil {
		cfg.ConnConfig.Tracer = TracerProfiler{}
	}
}

// poolDenganProfiler: pool pgx dengan tracer profiler terpasang —
// satu pintu untuk pool utama (Connect) dan pool sementara failover.
func poolDenganProfiler(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	pasangProfiler(cfg)
	return pgxpool.NewWithConfig(ctx, cfg)
}
