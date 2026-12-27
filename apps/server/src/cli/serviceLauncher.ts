import { type LauncherOptions, main as runServiceLauncher } from "../serviceLauncher.ts";

/** The flags a Windows task passes, parsed here so the launcher starts without the full CLI. */
export function parseServiceLauncherArgs(args: ReadonlyArray<string>): LauncherOptions | undefined {
  let baseDir: string | undefined;
  let logFile: string | undefined;
  let serviceUnit: string | undefined;
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (value === undefined) return undefined;
    if (flag === "--base-dir") baseDir = value;
    else if (flag === "--log-file") logFile = value;
    else if (flag === "--service-unit") serviceUnit = value;
    else return undefined;
  }
  return { baseDir, logFile, serviceUnit };
}

// The PID stays, so systemd sees no restart. Windows cannot do this, and a macOS launch agent must
// keep running from its fixed path to keep its privacy grants.
const replaceProcess =
  // oxlint-disable-next-line t3code/no-global-process-runtime -- The launcher has no Effect runtime.
  process.platform === "linux"
    ? (program: string) => {
        if (process.execve === undefined) throw new Error("This Node.js cannot replace a process.");
        process.execve(program, [program, "__service-launcher"], process.env);
      }
    : undefined;

export async function runServiceLauncherCli(options?: LauncherOptions): Promise<void> {
  try {
    await runServiceLauncher(options, replaceProcess);
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    process.stderr.write(`[service-launcher] ${message}\n`);
    process.exitCode = 1;
  }
}
