"use client";

// POPOVER GANTI AKUN INSTAN (v1.10.3, permintaan pemilik: "fitur ganti
// akun tidak perlu ke halaman login — saat hover atau klik muncul
// profil akun yang pernah login di perangkat ini, seperti gambar
// contoh, supaya user lebih mudah dan cepat berganti akun").
//
// Dipakai menu akun sidebar: bagian "Ganti akun" di-hover/klik ->
// daftar akun tersimpan DI PERANGKAT INI (localStorage umkm.accounts
// — akun yang pernah login dan tidak pernah dihapus dari daftar)
// muncul dengan avatar inisial + nama + email. Hanya akun BERSANDI
// (pengguna pernah mencentang "Ingat saya" di halaman login) yang
// bisa masuk instan satu klik — akun tanpa sandi tetap lewat login
// biasa + chip (tidak ada cara masuk tanpa sandi).
//
// Klik satu akun -> form gantiAkunAction submit otomatis: keluar sesi
// lama -> masuk sesi baru -> redirect ke beranda sesuai peran. Sandi
// tersimpan sudah berubah di server -> jatuh ke /login?email=...
// (pra-isi, dua klik). Akun yang sedang aktif ditandai dan di-nonaktif.

import { useEffect, useState } from "react";
import { Repeat } from "lucide-react";
import { AmbilDaftar, type AkunTersimpan } from "@/lib/akun-tersimpan";
import { gantiAkunAction } from "@/lib/ganti-akun-action";
import { avatarGradientFor, initialsOf } from "@/lib/avatar";

/** Avatar inisial kecil untuk akun tersimpan (tanpa foto — data
 *  perangkat hanya menyimpan email/nama/sandi; foto akun lain tidak
 *  pernah diambil). Gradasi warna diturunkan dari email supaya tiap
 *  akun konsisten punya warna sendiri di seluruh daftar. */
function AvatarAkun({ akun }: { akun: AkunTersimpan }) {
  // hash email sederhana -> pilih salah satu gradasi dari lib avatar
  // (konsisten dengan warna avatar di aplikasi).
  let hash = 0;
  for (let i = 0; i < akun.email.length; i++) {
    hash = (hash * 31 + akun.email.charCodeAt(i)) >>> 0;
  }
  const peran = (["OWNER", "KASIR", "DEVELOPER"] as const)[hash % 3];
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

export function PopoverGantiAkun({ emailAktif }: { emailAktif: string }) {
  const [akunBersandi, setAkunBersandi] = useState<AkunTersimpan[]>([]);
  const [sedangGanti, setSedangGanti] = useState<string | null>(null);

  // Daftar dibaca saat mount (client-only — localStorage) dan hanya
  // akun BERSANDI selain akun aktif yang ditawarkan.
  useEffect(() => {
    setAkunBersandi(
      AmbilDaftar().filter(
        (a) =>
          typeof a.sandi === "string" &&
          a.sandi.length > 0 &&
          a.email !== emailAktif,
      ),
    );
  }, [emailAktif]);

  if (akunBersandi.length === 0) return null;

  return (
    <div className="border-t border-shell-line pt-1.5">
      <p className="px-3 pt-1 pb-1 text-[10px] font-bold tracking-wider text-shell-muted uppercase">
        Ganti akun di perangkat ini
      </p>
      <div
        role="group"
        aria-label="Akun tersimpan di perangkat ini"
        className="max-h-56 overflow-y-auto px-1.5"
      >
        {akunBersandi.map((akun) => {
          const kunci = akun.email;
          const sibuk = sedangGanti === kunci;
          return (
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
                    {akun.label ?? akun.email}
                  </span>
                  <span className="block truncate text-[11px] text-shell-muted">
                    {akun.email}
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
          );
        })}
      </div>
      <p className="px-3 pt-1 pb-1.5 text-[10px] leading-relaxed text-shell-muted">
        Akun yang pernah login &amp; dicentang “Ingat saya” di perangkat ini.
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
  // Bagian menu klasik "Ganti Akun" (keluar ke /login?email=) tetap
  // ada untuk akun TANPA sandi tersimpan; bila popover instan aktif,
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
