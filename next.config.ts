import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  allowedDevOrigins: [
    "192.168.20.12",
    "192.168.20.12:3000",
    "192.168.20.11",
    "192.168.20.11:3000",
    "localhost",
    "localhost:3000",
    "127.0.0.1",
    "127.0.0.1:3000",
    "192.168.20.114",
    "192.168.20.166"
  ],
  images: {
    // Tournament photos from the public Drive folder (live-board gallery).
    remotePatterns: [new URL("https://lh3.googleusercontent.com/d/**")],
    qualities: [75, 90],
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
