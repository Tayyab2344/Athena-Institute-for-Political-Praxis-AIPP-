import { loadStrictRehearsalEnvOnly, getVerifiedRehearsalDatabaseUrl, maskConnectionUrl } from "./phase8-safety-guard";

/**
 * Legacy helper replaced by `.env.rehearsal` + `scripts/rehearsal-exec.ts`.
 * Refuses to overwrite `.env.local` so local development config cannot be destroyed or mixed.
 */
loadStrictRehearsalEnvOnly();
const conn = getVerifiedRehearsalDatabaseUrl();
console.log(
  `Verified rehearsal endpoint '${conn.host}' (${maskConnectionUrl(conn.url)}). ` +
  "NOTE: Deprecated script; `.env.local` was preserved untouched. Keep rehearsal variables strictly in `.env.rehearsal`."
);

