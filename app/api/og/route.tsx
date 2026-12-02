import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";

export const runtime = "edge";

// Sello T+J en negativo (= public/brand/isotipo-negative.svg)
const ISOTIPO =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><g transform="translate(4,1)"><path d="M81,9 V54 A35,35 0 1 1 11.1,50.9" fill="none" stroke="#FFFFFF" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/><circle cx="46" cy="54" r="24" fill="#B8922A"/><path d="M35,47 H57 M46,47 V66" fill="none" stroke="#1A2E4A" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></g></svg>',
  );

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const title = searchParams.get("title") || "Traducciones juradas oficiales";
  const subtitle =
    searchParams.get("subtitle") || "Precio cerrado al instante";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "60px 80px",
          backgroundColor: "#1A2E4A",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        {/* Top: site name + accent line */}
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "16px",
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ISOTIPO} width={56} height={56} alt="" />
            <span
              style={{
                fontSize: "22px",
                color: "#B8922A",
                fontWeight: 600,
                letterSpacing: "-0.02em",
              }}
            >
              TraduccionesJuradas.net
            </span>
          </div>
          <div
            style={{
              marginTop: "20px",
              width: "80px",
              height: "4px",
              backgroundColor: "#B8922A",
              borderRadius: "2px",
            }}
          />
        </div>

        {/* Center: title + subtitle */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "16px",
            maxWidth: "900px",
          }}
        >
          <h1
            style={{
              fontSize: title.length > 50 ? "46px" : "56px",
              fontWeight: 700,
              color: "#FFFFFF",
              lineHeight: 1.15,
              letterSpacing: "-0.02em",
              margin: 0,
            }}
          >
            {title}
          </h1>
          <p
            style={{
              fontSize: "26px",
              color: "rgba(255, 255, 255, 0.7)",
              lineHeight: 1.4,
              margin: 0,
            }}
          >
            {subtitle}
          </p>
        </div>

        {/* Bottom: credential */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <span
            style={{
              fontSize: "18px",
              color: "rgba(255, 255, 255, 0.5)",
              letterSpacing: "0.04em",
            }}
          >
            Traductor jurado oficial &middot; MAEC N.&ordm; 3850
          </span>
          <div
            style={{
              display: "flex",
              gap: "8px",
            }}
          >
            <div
              style={{
                padding: "8px 20px",
                borderRadius: "8px",
                backgroundColor: "rgba(255, 255, 255, 0.1)",
                color: "rgba(255, 255, 255, 0.7)",
                fontSize: "16px",
              }}
            >
              Precio cerrado antes de pagar
            </div>
            <div
              style={{
                padding: "8px 20px",
                borderRadius: "8px",
                backgroundColor: "rgba(184, 146, 42, 0.2)",
                color: "#B8922A",
                fontSize: "16px",
              }}
            >
              Precio cerrado
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
    },
  );
}
