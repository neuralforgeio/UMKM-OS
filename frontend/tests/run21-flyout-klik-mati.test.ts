import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// GUARD RUN-21 (v1.12.2, laporan pemilik run v1.2.1):
// "disini malah gabisa click sama sekali hadeuh, dan ketika di
// developer akun, ketika saya click ganti akun nya tidak terjadi apa
// apa masih ngebug" — flyout SUDAH terbuka dan terlihat (fix posisi
// v1.2.1 bekerja), tapi empat lapis bug baru terungkap:
//
// (A) tombol akun memanggil setSedangGanti di onClick-nya sendiri →
//     tombol MENONAKTIFKAN DIRINYA di tengah aktivasi klik → browser
//     membatalkan submit form (klik "ditelan", console bersih);
// (B) klik tombol "Ganti Akun" TOGGLE — bila flyout sudah terbuka
//     oleh hover, klik justru MENUTUPnya (di developer terasa
//     "tidak terjadi apa apa");
// (C) flyout dipicu dari menu akun dasar sidebar menjorok 352px ke
//     bawah — clamp lama hanya menjaga 96px, tombol submit terpotong
//     tepi bawah viewport;
// (D) mousedown pertama di dalam flyout dianggap "klik di luar menu"
//     oleh menu induk (flyout dirender portal ke body, bukan anak
//     DOM menu) → menu + flyout menutup sebelum click selesai —
//     inilah "gabisa click sama sekali".

function baca(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf-8");
}

describe("run-21 (A): tombol akun tidak menonaktifkan diri di tengah klik", () => {
  it("tombol akun instan TIDAK punya onClick setState", () => {
    const p = baca("components/popover-ganti-akun.tsx");
    // tombol submit akun: tidak boleh ada onClick setSedangGanti pada
    // baris antara <button type="submit"> dan </button>
    const segmen = p.split('<button').filter((b) =>
      b.includes('type="submit"') && b.includes("disabled={sibuk}"),
    );
    expect(segmen.length).toBeGreaterThan(0);
    for (const seg of segmen) {
      expect(seg).not.toContain("setSedangGanti");
    }
    // indikator sibuk dipasang lewat onSubmit FORM, bukan klik tombol
    expect(p).toMatch(/onSubmit=\{\(\) => setSedangGanti\(kunci\)\}/);
  });
});

describe("run-21 (B): klik pemicu selalu MEMBUKA (bukan toggle)", () => {
  it("onClick pemicu memanggil bukaSekarang tanpa cabang menutup", () => {
    const p = baca("components/popover-ganti-akun.tsx");
    expect(p).toContain("onClick={() => bukaSekarang()}");
    expect(p).not.toContain("buka ? setBuka(false) : bukaSekarang()");
  });
});

describe("run-21 (C): flyout muat penuh di viewport (tinggi 352px)", () => {
  it("clamp top memperhitungkan TINGGI flyout, bukan konstanta kecil", () => {
    const p = baca("components/popover-ganti-akun.tsx");
    expect(p).toContain("const TINGGI = 352");
    expect(p).toMatch(/Math\.min\(rect\.top - 56, window\.innerHeight - TINGGI - 8\)/);
    // clamp lama (rawan luber) tidak boleh kembali
    expect(p).not.toContain("window.innerHeight - 96");
  });
});

describe("run-21 (D): klik & scroll di dalam flyout tidak menutup menu", () => {
  it("flyout membawa penanda data-flyout-ganti-akun", () => {
    const p = baca("components/popover-ganti-akun.tsx");
    expect(p).toContain('data-flyout-ganti-akun="1"');
  });

  it("user-menu & sidebar-user mengecualikan flyout dari outside-click", () => {
    for (const f of [
      "components/user-menu.tsx",
      "components/shell/sidebar-user.tsx",
    ]) {
      const isi = baca(f);
      expect(isi, f).toContain('closest(\'[data-flyout-ganti-akun="1"]\')');
      // handler scroll harus menerima event & memeriksa asalnya
      expect(isi, f).toMatch(/onViewportChange = \(e: Event\)/);
    }
  });
});

describe("run-21 (E): form tambah akun — validasi gagal saja yang memblokir", () => {
  it("preventDefault hanya di cabang validasi gagal", () => {
    const p = baca("components/popover-ganti-akun.tsx");
    expect(p).toMatch(/if \(!ValidEmail\(em\) \|\| pw\.length === 0\) \{\s*\n\s*e\.preventDefault\(\);/);
  });
});
