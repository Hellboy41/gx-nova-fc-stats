import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/api/composition/*": ["./public/fonts/barlow/*.woff", "./public/logo-gx-nova.png", "./public/branding/ay-nova.webp", "./node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf"],
    "/api/discord/interactions": ["./public/fonts/barlow/*.woff", "./public/branding/ay-nova.webp"],
  },
};

export default nextConfig;
