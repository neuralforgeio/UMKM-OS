"use client";

// Chip profil di kanan navbar SEMUA halaman (v2.2.0, portal v2.2.1).
//
// Permintaan pemilik: navbar tiap halaman memperkenalkan pengguna —
// avatar, nama lengkap, email — dan sekali klik membuka menu kecil di
// bawahnya: Profil Saya (/account), Pengaturan Tampilan (/settings),
// atau Keluar. Tombol ganti tema yang dulu menempel di sini DIHAPUS:
// tema hanya diatur di halaman /settings (link pintasnya ada di menu).
//
// v2.2.1 — MENU MELALUI PORTAL: dropdown kini dirender ke document.body
// dengan position:fixed + z-[100]. Sebelumnya dropdown hidup di dalam
// header yang membentuk stacking context sendiri (relative z-10);
// sementara <main> halaman juga relative z-10 dan datang lebih
// belakangan di DOM — sehingga kartu dashboard/laporan MELUKIS DI ATAS
// menu yang sedang terbuka ("tertumpuk"). Lewat portal, urutan stacking
// halaman tidak lagi relevan: satu perbaikan berlaku untuk semua shell
// sekaligus. Menu menutup saat scroll (termasuk daftar internal seperti
// grid produk kasir), resize, Escape, atau klik di luar.
//
// Data masuk sebagai prop biasa dari server component pemanggil
// (lihat lib/session-user.ts) — token sesi tidak pernah melintas ke
// komponen client ini.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import {
  ChevronDown,
  LogOut,
  Palette,
  UserRound,
} from "lucide-react";
import {
  avatarGradientFor,
  initialsOf,
  roleLabelOf,
  userPhotoUrl,
} from "@/lib/avatar";
import { logoutAction } from "@/lib/logout-action";
import { CatatKeluar } from "@/lib/akun-tersimpan";
import { TombolPemicuGantiAkun } from "@/components/popover-ganti-akun";

export type UserMenuUser = {
  name: string | null;
  email: string | null;
  role: "OWNER" | "KASIR" | "DEVELOPER" | null;
  photoVersion: number;
};

/** Lingkaran avatar — foto unggahan bila ada, inisial di gradasi peran
 * bila belum. Ukuran diatur lewat className agar bisa dipakai navbar
 * (kecil) maupun halaman profil (besar). */
export function UserAvatar({
  user,
  className = "h-9 w-9 text-xs",
}: {
  user: UserMenuUser;
  className?: string;
}) {
  const [photoBroken, setPhotoBroken] = useState(false);
  // v2.4.1: versi foto berubah (unggah baru setelah 404/hapus) wajib
  // mencoba memuat ulang — tanpa reset ini photoBroken lama membuat
  // avatar terjebak di inisial selamanya walau foto baru sudah ada.
  useEffect(() => {
    setPhotoBroken(false);
  }, [user.photoVersion]);
  const photoUrl = userPhotoUrl(user.photoVersion);

  if (photoUrl && !photoBroken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoUrl}
        alt={`Foto ${user.name ?? "pengguna"}`}
        className={`${className} shrink-0 rounded-full object-cover ring-2 ring-shell-bg/80`}
        // Foto dihapus tepat setelah navbar dirender? Jatuh ke inisial
        // tanpa merusak layout (bukan ikon gambar pecah).
        onError={() => setPhotoBroken(true)}
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className={`${className} flex shrink-0 items-center justify-center rounded-full ${avatarGradientFor(
        user.role,
      )} font-bold text-white shadow-sm`}
    >
      {initialsOf(user.name)}
    </div>
  );
}

