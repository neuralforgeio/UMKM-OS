"use client";

// FLYOUT GANTI AKUN v2 (v1.11.0, tindak lanjut laporan pemilik run
// v1.1.10 — "semuanya dirubah" namun fitur inti diperbaiki total):
// 1. SEMUA ROLE: dipakai BUKAN hanya sidebar developer — juga menu
//    akun topbar (UserMenu) di halaman owner/kasir yang dulu hanya
//    link /login mati (proxy membanting balik -> "diam di tempat").
// 2. TOMBOL X AMAN: seluruh klik di dalam flyout dihentikan di root
//    flyout (stopPropagation) supaya TIDAK menembus ke listener klik
//    dokumen milik menu induk (dulu: tekan X malah menutup menu).
// 3. HOVER-INTENT: perpindahan pointer pemicu->flyout diberi jeda
//    250 ms sebelum dianggap "menjauh" — melewati celah 8 px tidak
//    lagi menutup flyout secara tidak sengaja.
// 4. TAMBAH AKUN INLINE (permintaan pemilik: "seharusnya bisa di
//    tambahkan via situ... jadi yang menambahkan via situ akan bisa
//    masuk ke bagian ganti akun, untuk role apapun"): form email +
//    sandi + "ingat sandi" di dasar flyout. Submit = gantiAkunAction
//    (signIn akun itu); bila "ingat" dicentang, akun dicatat ke
//    daftar perangkat (SimpanSetelahLogin) SEBELUM submit sehingga
//    sesudah masuk ia sudah hadir di daftar ganti akun. Gagal login
//    -> gantiAkunAction melempar ke /login?email= pra-isi.
//
// KEAMANAN: daftar hanya {email, nama, peran, sandi?} dari
// localStorage perangkat; tidak ada permintaan jaringan tambahan;
// sandi terkirim HANYA ke endpoint login biasa lewat gantiAkunAction.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { Plus, Repeat, X } from "lucide-react";
import {
  AmbilDaftar,
  HapusAkun,
  SimpanSetelahLogin,
  ValidEmail,
  type AkunTersimpan,
} from "@/lib/akun-tersimpan";
import { gantiAkunAction } from "@/lib/ganti-akun-action";
import { avatarGradientFor, initialsOf, roleLabelOf } from "@/lib/avatar";

const JEDA_TUTUP_MS = 250;

