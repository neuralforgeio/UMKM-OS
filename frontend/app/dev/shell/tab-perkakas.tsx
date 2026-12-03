"use client";

// TAB 7 UMKM2SHELL: PERKAKAS (v1.9.0 run-15): wajah dari 20 tools
// developer yang ter-ekspos di backend (GET /shell/perkakas/*).
// Satu tab, kartu-kartu kecil, semua tombol memakai toast aplikasi
// (bukan alert bawaan).

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Bell,
  Database,
  Download,
  FileSpreadsheet,
  Flag,
  KeyRound,
  Loader2,
  Radar,
  Search,
  ShieldCheck,
  Sparkles,
  Timer,
  Trash2,
  Webhook,
} from "lucide-react";

import { useToast } from "@/components/ui/toast";

// v2.7.0 audit (agen-3 #2): panggilan lewat proxy server /api/go/* —
// token tidak melintas ke browser.
const API = "/api/go";

type Ikhtisar = {
  runtime?: Record<string, number>;
  backup?: { total_kb: number; dump_kb: number; menit: number };
  tabel_top?: { nama: string; baris: number; total_kb: number }[];
  profiler?: { jumlah: number; lambat: number; rata_ms: number; max_ms: number };
  health?: { verdict: string };
};

type WebhookItem = {
  waktu?: string;
  metode?: string;
  path?: string;
  body?: string;
};

