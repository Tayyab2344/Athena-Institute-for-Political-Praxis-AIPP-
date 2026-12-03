/**
 * Deprecated environment switcher disabled for safety.
 * Mutating `.env` directly risks mixing production and rehearsal credentials.
 * Use isolated `.env.rehearsal` with `npm run rehearsal:exec -- <command>` instead.
 */
console.error(
  "SAFETY ERROR: scripts/switch-env.ts is deprecated and disabled to prevent mutating .env across environments. " +
  "Use `.env.rehearsal` via `npm run rehearsal:exec -- <command>` instead."
);
process.exit(1);
