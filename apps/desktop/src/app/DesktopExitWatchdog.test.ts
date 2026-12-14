// oxlint-disable effecttsgo/node-builtin-import -- Exercises the synchronous spawn used in the process "exit" event.
import type * as NodeChildProcess from "node:child_process";
import { assert, describe, it } from "@effect/vitest";

import { armExitWatchdog } from "./DesktopExitWatchdog.ts";

interface Spawned {
  readonly command: string;
  readonly args: ReadonlyArray<string>;
  readonly options: NodeChildProcess.SpawnOptions;
  readonly events: Array<string>;
}

const recordSpawns = () => {
  const spawned: Array<Spawned> = [];
  const spawn = (
    command: string,
    args: ReadonlyArray<string>,
    options: NodeChildProcess.SpawnOptions,
  ) => {
    const events: Array<string> = [];
    spawned.push({ command, args, options, events });
    const child = {
      on: (event: string) => {
        events.push(`on:${event}`);
        return child;
      },
      unref: () => {
        events.push("unref");
      },
    };
    return child as unknown as NodeChildProcess.ChildProcess;
  };
  return { spawned, spawn };
};

const decodedScript = (args: ReadonlyArray<string>) =>
  Buffer.from(args[args.indexOf("-EncodedCommand") + 1]!, "base64").toString("utf16le");

describe("armExitWatchdog", () => {
  it("starts a detached system PowerShell that outlives the main process", () => {
    const { spawned, spawn } = recordSpawns();

    const armed = armExitWatchdog({
      pid: 4242,
      logDir: "C:\\Users\\dev\\.t3\\userdata\\logs",
      env: { SystemRoot: "D:\\Windows", PATH: "C:\\bin" },
      spawn,
    });

    assert.isTrue(armed);
    assert.strictEqual(spawned.length, 1);
    const [watchdog] = spawned;
    assert.strictEqual(
      watchdog!.command,
      "D:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe",
    );
    assert.include(watchdog!.options, { detached: true, stdio: "ignore", windowsHide: true });
    assert.deepInclude(watchdog!.options.env, {
      PATH: "C:\\bin",
      T3CODE_EXIT_WATCHDOG_PID: "4242",
      T3CODE_EXIT_WATCHDOG_GRACE_MS: "5000",
      T3CODE_EXIT_WATCHDOG_LOG: "C:\\Users\\dev\\.t3\\userdata\\logs\\exit-watchdog.log",
    });
    assert.deepStrictEqual(watchdog!.events, ["on:error", "unref"]);
  });

  it("kills only the original process, and only after the grace period", () => {
    const { spawned, spawn } = recordSpawns();
    armExitWatchdog({ pid: 1, logDir: "C:\\logs", env: {}, spawn });

    const script = decodedScript(spawned[0]!.args);
    const step = (text: string) => {
      const index = script.indexOf(text);
      assert.notStrictEqual(index, -1, `missing ${text}`);
      return index;
    };
    // The handle pins the process, so the start-time check cannot race a pid reuse.
    assert.isBelow(step("$null = $target.Handle"), step("$target.StartTime -ge"));
    assert.isBelow(step("$target.StartTime -ge"), step("$target.WaitForExit("));
    assert.isBelow(step("$target.WaitForExit("), step("$target.Kill()"));
    assert.notInclude(script, "taskkill");
    assert.notInclude(script, "Stop-Process");
  });

  it("never throws out of the exit handler when PowerShell cannot start", () => {
    const armed = armExitWatchdog({
      pid: 1,
      logDir: "C:\\logs",
      env: {},
      spawn: () => {
        throw new Error("spawn EPERM");
      },
    });

    assert.isFalse(armed);
  });
});
