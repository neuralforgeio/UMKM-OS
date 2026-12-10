"use client";

// Login UMKM OS v1.3.0 — design glassmorphism gelap/terang dengan aurora,
// gelombang SVG, kartu fitur mengambang, dan animasi framer-motion.
// LOGIC TETAP VERSI KITA: server action loginAction (NextAuth credentials
// -> backend-go), pesan error asli, tanpa data demo palsu — angka versi
// diambil dari GET /api/v1/version yang sesungguhnya.
import { useActionState, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, type Variants } from "framer-motion";
import {
  LuArrowRight,
  LuCircleCheck,
  LuEye,
  LuEyeOff,
  LuLayers,
  LuLock,
  LuMail,
  LuShieldCheck,
  LuSparkles,
  LuStore,
  LuTrendingUp,
} from "react-icons/lu";
import { loginAction } from "./actions";
import {
  AmbilDaftar,
  HapusAkun,
  SimpanSetelahLogin,
  type AkunTersimpan,
} from "@/lib/akun-tersimpan";
import { AuroraBackground } from "@/components/aurora-background";
import { signIn } from "next-auth/react";
import { FaApple } from "react-icons/fa6";
import { FcGoogle } from "react-icons/fc";

const FRONTEND_VERSION = "1.3.0";

// Animasi masuk berjenjang (terjemahan fadeInUp milik design).
const EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];
const fadeUp: Variants = {
  hidden: { opacity: 0, y: 20 },
  show: (delay: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.7, delay, ease: EASE },
  }),
};

