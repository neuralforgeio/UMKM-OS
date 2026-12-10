"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  Info,
  OctagonAlert,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import { log } from "@/lib/ui/log";

export type ToastVariant = "sukses" | "info" | "peringatan" | "galat";

export type ToastInput = {
  message: string;
  title?: string;
  variant?: ToastVariant;
};

type ToastItem = ToastInput & {
  id: number;
  variant: ToastVariant;
};

type ToastShortcut = (message: string, title?: string) => void;

type ToastApi = {
  show: (input: ToastInput) => void;
  success: ToastShortcut;
  info: ToastShortcut;
  warning: ToastShortcut;
  error: ToastShortcut;
};

const ToastContext = createContext<ToastApi | null>(null);

const VARIAN: Record<
  ToastVariant,
  {
    ikon: LucideIcon;
    aksen: string;
    ikonWarna: string;
  }
> = {
  sukses: {
    ikon: CheckCircle2,
    aksen: "border-l-shell-ok",
    ikonWarna: "text-shell-ok",
  },
  info: {
    ikon: Info,
    aksen: "border-l-shell-primary",
    ikonWarna: "text-shell-primary-strong",
  },
  peringatan: {
    ikon: TriangleAlert,
    aksen: "border-l-shell-warn",
    ikonWarna: "text-shell-warn",
  },
  galat: {
    ikon: OctagonAlert,
    aksen: "border-l-shell-bad",
    ikonWarna: "text-shell-bad",
  },
};

const MASA_TAMPIL = 4000;
const MAKS_TOAST = 4;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const [siapPortal, setSiapPortal] = useState(false);
  const urut = useRef(0);

  useEffect(() => {
    setSiapPortal(true);
  }, []);

  const show = useCallback((input: ToastInput) => {
    const variant: ToastVariant = input.variant ?? "info";

    urut.current += 1;
    const id = urut.current;

    setItems((lama) =>
      [{ ...input, variant, id }, ...lama].slice(0, MAKS_TOAST),
    );

    log.debug("toast", `pesan ${variant}: ${input.message}`);

    window.setTimeout(() => {
      setItems((lama) => lama.filter((toast) => toast.id !== id));
    }, MASA_TAMPIL);
  }, []);

  const success = useCallback(
    (message: string, title?: string) => {
      show({ message, title, variant: "sukses" });
    },
    [show],
  );

  const info = useCallback(
    (message: string, title?: string) => {
      show({ message, title, variant: "info" });
    },
    [show],
  );

  const warning = useCallback(
    (message: string, title?: string) => {
      show({ message, title, variant: "peringatan" });
    },
    [show],
  );

  const error = useCallback(
    (message: string, title?: string) => {
      show({ message, title, variant: "galat" });
    },
    [show],
  );

  const api = useMemo<ToastApi>(
    () => ({
      show,
      success,
      info,
      warning,
      error,
    }),
    [show, success, info, warning, error],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}

      {siapPortal &&
        createPortal(
          <div
            aria-live="polite"
            role="status"
            className="pointer-events-none fixed right-5 top-5 z-[90] flex w-[min(360px,calc(100vw-40px))] flex-col gap-2"
          >
            {items.map((toast) => {
              const cfg = VARIAN[toast.variant];
              const Ikon = cfg.ikon;

              return (
                <div
                  key={toast.id}
                  className={`animate-toast-in pointer-events-auto flex items-start gap-3 rounded-xl border border-shell-line border-l-4 ${cfg.aksen} bg-shell-raised px-4 py-3 shadow-[var(--shell-shadow)]`}
                >
                  <Ikon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.ikonWarna}`}
                  />

                  <div className="min-w-0 flex-1">
                    {toast.title && (
                      <p className="text-xs font-bold leading-tight text-shell-ink">
                        {toast.title}
                      </p>
                    )}

                    <p className="text-xs leading-relaxed text-shell-ink-soft">
                      {toast.message}
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-label="Tutup notifikasi"
                    onClick={() => {
                      setItems((lama) =>
                        lama.filter((item) => item.id !== toast.id),
                      );
                    }}
                    className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-shell-muted transition hover:bg-black/5 hover:text-shell-ink dark:hover:bg-white/10"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);

  const fallback = useMemo<ToastApi>(() => {
    const show = (input: ToastInput) => {
      log.debug("toast", `pesan ${input.variant ?? "info"}: ${input.message}`);
    };

    return {
      show,
      success: (message, title) => show({ message, title, variant: "sukses" }),
      info: (message, title) => show({ message, title, variant: "info" }),
      warning: (message, title) =>
        show({ message, title, variant: "peringatan" }),
      error: (message, title) => show({ message, title, variant: "galat" }),
    };
  }, []);

  return api ?? fallback;
}
