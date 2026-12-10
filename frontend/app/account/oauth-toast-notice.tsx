"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast";

type Props = {
  status?: string;
};

export default function OAuthToastNotice({ status }: Props) {
  const toast = useToast();
  const router = useRouter();
  const sudahDiproses = useRef(false);

  useEffect(() => {
    if (!status || sudahDiproses.current) {
      return;
    }

    const notifikasi: Record<
      string,
      {
        title: string;
        message: string;
        variant: "sukses" | "info" | "peringatan" | "galat";
      }
    > = {
      success: {
        title: "Google berhasil ditautkan",
        message: "Akun Google berhasil ditautkan ke akun UMKM-OS ini.",
        variant: "sukses",
      },
      unlinked: {
        title: "Google berhasil diputus",
        message:
          "Tautan Google berhasil diputus. Akun UMKM-OS dan password tetap aman.",
        variant: "sukses",
      },
      not_configured: {
        title: "Google belum tersedia",
        message: "Google OAuth belum dikonfigurasi oleh administrator.",
        variant: "peringatan",
      },
      error: {
        title: "Penautan Google gagal",
        message:
          "Google belum berhasil ditautkan. Pastikan akun Google belum terhubung ke akun UMKM-OS lain, lalu coba kembali.",
        variant: "galat",
      },
    };

    const pesan = notifikasi[status];

    if (!pesan) {
      return;
    }

    sudahDiproses.current = true;

    toast.show({
      title: pesan.title,
      message: pesan.message,
      variant: pesan.variant,
    });

    // Bersihkan query parameter agar toast tidak muncul kembali
    // ketika pengguna memuat ulang halaman.
    router.replace("/account", { scroll: false });
  }, [status, toast, router]);

  return null;
}