// Spinner resident (gaya tombol design).
function Spinner({ className = "" }: { className?: string }) {
  return (
    <svg
      className={`animate-spin ${className}`}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden
    >
      <circle
        cx="12"
        cy="12"
        r="10"
        stroke="currentColor"
        strokeWidth="4"
        opacity="0.25"
      />
      <path
        d="M22 12a10 10 0 0 0-10-10"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default function LoginClient({
  backendVersion,
}: {
  backendVersion: string | null;
}) {
  const [state, formAction, isPending] = useActionState(loginAction, null);
  const [showPassword, setShowPassword] = useState(false);
  // v1.10.0 run-16 SWITCH ACCOUNT: akun tersimpan per perangkat +
  // prefill dari ?email= (tautan "ganti akun" dari menu user).
  const [daftar, setDaftar] = useState<AkunTersimpan[]>([]);
  const [ingatSandi, setIngatSandi] = useState(false);
  const [email, setEmail] = useState("");
  const [oauthProviders, setOAuthProviders] = useState<string[]>([]);
  const [oauthLoading, setOAuthLoading] = useState<string | null>(null);
  const [oauthError, setOAuthError] = useState<string | null>(null);
  const oauthInFlight = useRef(false);

  useEffect(() => {
    setDaftar(AmbilDaftar());

    // Prefill email dari tautan ganti akun.
    const url = new URL(window.location.href);
    const pref = url.searchParams.get("email");
    if (pref && pref.includes("@")) setEmail(pref);

    // Pesan callback OAuth tidak menampilkan detail internal provider.
    const oauthStatus = url.searchParams.get("error");
    if (oauthStatus) {
      switch (oauthStatus) {
        case "OAuthIdentityNotLinked":
        case "OAuthAccountNotLinked":
          setOAuthError(
            "Akun Google ini belum terhubung ke akun UMKM-OS. Masuk dahulu menggunakan email dan kata sandi akun UMKM-OS, buka halaman Akun, lalu pilih Hubungkan Google.",
          );
          break;
        case "OAuthAccountDisabled":
          setOAuthError(
            "Akun UMKM-OS ini sedang dinonaktifkan. Hubungi pemilik atau administrator warung.",
          );
          break;
        case "OAuthLinkFailed":
          setOAuthError(
            "Google berhasil diverifikasi, tetapi belum berhasil ditautkan. Pastikan kamu masih masuk ke akun UMKM-OS yang benar, lalu coba lagi dari halaman Akun.",
          );
          break;
        default:
          setOAuthError(
            "Login dengan Google belum berhasil. Silakan coba lagi. Jika masalah berlanjut, periksa log frontend dan backend.",
          );
      }
    }

    const controller = new AbortController();
    void fetch("/api/auth/providers", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) return {};
        return (await response.json()) as Record<
          string,
          { id?: string; name?: string }
        >;
      })
      .then((providers) => {
        setOAuthProviders(
          Object.keys(providers).filter(
            (provider) =>
              provider === "google" ||
              (provider === "apple" && window.location.protocol === "https:"),
          ),
        );
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === "AbortError") return;
        setOAuthProviders([]);
      });

    return () => controller.abort();
  }, []);

  // v2.7.0 audit (agen-3 #1): sandi tersimpan hanya dipertahankan
  // bila login BERHASIL. onSubmit tetap mencatat (chip instan), tapi
  // bila server menjawab "Email atau password salah", sandi itu
  // DIHAPUS dari daftar — sandi salah tidak pernah nempel.
  useEffect(() => {
    if (state?.error) {
      const em = email.trim().toLowerCase();
      if (em.includes("@")) {
        const daftar = AmbilDaftar();
        const akun = daftar.find((a) => a.email === em);
        if (akun?.sandi) {
          SimpanSetelahLogin(em, undefined);
          setDaftar(AmbilDaftar());
        }
      }
    }
  }, [state?.error, email]);

  const pilihAkun = (a: AkunTersimpan) => {
    setEmail(a.email);
    // Bila sandi tersimpan (opt-in), isi supaya langsung enter.
    if (a.sandi) {
      const el = document.getElementById("password") as HTMLInputElement | null;
      if (el) el.value = a.sandi;
    }
  };

  const mulaiOAuth = async (provider: "google" | "apple") => {
    // Mencegah dua alur OAuth berjalan bersamaan dan saling menimpa cookie state.
    if (oauthInFlight.current || isPending) return;
    oauthInFlight.current = true;
    setOAuthLoading(provider);
    setOAuthError(null);

    try {
      await signIn(provider, { redirectTo: "/" });
    } catch {
      oauthInFlight.current = false;
      setOAuthLoading(null);
      setOAuthError("Tidak dapat memulai autentikasi OAuth. Coba lagi.");
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center overflow-x-hidden bg-shell-soft font-sans text-shell-ink antialiased selection:bg-shell-primary selection:text-white">
      <AuroraBackground />

      <div className="relative z-10 mx-auto my-auto flex min-h-dvh w-full max-w-7xl items-center p-4 sm:p-6 lg:p-8">
        <div className="grid w-full grid-cols-1 overflow-hidden rounded-3xl border border-shell-line bg-shell-card/70 shadow-2xl backdrop-blur-2xl lg:grid-cols-12">
          {/* ================= KIRI: branding + kartu fitur ================= */}
          <div className="relative hidden min-h-[680px] flex-col justify-between overflow-hidden p-14 lg:col-span-7 lg:flex">
            {/* Gelombang SVG yang mengalir ke panel kanan */}
            <div className="pointer-events-none absolute inset-y-0 -right-20 z-0 hidden w-[160%] overflow-hidden opacity-30 lg:block">
              <svg
                className="animate-wave-flow h-full w-full"
                viewBox="0 0 800 800"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M 300 0 C 450 150, 200 350, 480 500 C 600 600, 350 750, 520 800 L 800 800 L 800 0 Z"
                  fill="#3b82f6"
                  fillOpacity="0.30"
                />
                <path
                  d="M 220 0 C 380 180, 150 380, 420 540 C 550 640, 280 720, 450 800 L 800 800 L 800 0 Z"
                  fill="#6366f1"
                  fillOpacity="0.18"
                />
              </svg>
            </div>

            {/* Header & lencana hidup */}
            <motion.div
              variants={fadeUp}
              initial="hidden"
              animate="show"
              custom={0.1}
              className="relative z-10 flex items-center justify-between"
            >
              <div className="flex items-center gap-3.5">
                <div className="h-11 w-11 rounded-2xl bg-shell-primary p-[1px] shadow-lg shadow-shell-primary/20">
                  <div className="flex h-full w-full items-center justify-center rounded-[15px] bg-shell-card">
                    <LuStore className="h-5 w-5 text-shell-primary" />
                  </div>
                </div>
                <div>
                  <span className="block text-xl font-extrabold leading-none tracking-tight text-shell-ink">
                    UMKM OS
                  </span>
                  <span className="text-[11px] font-medium text-shell-muted">
                    Platform Kasir &amp; Operasional Warung
                  </span>
                </div>
              </div>

              <div className="hidden items-center gap-2 rounded-full border border-shell-line bg-shell-card/90 px-3.5 py-1.5 text-xs text-shell-ink-soft sm:flex /90">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-shell-ok opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-shell-ok" />
                </span>
                <span className="font-semibold text-shell-ink">
                  {backendVersion
                    ? `Live · backend v${backendVersion}`
                    : "Live Sync"}
                </span>
              </div>
            </motion.div>

            {/* Hero + kartu fitur mengambang */}
            <motion.div
              variants={fadeUp}
              initial="hidden"
              animate="show"
              custom={0.25}
              className="relative z-10 my-auto py-8"
            >
              <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-shell-primary/25 bg-shell-primary/10 px-3.5 py-1.5 text-xs font-semibold text-shell-primary-strong">
                <LuSparkles className="h-3.5 w-3.5" />
                <span>POS untuk Warung Indonesia</span>
              </div>

              <h1 className="text-3xl text-4xl font-extrabold leading-[1.15] tracking-tight text-shell-ink sm:text-5xl">
                Kelola warungmu <br />
                <span className="bg-shell-primary">
                  lebih pintar &amp; presisi.
                </span>
              </h1>

              <p className="mt-4 max-w-lg text-sm leading-relaxed text-shell-ink-soft sm:text-base">
                Satu platform terintegrasi untuk transaksi cepat, pencatatan
                stok otomatis, dan analisis omset warung harian tanpa ribet.
              </p>

              <div className="mt-8 grid max-w-xl grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="glass-card animate-float group relative overflow-hidden rounded-2xl p-4 transition-all hover:border-shell-primary/40">
                  <div className="mb-2 flex items-center justify-between text-xs text-shell-muted">
                    <span className="flex items-center gap-1.5 font-medium text-shell-ink-soft">
                      <LuTrendingUp className="h-4 w-4 text-shell-ok" />
                      Kasir Kilat
                    </span>
                    <span className="rounded-full border border-shell-ok/20 bg-shell-ok/10 px-2 py-0.5 text-[10px] font-bold text-shell-ok">
                      Real-time
                    </span>
                  </div>
                  <div className="text-sm font-bold text-shell-ink">
                    Struk + kode klaim otomatis
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-shell-line pt-2.5 text-[11px] text-shell-muted">
                    <span>Stok terpotong saat terjual</span>
                    <LuCircleCheck className="h-3.5 w-3.5 text-shell-ok" />
                  </div>
                </div>

                <div className="glass-card animate-float-delayed group relative overflow-hidden rounded-2xl p-4 transition-all hover:border-lime-500/40">
                  <div className="mb-2 flex items-center justify-between text-xs text-shell-muted">
                    <span className="flex items-center gap-1.5 font-medium text-shell-ink-soft">
                      <LuLayers className="h-4 w-4 text-shell-cyan" />
                      Status Stok
                    </span>
                    <span className="rounded-full border border-shell-cyan/25 bg-shell-cyan/10 px-2 py-0.5 text-[10px] font-bold text-shell-cyan">
                      Sinkron
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-shell-line bg-shell-soft text-shell-primary">
                      <LuShieldCheck className="h-4 w-4" />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-shell-ink">
                        Laporan harian &amp; peramalan
                      </div>
                      <div className="text-[11px] text-shell-muted">
                        Saran restock otomatis
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-shell-soft">
                    <div className="h-full w-[94%] rounded-full bg-shell-primary" />
                  </div>
                </div>
              </div>
            </motion.div>

            {/* Footer kiri */}
            <motion.div
              variants={fadeUp}
              initial="hidden"
              animate="show"
              custom={0.4}
              className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-shell-line/60 pt-4 text-xs text-shell-muted /60"
            >
              <p>
                © {new Date().getFullYear()} UMKM OS · Dirancang Khusus Warung
                Nusantara
              </p>
            </motion.div>
          </div>

          {/* ================= KANAN: form login ================= */}
          <div className="relative flex flex-col justify-between border-t border-shell-line bg-shell-card/70 p-6 backdrop-blur-2xl sm:p-10 lg:col-span-5 lg:border-t-0 lg:border-l /80 lg:p-12">
            <div className="pointer-events-none absolute top-0 right-0 h-64 w-64 rounded-full bg-shell-primary/10 blur-3xl" />

            <div className="relative z-10 mx-auto my-auto w-full max-w-sm py-4">
              <div className="mb-8 flex items-center justify-between gap-3">
                {/* Brand ringkas (mobile) */}
                <div className="flex items-center gap-3 lg:hidden">
                  <div className="h-10 w-10 rounded-xl bg-shell-primary p-[1px]">
                    <div className="flex h-full w-full items-center justify-center rounded-[11px] bg-shell-card">
                      <LuStore className="h-4 w-4 text-shell-primary" />
                    </div>
                  </div>
                  <div>
                    <span className="block text-base font-extrabold leading-none text-shell-ink">
                      UMKM OS
                    </span>
                    <span className="text-[10px] font-medium text-shell-muted">
                      Kasir &amp; Intelijensi Bisnis
                    </span>
                  </div>
                </div>
                {/* v1.10.3: tombol ganti tema DIHAPUS dari halaman login
          (permintaan pemilik) — halaman login selalu memakai
          tema otomatis/ikut sistem; tema dipilih di Pengaturan
          Tampilan setelah masuk. */}
                <div className="hidden lg:block" />
              </div>

              <motion.div
                variants={fadeUp}
                initial="hidden"
                animate="show"
                custom={0.2}
              >
                <div className="mb-2 inline-flex items-center gap-2 text-xs font-bold tracking-wider text-shell-primary-strong uppercase">
                  <span className="h-2 w-2 rounded-full bg-shell-primary" />
                  <span>Portal Akses Masuk</span>
                </div>
                <h2 className="text-2xl font-extrabold tracking-tight text-shell-ink sm:text-3xl">
                  Masuk ke Akun
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-shell-muted sm:text-sm">
                  Silakan isi kredensial akun warung yang sudah terdaftar.
                </p>
              </motion.div>

              <motion.form
                variants={fadeUp}
                initial="hidden"
                animate="show"
                custom={0.3}
                action={formAction}
                onSubmit={(e) => {
                  // v1.10.0 run-16: catat akun ke daftar perangkat
                  // SEBELUM submit (server action). Sandi disimpan
                  // HANYA bila checkbox "ingat sandi" aktif.
                  const data = new FormData(e.currentTarget);
                  const em = String(data.get("email") ?? "")
                    .trim()
                    .toLowerCase();
                  const pw = String(data.get("password") ?? "");
                  if (em.includes("@")) {
                    SimpanSetelahLogin(em, ingatSandi ? pw : undefined);
                  }
                }}
                className="mt-8 space-y-4"
              >
                <div>
                  <label
                    htmlFor="email"
                    className="mb-1.5 block text-xs font-bold tracking-wider text-shell-ink-soft uppercase"
                  >
                    Email Warung
                  </label>
                  <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-shell-muted">
                      <LuMail className="h-4 w-4" />
                    </div>
                    <input
                      type="email"
                      id="email"
                      name="email"
                      autoComplete="username"
                      required
                      placeholder="nama@warungmu.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="glass-input w-full rounded-xl py-3 pr-4 pl-10 text-sm font-medium transition-all outline-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor="password"
                      className="block text-xs font-bold tracking-wider text-shell-ink-soft uppercase"
                    >
                      Kata Sandi
                    </label>
                    <span
                      title="Hubungi pemilik warung — password direset lewat konsol Kelola Akun"
                      className="cursor-help text-xs font-semibold text-shell-muted"
                    >
                      Lupa sandi?
                    </span>
                  </div>
                  <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-shell-muted">
                      <LuLock className="h-4 w-4" />
                    </div>
                    <input
                      type={showPassword ? "text" : "password"}
                      id="password"
                      name="password"
                      autoComplete="current-password"
                      required
                      placeholder="••••••••••••"
                      className="glass-input w-full rounded-xl py-3 pr-11 pl-10 text-sm font-medium transition-all outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword ? "Sembunyikan sandi" : "Lihat sandi"
                      }
                      className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-shell-muted transition-colors hover:text-shell-ink-soft focus:outline-none"
                    >
                      {showPassword ? (
                        <LuEyeOff className="h-4 w-4" />
                      ) : (
                        <LuEye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
                {/* v1.10.0 run-16: chip akun tersimpan — klik untuk isi cepat */}
                {daftar.length > 0 && (
                  <div className="mt-3">
                    <p className="mb-1.5 text-[10px] font-bold tracking-wider text-shell-muted uppercase">
                      Akun di perangkat ini
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {daftar.map((a) => (
                        <span
                          key={a.email}
                          className="inline-flex items-center gap-1 rounded-full border border-shell-line bg-shell-card/70 px-2.5 py-1 text-xs font-medium text-shell-ink-soft transition hover:border-shell-primary/50 hover:text-shell-primary-strong"
                        >
                          <button
                            type="button"
                            onClick={() => pilihAkun(a)}
                            className="max-w-[180px] truncate"
                            title={
                              "Login sebagai " +
                              a.email +
                              (a.label ? " (" + a.label + ")" : "")
                            }
                          >
                            {a.label ?? a.email}
                          </button>
                          <button
                            type="button"
                            aria-label={"hapus " + a.email + " dari daftar"}
                            title={"hapus " + a.email}
                            onClick={() => {
                              HapusAkun(a.email);
                              setDaftar(AmbilDaftar());
                            }}
                            className="text-shell-muted transition hover:text-shell-bad"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                {/* v1.10.3 (permintaan pemilik): SATU checkbox "Ingat saya
          (tidak disarankan bila perangkat dipakai umum)" —
          menggantikan dua checkbox lama ("Ingat sandi di
          perangkat ini" + "Ingat saya" polos yang tidak melakukan
          apa-apa). Dicentang = akun DAN sandi diingat di
          perangkat ini; kosong = akun tetap tercatat sebagai chip
          cepat (tanpa sandi) seperti sebelumnya. */}
                <label className="mt-3 flex cursor-pointer items-start gap-2 select-none">
                  <input
                    type="checkbox"
                    checked={ingatSandi}
                    onChange={(e) => setIngatSandi(e.target.checked)}
                    className="mt-0.5 size-3.5 rounded accent-shell-primary"
                  />
                  <span className="text-xs leading-relaxed font-medium text-shell-muted">
                    Ingat saya{" "}
                    <span className="text-shell-muted">
                      (tidak disarankan bila perangkat dipakai umum)
                    </span>
                  </span>
                </label>

                <div className="flex items-center justify-end pt-1">
                  <span className="flex items-center gap-1 text-[11px] text-shell-muted">
                    <LuShieldCheck className="h-3.5 w-3.5 text-shell-ok" />
                    Sesi ditandatangani JWT
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={isPending}
                  className="group mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-shell-primary px-4 py-3.5 font-bold text-white shadow-lg shadow-shell-primary/25 transition-all duration-200 active:scale-[0.99] focus:ring-2 focus:ring-shell-primary focus:ring-offset-2 focus:outline-none focus:ring-offset-shell disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <span>
                    {isPending ? "Memverifikasi..." : "Masuk ke Dashboard"}
                  </span>
                  {isPending ? (
                    <Spinner className="h-4 w-4" />
                  ) : (
                    <LuArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                  )}
                </button>
              </motion.form>

              {oauthProviders.length > 0 && (
                <div className="mt-6 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="h-px flex-1 bg-shell-line" />
                    <span className="text-[10px] font-bold tracking-widest text-shell-muted">
                      ATAU MASUK DENGAN
                    </span>
                    <div className="h-px flex-1 bg-shell-line" />
                  </div>

                  <div className="space-y-3">
                    {oauthProviders.includes("google") && (
                      <button
                        type="button"
                        disabled={isPending || oauthLoading !== null}
                        onClick={() => void mulaiOAuth("google")}
                        aria-label="Sign in with Google"
                        className="group flex h-11 w-full items-center justify-center gap-3 rounded-full border border-[#747775]/60 bg-transparent px-4 text-sm font-medium text-foreground transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4285f4] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 dark:border-[#8e918f]/60 dark:hover:bg-white/10"
                      >
                        {oauthLoading === "google" ? (
                          <Spinner className="h-5 w-5 text-muted-foreground" />
                        ) : (
                          <FcGoogle className="h-5 w-5 shrink-0" aria-hidden />
                        )}
                        <span>
                          {oauthLoading === "google"
                            ? "Menghubungkan..."
                            : "Sign in with Google"}
                        </span>
                      </button>
                    )}
                    {oauthProviders.includes("apple") && (
                      <button
                        type="button"
                        disabled={isPending || oauthLoading !== null}
                        onClick={() => void mulaiOAuth("apple")}
                        className="flex min-h-14 w-full items-center justify-center gap-3 rounded-full border border-shell-line bg-shell-card px-6 py-3.5 text-sm font-semibold text-shell-ink transition hover:bg-shell-soft disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <FaApple className="h-5 w-5" />
                        {oauthLoading === "apple"
                          ? "Menghubungkan..."
                          : "Apple"}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {oauthError && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl border border-shell-bad/20 bg-shell-bad/5 p-3 text-xs leading-relaxed text-shell-bad"
                >
                  {oauthError}
                </p>
              )}

              <div className="mt-8 border-t border-shell-line pt-6 text-center">
                <p className="text-xs text-shell-muted">
                  Belum mendaftarkan warung? Akun dibuat oleh pemilik melalui
                  menu{" "}
                  <span className="font-bold text-shell-primary-strong">
                    Kelola Akun
                  </span>
                  .
                </p>
              </div>
            </div>

            <div className="relative z-10 mt-4 text-center text-[11px] text-shell-muted">
              UMKM OS · frontend v{FRONTEND_VERSION}
              {backendVersion ? ` · backend v${backendVersion}` : ""}
            </div>
          </div>
        </div>
      </div>

      {/* Toast error — pesan asli dari loginAction (backend-go). */}
      <AnimatePresence>
        {state?.error && (
          <motion.div
            initial={{ opacity: 0, y: 80 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 80 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            role="alert"
            className="glass-card fixed right-6 bottom-6 z-50 flex items-center gap-3 rounded-2xl px-4 py-3 shadow-2xl!"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/20 text-red-500">
              <LuShieldCheck className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-shell-ink">
                Gagal masuk
              </div>
              <div className="text-[11px] text-shell-ink-soft">
                {state.error}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
