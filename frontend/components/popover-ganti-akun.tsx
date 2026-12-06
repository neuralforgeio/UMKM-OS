"use client";

// FLYOUT GANTI AKUN (v1.10.5, laporan pemilik run v1.1.9 — tiga
// keluhan sekaligus):
// 1. "Sidebar menjadi terlalu ke bawah" — daftar akun v1.10.4
//    dirender DI DALAM menu akun sehingga menu menjulur melebihi
//    layar. Kini daftar hidup di KOTAK FLYOUT TERPISAH yang muncul
//    DI SAMPING menu (kanan kotak menu akun); menu akun sendiri
//    kembali pendek: Profil / Tampilan / Tema / Ganti Akun / Keluar.
// 2. "Akun yang sudah logout masih terdaftar" + "yang tampil cuma
//    akun yang login di perangkat ini" — sumber daftar kembali LOKAL
//    per perangkat (localStorage umkm.accounts); tombol Keluar
//    menghapus akun dari daftar (CatatKeluar dipanggil komponen
//    pemanggil sebelum logout), dan daftar server era v1.10.4
//    (/auth/switch-accounts) dicabut. Jadi bila pemilik hanya pernah
//    login 2 akun di perangkat ini, flyout menampilkan maksimal 1
//    kartu lain — bukan seluruh akun warung.
// 3. "Klik akun tidak ke mana-mana" — diperbaiki di server action
//    (satu signIn menimpa cookie, tanpa signOut); kartu di sini
//    memanggil action itu untuk akun bersandi, atau /login?email=
//    pra-isi untuk akun tanpa sandi tersimpan.
//
// Pemicu: tombol "Ganti Akun" di menu akun — HOVER atau KLIK
// membuka flyout (permintaan pemilik: "mouse di hover atau di click
// ke tombol Ganti Akun, nanti muncul kotak baru di samping sidebar").
// Flyout menutup saat pointer meninggalkan area menu+flyout, saat
// tombol diklik lagi, saat Escape, atau saat menu akun induknya
// menutup (unmount ikut memusnahkan portal flyout).
//
// KEAMANAN: daftar hanya {email, nama, peran, sandi?} dari
// localStorage perangkat; tidak ada permintaan jaringan; sandi
// terkirim HANYA ke endpoint login biasa lewat gantiAkunAction.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { Repeat, X } from "lucide-react";
import {
  AmbilDaftar,
  HapusAkun,
  type AkunTersimpan,
} from "@/lib/akun-tersimpan";
import { gantiAkunAction } from "@/lib/ganti-akun-action";
import { avatarGradientFor, initialsOf, roleLabelOf } from "@/lib/avatar";

/** Avatar inisial kecil; gradasi warna dari PERAN akun (konsisten
 *  dengan avatar di seluruh aplikasi). */
