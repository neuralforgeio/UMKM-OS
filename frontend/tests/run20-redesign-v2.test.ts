import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// GUARD RUN-20 (v1.12.1, laporan pemilik setelah run v1.2.0):
// "tolong warnanya kembalikan ke biru ungu tanpa gradient, jangan
// berwarna hijau jelek" — redesign v2 (lime zaitun + sidebar gelap
// + gradasi) DIBATALKAN. Tiga bagian:
// (A) palet biru-ungu flat: token v1 kembali, TANPA lime, TANPA
//     kelas gradasi bg-gradient-* di komponen (kecuali lubang struk);
// (B) kualitas kode dipindai aislop tetap dijaga (bagian lama);
// (C) perbaikan ganti akun: flyout tidak lagi dirender di luar
//     viewport, dan /login?ganti=1 tidak dipantul proxy.

function baca(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf-8");
}

describe("run-20 (A): palet biru-ungu flat (pembatalan v2)", () => {
  it("globals.css: token biru-ungu v1 terdefinisi dua tema, lime hilang", () => {
    const g = baca("app/globals.css");
    expect(g).toContain("--shell-primary: #6554df"); // ungu biru terang
    expect(g).toContain("--shell-primary: #796bff"); // varian gelap
    expect(g).toContain("--shell-bg: #f3f5fb");
    // palet lime zaitun v2 TIDAK boleh kembali
    expect(g).not.toContain("#5b7a1f");
    expect(g).not.toContain("#a3cf4c");
    expect(g).not.toContain("#171a10");
  });

  it("tidak ada lagi aksen lime/olive di kode sumber", () => {
    const cek = [
      "app/globals.css",
      "components/shell/app-sidebar.tsx",
      "components/shell/sidebar-nav.tsx",
      "components/shell/sidebar-user.tsx",
      "components/shell/store-switcher.tsx",
      "app/login/login-client.tsx",
    ];
    for (const f of cek) {
      expect(baca(f)).not.toMatch(/#5b7a1f|#a3cf4c|#466317|#e6ecd2|#bfe072|#222716|#171a10/);
    }
  });

  it("sidebar terang kembali (token umum, bukan panel gelap v2)", () => {
    const side = baca("components/shell/app-sidebar.tsx");
    expect(side).toContain("bg-shell-sidebar");
    // kelas sidebar-gelap v2 sudah tidak dipakai
    expect(side).not.toContain("text-shell-sidebar-ink");
    const nav = baca("components/shell/sidebar-nav.tsx");
    expect(nav).not.toContain("text-shell-sidebar-ink-soft");
  });

  it("bebas kelas gradasi di komponen (flat, tanpa gradient)", () => {
    const berkas = [
      "components/user-menu.tsx",
      "components/popover-ganti-akun.tsx",
      "components/aurora-background.tsx",
      "components/shell/app-sidebar.tsx",
      "components/shell/store-switcher.tsx",
      "components/shell/sidebar-user.tsx",
      "app/login/login-client.tsx",
      "app/owner/page.tsx",
      "app/dev/page.tsx",
      "app/dev/users/users-client.tsx",
      "app/dev/users/account-form-modal.tsx",
      "app/dev/outlet-create-button.tsx",
      "app/owner/products/product-form-modal.tsx",
    ];
    for (const f of berkas) {
      const isi = baca(f);
      expect(isi, f).not.toMatch(/bg-gradient-to-/);
      expect(isi, f).not.toMatch(/\bfrom-(blue|violet|purple|indigo|emerald|cyan|amber|shell)-/);
    }
  });

  it("avatar flat: warna per peran tanpa from-/to-", () => {
    const a = baca("lib/avatar.ts");
    expect(a).toContain('"bg-blue-600"');
    expect(a).toContain('"bg-violet-600"');
    expect(a).toContain('"bg-emerald-600"');
    expect(a).not.toMatch(/from-\w+ to-\w+/);
    const h = baca("app/dev/users/view-helpers.ts");
    expect(h).toContain('"bg-blue-600"');
    expect(h).not.toMatch(/from-\w+ to-\w+/);
  });
});

describe("run-20 (B): kualitas kode — pembersihan temuan aislop", () => {
  it("import/variabel tak terpakai sudah dibersihkan dari berkas bersangkutan", () => {
    // Spot-check berkas yang dulu dilaporkan aislop (baseline 69/100):
    // simbol berikut TIDAK boleh kembali sebagai import.
    const larangan: [string, RegExp][] = [
      ["app/dev/page.tsx", /import[^\n]*ShieldCheck/],
      ["app/owner/stock/page.tsx", /import[^\n]*ClipboardList/],
      ["app/dev/logs/page.tsx", /actionTitle/],
      ["app/dev/shell/tab-server.tsx", /const matikan = \(\)/],
    ];
    for (const [f, pola] of larangan) {
      expect(baca(f)).not.toMatch(pola);
    }
  });

  it("pola spread fallback sia-sia dihapus", () => {
    const api = baca("lib/api.ts");
    expect(api).not.toContain("?? {}");
    const kasir = baca("app/cashier/pos/panel-kasir.tsx");
    expect(kasir).not.toContain("?? {}");
  });

  it("gantiAkunAction tetap satu signIn tanpa signOut (regresi run-18)", () => {
    const a = baca("lib/ganti-akun-action.ts");
    expect(a).toContain('signIn("credentials"');
    expect(a).not.toMatch(/[^/*\s]signOut\(/);
  });
});

describe("run-20 (C): perbaikan ganti akun (laporan run v1.2.0)", () => {
  it("flyout flip ke kiri bila tak muat di kanan (tidak lagi di luar layar)", () => {
    const p = baca("components/popover-ganti-akun.tsx");
    expect(p).toContain("rect.right + 8");
    expect(p).toContain("window.innerWidth");
    expect(p).toContain("rect.left - LEBAR - 8");
  });

  it("proxy membolehkan /login?ganti=1 walau sesi aktif (tidak dipantul)", () => {
    const x = baca("proxy.ts");
    expect(x).toContain('get("ganti") === "1"');
    expect(x).toMatch(/isLoginPage && isLoggedIn && !isGantiAkun/);
  });

  it("semua jalur ganti akun ke login membawa penanda ganti=1", () => {
    expect(baca("lib/ganti-akun-action.ts")).toContain("/login?ganti=1&email=");
    expect(baca("components/popover-ganti-akun.tsx")).toContain(
      "/login?ganti=1&email=",
    );
  });
});
