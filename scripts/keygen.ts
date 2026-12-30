/** npm run keygen -- <project-name>: a new API key and the line that lets the server accept it. */
import { generateKey, hashKey, parseApiKeys } from "../src/lib/pay/auth";

const name = process.argv[2] ?? "";
const key = generateKey();
const entry = `${name}:${hashKey(key).toString("hex")}`;
try {
  parseApiKeys(entry);
} catch {
  console.error("Usage: npm run keygen -- <project-name>   (lowercase letters, digits and dashes, up to 32)");
  process.exit(1);
}
console.log(`Give this to the "${name}" project. It is shown once:\n\n  ${key}\n`);
console.log(`Add this to CHEK_API_KEYS on the chek server (comma-separated):\n\n  ${entry}`);
