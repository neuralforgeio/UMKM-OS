import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// GUARD RUN-20 (v1.11.0, laporan pemilik run v1.1.10):
// "saya ingin anda merubah design project ini dari 0, semuanya
// dirubah, dan anda wajib membangunnya menggunakan skills dari
// github https://github.com/scanaislop/aislop" — dua bagian:
// (A) sistem desain v2 (token semantik baru, tanpa warna hardcoded
//     di komponen inti), (B) kualitas kode dipindai aislop dan
//     temuan kelas unused/dead-code dibersihkan.

function baca(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf-8");
}

describe("run-20 (A): sistem desain v2 — token semantik baru", () => {
  it("globals.css: palet v2 (aksen lime zaitun + sidebar gelap) terdefinisi dua tema", () => {
    const g = baca("app/globals.css");
    expect(g).toContain("--shell-primary: #5b7a1f");
    expect(g).toContain("--shell-sidebar: #171a10");
    expect(g).toContain("--shell-primary: #a3cf4c"); // varian gelap
    expect(g).toContain("--radius-card: 14px");
    expect(g).toContain("DESIGN SYSTEM v2");
  });

  it("komponen utilitas v2 ada (kartu, isian, tombol-utama, chip-peran)", () => {
    const g = baca("app/globals.css");
    for (const kelas of [".kartu", ".isian", ".tombol-utama", ".chip-peran"]) {
      expect(g).toContain(kelas + " {");
    }
  });

  it("sidebar memakai token panel gelap (bukan warna halaman)", () => {
    const nav = baca("components/shell/sidebar-nav.tsx");
    expect(nav).toContain("text-shell-sidebar-ink-soft");
    expect(nav).toContain("bg-shell-primary text-white");
    const side = baca("components/shell/app-sidebar.tsx");
    expect(side).toContain("bg-shell-sidebar");
    expect(side).toContain("text-shell-sidebar-ink");
  });

  it("komponen inti bebas warna hardcoded slate/blue/rose", () => {
    const berkas = [
      "components/user-menu.tsx",
      "components/popover-ganti-akun.tsx",
      "components/shell/topbar.tsx",
      "components/shell/sidebar-user.tsx",
      "app/login/login-client.tsx",
    ];
    for (const f of berkas) {
      expect(f).toMatch(/^(?!x)/); // jaga urutan laporan gagal
      const isi = baca(f);
      const sisa = isi.match(/(?:slate|blue|rose|purple|violet|indigo|emerald|cyan)-[0-9]{2,3}/g);
      expect(sisa ?? []).toEqual([]);
    }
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
