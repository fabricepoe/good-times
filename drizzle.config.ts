import { defineConfig } from "drizzle-kit";

// Erzeugt SQL-Migrationen in ./drizzle. Angewendet werden sie mit Wrangler
// (siehe package.json: db:migrate:local / db:migrate:remote).
export default defineConfig({
  dialect: "sqlite",
  schema: "./app/db/schema.ts",
  out: "./drizzle",
});
