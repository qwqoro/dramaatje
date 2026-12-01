// Run the Android project's Gradle wrapper on any OS: ./gradlew on macOS and Linux, gradlew.bat on Windows.
//
//   node scripts/gradle.mjs assembleDebug      (part of: npm run apk)

import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const android = join(dirname(fileURLToPath(import.meta.url)), "..", "android");
const windows = process.platform === "win32";
const run = spawnSync(windows ? "gradlew.bat" : "./gradlew", process.argv.slice(2), {
  cwd: android, stdio: "inherit", shell: windows,
});
if (run.error) console.error(run.error.message);
process.exit(run.status ?? 1);
