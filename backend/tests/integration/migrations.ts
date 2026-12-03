import { readdirSync } from "node:fs";

export function pgliteMigrations() {
  // PGlite cannot run the hosted Supabase pg_cron/pg_net scheduler migration.
  return readdirSync("supabase/migrations")
    .filter((file) => !file.includes("deliver_emails_every_5_minutes"))
    .sort();
}
