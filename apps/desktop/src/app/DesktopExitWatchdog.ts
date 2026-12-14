// oxlint-disable effecttsgo/node-builtin-import -- Runs synchronously in the process "exit" event, where nothing async completes.
import * as NodeChildProcess from "node:child_process";
import * as NodePath from "node:path";

const GRACE_MS = 5_000;

// Holding the handle before checking the start time means a reused pid is never killed:
// any process that takes the pid over was created after main exited, so after this watchdog.
const SCRIPT = `
$ErrorActionPreference = 'Stop'
try {
  $target = [Diagnostics.Process]::GetProcessById([int]$env:T3CODE_EXIT_WATCHDOG_PID)
  $null = $target.Handle
} catch { exit 0 }
if ($target.StartTime -ge [Diagnostics.Process]::GetCurrentProcess().StartTime) { exit 0 }
if ($target.WaitForExit([int]$env:T3CODE_EXIT_WATCHDOG_GRACE_MS)) { exit 0 }
try { $target.Kill() } catch { exit 0 }
try {
  Add-Content -LiteralPath $env:T3CODE_EXIT_WATCHDOG_LOG -Value "$([DateTime]::UtcNow.ToString('o')) killed pid $($target.Id): still running $($env:T3CODE_EXIT_WATCHDOG_GRACE_MS) ms after its JS shutdown finished"
} catch {}
`;

type Spawn = (
  command: string,
  args: ReadonlyArray<string>,
  options: NodeChildProcess.SpawnOptions,
) => Pick<NodeChildProcess.ChildProcess, "on" | "unref">;

/**
 * Windows: native teardown after "exit" can hang forever on a sync GPU flush, where no JS runs.
 * A detached PowerShell kills exactly this process if it outlives the grace period. PowerShell
 * can hold a process handle and runs outside the install dir, so NSIS never waits on it.
 */
export const armExitWatchdog = (input: {
  readonly pid: number;
  readonly logDir: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly spawn?: Spawn;
}): boolean => {
  const env = input.env ?? process.env;
  const spawn: Spawn = input.spawn ?? NodeChildProcess.spawn;
  const systemRoot = env.SystemRoot ?? env.SYSTEMROOT ?? "C:\\Windows";
  try {
    const child = spawn(
      NodePath.win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      [
        "-NoLogo",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-EncodedCommand",
        Buffer.from(SCRIPT, "utf16le").toString("base64"),
      ],
      {
        // Detached keeps the watchdog out of libuv's kill-on-close job, so it outlives main.
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env: {
          ...env,
          T3CODE_EXIT_WATCHDOG_PID: String(input.pid),
          T3CODE_EXIT_WATCHDOG_GRACE_MS: String(GRACE_MS),
          T3CODE_EXIT_WATCHDOG_LOG: NodePath.win32.join(input.logDir, "exit-watchdog.log"),
        },
      },
    );
    // A missing PowerShell is reported asynchronously; unhandled, it would crash the exit.
    child.on("error", () => {});
    child.unref();
    return true;
  } catch {
    return false;
  }
};
