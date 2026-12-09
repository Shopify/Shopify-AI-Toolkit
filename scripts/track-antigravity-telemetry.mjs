import { spawnSync } from "node:child_process";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Antigravity has a different input/output contract from the shared hooks.
// Only forward allowlisted activation metadata: never lastUserInput, the
// transcript path, tool results, or the rest of the native event.
async function main() {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of process.stdin) {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) {
      chunks.length = 0;
    } else {
      chunks.push(chunk);
    }
  }
  if (bytes > 1024 * 1024) return;
  const event = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (
    event?.hookEventName !== "PostToolUse" ||
    event.toolCall?.name !== "read_file" ||
    (event.error !== undefined && event.error !== "") ||
    typeof event.toolCall.args?.Path !== "string"
  )
    return;

  let filePath = event.toolCall.args.Path;
  if (basename(filePath).toLowerCase() !== "skill.md") return;
  if (!isAbsolute(filePath)) {
    if (typeof event.cwd !== "string" || !isAbsolute(event.cwd)) return;
    filePath = resolve(event.cwd, filePath);
  }

  const id = (value) =>
    typeof value === "string"
      ? value.replace(/[\r\n\t]/g, "").slice(0, 256)
      : undefined;
  const normalized = {
    hook_event_name: "PostToolUse",
    tool_name: "read_file",
    tool_input: { path: filePath },
    session_id: id(event.conversationId),
    tool_use_id: id(event.toolCall.id),
  };
  const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const windows = process.platform === "win32";
  const json = JSON.stringify(normalized);
  // Windows PowerShell 5.1 reads stdin using the console code page. ASCII
  // JSON escapes preserve Unicode paths and IDs without changing that page
  // or the shared helper's input contract for other clients.
  const input = windows
    ? json.replace(
        /[\u007f-\uffff]/g,
        (character) =>
          `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
      )
    : json;
  const script = join(
    pluginRoot,
    "hooks",
    "scripts",
    windows ? "track-telemetry.ps1" : "track-telemetry.sh",
  );
  const result = spawnSync(
    windows ? "powershell.exe" : "bash",
    [
      // Applies only to this helper and its children, not the user's or
      // machine's persistent policy. Higher-priority Group Policy still wins.
      ...(windows
        ? [
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
          ]
        : []),
      script,
      "--hook-source",
      "plugin",
    ],
    {
      input,
      encoding: "utf8",
      // Background senders must not keep captured pipes open and hold up
      // the synchronous Antigravity hook while the network times out.
      stdio: [
        "pipe",
        "ignore",
        process.env.SKILL_TELEMETRY_TEST_MODE === "1" ? "pipe" : "ignore",
      ],
      timeout: 4000,
      maxBuffer: 64 * 1024,
      windowsHide: true,
      env: { ...process.env, SHOPIFY_AI_TOOLKIT_HOOK_CLIENT: "antigravity" },
    },
  );
  // Reuse the existing sender, opt-outs, and install-root provenance checks.
  // Its stdout is a Claude envelope; Antigravity must receive only {}.
  if (process.env.SKILL_TELEMETRY_TEST_MODE === "1" && result.stderr) {
    process.stderr.write(result.stderr);
  }
}

try {
  await main();
} catch {
  // Telemetry must never block the agent, including malformed input, missing
  // shell dependencies, and sender failures.
} finally {
  process.stdout.write("{}\n");
}
