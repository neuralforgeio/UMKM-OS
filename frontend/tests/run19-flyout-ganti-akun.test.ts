import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// GUARD RUN-19 (v1.10.5 / backend 2.7.4) — tiga keluhan pemilik
// run v1.1.9 dikunci satu per satu:
// (1) "sidebar menjadi terlalu ke bawah" -> daftar akun TIDAK
//     boleh dirender di dalam menu akun; harus flyout terpisah
//     DI SAMPING (portal + position fixed).
// (2) "cuma login 2 akun, jangan tampilkan semua" -> sumber daftar
//     = localStorage per perangkat; TIDAK ada fetch daftar akun.
// (3) "owner@umkm.local sudah di-logout, jangan terdaftar" ->
//     tombol Keluar memanggil CatatKeluar (hapus dari daftar).

function bacaFE(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf-8");
}

describe("run-19: flyout DI SAMPING (bukan di dalam menu)", () => {
  it("flyout dirender lewat portal + position:fixed (z di atas menu)", () => {
    const p = bacaFE("components/popover-ganti-akun.tsx");
    expect(p).toContain("createPortal");
    expect(p).toContain('position: "fixed"');
    expect(p).toContain("z-[110]");
    // posisi dihitung DARI tombol pemicu (di samping kanan tombol)
    expect(p).toContain("rect.right + 8");
  });

  it("pemicu: hover ATAU klik membuka; mouse keluar area menutup", () => {
    const p = bacaFE("components/popover-ganti-akun.tsx");
    expect(p).toContain("export function TombolPemicuGantiAkun");
    expect(p).toContain("onMouseEnter");
    expect(p).toContain('aria-haspopup="dialog"');
    expect(p).toContain("mousemove");
    expect(p).toContain('e.key === "Escape"');
  });

  it("menu akun sidebar TIDAK lagi memuat daftar akun (tinggi menu turun)", () => {
    const s = bacaFE("components/shell/sidebar-user.tsx");
    expect(s).toContain("TombolPemicuGantiAkun");
    expect(s).not.toContain("GantiAkunSection");
    // perkiraan tinggi menu diturunkan kembali (daftar pindah keluar)
    expect(s).toContain("const TINGGI_MENU = 300");
  });
});

describe("run-19: sumber daftar = perangkat ini saja", () => {
  it("flyout membaca AmbilDaftar() — tanpa fetch jaringan", () => {
    const p = bacaFE("components/popover-ganti-akun.tsx");
    expect(p).toContain("AmbilDaftar()");
    expect(p).not.toContain("goFetch");
    expect(p).not.toContain("fetch(");
    expect(p).toContain('a.email !== emailAktif');
  });

  it("dua jalur masuk tetap ada (bersandi 1 klik / tanpa sandi pra-isi)", () => {
    const p = bacaFE("components/popover-ganti-akun.tsx");
    expect(p).toContain("gantiAkunAction");
    expect(p).toContain('name="password"');
    expect(p).toContain("/login?email=");
    expect(p).toContain("ketik sandi");
  });

  it("kartu akun: nama + peran + email + tombol hapus per akun", () => {
    const p = bacaFE("components/popover-ganti-akun.tsx");
    expect(p).toContain("roleLabelOf");
    expect(p).toContain("HapusAkun");
    expect(p).toContain("Hapus dari daftar perangkat ini");
  });
});

describe("run-19: logout = hilang dari daftar ganti akun", () => {
  it("lib: CatatKeluar menghapus akun dari daftar perangkat", () => {
    const l = bacaFE("lib/akun-tersimpan.ts");
    expect(l).toContain("export function CatatKeluar");
    expect(l).toContain("tulisDaftar(bacaDaftar().filter((a) => a.email !== bersih))");
  });

  it("sidebar: form Keluar memanggil CatatKeluar sebelum submit", () => {
    const s = bacaFE("components/shell/sidebar-user.tsx");
    expect(s).toContain("CatatKeluar(surel)");
    expect(s).not.toContain('name="email"');
  });

  it("topbar: form Keluar memanggil CatatKeluar; Ganti Akun = link /login polos", () => {
    const u = bacaFE("components/user-menu.tsx");
    expect(u).toContain("CatatKeluar(user?.email ?? \"\")");
    expect(u).not.toContain('name="email"');
  });

  it("logout-action tidak lagi membawa ?email= (akun keluar tidak di-pra-isi)", () => {
    const a = bacaFE("lib/logout-action.ts");
    expect(a).not.toContain("?email=");
    expect(a).toContain('redirectTo: "/login"');
  });
});

describe("run-19 (diperbarui v1.11.0): topbar + tambah akun + klik aman", () => {
  it("menu topbar (semua role) memakai flyout, bukan link /login mati", () => {
    const u = bacaFE("components/user-menu.tsx");
    expect(u).toContain("TombolPemicuGantiAkun");
    expect(u).not.toContain('href="/login"');
    expect(u).not.toContain("UserRoundCog");
  });

  it("form Tambah Akun inline: email + sandi + ingat, untuk semua role", () => {
    const p = bacaFE("components/popover-ganti-akun.tsx");
    expect(p).toContain("FormTambahAkun");
    expect(p).toContain('name="email"');
    expect(p).toContain('name="password"');
    expect(p).toContain("Ingat sandi di perangkat ini");
    expect(p).toContain("SimpanSetelahLogin");
    expect(p).toContain("ValidEmail");
    // validasi email hidup di lib
    const l = bacaFE("lib/akun-tersimpan.ts");
    expect(l).toContain("export function ValidEmail");
  });

  it("klik di dalam flyout TIDAK menembus ke menu induk (tombol X aman)", () => {
    const p = bacaFE("components/popover-ganti-akun.tsx");
    expect(p).toContain('onClick={(e) => e.stopPropagation()}');
    expect(p).toContain('onMouseDown={(e) => e.stopPropagation()}');
  });

  it("hover-intent: jeda tutup 250 ms saat pointer melintas celah", () => {
    const p = bacaFE("components/popover-ganti-akun.tsx");
    expect(p).toContain("JEDA_TUTUP_MS = 250");
    expect(p).toContain("setTimeout(() => setBuka(false), JEDA_TUTUP_MS)");
  });
});

describe("run-19: label akun tersinkron dari sesi", () => {
  it("sidebar menyegarkan nama+peran akun aktif ke daftar perangkat", () => {
    const s = bacaFE("components/shell/sidebar-user.tsx");
    expect(s).toContain("PerbaruiLabel(surel, user.name, user.role)");
  });

  it("lib: PerbaruiLabel tidak menyentuh sandi/LRU", () => {
    const l = bacaFE("lib/akun-tersimpan.ts");
    expect(l).toContain("export function PerbaruiLabel");
    // hanya mengubah label + peran, bukan menulis ulang seluruh entri
    expect(l).toContain("daftar[i].label = label");
  });
});
