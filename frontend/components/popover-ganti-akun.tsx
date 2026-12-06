"use client";

// POPOVER GANTI AKUN (v1.10.4, tindak lanjut lapangan pemilik:
// "ganti akun via perangkat lain — akun utama saya tidak ada di
// pilihan ganti akun" + "buat semua role bisa login di perangkat
// lain dengan lebih mudah").
//
// v1.10.3 hanya menawarkan akun yang pernah login DI PERANGKAT INI
// (localStorage) — akun yang belum pernah masuk di perangkat ini
// tidak pernah muncul. v1.10.4 mengambil daftar dari SERVER
// (GET /auth/switch-accounts via server action ambilAkunServer):
// SEMUA akun aktif warung (owner/kasir/developer) tampil di
// perangkat mana pun.
//
// Dua jalur masuk, tanpa pernah membocorkan sandi:
// - Akun BERSANDI tersimpan di perangkat ini (centang "Ingat saya"
//   saat login): satu klik = gantiAkunAction (keluar sesi lama ->
//   masuk akun itu -> redirect sesuai peran).
// - Akun TANPA sandi tersimpan: klik = /login?email=... pra-isi —
//   pengguna mengetik sandi sekali (bisa mencentang "Ingat saya"
//   supaya kunjungan berikutnya satu klik).
//
// Sandi TIDAK PERNAH dikirim dari server — kolom has_password di
// response selalu kosong; penanda "punya sandi di sini" diambil dari
// localStorage perangkat ini saja.

import { useEffect, useState } from "react";
import Link from "next/link";
import { Repeat } from "lucide-react";
import { AmbilDaftar, type AkunTersimpan } from "@/lib/akun-tersimpan";
import { gantiAkunAction, ambilAkunServer } from "@/lib/ganti-akun-action";
import { avatarGradientFor, initialsOf } from "@/lib/avatar";

/** Satu akun pilihan gabungan (server + sandi perangkat bila ada). */
type PilihanAkun = {
  id: number;
  nama: string;
  email: string;
  /** OWNER / KASIR / DEVELOPER (sudah dinormalisasi backend). */
  role: "OWNER" | "KASIR" | "DEVELOPER";
  /** Sandi tersimpan di perangkat ini — undefined = harus ketik. */
  sandi?: string;
};

/** Avatar inisial kecil untuk akun pilihan. Gradasi warna
 *  diturunkan dari PERAN supaya konsisten dengan avatar aplikasi. */
