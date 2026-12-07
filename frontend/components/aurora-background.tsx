// Latar ambient UMKM OS — tiga blob lembut biru-ungu + pola titik
// grid. Dulu aurora bergradasi; kini warna FLAT per blob (permintaan
// pemilik v1.2.1: "biru ungu tanpa gradient"). Dekoratif murni:
// pointer-events-none, aria-hidden, intensitas lembut di tema terang.
export function AuroraBackground() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden print:hidden"
    >
      <div className="aurora-1 absolute -top-32 -left-32 h-[600px] w-[600px] rounded-full bg-blue-600/12 blur-[130px] dark:bg-blue-600/25" />
      <div className="aurora-2 absolute top-1/3 left-1/4 h-[500px] w-[500px] rounded-full bg-cyan-500/12 blur-[140px] dark:bg-cyan-500/20" />
      <div className="aurora-1 absolute -bottom-40 right-10 h-[700px] w-[700px] rounded-full bg-indigo-700/12 blur-[150px] dark:bg-indigo-700/25" />
      <div className="bg-grid-pattern absolute inset-0 opacity-30 dark:opacity-40" />
    </div>
  );
}
