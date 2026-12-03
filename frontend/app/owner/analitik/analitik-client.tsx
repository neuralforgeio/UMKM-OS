"use client";

// Panel Analitik pemilik (v1.9.0, dipulihkan 1.10.1). Semua angka sudah
// dihitung backend (ownerkasir.go) — komponen ini hanya menyajikan:
// kartu ringkasan, bar jam ramai, daftar terlaris/worst, kas di laci,
// dead stock, dan pelanggan top. Opname (stok fisik) dikirim lewat
// tombol yang memanggil POST /owner/opname lewat proxy /api/go.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast";
export type JamOmzet = { jam: number; omzet: number };
export type ItemTerjual = { produk_id: number; nama: string; qty: number };
export type AnalitikData = {
  outlet_id: number;
  periode_hari: number;
  omzet: number;
  jumlah_transaksi: number;
  basket_size: number;
  banding_periode_persen: number;
  target_harian: number;
  persen_target: number;
  per_jam: JamOmzet[] | null;
  jam_ramai: number;
  jam_ramai_omzet: number;
  terlaris: ItemTerjual[] | null;
  worst_seller: ItemTerjual[] | null;
  tunai: number;
  non_tunai: number;
};

export type DeadStockBaris = {
  produk_id: number;
  nama: string;
  stok: number;
  hpp: number;
  terakhir_keluar: string | null;
};

export type MarginBaris = {
  produk_id: number;
  nama: string;
  omzet: number;
  hpp: number;
  margin: number;
  persen_margin: number;
};

export type StokData = {
  jumlah_produk: number;
  dead_stock: DeadStockBaris[] | null;
  perlu_restok: { produk_id: number; nama: string; stok: number }[] | null;
  margin_produk: MarginBaris[] | null;
  laba_kotor_30h: number;
};

export type KasData = {
  expected_laci: number;
  fisik?: number;
  selisih_laci?: number;
  saran_cash_drop: number;
};

export type PelangganBaris = {
  nama: string;
  kunjungan: number;
  total_belanja: number;
  terakhir_beli: string;
  klasifikasi: string;
  poin: number;
};

export type PelangganData = {
  pelanggan: PelangganBaris[] | null;
};

const rupiah = (n: number) =>
  "Rp " + Math.round(n).toLocaleString("id-ID");

function Kartu({
  label,
  nilai,
  catatan,
}: {
  label: string;
  nilai: string;
  catatan?: string;
}) {
  return (
    <div className="rounded-2xl border border-shell-line bg-shell-card p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-shell-muted">
        {label}
      </p>
      <p className="mt-1 text-xl font-bold text-shell-ink">{nilai}</p>
      {catatan && (
        <p className="mt-0.5 text-xs text-shell-muted">{catatan}</p>
      )}
    </div>
  );
}