function AvatarAkun({ akun }: { akun: PilihanAkun }) {
  return (
    <div
      aria-hidden="true"
      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr ${avatarGradientFor(
        akun.role,
      )} text-[10px] font-bold text-white shadow-sm`}
    >
      {initialsOf(akun.nama || akun.email)}
    </div>
  );
}

/** Label peran pendek untuk kartu akun. */
function labelPeran(role: PilihanAkun["role"]): string {
  if (role === "OWNER") return "Owner";
  if (role === "DEVELOPER") return "Developer";
  return "Kasir";
}

export function PopoverGantiAkun({ emailAktif }: { emailAktif: string }) {
  const [pilihan, setPilihan] = useState<PilihanAkun[]>([]);
  const [sedangGanti, setSedangGanti] = useState<string | null>(null);

  // Daftar = akun aktif dari SERVER (semua perangkat bisa lihat)
  // diperkaya sandi tersimpan perangkat ini. Gagal menghubungi
  // server -> turun anggun ke daftar perangkat (perilaku v1.10.3).
  useEffect(() => {
    let hidup = true;
    (async () => {
      const lokal: AkunTersimpan[] = AmbilDaftar();
      const server = await ambilAkunServer();
      if (!hidup) return;
      if (server.length > 0) {
        const sandiLokal = new Map(
          lokal
            .filter((a) => typeof a.sandi === "string" && a.sandi.length > 0)
            .map((a) => [a.email, a.sandi as string]),
        );
        setPilihan(
          server
            .filter((a) => a.email.toLowerCase() !== emailAktif)
            .map((a) => ({ ...a, sandi: sandiLokal.get(a.email) })),
        );
      } else {
        // Fallback: hanya akun bersandi di perangkat ini.
        setPilihan(
          lokal
            .filter(
              (a) =>
                typeof a.sandi === "string" &&
                a.sandi.length > 0 &&
                a.email !== emailAktif,
            )
            .map((a) => ({
              id: 0,
              nama: a.label ?? a.email,
              email: a.email,
              role: "KASIR" as const,
              sandi: a.sandi,
            })),
        );
      }
    })();
    return () => {
      hidup = false;
    };
  }, [emailAktif]);

  if (pilihan.length === 0) return null;

  return (
    <div className="border-t border-shell-line pt-1.5">
      <p className="px-3 pt-1 pb-1 text-[10px] font-bold tracking-wider text-shell-muted uppercase">
        Ganti akun
      </p>
      <div
        role="group"
        aria-label="Akun yang bisa dimasuki"
        className="max-h-56 overflow-y-auto px-1.5"
      >
        {pilihan.map((akun) => {
          const kunci = akun.email;
          const sibuk = sedangGanti === kunci;
          const bisaInstan = typeof akun.sandi === "string" && akun.sandi.length > 0;
          return bisaInstan ? (
            // Jalur 1 klik: sandi tersimpan di perangkat ini.
            <form
              key={kunci}
              action={gantiAkunAction}
              onSubmit={() => setSedangGanti(kunci)}
            >
              <input type="hidden" name="email" value={akun.email} />
              <input type="hidden" name="password" value={akun.sandi ?? ""} />
              <button
                type="submit"
                role="menuitem"
                disabled={sibuk}
                title={"Masuk sebagai " + akun.email}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition hover:bg-shell-soft disabled:opacity-60"
              >
                <AvatarAkun akun={akun} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-bold text-shell-ink">
                    {akun.nama || akun.email}
                  </span>
                  <span className="block truncate text-[11px] text-shell-muted">
                    {labelPeran(akun.role)} · {akun.email}
                  </span>
                </span>
                {sibuk ? (
                  <span className="text-[10px] font-semibold text-shell-muted">
                    Memasuki...
                  </span>
                ) : (
                  <Repeat className="h-3.5 w-3.5 shrink-0 text-shell-muted" />
                )}
              </button>
            </form>
          ) : (
            // Jalur 2 klik: sandi tidak tersimpan di sini -> login
            // pra-isi (bisa centang "Ingat saya" supaya nanti 1 klik).
            <Link
              key={kunci}
              role="menuitem"
              href={"/login?email=" + encodeURIComponent(akun.email)}
              title={"Masuk sebagai " + akun.email}
              onClick={() => setSedangGanti(kunci)}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition hover:bg-shell-soft"
            >
              <AvatarAkun akun={akun} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-bold text-shell-ink">
                  {akun.nama || akun.email}
                </span>
                <span className="block truncate text-[11px] text-shell-muted">
                  {labelPeran(akun.role)} · {akun.email}
                </span>
              </span>
              <span className="shrink-0 text-[10px] font-semibold text-shell-muted">
                ketik sandi
              </span>
            </Link>
          );
        })}
      </div>
      <p className="px-3 pt-1 pb-1.5 text-[10px] leading-relaxed text-shell-muted">
        Semua akun aktif warung. Tanda “ketik sandi” = belum tersimpan
        di perangkat ini (centang “Ingat saya” saat masuk supaya bisa
        sekali klik).
      </p>
    </div>
  );
}

export function GantiAkunSection({
  emailAktif,
  emailSaatIni,
}: {
  emailAktif: string;
  emailSaatIni: string;
}) {
  // Bagian menu klasik "Ganti Akun Lain" (keluar ke /login?email=)
  // tetap ada untuk akun TANPA sandi tersimpan; bila popover aktif,
  // tautan klasik ini disembunyikan supaya tidak ada dua jalan
  // menuju niat yang sama di satu menu.
  const [adaInstan, setAdaInstan] = useState(true);
  useEffect(() => {
    const daftar = AmbilDaftar();
    const lain = daftar.filter(
      (a) => typeof a.sandi === "string" && a.sandi.length > 0,
    );
    setAdaInstan(
      lain.filter((a) => a.email !== emailAktif).length > 0,
    );
  }, [emailAktif]);

  return (
    <>
      <PopoverGantiAkun emailAktif={emailAktif} />
      {!adaInstan && (
        <p className="px-3 pb-1.5 text-[10px] leading-relaxed text-shell-muted">
          Centang “Ingat saya” saat masuk untuk memungkinkan ganti akun
          sekali klik di sini.
        </p>
      )}
      {/* emailSaatIni dipakai form fallback klasik (logout+prefill)
          bila popover tidak tersedia — komponen pemanggil yang
          menyusun; di sini cukup jembatan data. */}
      <span className="hidden">{emailSaatIni}</span>
    </>
  );
}
