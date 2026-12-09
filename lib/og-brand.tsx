// Imagen de vista previa (WhatsApp, SMS, iMessage…) con la marca: #1A2E4A, isotipo y etiqueta dorada.
import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

export function brandOgImage(opts: { tag?: string | null; amount?: string | null; amountNote?: string | null; line?: string | null; footer?: string | null }) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 80px", backgroundColor: "#1A2E4A", fontFamily: "serif" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "24px" }}>
            <svg width="96" height="96" viewBox="0 0 100 100">
              <g transform="translate(4,1)">
                <path d="M81,9 V54 A35,35 0 1 1 11.1,50.9" fill="none" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
                <circle cx="46" cy="54" r="24" fill="#B8922A" />
                <path d="M35,47 H57 M46,47 V66" fill="none" stroke="#1A2E4A" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
              </g>
            </svg>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: "46px", color: "#FFFFFF" }}>Traducciones Juradas</span>
              <span style={{ fontSize: "22px", color: "#D8CFBE", letterSpacing: "3px", fontFamily: "sans-serif" }}>MÁLAGA · TRADUCCIÓN JURADA OFICIAL</span>
            </div>
          </div>
          {opts.tag ? (
            <span style={{ fontSize: "26px", fontWeight: 700, color: "#1A2E4A", backgroundColor: "#B8922A", padding: "10px 22px", borderRadius: "8px", letterSpacing: "2px", fontFamily: "sans-serif" }}>{opts.tag}</span>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {opts.amount ? <span style={{ fontSize: "120px", color: "#FFFFFF", lineHeight: 1 }}>{opts.amount}</span> : null}
          {opts.amountNote ? <span style={{ fontSize: "30px", color: "#D8CFBE", fontFamily: "sans-serif" }}>{opts.amountNote}</span> : null}
          {opts.line ? <span style={{ fontSize: "34px", color: "#FFFFFF", fontFamily: "sans-serif" }}>{opts.line}</span> : null}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: "24px", fontSize: "24px", color: "#D8CFBE", fontFamily: "sans-serif" }}>
          {opts.footer ? <span style={{ display: "flex", borderLeft: "4px solid #B8922A", paddingLeft: "14px" }}>{opts.footer}</span> : null}
          <span>traduccionesjuradas.net</span>
        </div>
      </div>
    ),
    OG_SIZE
  );
}
