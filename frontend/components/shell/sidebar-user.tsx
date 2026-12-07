"use client";

// Menu akun di dasar sidebar UMKM OS v1.1.0.
//
// Permintaan pemilik: menu profil di topbar DIHAPUS; orang yang ingin
// mengakses profil, mengganti tema, atau keluar cukup menekan baris
// akun di dasar sidebar (berlaku di semua role). Menu terbuka ke ATAS
// (posisi pemicu memang di dasar layar) dan dirender lewat portal ke
// document.body dengan position:fixed + z-[100] (pola menu profil lama
// v2.2.1) supaya kartu halaman tidak pernah menumpukinya. Menutup saat
// Escape, klik di luar, scroll, atau resize.
//
// Isi menu: Profil Akun (/account), Pengaturan Tampilan (/settings),
// Ganti Tema (saklar nyata next-themes, terang <-> gelap), dan Keluar
// (server action logoutAction yang membuang cookie sesi lalu lompat ke
// /login). Saat sidebar diringkatkan hanya avatar yang tampil pada layar
// lebar; laci ponsel selalu menampilkan nama lengkap.

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useTheme } from "next-themes";
import {
  ChevronUp,
  LogOut,
  Moon,
  Palette,
  Sun,
  UserRound,
} from "lucide-react";
import { UserAvatar, type UserMenuUser } from "@/components/user-menu";
import { TombolPemicuGantiAkun } from "@/components/popover-ganti-akun";
import { roleLabelOf } from "@/lib/avatar";
import { CatatKeluar, PerbaruiLabel } from "@/lib/akun-tersimpan";
import { logoutAction } from "@/lib/logout-action";

// Perkiraan tinggi menu (dipakai menempatkan popover DI ATAS pemicu).
// v1.10.5: daftar akun pindah ke FLYOUT DI SAMPING (bukan di dalam
// menu) — menu kembali pendek, perkiraan diturunkan kembali.
const TINGGI_MENU = 300;

