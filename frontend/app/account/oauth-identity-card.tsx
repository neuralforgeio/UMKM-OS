
"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import {
  linkGoogleOAuthAction,
  unlinkGoogleOAuthAction,
} from "./oauth-actions";

import { useToast } from "@/components/ui/toast";

type GoogleIdentity = {
  provider: "google";
  display_name: string;
  email: string;
  picture_url: string;
  email_verified: boolean;
  created_at: string;
};

type Props = {
  identity: GoogleIdentity | null;
  configured: boolean;
  loadError: boolean;
};

const GOOGLE_LOGO =
  "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c1/Google_%22G%22_logo.svg/3840px-Google_%22G%22_logo.svg.png";

function GoogleMark({
  className = "h-10 w-10",
}: {
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={GOOGLE_LOGO}
      alt=""
      aria-hidden="true"
      referrerPolicy="no-referrer"
      loading="eager"
      decoding="async"
      className={`${className} shrink-0 object-contain`}
    />
  );
}

function GoogleActionButton({
  children,
  disabled = false,
}: {
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="submit"
      disabled={disabled}
      className="group flex h-11 w-full items-center justify-center gap-3 rounded-full border border-[#747775]/60 bg-transparent px-4 text-sm font-medium text-foreground transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4285f4] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#8e918f]/60 dark:hover:bg-white/10"
    >
      <GoogleMark className="h-5 w-5" />
      <span>{children}</span>
    </button>
  );
}

export default function OAuthIdentityCard({
  identity,
  configured,
  loadError,
}: Props) {
  const router = useRouter();
  const toast = useToast();

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  const [pending, startTransition] = useTransition();

  const linkedName = identity?.display_name?.trim() || "Akun Google";

  const linkedEmail = identity?.email?.trim() || "Email tidak tersedia";

  const connectedAt = identity?.created_at
    ? new Date(identity.created_at).toLocaleDateString("id-ID", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;

  function confirmUnlink() {
    startTransition(async () => {
      const result = await unlinkGoogleOAuthAction();

      if (!result.ok) {
        toast.error(
          result.message ?? "Gagal memutus tautan Google.",
          "Gagal memutus tautan",
        );
        return;
      }

      setConfirmOpen(false);

      toast.success(
        "Akun Google berhasil diputus dari akun UMKM-OS.",
        "Tautan berhasil diputus",
      );

      router.refresh();
    });
  }

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white/70 p-4 dark:border-slate-800 dark:bg-slate-950/40 sm:p-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {identity?.picture_url && !imageFailed ? (
            // Foto profil berasal dari klaim picture Google
            // yang sudah diverifikasi oleh backend Go.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={identity.picture_url}
              alt={`Foto profil ${linkedName}`}
              referrerPolicy="no-referrer"
              onError={() => setImageFailed(true)}
              className="h-12 w-12 shrink-0 rounded-full border border-slate-200 object-cover dark:border-slate-700"
            />
          ) : identity ? (
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-blue-50 text-lg font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
              {(linkedName[0] || "G").toUpperCase()}
            </div>
          ) : (
            <GoogleMark />
          )}

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Akun Google
              </h3>

              {identity ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  Terhubung
                </span>
              ) : (
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  Belum terhubung
                </span>
              )}
            </div>

            {identity ? (
              <div className="mt-1 min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-200">
                  {linkedName}
                </p>

                <p className="break-all text-xs text-slate-500 dark:text-slate-400">
                  {linkedEmail}
                </p>

                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-500">
                  {identity.email_verified
                    ? "Email Google terverifikasi"
                    : "Email Google belum terverifikasi"}
                  {connectedAt ? ` · Terhubung ${connectedAt}` : ""}
                </p>

                {!identity.display_name?.trim() && (
                  <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                    Nama dan foto profil belum tersinkron. Pilih Perbarui profil
                    Google.
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Gunakan Google sebagai metode login untuk akun UMKM-OS ini.
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-2 sm:items-end">
          {identity ? (
            <>
              {configured && (
                <form action={linkGoogleOAuthAction}>
                  <GoogleActionButton>
                    Perbarui profil Google
                  </GoogleActionButton>
                </form>
              )}

              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                disabled={pending}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-rose-900/70 dark:bg-slate-950 dark:text-rose-300 dark:hover:bg-rose-950/40"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"
                  />
                </svg>

                {pending ? "Memutus tautan..." : "Putuskan tautan"}
              </button>
            </>
          ) : loadError ? (
            <p className="text-xs text-rose-600 dark:text-rose-300">
              Status Google belum dapat dimuat. Muat ulang halaman.
            </p>
          ) : configured ? (
            <form action={linkGoogleOAuthAction}>
              <GoogleActionButton>
                Hubungkan dengan Google
              </GoogleActionButton>
            </form>
          ) : (
            <p className="text-xs text-slate-500">
              Google belum dikonfigurasi.
            </p>
          )}
        </div>
      </div>

      {confirmOpen && identity && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !pending) {
              setConfirmOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unlink-google-title"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-6"
          >
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-300">
                <svg
                  viewBox="0 0 24 24"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v4m0 4h.01M10.3 3.9 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"
                  />
                </svg>
              </div>

              <div>
                <h3
                  id="unlink-google-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100"
                >
                  Putuskan tautan Google?
                </h3>

                <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  Akun <strong>{linkedEmail}</strong> tidak lagi dapat digunakan
                  untuk masuk ke akun UMKM-OS ini sampai ditautkan kembali.
                </p>
              </div>
            </div>

            <p className="mt-4 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
              Akun UMKM-OS, role, outlet, dan password tidak akan dihapus atau
              diubah. Kamu tetap dapat masuk menggunakan email dan password
              UMKM-OS.
            </p>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                disabled={pending}
                className="min-h-10 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>

              <button
                type="button"
                onClick={confirmUnlink}
                disabled={pending}
                className="min-h-10 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:cursor-wait disabled:opacity-60"
              >
                {pending ? "Memutus tautan..." : "Ya, putuskan tautan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