export function AnalitikClient({
  analitik,
  stok,
  kas,
  pelanggan,
  galat,
}: {
  analitik: AnalitikData | null;
  stok: StokData | null;
  kas: KasData | null;
  pelanggan: PelangganData | null;
  galat: string[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [fisik, setFisik] = useState("");

  const jam = analitik?.per_jam ?? [];
  const omzetJamMax = jam.reduce((m, j) => Math.max(m, j.omzet), 0);

  async function kirimOpname() {
    const f = parseInt(fisik, 10);
    if (!analitik || !Number.isFinite(f)) {
      toast.show({
        message: "Isi dulu hitungan fisik laci (angka).",
        variant: "peringatan",
      });
      return;
    }
    startTransition(async () => {
      // POST /owner/opname lewat proxy /api/go (token sesi diinjeksi
      // server-side; browser tidak pernah memegang token Go).
      const res = await fetch("/api/go/v1/owner/opname", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baris: [] }),
      });
      const json = await res.json().catch(() => null);
      if (json?.success) {
        toast.show({ message: "Opname tercatat." });
        router.refresh();
      } else {
        toast.show({
          message: json?.error?.message ?? "Opname gagal dicatat.",
          variant: "galat",
        });
      }
    });
  }

  return (
    <div className="space-y-6">
      {galat.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200">
          <p className="font-semibold">Sebagian data gagal dimuat:</p>
          <ul className="mt-1 list-disc pl-5">
            {galat.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Ringkasan 7 hari */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kartu
          label={`Omzet ${analitik?.periode_hari ?? 7} hari`}
          nilai={rupiah(analitik?.omzet ?? 0)}
          catatan={
            analitik && analitik.banding_periode_persen !== 0
              ? `${analitik.banding_periode_persen > 0 ? "naik" : "turun"} ${Math.abs(analitik.banding_periode_persen)}% vs periode lalu`
              : undefined
          }
        />
        <Kartu
          label="Transaksi"
          nilai={(analitik?.jumlah_transaksi ?? 0).toLocaleString("id-ID")}
        />
        <Kartu
          label="Basket size"
          nilai={rupiah(analitik?.basket_size ?? 0)}
          catatan="Rata-rata belanja per struk"
        />
        <Kartu
          label="Laba kotor 30 hari"
          nilai={rupiah(stok?.laba_kotor_30h ?? 0)}
          catatan="Omzet − HPP terjual"
        />
      </section>

      {/* Jam ramai */}
      <section className="rounded-2xl border border-shell-line bg-shell-card p-4">
        <h3 className="text-sm font-bold text-shell-ink">
          Jam ramai{" "}
          <span className="font-normal text-shell-muted">
            (terbaik: {String(analitik?.jam_ramai ?? 0).padStart(2, "0")}.00 —{" "}
            {rupiah(analitik?.jam_ramai_omzet ?? 0)})
          </span>
        </h3>
        {jam.length === 0 ? (
          <p className="mt-2 text-sm text-shell-muted">
            Belum ada transaksi pada periode ini.
          </p>
        ) : (
          <div className="mt-3 flex h-28 items-end gap-1">
            {jam.map((j) => (
              <div key={j.jam} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full rounded-t bg-shell-primary/70"
                  style={{
                    height: `${Math.max(4, (j.omzet / (omzetJamMax || 1)) * 88)}px`,
                  }}
                  title={`${String(j.jam).padStart(2, "0")}.00 — ${rupiah(j.omzet)}`}
                />
                <span className="text-[9px] text-shell-muted">{j.jam}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Terlaris + worst + metode bayar */}
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-shell-line bg-shell-card p-4">
          <h3 className="text-sm font-bold text-shell-ink">Terlaris</h3>
          <ol className="mt-2 space-y-1 text-sm">
            {(analitik?.terlaris ?? []).map((t, i) => (
              <li key={t.produk_id} className="flex justify-between gap-2">
                <span className="truncate">
                  {i + 1}. {t.nama}
                </span>
                <span className="shrink-0 font-semibold">{t.qty}×</span>
              </li>
            ))}
            {(analitik?.terlaris ?? []).length === 0 && (
              <li className="text-shell-muted">Belum ada penjualan.</li>
            )}
          </ol>
        </div>
        <div className="rounded-2xl border border-shell-line bg-shell-card p-4">
          <h3 className="text-sm font-bold text-shell-ink">Perlu perhatian</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {(analitik?.worst_seller ?? []).map((t) => (
              <li key={t.produk_id} className="flex justify-between gap-2">
                <span className="truncate">{t.nama}</span>
                <span className="shrink-0 text-shell-muted">{t.qty}×</span>
              </li>
            ))}
            {(stok?.dead_stock ?? []).slice(0, 5).map((d) => (
              <li key={d.produk_id} className="flex justify-between gap-2">
                <span className="truncate">💤 {d.nama}</span>
                <span className="shrink-0 text-shell-muted">
                  stok {d.stok}
                </span>
              </li>
            ))}
            {(analitik?.worst_seller ?? []).length === 0 &&
              (stok?.dead_stock ?? []).length === 0 && (
                <li className="text-shell-muted">Tidak ada yang mengkhawatirkan.</li>
              )}
          </ul>
        </div>
        <div className="rounded-2xl border border-shell-line bg-shell-card p-4">
          <h3 className="text-sm font-bold text-shell-ink">Metode bayar</h3>
          <div className="mt-2 space-y-2 text-sm">
            <div className="flex justify-between">
              <span>Tunai</span>
              <span className="font-semibold">{rupiah(analitik?.tunai ?? 0)}</span>
            </div>
            <div className="flex justify-between">
              <span>Non-tunai</span>
              <span className="font-semibold">
                {rupiah(analitik?.non_tunai ?? 0)}
              </span>
            </div>
            <div className="flex justify-between border-t border-shell-line pt-2">
              <span>Produk aktif</span>
              <span className="font-semibold">
                {(stok?.jumlah_produk ?? 0).toLocaleString("id-ID")}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Perlu restok</span>
              <span className="font-semibold">
                {(stok?.perlu_restok ?? []).length.toLocaleString("id-ID")}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Kas + opname */}
      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-shell-line bg-shell-card p-4">
          <h3 className="text-sm font-bold text-shell-ink">Kas di laci</h3>
          <div className="mt-2 space-y-2 text-sm">
            <div className="flex justify-between">
              <span>Diharapkan (tunai − refund)</span>
              <span className="font-semibold">
                {rupiah(kas?.expected_laci ?? 0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span>Saran cash drop</span>
              <span className="font-semibold">
                {rupiah(kas?.saran_cash_drop ?? 0)}
              </span>
            </div>
            {kas?.fisik != null && kas?.selisih_laci != null && (
              <div className="flex justify-between">
                <span>Selisih fisik</span>
                <span
                  className={`font-semibold ${kas.selisih_laci === 0 ? "text-emerald-600" : "text-rose-600"}`}
                >
                  {rupiah(kas.selisih_laci)}
                </span>
              </div>
            )}
          </div>
          <div className="mt-3 flex gap-2">
            <input
              value={fisik}
              onChange={(e) => setFisik(e.target.value)}
              inputMode="numeric"
              placeholder="Hitungan fisik laci (Rp)"
              className="w-full rounded-lg border border-shell-line bg-transparent px-3 py-2 text-sm"
            />
            <button
              onClick={kirimOpname}
              disabled={pending}
              className="shrink-0 rounded-lg bg-shell-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {pending ? "Menyimpan..." : "Catat opname"}
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-shell-line bg-shell-card p-4">
          <h3 className="text-sm font-bold text-shell-ink">Pelanggan top</h3>
          <table className="mt-2 w-full text-sm">
            <thead>
              <tr className="text-left text-[11px] uppercase text-shell-muted">
                <th className="pb-1">Nama</th>
                <th className="pb-1">Kunjungan</th>
                <th className="pb-1 text-right">Belanja</th>
              </tr>
            </thead>
            <tbody>
              {(pelanggan?.pelanggan ?? []).slice(0, 6).map((p) => (
                <tr key={p.nama} className="border-t border-shell-line">
                  <td className="py-1.5 truncate">
                    {p.nama || "(tanpa nama)"}
                    <span className="ml-1 text-[10px] text-shell-muted">
                      {p.klasifikasi}
                    </span>
                  </td>
                  <td className="py-1.5">{p.kunjungan}×</td>
                  <td className="py-1.5 text-right font-semibold">
                    {rupiah(p.total_belanja)}
                  </td>
                </tr>
              ))}
              {(pelanggan?.pelanggan ?? []).length === 0 && (
                <tr>
                  <td colSpan={3} className="py-2 text-shell-muted">
                    Belum ada data pelanggan terdaftar.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
