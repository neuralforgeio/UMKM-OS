"use client";

// ThemeProvider tingkat akar (v1.7.0): tema kini PER PENGGUNA.
// app/layout.tsx (server component) membaca sesi lewat auth(), lalu
// meneruskan storageKey "theme-<idUser>" ke sini. next-themes lalu
// membaca/menulis localStorage dengan kunci itu — dua orang yang
// berbagi satu browser tetap membawa tema masing-masing.
//
// v1.10.3 (permintaan pemilik): DEFAULT PERTAMA KALI = AUTO (system).
// Tombol ganti tema di halaman login DIHAPUS; halaman login memakai
// tema otomatis/ikut sistem. Pengguna masih bebas memilih tema
// TERANG/GELAP dari Pengaturan Tampilan setelah masuk — pilihan itu
// tersimpan per-pengguna dan dihormati penuh. LoginAutoTheme memastikan
// halaman TANPA sesi (/login, /verify/[code]) mengikuti sistem KECUALI
// orang terakhir di mesin itu pernah memilih tema manual lewat cermin
// dari sesi login (pengalaman tidak "melomcat" saat keluar sesi).
import { useEffect, useRef } from "react";
import {
  ThemeProvider as NextThemesProvider,
  useTheme,
} from "next-themes";
import {
  ANONYMOUS_THEME_KEY,
  isPerUserThemeKey,
} from "@/lib/theme-storage";

/**
 * Menyalin pilihan tema (bukan hasil resolusinya — "system" tetap
 * "system") ke kunci anonim selama kunci aktif adalah kunci
 * per-pengguna. Halaman publik /login & /verify membaca kunci itu,
 * jadi mesin menampilkan tema yang terakhir DIPILIH orang yang
 * memakainya — bukan kembali ke tema sistem begitu keluar sesi.
 *
 * Hanya perubahan SESUDAH mount yang dicerminkan: efek ini sengaja
 * melewati nilai awal (useRef penanda), supaya sekadar membuka
 * halaman sebagai pengguna baru (temanya masih default "system")
 * TIDAK menimpa pilihan anonim yang sudah tersimpan di mesin itu.
 */
function AnonymousThemeMirror({ enabled }: { enabled: boolean }) {
  const { theme } = useTheme();
  const lewatiNilaiAwal = useRef(true);
  useEffect(() => {
    if (!enabled || typeof theme !== "string") return;
    if (lewatiNilaiAwal.current) {
      lewatiNilaiAwal.current = false;
      return;
    }
    try {
      window.localStorage.setItem(ANONYMOUS_THEME_KEY, theme);
    } catch {
      // Penyimpanan pribat browser penuh/diblokir — cermin gagal
      // bukan masalah fatal; tema per-pengguna tetap tersimpan.
    }
  }, [theme, enabled]);
  return null;
}

/**
 * LoginAutoTheme (v1.10.3): untuk halaman TANPA sesi (storageKey
 * generik) — jika belum ada pilihan tersimpan di mesin ini, paksa
 * tema "system" (auto). Ini menutup celah warisan: pengguna lama
 * yang dulu menggeser pil tema DI HALAMAN LOGIN meninggalkan kunci
 * anonim "light"/"dark" — tanpa tombol tema di login, nilai itu
 * akan mengunci tema login selamanya. Dengan komponen ini, tema
 * login kembali auto; pilihan manual yang dibuat DARI DALAM sesi
 * (Pengaturan Tampilan) tetap dihormati lewat cermin AnonymousTheme-
 * Mirror. Untuk benar-benar kembali ke auto: pilih "Gunakan
 * Pengaturan Sistem" di Pengaturan Tampilan (menulis "system").
 */
function LoginAutoTheme({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    try {
      const tersimpan = window.localStorage.getItem(ANONYMOUS_THEME_KEY);
      // "system" eksplisit atau belum ada pilihan = sudah auto.
      // "light"/"dark" = pilihan manual pengguna (dari Pengaturan
      // Tampilan) — dihormati supaya konsol dan login tidak
      // melomcat; nilai "system" yang ditulis dari Pengaturan juga
      // dihormati provider.
      if (tersimpan === "light" || tersimpan === "dark") return;
      if (tersimpan !== "system") {
        window.localStorage.setItem(ANONYMOUS_THEME_KEY, "system");
      }
    } catch {
      // localStorage penuh/diblokir — tema jatuh ke default provider
      // ("system") yang memang sudah auto. Aman.
    }
  }, [enabled]);
  return null;
}

export function ThemeProvider({
  children,
  storageKey,
}: {
  children: React.ReactNode;
  /** Undefined = kunci generik "theme" (halaman tanpa sesi). */
  storageKey?: string;
}) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      storageKey={storageKey}
    >
      <AnonymousThemeMirror enabled={isPerUserThemeKey(storageKey)} />
      <LoginAutoTheme enabled={!isPerUserThemeKey(storageKey)} />
      {children}
    </NextThemesProvider>
  );
}
