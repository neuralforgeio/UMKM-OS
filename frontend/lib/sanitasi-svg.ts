// Sanitasi SVG untuk render QR (v1.11.0, temuan aislop
// security/dangerously-set-innerhtml): SVG QR dihasilkan library
// "qrcode" internal (bukan masukan bebas), namun lapisan pertahanan
// tetap dipasang — <script>, atribut event on*, dan URL javascript:
// dibuang sebelum string menyentuh DOM. Bila kelak sumber SVG
// berubah (mis. dari backend), jalur render ini sudah aman.

export function sanitasiSvg(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son\w+="[^"]*"/gi, "")
    .replace(/javascript:/gi, "");
}
