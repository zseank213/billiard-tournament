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
  // Short link for the projector QR (uppercase too: the QR encodes /FOTO, which keeps it small).
  async redirects() {
    const gallery = "https://drive.google.com/drive/folders/1VXOY26pKW2WLvpjMpOB0qOdFwTXX1VIM";
    return ["/foto", "/FOTO"].map((source) => ({ source, destination: gallery, permanent: false }));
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
