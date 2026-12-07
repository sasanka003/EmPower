import { fileURLToPath } from "node:url";

/** Shared vitest settings for every package: import with `export default baseConfig`. */
export const baseConfig = {
  resolve: {
    alias: {
      "server-only": fileURLToPath(new URL("./empty.js", import.meta.url)),
    },
  },
  test: {
    include: ["test/**/*.test.ts", "src/**/*.test.ts"],
  },
};