function AvatarAkun({ akun }: { akun: AkunTersimpan }) {
  const peran = akun.peran ?? "KASIR";
  return (
    <div
      aria-hidden="true"
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr ${avatarGradientFor(
        peran,
      )} text-[10px] font-bold text-white shadow-sm`}
    >
      {initialsOf(akun.label ?? akun.email)}
    </div>
  );
}

/**
 * TombolPemicuGantiAkun: tombol menu "Ganti Akun" + flyout daftar
 * akun. Dipasang SidebarUser DI DALAM menu akun; flyout dirender
 * lewat portal ke document.body dengan posisi dihitung DARI tombol
 * (di samping menu, sedikit di atas tombol). menuRef = ref kotak
 * menu akun — dipakai supaya flyout tetap terbuka selama pointer
 * masih berada di menu ATAU flyout (perpindahan pointer dari tombol
 * ke flyout melintasi celah 8px tidak menutup apa pun).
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

  useEffect(() => setSiap(true), []);

  const hitungPosisi = () => {
    const rect = pemicuRef.current?.getBoundingClientRect();
    if (rect) {
      // Di SAMPING menu (kanan tombol), sedikit di atas tombol supaya
      // daftar panjang tetap muat layar; minimal 8px dari tepi atas.
      setPos({
        top: Math.max(8, rect.top - 48),
        left: rect.right + 8,
      });
    }
  };

  // Tutup saat pointer meninggalkan area menu + flyout (dokumen-
  // level; celah 8px aman karena keduanya dihitung berdampingan).
  // Escape juga menutup. Hanya aktif saat flyout terbuka.
  useEffect(() => {
    if (!buka) return;
    const onMove = (e: MouseEvent) => {
      const t = e.target as Node;
      if (
        !flyoutRef.current?.contains(t) &&
        !menuRef.current?.contains(t)
      ) {
        setBuka(false);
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
    };
  }, [buka, menuRef]);

  return (
    <>
      <button
        ref={pemicuRef}
        type="button"
        role="menuitem"
        aria-haspopup="dialog"
        aria-expanded={buka}
        onClick={() => {
          if (buka) setBuka(false);
          else {
            hitungPosisi();
            setBuka(true);
          }
        }}
        onMouseEnter={() => {
          if (!buka) {
            hitungPosisi();
            setBuka(true);
          }
        }}
        title="Ganti ke akun lain di perangkat ini"
        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-shell-ink-soft transition hover:bg-shell-soft hover:text-shell-ink"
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

/**
 * FlyoutDaftarAkun: isi kotak flyout — daftar akun tersimpan DI
 * PERANGKAT INI (belum di-logout) selain akun yang sedang aktif.
 * Ref + style dioper pemanggil (portal butuh posisi absolut dokumen).
 */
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
      className="z-[110] flex max-h-80 w-72 flex-col overflow-hidden rounded-2xl border border-shell-line bg-shell-card shadow-xl shadow-shell-shadow"
    >
      <p className="px-4 pt-3 pb-2 text-[10px] font-bold tracking-wider text-shell-muted uppercase">
        Ganti akun
      </p>
      {daftar.length === 0 ? (
        <p className="px-4 pb-4 text-xs leading-relaxed text-shell-muted">
          Belum ada akun lain yang tersimpan di perangkat ini. Login
          akun lain (centang “Ingat saya”) — setelah itu akunnya
          muncul di sini untuk ganti cepat.
        </p>
      ) : (
        <>
          <div
            role="group"
            aria-label="Akun tersimpan di perangkat ini"
            className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-1.5"
          >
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
                    // Satu klik: sandi tersimpan di perangkat ini.
                    <form action={gantiAkunAction}>
                      <input type="hidden" name="email" value={akun.email} />
                      <input
                        type="hidden"
                        name="password"
                        value={akun.sandi ?? ""}
                      />
                      <button
                        type="submit"
                        disabled={sibuk}
                        title={"Masuk sebagai " + akun.email}
                        onClick={() => setSedangGanti(kunci)}
                        className="flex w-full items-center gap-2.5 rounded-xl py-2 pr-8 pl-3 text-left transition hover:bg-shell-soft disabled:opacity-60"
                      >
                        {barisInfo}
                      </button>
                    </form>
                  ) : (
                    // Dua klik: sandi tidak tersimpan -> login pra-isi.
                    <Link
                      href={
                        "/login?email=" + encodeURIComponent(akun.email)
                      }
                      title={"Masuk sebagai " + akun.email}
                      onClick={() => setSedangGanti(kunci)}
                      className="flex w-full items-center gap-2.5 rounded-xl py-2 pr-8 pl-3 text-left transition hover:bg-shell-soft"
                    >
                      {barisInfo}
                      <span className="shrink-0 text-[10px] font-semibold text-shell-muted">
                        ketik sandi
                      </span>
                    </Link>
                  )}
                  {/* Buang akun dari daftar perangkat ini. */}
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
          <p className="border-t border-shell-line px-4 py-2 text-[10px] leading-relaxed text-shell-muted">
            Akun yang pernah login &amp; belum dikeluarkan di perangkat
            ini. Keluar = hilang dari daftar.
          </p>
        </>
      )}
    </div>
  );
}
