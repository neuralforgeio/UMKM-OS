// Test riwayat perubahan UMKM OS (terbaru 1.3.0) (lib/changelog.ts), murni.
//
// Yang dikunci: entri tersusun dari versi terbaru ke terlama, setiap
// entri punya versi/tanggal/judul/butir utuh, versi tidak dobel,
// entri 1.2.0 memuat kebebasan OSCAR menjawab (prompt dwi-mode,
// validasi angka khusus bisnis, data terbaru per pertanyaan), entri
// 1.1.1 memuat perbaikan obrolan OSCAR + healthcheck tenang,
// entri 1.1.0 memuat perubahan besar yang benar benar terpasang
// (murni AI, Ctrl+B, Changelog, kartu Tanya OSCAR dihapus), entri
// 1.0.0 tetap tercatat sebagai sejarah, dan tanggal ISO diterjemahkan
// ke bahasa Indonesia. Standar: Bahasa Indonesia, stdlib Node saja.
import { describe, expect, it } from "vitest";
import {
  CHANGELOG,
  cariEntri,
  formatTanggalId,
  versiTerbaru,
} from "@/lib/changelog";

describe("CHANGELOG, sumber data tombol Changelog topbar", () => {
  it("tersusun dari versi terbaru ke terlama", () => {
    expect(CHANGELOG.length).toBeGreaterThanOrEqual(2);
    expect(CHANGELOG[0].versi).toBe(versiTerbaru());
  });

  it("setiap entri punya versi semver, tanggal ISO, judul, dan minimal tiga butir", () => {
    for (const entri of CHANGELOG) {
      expect(entri.versi).toMatch(/^\d+\.\d+\.\d+$/);
      expect(entri.tanggal).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(entri.judul.trim().length).toBeGreaterThan(3);
      expect(entri.butir.length).toBeGreaterThanOrEqual(3);
      for (const butir of entri.butir) {
        expect(butir.trim().length).toBeGreaterThan(10);
      }
    }
  });

  it("versi tidak boleh dobel antar entri", () => {
    const versi = CHANGELOG.map((e) => e.versi);
    expect(new Set(versi).size).toBe(versi.length);
  });
});

describe("entri v1.3.0 memuat era Go murni yang benar benar terpasang", () => {
  it("butir 1.3.0 menyebut satu backend Go, OSCAR pindah, dan penghapusan Python", () => {
    const entri = cariEntri("1.3.0");
    expect(entri).not.toBeNull();
    const gabung = entri!.butir.join(" ");
    expect(gabung).toContain("SATU-SATUNYA backend");
    expect(gabung).toContain("dihapus total");
    expect(gabung).toContain("prompt dwi-mode");
    expect(gabung).toContain("Developer AI");
    expect(gabung).toContain("dikunci developer");
    expect(gabung).toContain("IP");
    expect(gabung).toContain("unik per outlet");
  });

  it("versi terbaru kini 1.10.5; sejarah 1.10.x dan 1.3.x tetap utuh di bawahnya", () => {
    expect(versiTerbaru()).toBe("1.12.2");
    expect(CHANGELOG[0].versi).toBe("1.12.2");
    expect(cariEntri("1.10.5")).not.toBeNull();
    expect(cariEntri("1.10.4")).not.toBeNull();
    expect(cariEntri("1.10.3")).not.toBeNull();
    expect(cariEntri("1.10.2")).not.toBeNull();
    expect(cariEntri("1.10.1")).not.toBeNull();
    expect(cariEntri("1.3.1")).not.toBeNull();
    expect(cariEntri("1.3.0")).not.toBeNull();
    expect(cariEntri("1.2.0")).not.toBeNull();
    expect(cariEntri("1.1.1")).not.toBeNull();
  });
});

describe("entri v1.10.4 memuat perbaikan ganti akun + keluarkan perangkat", () => {
  it("butir 1.10.4 menyebut perbaikan logout tak sengaja, daftar lintas perangkat, dan opsi keluarkan perangkat", () => {
    const entri = cariEntri("1.10.4");
    expect(entri).not.toBeNull();
    const gabung = entri!.butir.join(" ");
    expect(gabung).toContain("GANTI AKUN MALAH LOGOUT");
    expect(gabung).toContain("SENYAP");
    expect(gabung).toContain("LINTAS PERANGKAT");
    expect(gabung).toContain("Keluarkan semua perangkat lain");
    expect(gabung).toContain("konsol developer");
  });
});

