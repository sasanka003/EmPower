import type { NextConfig } from "next";
import { baseNextConfig } from "@emlynk/config/next";

const nextConfig: NextConfig = {
  ...baseNextConfig({ appDir: import.meta.dirname }),
};

export default nextConfig;
