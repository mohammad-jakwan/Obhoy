import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Tests live next to the code they check, in files ending in .test.ts.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