describe("entri v1.3.1 memuat perbaikan pra-rilis halaman Transaksi", () => {
  it("butir 1.3.1 menyebut panel diagnosis pengganti #441, NaN laba, error boundary, dan test", () => {
    const entri = cariEntri("1.3.1");
    expect(entri).not.toBeNull();
    const gabung = entri!.butir.join(" ");
    expect(gabung).toContain("React error #441");
    expect(gabung).toContain("panel diagnosis");
    expect(gabung).toContain("NaN");
    expect(gabung).toContain("error boundary");
    expect(gabung).toContain("Coba Lagi");
    expect(gabung).toContain("15 test");
  });
});

describe("entri v1.2.0 memuat kebebasan OSCAR yang benar benar terpasang", () => {
  it("butir 1.2.0 menyebut prompt dwi-mode, validasi khusus bisnis, dan data terbaru", () => {
    const entri = cariEntri("1.2.0");
    expect(entri).not.toBeNull();
    const gabung = entri!.butir.join(" ");
    expect(gabung).toContain("prompt dwi-mode");
    expect(gabung).toContain("pertanyaan APA PUN");
    expect(gabung).toContain("validasi angka");
    expect(gabung).toContain("bisnis warung");
    expect(gabung).toContain("data terbaru");
    expect(gabung).toContain("400 menjadi 700");
  });

  it("susunan 1.3.1/1.3.0/1.2.0/1.1.1/1.1.0 tetap tercatat berurutan", () => {
    const versi = CHANGELOG.map((e) => e.versi);
    const idx = (v: string) => versi.indexOf(v);
    expect(idx("1.3.1")).toBeGreaterThan(-1);
    expect(idx("1.3.1")).toBeLessThan(idx("1.3.0"));
    expect(idx("1.3.0")).toBeLessThan(idx("1.2.0"));
    expect(idx("1.2.0")).toBeLessThan(idx("1.1.1"));
    expect(idx("1.1.1")).toBeLessThan(idx("1.1.0"));
    expect(cariEntri("1.1.0")).not.toBeNull();
  });
});

describe("entri v1.1.1 memuat perbaikan yang benar benar terpasang", () => {
  it("butir 1.1.1 menyebut normalisasi peran huruf kecil dan probe /health 60 detik", () => {
    const entri = cariEntri("1.1.1");
    expect(entri).not.toBeNull();
    const gabung = entri!.butir.join(" ");
    expect(gabung).toContain("huruf kecil");
    expect(gabung).toContain("60 detik");
    expect(gabung).toContain("/health");
    expect(gabung).toContain("dua lapis");
  });
});

describe("entri v1.1.0 memuat perubahan yang benar benar terpasang", () => {
  it("butir 1.1.0 menyebut murni AI, Ctrl+B, Changelog, dan hapus Tanya OSCAR", () => {
    const entri = cariEntri("1.1.0");
    expect(entri).not.toBeNull();
    const gabung = entri!.butir.join(" ");
    expect(gabung).toContain("murni obrolan AI");
    expect(gabung).toContain("Ctrl+B");
    expect(gabung).toContain("Changelog");
    expect(gabung).toContain("Tanya OSCAR");
    expect(gabung).toContain("Groq");
  });

  it("entri 1.0.0 tetap tercatat sebagai sejarah shell operasional", () => {
    const entri = cariEntri("1.0.0");
    expect(entri).not.toBeNull();
    expect(entri!.butir.join(" ")).toContain("Groq");
  });

  it("versi tak dikenal menghasilkan null, bukan melempar", () => {
    expect(cariEntri("9.9.9")).toBeNull();
  });
});

describe("formatTanggalId menerjemahkan tanggal ISO", () => {
  it("tanggal valid jadi bahasa Indonesia tanpa nol depan", () => {
    expect(formatTanggalId("2026-11-01")).toBe("1 November 2026");
    expect(formatTanggalId("2026-10-31")).toBe("31 Oktober 2026");
  });

  it("tanggal tidak valid dikembalikan apa adanya", () => {
    expect(formatTanggalId("segera")).toBe("segera");
  });
});
