import type { NextConfig } from "next";
import os from "node:os";

/** LAN/private IPv4 addresses so Next 16 does not block /_next assets on network access. */
function getDevOrigins(): string[] {
  const origins = new Set<string>(["localhost", "127.0.0.1"]);

  for (const faces of Object.values(os.networkInterfaces())) {
    for (const face of faces ?? []) {
      if (face.family === "IPv4" && !face.internal) {
        origins.add(face.address);
      }
    }
  }

  return [...origins];
}

const nextConfig: NextConfig = {
  // Next 16 blocks cross-origin dev resources unless the browser host is listed.
  // Without this, opening http://192.168.x.x:3000 fails (JS/HMR 403) so login appears broken.
  allowedDevOrigins: getDevOrigins(),
};

export default nextConfig;
