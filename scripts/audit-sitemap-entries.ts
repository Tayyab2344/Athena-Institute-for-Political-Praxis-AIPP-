import { getVerifiedRehearsalDatabaseUrl } from "./phase8-safety-guard";

const connection = getVerifiedRehearsalDatabaseUrl();
process.env.DATABASE_URL = connection.url;
process.env.SITE_URL = "https://aipp.org.pk";

async function main() {
  const { default: sitemap } = await import("../src/app/sitemap");
  const entries = await sitemap();

  console.log("TOTAL_SITEMAP_ENTRIES:", entries.length);

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const path = new URL(entry.url).pathname;

    let status = 0;
    try {
      const res = await fetch(`http://localhost:3000${path}`, {
        headers: { "x-internal-audit": "1" }
      });
      status = res.status;
    } catch {
      status = -1;
    }

    console.log(`${i + 1}. [${status}] ${entry.url} (priority: ${entry.priority}, freq: ${entry.changeFrequency})`);
  }
}

main().catch(console.error);

