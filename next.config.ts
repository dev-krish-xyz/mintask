import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev-only "N" badge can be dragged to any corner, and every corner
  // covers a control on some screen (back arrow, New ticket, note box, send).
  // Errors still show without it. Production is unaffected.
  devIndicators: false,
  async headers() {
    return [
      {
        // No page may be framed by another site (clickjacking, e.g. a hidden
        // /device Approve button). X-Frame-Options covers older browsers.
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        // The reset link carries its token in the URL; never send it on to
        // other sites as a referrer.
        source: "/reset-password",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};

export default nextConfig;
