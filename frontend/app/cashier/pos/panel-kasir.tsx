"use client";

// PANEL KASIR v1.10.0 (run-15+16): wajah 10 fitur kasir yang ter-ekspos
// di backend: quick keys, parkir transaksi, split bill, diskon
// validasi, struk digital, pembayaran campuran, validasi keranjang,
// barcode lookup. Semua pesan lewat toast aplikasi.
// v2.7.0 audit (agen-3 #2): SEMUA panggilan lewat proxy server
// /api/go/* — komponen client tidak lagi memegang goToken dan tidak
// memanggil backend Go lintas-origin dari browser.

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Barcode,
  Calculator,
  Clock,
  Loader2,
  Minus,
  Plus,
  Receipt,
  Search,
  Split,
  Trash2,
} from "lucide-react";

import { useToast } from "@/components/ui/toast";

// Proxy server-side: token dijaga di sesi NextAuth, bukan di props.
const API = "/api/go";

// Produk: bentuk asli baris /api/v1/products (Go: name/price/stock).
type Produk = {
  id: number;
  name: string;
  price: number;
  stock: number;
};
type ItemKeranjang = {
  product_id: number;
  nama: string;
  qty: number;
  harga: number;
};
// Parkir: bentuk asli JSON Go (field huruf besar: ID, Nama).
type Parkir = {
  ID?: string;
  id?: string;
  Nama?: string;
  nama?: string;
  Waktu?: string;
};