export function TabPerkakas({ goToken }: { goToken: string }) {
  const toast = useToast();
  const [sibuk, setSibuk] = useState(false);
  const [ikhtisar, setIkhtisar] = useState<Ikhtisar | null>(null);
  const [webhook, setWebhook] = useState<WebhookItem[]>([]);
  const [rateUji, setRateUji] = useState<string | null>(null);
  const [auditAksi, setAuditAksi] = useState("");
  const [audit, setAudit] = useState<
    { id: number; nama: string; aksi: string; waktu: string }[]
  >([]);
  const [benderaFitur, setBenderaFitur] = useState("");
  const [benderaHasil, setBenderaHasil] = useState<boolean | null>(null);

  const muat = useCallback(async () => {
    try {
      const res = await fetch(`${API}/v1/shell/perkakas/ikhtisar`);
      const json = (await res.json()) as { success: boolean; data?: Ikhtisar };
      if (json.success && json.data) setIkhtisar(json.data);
    } catch {
      // backend tidak terjangkau: biarkan kartu kosong
    }
  }, [goToken]);

  const muatWebhook = useCallback(async () => {
    try {
      const res = await fetch(`${API}/v1/shell/perkakas/webhook`);
      const json = (await res.json()) as {
        success: boolean;
        data?: { riwayat?: WebhookItem[] };
      };
      if (json.success && json.data?.riwayat) setWebhook(json.data.riwayat);
    } catch {
      /* kosong */
    }
  }, [goToken]);

  useEffect(() => {
    void muat();
    void muatWebhook();
  }, [muat, muatWebhook]);

  const kirim = async (
    path: string,
    init: RequestInit,
    aksiSukses: string,
  ) => {
    setSibuk(true);
    try {
      const res = await fetch(`${API}/v1${path}`, {
        ...init,
        headers: {
          ...(init.headers ?? {}),
          ...(init.body ? { "Content-Type": "application/json" } : {}),
        },
      });
      const json = (await res.json()) as {
        success: boolean;
        error?: { message: string };
      };
      toast.show({
        message: json.success ? aksiSukses : (json.error?.message ?? "gagal"),
        variant: json.success ? "sukses" : "galat",
      });
      return json;
    } catch {
      toast.show({ message: "Backend tidak merespons.", variant: "galat" });
      return null;
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {/* IKHTISAR: runtime, profiler, backup, tabel, health */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <Activity className="size-5 text-sky-500" /> Ikhtisar Perkakas
        </header>
        <button
          onClick={() => void muat()}
          className="rounded-lg border px-3 py-1.5 text-sm font-medium hover:bg-muted"
        >
          Muat ulang
        </button>
        {ikhtisar ? (
          <dl className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg border bg-muted/30 p-2">
              <dt className="text-muted-foreground">Goroutine</dt>
              <dd className="font-mono text-sm">{ikhtisar.runtime?.goroutine}</dd>
            </div>
            <div className="rounded-lg border bg-muted/30 p-2">
              <dt className="text-muted-foreground">Heap terpakai</dt>
              <dd className="font-mono text-sm">
                {(ikhtisar.runtime?.heap_in_use_kb ?? 0).toLocaleString()} KB
              </dd>
            </div>
            <div className="rounded-lg border bg-muted/30 p-2">
              <dt className="text-muted-foreground">Query tercatat</dt>
              <dd className="font-mono text-sm">
                {ikhtisar.profiler?.jumlah ?? 0} (lambat {ikhtisar.profiler?.lambat ?? 0})
              </dd>
            </div>
            <div className="rounded-lg border bg-muted/30 p-2">
              <dt className="text-muted-foreground">Backup estimasi</dt>
              <dd className="font-mono text-sm">
                {(ikhtisar.backup?.dump_kb ?? 0).toLocaleString()} KB /{" "}
                {ikhtisar.backup?.menit?.toFixed?.(2)} mnt
              </dd>
            </div>
            <div className="col-span-2 rounded-lg border bg-muted/30 p-2">
              <dt className="text-muted-foreground">Verdict kesehatan</dt>
              <dd className="font-mono text-sm">{ikhtisar.health?.verdict}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-xs text-muted-foreground">memuat ikhtisar...</p>
        )}
        {ikhtisar?.tabel_top && ikhtisar.tabel_top.length > 0 && (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 text-left uppercase text-muted-foreground">
                <tr>
                  <th className="p-2">Tabel</th>
                  <th className="p-2">Baris</th>
                  <th className="p-2">Total KB</th>
                </tr>
              </thead>
              <tbody>
                {ikhtisar.tabel_top.slice(0, 6).map((t) => (
                  <tr key={t.nama} className="border-t">
                    <td className="p-2 font-mono">{t.nama}</td>
                    <td className="p-2 tabular-nums">{t.baris}</td>
                    <td className="p-2 tabular-nums">{t.total_kb}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* RATE LIMITER uji */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <Timer className="size-5 text-sky-500" /> Rate Limiter
        </header>
        <p className="text-xs text-muted-foreground">
          Uji kuota 60 aksi/menit per kunci di memory backend.
        </p>
        <div className="flex gap-2">
          <input
            placeholder="kunci uji (mis. ip-1)"
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                setRateUji((e.target as HTMLInputElement).value);
                void kirim(
                  `/shell/perkakas/rate?uji=${encodeURIComponent((e.target as HTMLInputElement).value)}`,
                  { method: "GET" },
                  "uji rate terkirim",
                );
              }
            }}
            className="flex-1 rounded-lg border bg-background px-3 py-1.5 font-mono text-sm"
          />
          <button
            onClick={() => void kirim("/shell/perkakas/rate?uji=uji", { method: "GET" }, "uji rate")}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white"
          >
            Uji
          </button>
        </div>
        {rateUji && <p className="font-mono text-xs">kunci: {rateUji}</p>}
      </section>

      {/* WEBHOOK penangkap */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <Webhook className="size-5 text-sky-500" /> Penangkap Webhook
        </header>
        <p className="text-xs text-muted-foreground">
          Kirim POST ke /shell/perkakas/webhook lalu lihat riwayatnya (ring 50).
        </p>
        <div className="flex gap-2">
          <button
            onClick={() =>
              void kirim(
                "/shell/perkakas/webhook",
                {
                  method: "POST",
                  body: JSON.stringify({ dari: "tab perkakas" }),
                },
                "webhook tertangkap",
              ).then(() => muatWebhook())
            }
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white"
          >
            Kirim contoh
          </button>
          <button
            onClick={() =>
              void kirim(
                "/shell/perkakas/webhook",
                { method: "DELETE" },
                "riwayat dikosongkan",
              ).then(() => muatWebhook())
            }
            className="inline-flex items-center gap-1 rounded-lg border border-rose-400/50 px-3 py-1.5 text-sm font-medium text-rose-600"
          >
            <Trash2 className="size-3.5" /> Kosongkan
          </button>
        </div>
        <div className="max-h-40 overflow-y-auto rounded-lg border bg-muted/30 p-2 font-mono text-[10px]">
          {webhook.length === 0 ? (
            <span className="text-muted-foreground">belum ada tangkapan</span>
          ) : (
            webhook
              .slice()
              .reverse()
              .map((t, i) => (
                <p key={i} className="truncate border-b py-0.5">
                  {(t.metode ?? "?")} {t.path ?? ""} {(t.body ?? "").slice(0, 40)}
                </p>
              ))
          )}
        </div>
      </section>

      {/* HEARTBEAT cron */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <Bell className="size-5 text-sky-500" /> Heartbeat Cron
        </header>
        <p className="text-xs text-muted-foreground">
          Daftarkan cron nama + periode, lalu ping tiap berjalan. Down jika
          lewat periode + grace.
        </p>
        <HeartbeatForm kirim={kirim} />
      </section>

      {/* EXPORT data */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <Download className="size-5 text-sky-500" /> Export Data
        </header>
        <p className="text-xs text-muted-foreground">
          Unduh tabel (CSV/JSON, server side 5000 baris) untuk dibuka di Excel.
        </p>
        <div className="flex flex-wrap gap-2">
          {["products", "transactions", "audit_logs", "stock_movements"].map(
            (t) => (
              <a
                key={t}
                href={`${API}/v1/shell/perkakas/export?tabel=${t}&format=csv`}
                onClick={(e) => {
                  // token di header tidak bisa lewat <a>: buka lewat fetch
                  e.preventDefault();
                  void fetch(
                    `${API}/v1/shell/perkakas/export?tabel=${t}&format=csv`,
                  )
                    .then(async (res) => {
                      if (!res.ok) {
                        toast.show({
                          message: `export ${t} gagal (${res.status})`,
                          variant: "galat",
                        });
                        return;
                      }
                      const blob = await res.blob();
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = `${t}.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                      toast.show({
                        message: `export ${t}.csv terunduh`,
                        variant: "sukses",
                      });
                    })
                    .catch(() =>
                      toast.show({
                        message: "Backend tidak merespons.",
                        variant: "galat",
                      }),
                    );
                }}
                className="inline-flex items-center gap-1 rounded-full border bg-muted/40 px-3 py-1 text-xs hover:bg-muted"
              >
                <FileSpreadsheet className="size-3.5" /> {t}.csv
              </a>
            ),
          )}
        </div>
      </section>

      {/* ROTASI KUNCI */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <KeyRound className="size-5 text-sky-500" /> Rotasi Kunci API
        </header>
        <p className="text-xs text-muted-foreground">
          Terbitkan kunci baru ber-overlap 7 hari; kunci lama tetap aktif
          sampai overlap lewat.
        </p>
        <button
          onClick={() => void kirim("/shell/perkakas/kunci", { method: "POST" }, "kunci baru diterbitkan")}
          className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white"
        >
          Rotasi sekarang
        </button>
      </section>

      {/* MAINTENANCE saklar */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <ShieldCheck className="size-5 text-sky-500" /> Mode Maintenance
        </header>
        <p className="text-xs text-muted-foreground">
          Saat aktif hanya DEVELOPER boleh lewat. Matikan untuk membuka gerai.
        </p>
        <button
          onClick={() =>
            void kirim(
              "/shell/perkakas/maintenance",
              {
                method: "PUT",
                body: JSON.stringify({ aktif: true, pesan: "pemeliharaan singkat" }),
              },
              "maintenance DINYALAKAN",
            )
          }
          className="rounded-lg bg-amber-600 px-3 py-1.5 text-sm font-semibold text-white"
        >
          Nyalakan
        </button>
        <button
          onClick={() =>
            void kirim(
              "/shell/perkakas/maintenance",
              {
                method: "PUT",
                body: JSON.stringify({ aktif: false, pesan: "" }),
              },
              "maintenance DIMATIKAN (gerai terbuka)",
            )
          }
          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-semibold text-white"
        >
          Matikan
        </button>
      </section>

      {/* LOG LEVEL dinamis */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <Radar className="size-5 text-sky-500" /> Level Log
        </header>
        <p className="text-xs text-muted-foreground">
          Turunkan ambang ke DEBUG tanpa deploy ulang.
        </p>
        <div className="flex flex-wrap gap-2">
          {["DEBUG", "INFO", "WARN", "ERROR"].map((lv) => (
            <button
              key={lv}
              onClick={() =>
                void kirim(
                  "/shell/perkakas/loglevel",
                  { method: "PUT", body: JSON.stringify({ level: lv }) },
                  `ambang log = ${lv}`,
                )
              }
              className="rounded-full border px-3 py-1 text-xs font-medium hover:bg-muted"
            >
              {lv}
            </button>
          ))}
        </div>
      </section>

      {/* SESI SWEEP + ENV + SKEMA + HEALTH */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <Sparkles className="size-5 text-sky-500" /> Kebersihan
        </header>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => void kirim("/shell/perkakas/sesi-sweep", { method: "POST" }, "sesi kedaluwarsa disapu")}
            className="rounded-lg border px-3 py-1.5 text-sm hover:bg-muted"
          >
            Sapu sesi
          </button>
          <button
            onClick={() => void kirim("/shell/perkakas/env", { method: "GET" }, "validasi env dibaca")}
            className="rounded-lg border px-3 py-1.5 text-sm hover:bg-muted"
          >
            Validasi env
          </button>
          <button
            onClick={() => void kirim("/shell/perkakas/skema", { method: "GET" }, "drift skema dibaca")}
            className="rounded-lg border px-3 py-1.5 text-sm hover:bg-muted"
          >
            Cek drift skema
          </button>
        </div>
      </section>

      {/* AUDIT pencarian */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <Search className="size-5 text-sky-500" /> Pencarian Audit
        </header>
        <div className="flex gap-2">
          <input
            value={auditAksi}
            onChange={(e) => setAuditAksi(e.target.value)}
            placeholder="aksi (mis. SHELL)"
            className="flex-1 rounded-lg border bg-background px-3 py-1.5 font-mono text-sm"
          />
          <button
            onClick={async () => {
              const json = await kirim(
                `/shell/perkakas/audit?aksi=${encodeURIComponent(auditAksi)}`,
                { method: "GET" },
                "audit dibaca",
              );
              if (json?.success) {
                const res = await fetch(
                  `${API}/v1/shell/perkakas/audit?aksi=${encodeURIComponent(auditAksi)}`,
                  { headers: { Authorization: `token via proxy` } },
                );
                const j = (await res.json()) as {
                  data?: { audit?: { id: number; nama: string; aksi: string; waktu: string }[] };
                };
                setAudit(j.data?.audit ?? []);
              }
            }}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white"
          >
            Cari
          </button>
        </div>
        <div className="max-h-40 overflow-y-auto rounded-lg border bg-muted/30 p-2 text-[10px] font-mono">
          {audit.length === 0 ? (
            <span className="text-muted-foreground">belum ada hasil</span>
          ) : (
            audit.map((a) => (
              <p key={a.id} className="truncate border-b py-0.5">
                #{a.id} {a.aksi} ({a.nama})
              </p>
            ))
          )}
        </div>
      </section>

      {/* BENDERA feature flags */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <Flag className="size-5 text-sky-500" /> Bendera Fitur
        </header>
        <div className="flex gap-2">
          <input
            value={benderaFitur}
            onChange={(e) => setBenderaFitur(e.target.value)}
            placeholder="nama fitur (mis. fitur-x)"
            className="flex-1 rounded-lg border bg-background px-3 py-1.5 font-mono text-sm"
          />
          <button
            onClick={async () => {
              await kirim(
                "/shell/perkakas/bendera",
                {
                  method: "PUT",
                  body: JSON.stringify({ fitur: benderaFitur, scope: "global", nyala: true }),
                },
                `bendera ${benderaFitur} NYALA`,
              );
              const res = await fetch(
                `${API}/v1/shell/perkakas/bendera?fitur=${encodeURIComponent(benderaFitur)}`,
                { headers: { Authorization: `token via proxy` } },
              );
              const j = (await res.json()) as { data?: { nyala?: boolean } };
              setBenderaHasil(j.data?.nyala ?? null);
            }}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white"
          >
            Nyalakan
          </button>
        </div>
        {benderaHasil !== null && (
          <p className="text-xs">
            resolusi <span className="font-mono">{benderaFitur}</span>:{" "}
            <b>{benderaHasil ? "NYALA" : "MATI"}</b>
          </p>
        )}
      </section>

      {/* IDEMPOTEN uji */}
      <section className="space-y-3 rounded-xl border bg-card p-4">
        <header className="flex items-center gap-2 font-semibold">
          <Database className="size-5 text-sky-500" /> Idempoten
        </header>
        <p className="text-xs text-muted-foreground">
          Klaim kunci aksi: klik dua kali, kedua kalinya harus ditolak.
        </p>
        <button
          onClick={() =>
            void kirim(
              "/shell/perkakas/idempoten?kunci=demo-klik",
              { method: "POST" },
              "klaim dikirim (lihat hasil di toast)",
            )
          }
          className="rounded-lg border px-3 py-1.5 text-sm hover:bg-muted"
        >
          Klaim "demo-klik"
        </button>
      </section>

      {sibuk && (
        <p className="col-span-full flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> memproses...
        </p>
      )}
    </div>
  );
}

function HeartbeatForm({
  kirim,
}: {
  kirim: (path: string, init: RequestInit, sukses: string) => Promise<unknown>;
}) {
  const [nama, setNama] = useState("backup-harian");
  const [periode, setPeriode] = useState("3600");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input
          value={nama}
          onChange={(e) => setNama(e.target.value)}
          className="flex-1 rounded-lg border bg-background px-3 py-1.5 text-sm"
        />
        <input
          value={periode}
          onChange={(e) => setPeriode(e.target.value)}
          inputMode="numeric"
          className="w-24 rounded-lg border bg-background px-3 py-1.5 font-mono text-sm"
          placeholder="periode_s"
        />
        <button
          onClick={() =>
            void kirim(
              "/shell/perkakas/heartbeat",
              {
                method: "POST",
                body: JSON.stringify({ nama, periode_s: Number(periode), grace_s: 60 }),
              },
              `heartbeat ${nama} terdaftar`,
            )
          }
          className="rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-semibold text-white"
        >
          Daftarkan
        </button>
      </div>
      <div className="flex gap-2">
        <button
          onClick={() =>
            void kirim(
              `/shell/perkakas/heartbeat/${encodeURIComponent(nama)}/ping`,
              { method: "POST" },
              `ping ${nama} tercatat`,
            )
          }
          className="rounded-lg border px-3 py-1.5 text-xs hover:bg-muted"
        >
          Ping
        </button>
        <button
          onClick={() => void kirim("/shell/perkakas/heartbeat", { method: "GET" }, "daftar heartbeat dibaca")}
          className="rounded-lg border px-3 py-1.5 text-xs hover:bg-muted"
        >
          Daftar status
        </button>
      </div>
    </div>
  );
}
