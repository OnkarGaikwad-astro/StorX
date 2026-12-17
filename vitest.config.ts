import path from "node:path";
import { defineConfig } from "vitest/config";

const pkg = (name: string) => path.resolve(__dirname, `packages/${name}/src/index.ts`);

export default defineConfig({
  resolve: {
    alias: {
      "@storx/shared": pkg("shared"),
      "@storx/config": pkg("config"),
      "@storx/validators": pkg("validators"),
      "@storx/auth-engine": pkg("auth-engine"),
      "@storx/drive-adapter": pkg("drive-adapter"),
      "@storx/transaction-manager": pkg("transaction-manager"),
      "@storx/database-engine": pkg("database-engine"),
      "@storx/query-engine": pkg("query-engine"),
      "@storx/storage-engine": pkg("storage-engine"),
      "@storx/sdk": pkg("sdk-js"),
    },
  },
  test: {
    globals: true,
    environment: "node",
    include: ["packages/**/*.test.ts", "apps/**/*.test.ts", "tests/**/*.test.ts"],
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});