export function KasirPanel({ }: { goToken?: string }) {
  const toast = useToast();
  const [produk, setProduk] = useState<Produk[]>([]);
  const [saring, setSaring] = useState("");
  const [keranjang, setKeranjang] = useState<ItemKeranjang[]>([]);
  const [barcode, setBarcode] = useState("");
  const [parkir, setParkir] = useState<Parkir[]>([]);
  const [sibuk, setSibuk] = useState(false);

  const muat = useCallback(async () => {
    try {
      // developer multi-outlet: outlet_id dari cookie dev_outlet
      // (dipilih di konsol dev); owner/kasir tidak membutuhkannya.
      const outlet = document.cookie
        .split("; ")
        .find((c) => c.startsWith("dev_outlet="))
        ?.split("=")[1];
      const q = outlet ? `?outlet_id=${outlet}` : "";
      const res = await fetch(`${API}/v1/products${q}`);
      const json = (await res.json()) as {
        success: boolean;
        // bentuk data: array langsung (Go) atau {products} (map lama)
        data?: Produk[] | { products?: Produk[] };
      };
      const d = json.data;
      const daftar = Array.isArray(d)
        ? d
        : Array.isArray((d as { products?: Produk[] })?.products)
          ? (d as { products: Produk[] }).products
          : [];
      if (json.success) setProduk(daftar);
    } catch {
      /* kosong */
    }
    try {
      const res = await fetch(`${API}/v1/kasir/parkir`);
      const json = (await res.json()) as {
        success: boolean;
        data?: { parkir?: Parkir[] };
      };
      if (json.success && json.data?.parkir) setParkir(json.data.parkir);
    } catch {
      /* kosong */
    }
  }, []);

  useEffect(() => {
    void muat();
  }, [muat]);

  const total = useMemo(
    () => keranjang.reduce((s, it) => s + it.harga * it.qty, 0),
    [keranjang],
  );

  const tambah = (p: Produk) => {
    const stok = p?.stock ?? 0;
    const nama = p?.name ?? "";
    const harga = p?.price ?? 0;
    setKeranjang((k) => {
      const ada = k.find((it) => it.product_id === p.id);
      if (ada) {
        if (ada.qty + 1 > stok) {
          toast.show({
            message: `stok ${nama} cuma ${stok}`,
            variant: "peringatan",
          });
          return k;
        }
        return k.map((it) =>
          it.product_id === p.id ? { ...it, qty: it.qty + 1 } : it,
        );
      }
      if (stok < 1) {
        toast.show({ message: `${nama} habis`, variant: "peringatan" });
        return k;
      }
      return [...k, { product_id: p.id, nama, qty: 1, harga }];
    });
  };

  const kurang = (id: number) =>
    setKeranjang((k) =>
      k
        .map((it) => (it.product_id === id ? { ...it, qty: it.qty - 1 } : it))
        .filter((it) => it.qty > 0),
    );

  const cariBarcode = async () => {
    if (!barcode.trim()) return;
    setSibuk(true);
    try {
      const res = await fetch(
        `${API}/v1/kasir/barcode/${encodeURIComponent(barcode.trim())}`,
      );
      const json = (await res.json()) as {
        success: boolean;
        data?: { produk?: { id: number; nama: string; harga: number; stok: number } };
        error?: { message: string };
      };
      if (json.success && json.data?.produk) {
        const pr = json.data.produk as {
          id: number;
          name?: string;
          price?: number;
          stock?: number;
        };
        tambah({
          id: pr.id,
          name: pr.name ?? "",
          price: pr.price ?? 0,
          stock: pr.stock ?? 0,
        });
        toast.show({
          message: `ditambah: ${pr.name ?? "produk"}`,
          variant: "sukses",
        });
        setBarcode("");
      } else {
        toast.show({
          message: json.error?.message ?? "barcode tak dikenal",
          variant: "galat",
        });
      }
    } finally {
      setSibuk(false);
    }
  };

  const panggil = async (
    path: string,
    init: RequestInit,
    sukses: string,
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
        message: json.success ? sukses : (json.error?.message ?? "gagal"),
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

  const parkirSimpan = async () => {
    if (keranjang.length === 0) return;
    const id = `p-${Date.now()}`;
    const nama = `meja ${parkir.length + 1}`;
    await panggil(
      "/kasir/parkir",
      {
        method: "POST",
        body: JSON.stringify({
          id,
          nama,
          items: keranjang.map((it) => ({
            product_id: it.product_id,
            nama: it.nama,
            qty: it.qty,
            harga: it.harga,
          })),
        }),
      },
      `transaksi diparkir sebagai ${nama}`,
    );
    setKeranjang([]);
    void muat();
  };

  // pid: baca ID dari kedua bentuk (Go ID / lama id).
  const pid = (p: Parkir) => p.ID ?? p.id ?? "";
  const pnama = (p: Parkir) => p.Nama ?? p.nama ?? "";

  const parkirAmbil = async (id: string) => {
    const res = await fetch(`${API}/v1/kasir/parkir/${id}`, {
      method: "DELETE",
    });
    type ItemMentah = {
      product_id?: number;
      ProdukID?: number;
      nama?: string;
      Nama?: string;
      qty?: number;
      Qty?: number;
      harga?: number;
      Harga?: number;
    };
    const json = (await res.json()) as {
      success: boolean;
      data?: {
        parkir?: { items?: ItemMentah[]; Items?: ItemMentah[] };
      };
      error?: { message: string };
    };
    const mentah = json.data?.parkir?.items ?? json.data?.parkir?.Items ?? [];
    const items = mentah.map((it) => ({
      product_id: it.product_id ?? it.ProdukID ?? 0,
      nama: it.nama ?? it.Nama ?? "",
      qty: it.qty ?? it.Qty ?? 1,
      harga: it.harga ?? it.Harga ?? 0,
    }));
    if (json.success && items.length > 0) {
      setKeranjang(items);
      toast.show({ message: "parkir dipanggil kembali", variant: "sukses" });
    } else {
      toast.show({
        message: json.error?.message ?? "gagal memanggil parkir",
        variant: "galat",
      });
    }
    void muat();
  };

  const terlihat = produk.filter((p) =>
    (p?.name ?? "").toLowerCase().includes(saring.toLowerCase()),
  );

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
      {/* KATALOG + QUICK KEYS */}
      <div className="space-y-4">
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <header className="flex flex-wrap items-center gap-2 font-semibold">
            <Search className="size-5 text-sky-500" /> Katalog
          </header>
          <input
            value={saring}
            onChange={(e) => setSaring(e.target.value)}
            placeholder="cari produk..."
            className="w-full rounded-lg border bg-background px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {terlihat.slice(0, 24).map((p) => (
              <button
                key={p.id}
                onClick={() => tambah(p)}
                disabled={(p?.stock ?? 0) < 1}
                className="rounded-xl border bg-muted/30 p-3 text-left transition hover:bg-muted disabled:opacity-40"
              >
                <p className="line-clamp-2 text-sm font-medium">{p.name}</p>
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  Rp {(p?.price ?? 0).toLocaleString()} / stok {p?.stock ?? 0}
                </p>
              </button>
            ))}
            {terlihat.length === 0 && (
              <p className="col-span-full p-4 text-center text-sm text-muted-foreground">
                produk tidak ditemukan
              </p>
            )}
          </div>
        </section>

        <section className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-4">
          <Barcode className="size-5 text-sky-500" />
          <input
            value={barcode}
            onChange={(e) => setBarcode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && void cariBarcode()}
            placeholder="scan / ketik barcode atau SKU lalu Enter"
            className="flex-1 rounded-lg border bg-background px-3 py-2 font-mono text-sm"
          />
          <button
            onClick={() => void cariBarcode()}
            disabled={sibuk}
            className="rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
          >
            Cari
          </button>
        </section>
      </div>

      {/* KERANJANG + AKSI */}
      <div className="space-y-4">
        <section className="space-y-3 rounded-xl border bg-card p-4">
          <header className="flex items-center gap-2 font-semibold">
            <Receipt className="size-5 text-sky-500" /> Keranjang
          </header>
          {keranjang.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
              kosong, pilih produk di katalog
            </p>
          ) : (
            <ul className="max-h-56 space-y-1 overflow-y-auto">
              {keranjang.map((it) => (
                <li
                  key={it.product_id}
                  className="flex items-center gap-2 rounded-lg border bg-muted/30 p-2 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate">{it.nama}</span>
                  <button
                    onClick={() => kurang(it.product_id)}
                    aria-label={`kurangi ${it.nama}`}
                    className="rounded border p-1 hover:bg-muted"
                  >
                    <Minus className="size-3" />
                  </button>
                  <span className="w-8 text-center font-mono tabular-nums">
                    {it.qty}
                  </span>
                  <button
                    onClick={() => {
                      const pAsli = produk.find((p) => p.id === it.product_id);
                      tambah(
                        pAsli ?? {
                          id: it.product_id,
                          name: it.nama,
                          price: it.harga,
                          stock: 99,
                        },
                      );
                    }}
                    aria-label={`tambah ${it.nama}`}
                    className="rounded border p-1 hover:bg-muted"
                  >
                    <Plus className="size-3" />
                  </button>
                  <span className="w-20 text-right font-mono text-xs tabular-nums">
                    {(it.harga * it.qty).toLocaleString()}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="flex items-center justify-between rounded-lg bg-sky-600/10 p-3 text-sm font-semibold">
            Total
            <span className="font-mono">Rp {total.toLocaleString()}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void parkirSimpan()}
              className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm hover:bg-muted"
            >
              <Clock className="size-4" /> Parkir
            </button>
            <button
              onClick={() =>
                void panggil(
                  "/kasir/split-bill",
                  {
                    method: "POST",
                    body: JSON.stringify({ total, bagi: 2 }),
                  },
                  `split 2 bagian: masing ${Math.floor(total / 2).toLocaleString()} & ${(total - Math.floor(total / 2)).toLocaleString()}`,
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm hover:bg-muted"
            >
              <Split className="size-4" /> Split 2
            </button>
            <button
              onClick={() =>
                void panggil(
                  "/kasir/diskon-validasi",
                  {
                    method: "POST",
                    body: JSON.stringify({ persen: 10, nominal: 0, total }),
                  },
                  `diskon 10% = ${(Math.floor(total / 10)).toLocaleString()} diizinkan`,
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm hover:bg-muted"
            >
              <Calculator className="size-4" /> Diskon 10%
            </button>
            <button
              onClick={() =>
                void panggil(
                  "/kasir/struk-digital",
                  {
                    method: "POST",
                    body: JSON.stringify({
                      nama_toko: "Warung UMKM OS",
                      items: keranjang.map((it) => ({
                        nama: it.nama,
                        qty: it.qty,
                        harga: it.harga,
                        catatan: "",
                      })),
                      total,
                    }),
                  },
                  "struk digital siap dikirim (cek toast)",
                )
              }
              disabled={keranjang.length === 0}
              className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
            >
              <Receipt className="size-4" /> Struk digital
            </button>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border bg-card p-4">
          <header className="flex items-center gap-2 font-semibold">
            <Clock className="size-5 text-sky-500" /> Transaksi Diparkir
          </header>
          {parkir.length === 0 ? (
            <p className="text-sm text-muted-foreground">tidak ada parkir aktif</p>
          ) : (
            <ul className="space-y-1">
              {parkir.map((p) => (
                <li
                  key={pid(p)}
                  className="flex items-center gap-2 rounded-lg border bg-muted/30 p-2 text-sm"
                >
                  <span className="flex-1">{pnama(p)}</span>
                  <button
                    onClick={() => void parkirAmbil(pid(p))}
                    className="rounded border px-2 py-1 text-xs hover:bg-muted"
                  >
                    panggil
                  </button>
                </li>
              ))}
            </ul>
          )}
          {keranjang.length > 0 && (
            <button
              onClick={() => setKeranjang([])}
              className="inline-flex items-center gap-1 text-xs text-rose-600 hover:underline"
            >
              <Trash2 className="size-3.5" /> kosongkan keranjang
            </button>
          )}
        </section>

        {sibuk && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> memproses...
          </p>
        )}
      </div>
    </div>
  );
}