export function SidebarUser({
  user,
  collapsed,
}: {
  user: UserMenuUser;
  collapsed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState({ top: 0, left: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const { resolvedTheme, setTheme } = useTheme();
  const [siap, setSiap] = useState(false);

  useEffect(() => {
    setSiap(true);
  }, []);

  const placeMenu = useCallback(() => {
    const btn = rootRef.current?.querySelector("button");
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    setMenuPos({
      // Menu dibuka ke ATAS dari pemicu (pemicu ada di dasar sidebar);
      // dibatasi minimal 8px dari tepi atas viewport.
      top: Math.max(8, rect.top - TINGGI_MENU),
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 272)),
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
        // di dalam flyout dianggap "klik di luar menu" dan menu
        // menutup semuanya sebelum click selesai (laporan pemilik:
        // "gabisa click sama sekali").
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
    // v1.2.2: scroll INTERNAL flyout tidak ikut menutup menu (daftar
    // akun bisa digulir); scroll halaman/panel lain tetap menutup.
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
  const sembunyiText = collapsed ? "lg:hidden" : "";
  const gelap = resolvedTheme === "dark";
  const nama = user.name?.trim() || "Pengguna";
  const surel = user.email ?? "";

  // v1.10.5: sinkronkan nama + peran akun AKTIF ke daftar akun
  // perangkat — kartu di flyout "Ganti Akun" selalu memperlihatkan
  // identitas segar (mis. nama baru setelah ubah profil) tanpa
  // menunggu login ulang. Sandi & urutan LRU tidak tersentuh.
  useEffect(() => {
    if (surel.includes("@")) {
      PerbaruiLabel(surel, user.name, user.role);
    }
  }, [surel, user.name, user.role]);

  return (
    <div
      ref={rootRef}
      className={`border-t border-shell-line px-3 py-3 ${
        collapsed ? "lg:px-0" : ""
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => {
          // v1.10.3 (permintaan pemilik): popover akun juga terbuka
          // saat HOVER pemicu — ganti akun jadi sekali gerak mouse.
          // Klik tetap Toggle untuk perangkat sentuh; hover hanya
          // MEMBUKA (tidak pernah menutup) supaya tidak "kedip" saat
          // pointer lewat tak sengaja lalu berhenti di atas pemicu.
          setOpen(true);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Menu akun: profil, tampilan, tema, ganti akun, keluar"
        className={`flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left transition hover:bg-shell-soft ${
          collapsed ? "lg:justify-center lg:px-0" : ""
        }`}
      >
        <UserAvatar user={user} className="h-9 w-9 text-xs" />
        <span className={`min-w-0 flex-1 ${sembunyiText}`}>
          <span className="block truncate text-[11px] font-bold leading-tight text-shell-ink">
            {nama}
          </span>
          <span className="mt-0.5 block truncate text-[10px] leading-tight text-shell-muted">
            {roleLabelOf(user.role)}
          </span>
        </span>
        <ChevronUp
          className={`h-4 w-4 shrink-0 text-shell-muted transition-transform ${
            open ? "rotate-180" : ""
          } ${sembunyiText}`}
        />
      </button>

      {/* PORTAL: keluar dari stacking context halaman, menu selalu
          tampil paling depan (pola v2.2.1). v1.10.3: onMouseEnter
          menahan popover tetap terbuka saat pointer berpindah dari
          pemicu ke isi menu (perilaku hover penuh). */}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Menu akun"
            onMouseEnter={() => setOpen(true)}
            style={{
              position: "fixed",
              top: `${menuPos.top}px`,
              left: `${menuPos.left}px`,
            }}
            className="z-[100] w-64 overflow-hidden rounded-2xl border border-shell-line bg-shell-card shadow-xl shadow-shell-shadow"
          >
            {/* Kepala menu: identitas + peran, konteks sebelum aksi. */}
            <div className="flex items-center gap-3 border-b border-shell-line px-4 py-3.5">
              <UserAvatar user={user} className="h-10 w-10 text-sm" />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-shell-ink">
                  {nama}
                </p>
                <p className="truncate text-xs text-shell-muted">
                  {surel || roleLabelOf(user.role)}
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
                Profil Akun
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
              <button
                type="button"
                role="menuitem"
                onClick={() => setTheme(gelap ? "light" : "dark")}
                title={
                  siap
                    ? gelap
                      ? "Aktifkan tema terang"
                      : "Aktifkan tema gelap"
                    : "Ganti tema tampilan"
                }
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm font-medium text-shell-ink-soft transition hover:bg-shell-soft hover:text-shell-ink"
              >
                {siap && gelap ? (
                  <Sun className="h-4 w-4 text-shell-muted" />
                ) : (
                  <Moon className="h-4 w-4 text-shell-muted" />
                )}
                {siap && gelap ? "Ganti ke Tema Terang" : "Ganti ke Tema Gelap"}
              </button>
            </nav>

            <div className="border-t border-shell-line p-1.5">
              {/* v1.10.5 GANTI AKUN (permintaan pemilik run v1.1.9):
                  tombol "Ganti Akun" di menu — hover/klik memunculkan
                  KOTAK FLYOUT DI SAMPING menu berisi akun yang pernah
                  login di perangkat ini dan belum di-logout (bersandi =
                  satu klik masuk; tanpa sandi = login pra-isi email).
                  Daftar TIDAK lagi dirender di dalam menu — menu akun
                  kembali pendek, tidak menjuruskan sidebar ke bawah. */}
              <TombolPemicuGantiAkun
                emailAktif={surel.toLowerCase()}
                menuRef={menuRef}
              />
              {/* Server action (lib/logout-action): cookie sesi dibuang di
                  server lalu dilempar ke /login. v1.10.5: Keluar juga
                  MENGHAPUS akun ini dari daftar ganti akun perangkat
                  (CatatKeluar di client sebelum submit) — akun yang sudah
                  dikeluarkan tidak pernah tampil lagi sebagai pilihan. */}
              <form
                action={logoutAction}
                onSubmit={() => CatatKeluar(surel)}
              >
                <button
                  type="submit"
                  role="menuitem"
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-semibold text-shell-bad transition hover:bg-shell-bad/10"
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
