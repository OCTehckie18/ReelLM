// S-07: no server secret may reach the browser bundle. Run after `pnpm build`.
// Scans apps/web/.next/static for secret-looking patterns and for the actual values of the
// server-only keys (read from the environment or the repo-root .env.local). Prints file names
// only, never the matched values.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const staticDir = join(root, "apps/web/.next/static");
if (!existsSync(staticDir)) {
  console.error("No web build found. Run `pnpm build` first.");
  process.exit(2);
}

const fileEnv = existsSync(join(root, ".env.local")) ? parseEnv(readFileSync(join(root, ".env.local"), "utf8")) : {};
const SERVER_ONLY = ["SUPABASE_SERVICE_ROLE_KEY", "GROQ_API_KEY", "PIXABAY_API_KEY", "DATABASE_URL", "LOG_SALT"];
const values = SERVER_ONLY.map((k) => [k, process.env[k] || fileEnv[k]]).filter(([, v]) => v && v.length >= 12);

const patterns = [
  ["service-role name", /service_role|SUPABASE_SERVICE_ROLE_KEY/],
  ["Supabase secret key", /sb_secret_[A-Za-z0-9_-]{10,}/],
  ["Groq key", /gsk_[A-Za-z0-9]{20,}/],
  ["Postgres URL with password", /postgres(?:ql)?:\/\/[^:\s"']+:[^@\s"']+@/],
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* files(p);
    else yield p;
  }
}

let problems = 0;
let scanned = 0;
for (const file of files(staticDir)) {
  scanned++;
  const text = readFileSync(file, "utf8");
  for (const [label, re] of patterns) {
    if (re.test(text)) {
      console.error(`FOUND ${label} in ${file.slice(root.length)}`);
      problems++;
    }
  }
  for (const [key, value] of values) {
    if (text.includes(value)) {
      console.error(`FOUND the value of ${key} in ${file.slice(root.length)}`);
      problems++;
    }
  }
}

if (problems > 0) {
  console.error(`${problems} secret leak(s) in the browser bundle.`);
  process.exit(1);
}
console.log(`OK: ${scanned} browser files scanned, no server secrets (checked ${values.length} configured values).`);