export function UserMenu({
  user,
  className = "",
}: {
  user: UserMenuUser;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // Posisi menu dihitung dari koordinat tombol saat dibuka — menu
  // dipasang fixed pada viewport (portal), bukan pada header.
  const [menuPos, setMenuPos] = useState({ top: 0, right: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const placeMenu = useCallback(() => {
    const btn = rootRef.current?.querySelector("button");
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    setMenuPos({
      // Sisi kanan menu sejajar sisi kanan chip; jarak disimpan dari
      // tepi kanan viewport supaya tidak perlu menghitung lebar menu.
      top: Math.max(8, Math.min(rect.bottom + 8, window.innerHeight - 340)),
      right: Math.max(8, window.innerWidth - rect.right),
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    placeMenu();
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        rootRef.current?.contains(target) ||
        menuRef.current?.contains(target) ||
        // v1.2.2: flyout "Ganti Akun" dirender PORTAL ke body (bukan
        // anak DOM menu) — tanpa pengecualian ini, mousedown pertama
        // di dalam flyout dianggap "klik di luar menu" dan menu induk
        // menutup semuanya sebelum click selesai (flyout terlihat
        // tapi "gabisa click sama sekali").
        target instanceof Element &&
        target.closest('[data-flyout-ganti-akun="1"]') !== null
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    // Scroll (termasuk daftar internal seperti grid produk kasir —
    // makanya listener dipasang fase capture) dan resize cukup
    // MENUTUP menu: memindahkannya mengikuti scroll justru terasa
    // "melompat" dan bisa menutupi konten yang sedang dibaca.
    // v1.2.2: scroll INTERNAL flyout (daftar akun panjang) tidak
    // ikut menutup — event dari dalam flyout diabaikan.
    const onViewportChange = (e: Event) => {
      if (
        e.target instanceof Element &&
        e.target.closest('[data-flyout-ganti-akun="1"]') !== null
      ) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open, placeMenu]);

  const name = user.name?.trim() || "Pengguna";
  const email = user.email ?? "";

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Profil & sesi"
        className="flex max-w-[16rem] items-center gap-2.5 rounded-full border border-shell-line bg-shell-card/80 py-1 pl-1 pr-2.5 text-left backdrop-blur transition hover:border-shell-line-strong hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-shell-primary sm:max-w-[20rem]"
      >
        <UserAvatar user={user} />
        <span className="hidden min-w-0 flex-col leading-tight sm:flex">
          <span className="truncate text-sm font-semibold text-shell-ink">
            {name}
          </span>
          <span className="truncate text-[11px] text-shell-muted">
            {email}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-shell-muted transition-transform ${
            open ? "rotate-180" : ""
          }`}
        />
      </button>

      {/* PORTAL: keluar dari stacking context header halaman — menu
          selalu tampil paling depan di halaman mana pun. */}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ position: "fixed", top: `${menuPos.top}px`, right: `${menuPos.right}px` }}
            className="z-[100] w-64 overflow-hidden rounded-xl border border-shell-line bg-shell-card shadow-2xl shadow-shell-shadow"
          >
            {/* Kepala menu: identitas + peran — konteks sebelum aksi. */}
            <div className="flex items-center gap-3 border-b border-shell-line px-4 py-3.5">
              <UserAvatar user={user} className="h-10 w-10 text-sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-shell-ink">
                  {name}
                </p>
                <p className="truncate text-xs text-shell-muted">
                  {email || roleLabelOf(user.role)}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-shell-primary-strong">
                  {roleLabelOf(user.role)}
                </p>
              </div>
            </div>

            <nav className="p-1.5">
              <Link
                href="/account"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-shell-ink-soft transition hover:bg-shell-soft hover:text-shell-ink"
              >
                <UserRound className="h-4 w-4 text-shell-muted" />
                Profil Saya
              </Link>
              <Link
                href="/settings"
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium text-shell-ink-soft transition hover:bg-shell-soft hover:text-shell-ink"
              >
                <Palette className="h-4 w-4 text-shell-muted" />
                Pengaturan Tampilan
              </Link>
            </nav>

            <div className="border-t border-shell-line p-1.5">
              {/* v1.11.0: "Ganti Akun" kini FLYOUT AKUN SUNGGUHAN (pola
                  sama dengan menu akun sidebar) — daftar akun perangkat
                  + form tambah akun, jalan untuk SEMUA role. Dulu link
                  /login polos yang dibanting balik proxy untuk sesi
                  aktif: klik = "diam di tempat" di halaman owner/kasir. */}
              <TombolPemicuGantiAkun
                emailAktif={email.toLowerCase()}
                menuRef={menuRef}
              />
              {/* Server action (lib/logout-action) — cookie sesi dibuang
                  di server lalu dilempar ke /login. Keluar juga
                  MENGHAPUS akun ini dari daftar ganti akun perangkat —
                  akun yang sudah dikeluarkan tidak pernah tampil lagi
                  sebagai pilihan (laporan pemilik run v1.1.9). */}
              <form
                action={logoutAction}
                onSubmit={() => CatatKeluar(user?.email ?? "")}
              >
                <button
                  type="submit"
                  role="menuitem"
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold text-shell-bad transition hover:bg-shell-bad/10"
                >
                  <LogOut className="h-4 w-4" />
                  Keluar
                </button>
              </form>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
