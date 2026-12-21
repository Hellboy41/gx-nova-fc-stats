import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/composition/*": ["./public/fonts/barlow/*.woff", "./public/logo-gx-nova.png", "./public/branding/ay-nova.webp", "./node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf"],
  },
};

export default nextConfig;