/** Avatar inisial kecil; gradasi warna dari PERAN akun. */
function AvatarAkun({ akun }: { akun: AkunTersimpan }) {
  const peran = akun.peran ?? "KASIR";
  return (
    <div
      aria-hidden="true"
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${avatarGradientFor(
        peran,
      )} text-[10px] font-bold text-white`}
    >
      {initialsOf(akun.label ?? akun.email)}
    </div>
  );
}

/**
 * TombolPemicuGantiAkun: tombol menu "Ganti Akun" + flyout daftar
 * akun. Dipasang DI DALAM menu akun (sidebar maupun topbar); flyout
 * dirender portal ke document.body di SAMPING tombol. menuRef = ref
 * kotak menu akun induk — pointer masih di menu ATAU flyout = tetap
 * terbuka; keluar keduanya selama JEDA_TUTUP_MS = menutup.
 */
export function TombolPemicuGantiAkun({
  emailAktif,
  menuRef,
}: {
  emailAktif: string;
  menuRef: React.RefObject<HTMLDivElement | null>;
}) {
  const [buka, setBuka] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const [siap, setSiap] = useState(false);
  const pemicuRef = useRef<HTMLButtonElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const timerTutup = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setSiap(true), []);

  const bukaSekarang = () => {
    if (timerTutup.current) {
      clearTimeout(timerTutup.current);
      timerTutup.current = null;
    }
    const rect = pemicuRef.current?.getBoundingClientRect();
    if (rect) {
      // v1.2.1 (laporan pemilik "klik ganti akun tidak terjadi apa
      // apa"): flyout dulu SELALU ditaruh di kanan pemicu (left =
      // rect.right + 8). Dipicu dari menu akun TOPBAR yang menempel
      // tepi kanan viewport, posisi itu jatuh DI LUAR layar — flyout
      // terbuka tapi tak terlihat. Kini bila tidak muat di kanan,
      // flyout ditampilkan di KIRI pemicu.
      const LEBAR = 288; // w-72
      let left = rect.right + 8;
      if (left + LEBAR > window.innerWidth - 8) {
        left = Math.max(8, rect.left - LEBAR - 8);
      }
      // v1.2.2 (laporan pemilik run v1.2.1: "di developer tidak
      // terjadi apa apa"): dipicu dari menu akun DASAR SIDEBAR, top =
      // rect.top - 56 menjatuhkan flyout 22rem (352px) menembus tepi
      // bawah viewport — tombol "Masuk dengan akun ini" terpotong dan
      // tak tersentuh. Kini tinggi penuh flyout dijamin muat: top
      // di-clamp ke window.innerHeight - TINGGI - 8.
      const TINGGI = 352; // max-h-[22rem]
      const top = Math.max(
        8,
        Math.min(rect.top - 56, window.innerHeight - TINGGI - 8),
      );
      setPos({ top, left });
    }
    setBuka(true);
  };

  const jadwalTutup = () => {
    if (timerTutup.current) clearTimeout(timerTutup.current);
    timerTutup.current = setTimeout(() => setBuka(false), JEDA_TUTUP_MS);
  };

  useEffect(() => {
    if (!buka) return;
    const masihDiArea = (t: Node | null) =>
      !!t &&
      (flyoutRef.current?.contains(t) === true ||
        menuRef.current?.contains(t) === true ||
        pemicuRef.current?.contains(t) === true);

    const onMove = (e: MouseEvent) => {
      if (masihDiArea(e.target as Node | null)) {
        if (timerTutup.current) {
          clearTimeout(timerTutup.current);
          timerTutup.current = null;
        }
      } else {
        jadwalTutup();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBuka(false);
    };
    document.addEventListener("mousemove", onMove);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("keydown", onKey);
      if (timerTutup.current) clearTimeout(timerTutup.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buka, menuRef]);

  return (
    <>
      <button
        ref={pemicuRef}
        type="button"
        role="menuitem"
        aria-haspopup="dialog"
        aria-expanded={buka}
        // v1.2.2 (laporan pemilik run v1.2.1: "di developer, klik
        // ganti akun tidak terjadi apa apa"): klik dulu TOGGLE — bila
        // flyout sudah terbuka oleh hover, klik justru MENUTUP,
        // terlihat "tidak terjadi apa apa" (buka-tutup sekejap). Kini
        // klik SELALU memastikan terbuka + posisi disegarkan (rect
        // bisa berubah sejak hover); menutup cukup lewat mouse keluar
        // area / Escape / klik di luar, bukan lewat tombol ini.
        onClick={() => bukaSekarang()}
        onMouseEnter={() => {
          if (!buka) bukaSekarang();
        }}
        title="Ganti ke akun lain di perangkat ini"
        className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-shell-ink-soft transition hover:bg-shell-soft hover:text-shell-ink"
      >
        <Repeat className="h-4 w-4 text-shell-muted" />
        Ganti Akun
      </button>
      {siap &&
        buka &&
        createPortal(
          <FlyoutDaftarAkun
            emailAktif={emailAktif}
            flyoutRef={flyoutRef}
            style={{
              position: "fixed",
              top: `${pos.top}px`,
              left: `${pos.left}px`,
            }}
          />,
          document.body,
        )}
    </>
  );
}

/** Form tambah akun inline di dasar flyout. Submit = langsung ganti
 *  ke akun itu; "ingat sandi" mencatatnya ke daftar perangkat. */
function FormTambahAkun({ onTambah }: { onTambah: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [sandi, setSandi] = useState("");
  const [ingat, setIngat] = useState(true);
  const [galat, setGalat] = useState("");

  const kirim = (fd: FormData) => {
    // Hanya untuk jalur GAGAL validasi (onSubmit sudah memblokir
    // pengiriman); menampilkan pesan galat di bawah form.
    const em = String(fd.get("email") ?? "").trim().toLowerCase();
    const pw = String(fd.get("password") ?? "");
    if (!ValidEmail(em)) {
      setGalat("Format email belum benar.");
      return;
    }
    if (pw.length === 0) {
      setGalat("Sandi wajib diisi.");
      return;
    }
    setGalat("");
  };

  return (
    <form
      action={gantiAkunAction}
      onSubmit={(e) => {
        e.stopPropagation();
        // v1.2.2: validasi manual dulu (format email/sandi). Gagal =
        // preventDefault + pesan galat. Lolos = JANGAN preventDefault —
        // form ber-action server action harus tetap terkirim; dulu
        // alur validasi-lolos juga terblokir sehingga klik tombol
        // "Masuk dengan akun ini" terasa mati ("gabisa click sama
        // sekali"). Akun dicatat ke daftar perangkat sebelum terkirim.
        const fd = new FormData(e.currentTarget);
        const em = String(fd.get("email") ?? "").trim().toLowerCase();
        const pw = String(fd.get("password") ?? "");
        if (!ValidEmail(em) || pw.length === 0) {
          e.preventDefault();
          kirim(fd);
          return;
        }
        if (ingat) {
          SimpanSetelahLogin(em, pw);
        }
        onTambah(em);
      }}
      onClick={(e) => e.stopPropagation()}
      className="border-t border-shell-line px-3 pt-2.5 pb-3"
    >
      <p className="mb-2 text-[10px] font-bold tracking-wider text-shell-muted uppercase">
        Tambah akun
      </p>
      <input
        type="email"
        name="email"
        required
        autoComplete="username"
        placeholder="email@warung.id"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="w-full rounded-lg border border-shell-line bg-shell-bg px-2.5 py-1.5 text-xs text-shell-ink outline-none focus:border-shell-primary"
      />
      <input
        type="password"
        name="password"
        required
        autoComplete="current-password"
        placeholder="sandi akun itu"
        value={sandi}
        onChange={(e) => setSandi(e.target.value)}
        className="mt-1.5 w-full rounded-lg border border-shell-line bg-shell-bg px-2.5 py-1.5 text-xs text-shell-ink outline-none focus:border-shell-primary"
      />
      <label className="mt-2 flex items-center gap-1.5 text-[11px] text-shell-muted">
        <input
          type="checkbox"
          checked={ingat}
          onChange={(e) => setIngat(e.target.checked)}
          className="h-3.5 w-3.5 accent-[var(--shell-primary)]"
        />
        Ingat sandi di perangkat ini
      </label>
      {galat && <p className="mt-1.5 text-[11px] text-shell-bad">{galat}</p>}
      <button
        type="submit"
        className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-shell-primary px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-shell-primary-strong"
      >
        <Plus className="h-3.5 w-3.5" />
        Masuk dengan akun ini
      </button>
    </form>
  );
}

/** Isi flyout: daftar akun tersimpan di perangkat ini + form tambah. */
function FlyoutDaftarAkun({
  emailAktif,
  flyoutRef,
  style,
}: {
  emailAktif: string;
  flyoutRef: React.RefObject<HTMLDivElement | null>;
  style: React.CSSProperties;
}) {
  const [daftar, setDaftar] = useState<AkunTersimpan[]>([]);
  // v1.2.2: indikator "sedang ganti" dipasang saat PROSES submit sudah
  // berjalan (onSubmit), bukan saat tombol ditekan — tombol yang
  // menonaktifkan dirinya di tengah klik membatalkan submitnya sendiri.
  const [sedangGanti, setSedangGanti] = useState<string | null>(null);

  useEffect(() => {
    setDaftar(AmbilDaftar().filter((a) => a.email !== emailAktif));
  }, [emailAktif]);

  return (
    <div
      ref={flyoutRef}
      style={style}
      role="dialog"
      aria-label="Ganti akun"
      // v1.2.2: penanda untuk menu induk (user-menu/sidebar-user) agar
      // mousedown/scroll DI DALAM flyout tidak dianggap "klik di luar"
      // — flyout ini dirender portal ke body, bukan anak DOM menu.
      data-flyout-ganti-akun="1"
      onClick={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      className="z-[110] flex max-h-[22rem] w-72 flex-col overflow-hidden rounded-xl border border-shell-line bg-shell-card shadow-2xl shadow-shell-shadow"
    >
      <p className="px-4 pt-3 pb-2 text-[10px] font-bold tracking-wider text-shell-muted uppercase">
        Ganti akun
      </p>
      {daftar.length === 0 ? (
        <p className="px-4 pb-2 text-xs leading-relaxed text-shell-muted">
          Belum ada akun lain tersimpan. Tambahkan lewat form di bawah —
          setelah masuk, akunnya muncul di sini.
        </p>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5">
          {daftar.map((akun) => {
            const kunci = akun.email;
            const sibuk = sedangGanti === kunci;
            const bisaInstan =
              typeof akun.sandi === "string" && akun.sandi.length > 0;
            const barisInfo = (
              <>
                <AvatarAkun akun={akun} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-bold text-shell-ink">
                    {akun.label ?? akun.email}
                  </span>
                  <span className="block truncate text-[11px] text-shell-muted">
                    {akun.peran ? roleLabelOf(akun.peran) + " · " : ""}
                    {akun.email}
                  </span>
                </span>
              </>
            );
            return (
              <div key={kunci} className="group/akun relative">
                {bisaInstan ? (
                  <form
                    action={gantiAkunAction}
                    onClick={(e) => e.stopPropagation()}
                    onSubmit={() => setSedangGanti(kunci)}
                  >
                    <input type="hidden" name="email" value={akun.email} />
                    <input
                      type="hidden"
                      name="password"
                      value={akun.sandi ?? ""}
                    />
                    {/* v1.2.2 (laporan pemilik run v1.2.1: "malah
                        gabisa click sama sekali"): onClick dulu
                        memanggil setSedangGanti yang MENONAKTIFKAN
                        tombol ini sendiri di tengah aktivasi klik —
                        browser membatalkan submit form ketika tombol
                        peng-submit berubah disabled sebelum click
                        selesai (klik "ditelan", console bersih).
                        Kini indikator sibuk dipasang saat PROSES
                        submit sudah berjalan (onSubmit form), bukan
                        saat tombol ditekan — tombol tidak pernah
                        menonaktifkan dirinya di tengah klik. */}
                    <button
                      type="submit"
                      disabled={sibuk}
                      title={"Masuk sebagai " + akun.email}
                      className="flex w-full items-center gap-2.5 rounded-lg py-2 pr-8 pl-2.5 text-left transition hover:bg-shell-soft disabled:opacity-60"
                    >
                      {barisInfo}
                    </button>
                  </form>
                ) : (
                  <Link
                    href={"/login?ganti=1&email=" + encodeURIComponent(akun.email)}
                    title={"Masuk sebagai " + akun.email}
                    className="flex w-full items-center gap-2.5 rounded-lg py-2 pr-8 pl-2.5 text-left transition hover:bg-shell-soft"
                  >
                    {barisInfo}
                    <span className="shrink-0 text-[10px] font-semibold text-shell-muted">
                      ketik sandi
                    </span>
                  </Link>
                )}
                <button
                  type="button"
                  aria-label={"Hapus " + akun.email + " dari daftar"}
                  title="Hapus dari daftar perangkat ini"
                  onClick={(e) => {
                    e.stopPropagation();
                    HapusAkun(kunci);
                    setDaftar((d) => d.filter((a) => a.email !== kunci));
                  }}
                  className="absolute top-1/2 right-2 hidden -translate-y-1/2 rounded-md p-1 text-shell-muted transition hover:bg-shell-soft hover:text-shell-bad group-hover/akun:block"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}
      <FormTambahAkun onTambah={(em) => setSedangGanti(em)} />
    </div>
  );
}