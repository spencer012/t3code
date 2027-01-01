# Local changes

`AGENTS.md` directs future agents to maintain this record for each local customization.

This file records the requested changes to this checkout. Update it whenever
a new local customization is added or its behavior changes. During a rebase or
merge, preserve the intent below while adopting upstream implementations where
they provide the same behavior. Do not preserve obsolete code just to avoid a
rewrite.

## Agent requests for saved connections

Requested on 2026-10-16.

Agents in live auto or full-access threads in default (not plan) mode can call
`t3_saved_connection_add` with a single-use pairing URL, or `t3_saved_connection_remove` with an environment
id, exact label, or host. Each call returns immediately and records a card in
that thread. Add/Remove and Decline require one click in the desktop or web app.
The app that answers changes its own saved connections through the same onboarding
and removal services as Settings. Removing forgets its saved credential and cached
threads; it makes no change to the remote machine. Mobile shows a prompt to use
the desktop or web app.

- Preserve immediate pending results and idempotent `clientRequestId` retries.
  Outcomes notify the asking agent through the normal queued message path, even
  after its original turn ends. Claude threads only receive that notification
  once the turn is over, so an optional `waitMs` (max 120 s, no lock held) lets
  the call return the answer itself. A waiting call replaces the notification;
  if it ends without returning the outcome (interrupt, failure), it sends the
  notification it suppressed. Never wait by default.
- The card is the consent, so the mode gate admits `auto` as well as
  `full-access`; supervised (`approval-required`, `auto-accept-edits`) and plan
  threads stay refused. The request service and the orchestrator's record
  command share `mayRequestSavedConnection`; the tool wrapper
  (`writesWithCapability`) leaves modes to them.
- `waitMs` is `Schema.Finite`, so the tool advertises a plain number with its
  description; `Schema.Number` also offered the strings `Infinity`,
  `-Infinity`, and `NaN` and dropped the description.
- Keep the tool's pairing URL in server memory only. Cards, notifications, and the
  `t3_saved_connection_add` input in events and provider logs must contain no
  pairing token. Do not scrub pairing URLs from ordinary agent text or command
  output; users need to copy links an agent mints for them. Decline,
  completion, expiry, Stop, and archive discard it. A restarted server cannot
  resume redemption; clicking its old card reports a failure and asks for a new link.
- One client may claim each card. Lost clients expire after two minutes; unanswered
  cards expire after fifteen minutes. Expired pairing credentials ask the agent to
  mint a new link. Ambiguous removal targets require a more specific request.
- Never remove primary/platform connections. A request cannot remove the connection
  hosting its own thread, because that would disconnect the outcome channel; ask
  from another environment. Saved SSH removal uses the existing local tunnel cleanup.
- Outside OAuth MCP clients cannot request these cards. A card is consent to change
  the answering client, not a server-to-server link or permission on a remote machine.
- Omit absent fields from tool results instead of setting them to `undefined`.
  MCP `structuredContent` must be JSON; in 0.0.46-custom.3 the card was recorded
  but the tool call itself returned an internal server error.

When merging upstream work, prefer its card/action/notification infrastructure if
it preserves these client-local semantics. Do not import the linked-environments
stack merely to keep this feature. Both the app and the server hosting the asking
thread need this customization; a target box only needs ordinary pairing support.

## Git workflow for this checkout

`upstream` is the official project and `origin` is the public fork. Local
customizations live on `custom`, published as `origin/custom`. `main` mirrors
`upstream/main` with no local changes, so the fork's **Sync fork** button keeps
working and branches for upstream pull requests can start from it.

Repository-local settings use fast-forward-only pulls, prune obsolete remote
tracking branches on fetch, and remember conflict resolutions with `rerere`.
Review reused resolutions before accepting them.

Keep changes in small commits. Fetch whenever useful, then integrate at deliberate
checkpoints with a clean working tree:

```sh
git fetch upstream
git branch backup/before-update
git rebase upstream/main
git push --force-with-lease origin custom
```

Use a new backup name each time, and keep backups local. Resolve conflicts according to this file, stage
the resolved files, and run `git rebase --continue`. Use `git rebase --abort` to
return to the state before that rebase. Run the focused checks for the affected
changes after integrating.

Only this checkout pushes `custom`, so rebasing its published history is fine;
`--force-with-lease` refuses to overwrite commits pushed from elsewhere. If other
people start building on `custom`, merge `upstream/main` instead of rebasing.
When the developer requests a new feature, rebase onto the latest `upstream/main`
before starting it unless they explicitly say not to (requested 2026-10-22).
Also rebase before making any other change in this checkout, including builds
and releases, when the last rebase was more than 12 hours ago (requested
2026-11-16). Questions that change nothing do not trigger a rebase. A rebase
rewrites every custom commit, so the oldest one's committer date is the time of
the last rebase:

```sh
git log --reverse --format=%cI "$(git merge-base HEAD upstream/main)..HEAD" | head -1
```

After each rebase, summarize the upstream commits it brought in for the developer,
focusing on new features and critical bug fixes (requested 2026-12-04):

```sh
git log --no-merges "$(git merge-base backup/<name> upstream/main)..$(git merge-base HEAD upstream/main)"
```

Do not automatically rebase a dirty checkout or chase every upstream commit while
a feature is being implemented. Do not resolve conflicts by blindly selecting
all local or all upstream versions.

## Custom server upgrades

Requested on 2026-10-08.

The custom Linux CLI archive can replace a deployed server's runtime without
inspecting its active work. It keeps the existing T3 home and connection
configuration. Keep the previous runtime available for rollback.

Upgrade checks may inspect server code, service metadata, and the read-only
database migration ledger. Do not inspect working files, conversations, or server
logs to perform an upgrade. Check migration IDs before switching builds and test
the replacement with an isolated data home. Install locations, startup overrides,
and deployment history for specific machines are kept outside this repository.

## Custom client identity and installer launcher

Requested on 2026-10-08.

Clients built from this fork must visibly identify themselves as
**T3 Code (Custom)**. Keep that label in the sidebar and window/tab title, the
native About panel, mobile branding, and desktop package names. A remote
environment's release channel must not hide the custom client identity.
Preserve the existing application ID, profile directories, and saved connections.

Use distinct **T3-Code-Custom** desktop artifact names so an older upstream
installer cannot be mistaken for the local build.

**Install-T3-Code.cmd** must build the current checkout before offering to install
the newly produced Windows package. Preserve local changes; upstream integration
remains the deliberate Git workflow above. Do not install an older artifact after
a failed build. Include a Linux WSL runtime built from the same source, and keep
package-validation temporary directories outside ancestors with node_modules.
The launcher requires Docker Desktop with Linux containers for that runtime.
Upstream packages Windows on a Linux host and caps the payload at 90 files. A
Windows-host build also ships `@cursor/sdk-win32-x64` and the win32
`@transcribe-cpp` DLLs, so the custom cap is 106. Keep it above the measured
Windows-host count when upstream adds native packages.

The user must explicitly quit the running desktop client before the launcher
starts installation. Changing the remote server alone does not update the
desktop client's bundled UI. Do not close the live client from an agent session.

## Windows taskbar icon refresh

Requested on 2026-10-08.

The Custom rename can leave Windows displaying a cached blank taskbar icon even
when the executable and shortcuts contain the correct T3 icon. After installation,
refresh only the Custom executable and its Start Menu/Desktop shortcut references
through Shell change notifications. Preserve this step when changing the installer
workflow or display name. Keep the app, Explorer, pinned positions, unrelated icon
caches, and user data intact. A scoped refresh restored the icon on this machine.

## Release version and OpenCode 2 update

Requested on 2026-10-10.

The custom branch is rebased onto upstream main at `a8bdfdb541`, including its
OpenCode 2 fixes. Release package versions are `0.0.46` so the custom server
and clients report the expected release for compatibility. Keep server, web,
desktop, and contracts versions aligned through the release version script.
Adopt newer upstream release versions during future updates instead of keeping
this version pinned. Preserve the custom identity.

## Provider quota for manager agents

Requested on 2026-10-10.

Agents can call `t3_provider_usage_limits` to read session, weekly, and monthly
quota for every provider instance and usage-limit hub account, so a manager
agent can scale its subagents to the quota left. This adopts upstream PR #17219,
which was still awaiting maintainer approval. If upstream merges it or a
replacement, take upstream's version and re-apply only the behavior below.

The local addition is the optional `maxAgeSeconds` input (minimum 60). Quota
older than that is re-checked before the read, because background refreshes
only run while a client is in the foreground and OpenCode never refreshes its Go
quota on an interval. Only enabled instances that report quota are re-checked;
unsupported and disabled instances are not. Without the input, the read stays
cache-only. `maxAgeSeconds` is a finite number, so the tool advertises a plain
number with its minimum; `Schema.Number` would also offer the strings
`Infinity`, `-Infinity` and `NaN`, which led an agent to conclude the parameter
was refused. Keep OpenCode Go accounts covered: each OpenCode instance reads its
own credentials and reports its own Go windows.

## Custom release channel

Requested on 2026-10-15.

Custom builds are versioned `X.Y.Z-custom.N` and are published only to a private
mirror named by `T3CODE_RELEASE_BASE_URL`, whose `latest-custom` file names the
newest one. Bump all release packages together with
`scripts/update-release-package-versions.ts`. The mirror's address, certificate,
and publishing script are deployment details kept outside this repository.

- Each release adds its line to `apps/server/src/cloud/customReleaseBases.ts`: the
  newest upstream nightly it contains (see
  [Launchers after in-app updates](#launchers-after-in-app-updates)). Both custom
  build scripts refuse to build without it.
- A custom build installs only other custom builds, and only from the mirror.
  It never asks GitHub. Without the mirror variable, `t3 update`, remote server
  updates and runtime downloads fail instead of falling back to upstream.
- The guard runs wherever a target is accepted: `t3 update` (bare, `--channel`,
  explicit versions, `--allow-downgrade`), the server self-update RPC, the
  pinned-runtime installer (including cached runtimes), and the service
  launcher's update hand-off. Keep it in every one of those paths.
- Upstream builds are unrestricted, so an upstream server can move to a custom
  build with `t3 update X.Y.Z-custom.N --allow-downgrade`; SemVer orders
  `0.0.46-custom.1` below `0.0.46`.
- A boot-service server's background staging of the newest release reads
  `latest-custom` from the mirror, like `t3 update`.
- `t3 service install` writes `T3CODE_RELEASE_BASE_URL` and
  `NODE_EXTRA_CA_CERTS` from the installing shell into the unit (or plist).
- Two custom versions compare in full in the client version-skew check, so
  `custom.1` against `custom.2` offers **Update server**.
- Mobile does not check for updates on custom servers; the phone cannot reach
  the mirror. Update those from the desktop app or with `t3 update`.
- `scripts/install.sh` defaults to the custom channel when the mirror variable
  is set, reads `latest-custom`, and validates `T3CODE_VERSION` before its
  download cache shortcut.
- The custom Linux build (`scripts/build-custom-linux.sh` in the
  `linux-custom-builder` image) routes package downloads through Socket
  Firewall: the image installs a pinned, checksummed `sfw`, and the build runs
  `sfw pnpm install`, `sfw cargo build`, and the archive step (whose own
  `vp install --prod` inherits sfw's proxy) under it.
- `scripts/build-install-custom.ps1` does the same on Windows: `sfw pnpm
  install` and `sfw vp run dist:desktop:artifact`. `-LinuxRuntime <archive>`
  reuses a Linux runtime already built from the same commit instead of
  running the Docker build.
- `scripts/build-custom-on-linux.sh` builds both outputs natively on a Linux
  host, cross-building the Windows installer. The resource monitor links for
  `x86_64-pc-windows-msvc` with lld-link against an `xwin splat` of the MSVC
  CRT and Windows SDK. The bundle self-check needs a Windows host, so that
  build skips it. With `T3CODE_ANDROID_KEYSTORE` set it also builds the
  Android preview APK with OTA updates disabled, signed by that keystore and
  verified against it, so the APK updates the already installed app.

When adopting upstream changes to release discovery or runtime installation,
keep these refusals ahead of any download or cache reuse.

## Consolidated custom release

Requested on 2026-10-18.

Keep all local customizations on `custom`, rebased onto
upstream main at `6cb74ac95b`. This branch includes the private release channel,
saved-connection request cards with JSON results and optional waiting, provider
quota reads, custom branding, and the SFW build wrappers.
Use this branch for future custom releases instead of developing each feature on
separate long-lived branches. The release version is `0.1.18-custom.2`.

## Continuous usage-limit recovery removed

Removed on 2026-11-03 at the developer's request; it is no longer needed.
Do not restore **Continue until finished**, `/auto-continue`, or the
`continuous_recovery` thread-update action when merging.

Custom releases recorded its `ContinuousRecoveryIndex` migration at 61, 65, 68,
73, or 77, all IDs upstream has since assigned. On startup, an exact legacy ledger
(nothing recorded after that row) drops the index and forgets the row, so the
normal migrator applies upstream's migrations from that ID. Keep this shim, with
its test, while databases written by those releases may still upgrade. Leftover
`continuousRecovery` keys in stored thread payloads are ignored when decoded.

## Personal details stay out of the fork

Requested on 2026-10-19.

`AGENTS.md` forbids committing personal or deployment details, so this branch
can be published. Keep that rule when merging upstream changes to `AGENTS.md`.
This branch's history was rewritten on 2026-10-19 to remove such details. Local
branches created before then, including `backup/*`, still contain them and must
not be pushed.

## Question answers combine options and typed text

Requested on 2026-11-17.

When a question accepts typed answers, picking an option no longer clears the
composer text and typing no longer clears the selection. Both are sent: the
answer is the selected option values followed by the text as one more entry
(`[...selected, text]`), the same shape attachment references already use. On
web, a single-select click still advances right away, so the note has to be
typed before the option is picked.

Adapters read entries that match no option as the user's note. Claude sends
them as `annotations[question].notes`, OpenCode over ACP sends them in the
`_custom` companion field, and Pi joins them into its single dialog value. Codex,
Grok, Muse and OpenCode keep their native array handling. When upstream changes
`packages/client-runtime/src/state/pendingUserInput.ts` or an adapter's answer
mapping, keep this shape and each adapter's handling of it.

Upstream's web client instead sets typed text and its attachments aside when an
option is picked (`setQuestionAttachmentsAside`, the displaced-answer tracking
in `usePendingThreadRequests.ts`). That stays removed here: when upstream
extends it, drop the new set-aside code and its tests rather than restoring it.

## 3D model preview

Requested on 2026-11-20.

Web and desktop preview `.glb`, `.gltf`, `.obj`, `.stl`, `.ply`, `.fbx` and
`.3mf` files in an interactive three.js viewer, wherever images and HTML
already preview: the Files panel (including workspace files opened from chat
links), chat attachments and archive entries. The viewer orbits, pans and zooms. It has toggles for
wireframe, grid, Y-up or Z-up (STL and 3MF default to Z-up) and animation
playback, plus a reset view. It renders only when the view changes or an
animation plays.

A `.gltf` that names external buffers or textures resolves each one to a
signed `attachment` asset URL beside the model. Any other relative URL
resolves to nothing, so a model never requests paths on the app origin.
Attachments and archive entries have no folder to read, so they show an error
that suggests exporting as `.glb`. Mobile keeps its existing file handling
because it has no 3D renderer.

The classification lives in `packages/shared/src/filePreview.ts`
(`modelPreviewFormat`, and the model MIME types allowed for host previews).
The viewer lives in `packages/client-runtime/src/modelViewer.ts`. When
upstream reworks file previews, route model files to the same viewer and keep
the server's preview MIME and workspace-path gates allowing these extensions.

## Service realignment after in-app updates

Requested on 2026-11-08; restored on 2026-11-30 after a rebase dropped it.

**Update server** in the app hands the update to the boot service's launcher,
which records the new version only in its state file. The systemd unit, launch
agent or scheduled task kept starting the first install's runtime, without
settings added by newer renderers. Once the launcher commits an update, the new
server rewrites it for the new runtime, as `t3 update` does, without restarting
anything. The service runs its new definition from its next restart. Upstream
now repoints the `t3` launchers itself in `prepareTrial`.

- `BootService.realign` rewrites the unit only when it serves this T3 home, the
  launcher state names this version with no pending update, and the runtime is
  complete. It reloads systemd, re-registers a scheduled task (a disabled task
  stays disabled), and leaves service state and the restart-pending marker alone.
  On macOS the launch agent starts upstream's stable launcher copy, so its plist
  already matches every update and realign changes nothing there.
- Failures are logged and never fail or roll back the committed update.

If upstream realigns the service after launcher updates itself, adopt its
implementation and drop this one.

## Launchers after in-app updates

Requested on 2026-12-27, after in-app updates were refused on every machine that had
only ever been updated from the app: the running launchers were many releases old.

- **The launcher follows the server (Linux).** Once an in-app update commits, the old
  launcher replaces itself with the new version's launcher through `process.execve`, in
  the same process. It happens before the new server accepts work, so it interrupts
  nothing and adds one server start to the update. If it fails, the old launcher starts
  the new server as before. Never do this at any other time, and never before the
  commit: until then the launcher that was already running owns the rollback.
- The trial ends without its `committed` reply, so the launcher context's
  `finishesUpdate` tells the next start to move the `t3` command to the new runtime.
- **Custom launchers are judged by their contents.** Upstream refuses updates under
  launchers older than a given nightly, and SemVer sorts `custom` below `nightly`.
  `customReleaseBases.ts` maps each custom release to the newest upstream nightly it
  contains, and `rollsBackSafely` compares that. An unlisted custom release counts as
  unsafe. When upstream adds another cutoff on the launcher's version, pass the version
  through `upstreamVersionOf` there too; never exempt custom versions from a cutoff.
- Upstream has an open pull request for the first part (pingdotgg/t3code#64542). If it
  lands, adopt it and drop `#handOver`, `replaceProcess` and `finishesUpdate`. Keep the
  release bases.

## No telemetry to the T3 Code makers

Requested on 2026-11-30. Nothing this fork runs may send usage data, traces, crash
reports, or agent feedback to the T3 Code makers. Telemetry the user configures for
themselves stays: `T3CODE_OTLP_*` / `OTEL_*` exporters, local traces, and resource
telemetry.

- **Product analytics are deleted.** `apps/server/src/telemetry/` (the PostHog
  `AnalyticsService` and everything that fed it: feature usage, identify, provider
  usage, delegated-task and MCP tool analytics, the boot heartbeat, ChatGPT sign-in
  tracking, guest-share events, and the `layerWsRpc` client analytics props) is gone.
  When upstream adds a new `analytics.record`, feature-usage tap, or anything else that
  needs `AnalyticsService`, drop the call instead of restoring the service.
- **Telemetry levels are deleted too.** Upstream's Off / Minimal / Full choice, its
  settings section and onboarding notice, health telemetry, tool counts, and automatic
  defect and client error reports are gone. The wire contract stays, so other clients
  still connect: the server refuses `server.setTelemetryTier` as locked, answers
  `server.reportClientError` with `false`, and does not advertise the `telemetryTiers`
  capability. `getClientTelemetryTier()` is always `"off"`. Defects are only logged
  locally. In `ProviderEventIngestor`, `decodedEvents` is functional and stays.
  Upstream's Wrapped recap is local and stays. The two model-name helpers it took from
  the telemetry folder live in `apps/server/src/wrapped/modelNames.ts`.
- **Agent feedback is local only.** The `t3_feedback` tool, `t3 feedback`, the approval
  card, and the setting stay. `FeedbackStore` saves each report in `agent_feedback` and
  never hands it on; `sent` there means saved and not an unprompted repeat of the
  same problem within upstream's window. Read reports with `t3 feedback list`.
  Upstream notes failed tool calls for a report's `error_code` inside its MCP
  tool-analytics wrapper, which this fork drops, so that code stays empty.
  User-facing copy says reports stay on this machine. The MCP tool description and the
  agent-facing card summary still say "T3 team": changing model-facing text needs the
  evals in `evals/README.md`, so that was left for later.
- **Relay traces are never exported.** `RelayTracing.layer` in
  `packages/shared/src/relayTracing.ts` always yields no tracer, the server reports
  `relayTracingAllowed: false` to every client, and mobile's connection-trace config
  resolves to nothing. Keep these no-ops when upstream changes the exporter.
- **Mobile crash reports and startup timings stay on the device.** Expo Observe
  always points at `https://observe.invalid` and `crashReportingAvailable` is `false`,
  which also hides the setting.
- **Clients send no analytics in their connection URL.** `clientAnalyticsParams`
  adds nothing, so no account or
  device hashes, surface, OS, or device model reach any server, including upstream ones.

## T3 cloud entry points disabled

Requested on 2026-11-30. T3 Connect, the makers' relay, and their Clerk sign-in are
switched off at the entry points rather than deleted, to keep rebases small.

- Web and mobile `resolveCloudPublicConfig` return no Clerk key, relay URL, or trace
  config whatever the build provides, so `hasCloudPublicConfig()` is false and every
  cloud UI hides itself.
- The server bakes in no relay URL, Clerk key, CLI OAuth client, or trace collector
  (`apps/server/src/cloud/hasCloudPublicConfig.ts` and `publicConfig.ts`).
  Only setting the `T3CODE_RELAY_URL` / `T3CODE_CLERK_*` variables by hand reaches the
  makers' cloud from the server CLI.
- Keep these resolvers neutered when merging; new cloud UI should already be gated on
  `hasCloudPublicConfig()`.

## Machine strain warnings can be turned off

Requested on 2026-12-03. Upstream's host pressure notice (the sidebar pill saying a
machine is overloaded, short on memory, or almost out of disk, plus the warning icon
on the heaviest threads) has an on/off switch per device. It defaults to on.

- Web and desktop read the client setting `hostPressureWarningsEnabled`, shown as
  "Machine strain warnings" in Settings → General below the Working section.
  `SidebarHostPressureWarning` and `SidebarThreadHostPressure` render nothing while it
  is off.
- Mobile stores the same switch as the `hostPressureWarningsEnabled` preference
  (Settings → General → Warnings) and gates `HostPressurePill` and
  `useThreadHostPressureNote`.
- The server still samples and sends host pressure; only the clients hide it. When
  upstream adds another surface for host pressure, gate it on the same setting.

## Windows exit watchdog

Requested on 2026-12-04. On some Windows PCs (seen on an NVIDIA GPU with Electron 44)
the closed app never exits: after its JS shutdown, Chromium's native teardown waits on a
synchronous GPU flush that the GPU process never answers. The invisible process then
blocks updates with "T3 Code cannot be closed".

- `DesktopExitWatchdog` starts a detached `powershell.exe` from the process `exit` event
  on Windows. It holds a handle to the main process, skips a process that started after
  the watchdog (a reused PID), and kills only that process if it is still alive 5 s
  later, appending a line to `exit-watchdog.log` in the desktop log directory.
  Chromium helpers exit once main's IPC pipes close.
- Never kill main's whole tree: during `quitAndInstall` the NSIS installer, and during a
  relaunch Electron's relauncher, are children of main. Never run the watchdog from the
  install directory (for example Electron as Node), or the installer would wait on it.
- Drop this if upstream fixes the hang or adds its own exit guard.

## Default machine per project

Requested on 2026-12-07. A project that exists on several machines can name one of
them as the machine its new threads start on, so they stop landing on the main
computer.

- The client setting `projectDefaultEnvironments` maps a logical project key to an
  environment. It is per device, like load balancing weights. Web and desktop only;
  the mobile clients keep their own selection rules.
- "Make default for this project" in a draft's "Run on" picker sets it to the machine
  the draft is on, and "Remove project default" clears it. The default machine shows
  a star in that picker.
- `createNewThreadHandler` moves the new thread to the default machine's checkout
  when called with `projectDefaultEnvironment: true`. The entry points that start a
  thread "in this project" pass it (sidebar, shortcuts, command palette, the draft
  project picker, the index route); wrappers in between pass their `options` through.
  A chosen default machine wins over upstream's fallback to a machine with a ready
  provider. Callers that mean one exact checkout (pull
  requests, links, Add to another machine, thread actions) do not. Give a new
  upstream entry point of the first kind the same option.
- The command palette passes the setting to `buildSidebarProjectPickerEntries`, so its
  project rows show the checkout a new thread will start in.
- A project with a default machine does not auto balance. An archived or missing
  checkout on the default machine leaves the thread where it was started.

## Suggested thread group names

Requested on 2026-12-14. The web and desktop **Add to group** dialog has a **Suggest
name** button that asks the title model for a name covering the threads being added.

- `orchestration.suggestThreadGroupName` takes thread titles, not ids, because a
  group's threads can be on several machines. The machine most of them run on answers.
  It passes a `projectId` only when every thread is in one project there, so that
  project's title model and title instructions apply; otherwise the machine's.
- The server reuses `generateThreadTitle` with `groupThreadTitles`, which switches
  `buildThreadTitlePrompt` to a group-naming prompt, so every text generation
  provider supports it without driver changes. It skips link lookups.
- The button needs the `threadGroupNameSuggestions` capability and the operate scope;
  it hides on older or upstream servers. Mobile has no multi-select add, so it is
  web and desktop only. No MCP tool: agents name groups themselves.
- When upstream reworks the group dialog or title generation, keep the button on its
  add flow and keep group naming on the title model.

## Windows in-app updates from the release mirror

Requested on 2026-12-16. The Windows desktop app updates itself from the release
mirror through the normal update UI (download, then restart to install), so a new
custom build no longer needs a manual download and installer run.

- A custom desktop build bakes a generic electron-updater feed at the mirror root
  (`T3CODE_RELEASE_BASE_URL`) into `app-update.yml`, never a GitHub feed.
  `scripts/build-custom-on-linux.sh` requires the variable and checks that the
  build produced a `latest.yml` for its version.
- The mirror follows upstream's managed-policy mirror layout: `latest.yml`, the
  installer, and its blockmap at the root, beside the `v<version>/` archives. The
  publishing script (kept outside this repository) writes `latest.yml` last.
- The Windows PC trusts the mirror's certificate itself; the app adds no trust.
- When upstream changes desktop feed resolution, keep custom versions on the mirror
  feed and off GitHub.

## Download attachments to the Android Downloads folder

Requested on 2026-12-17. On Android 10 and later, **Download** sits beside **Save
or share** in the attachment viewer's **File actions** menu, the thread file
viewer's menu, the long-press menu on a file link, and the PDF viewer header. It
copies the file into the shared Downloads folder through MediaStore and shows a
toast with the saved name. The share sheet had no save-to-device target, and an
agent-made HTML page saved to Drive opened as source.

- Any file type works. The native `saveToDownloads` in `t3-native-controls` shares
  its MediaStore insert with `saveToMediaLibrary`, and MediaStore renames a
  duplicate. Images and videos keep **Save image** and **Save video** to the gallery
  instead.
- It needs no storage permission, so Android 9 and older keep the share sheet only.
- iOS gets no action: its share sheet already offers **Save to Files**.
- The ZIP archive view still offers only its share button.
- The thread file viewer offers Download and **Save or share** for every file
  type. Files other than images and videos use the `attachment` disposition,
  which the server serves whatever the extension.
- When upstream reworks the attachment viewer, the thread file viewer, file-link
  menus (`fileChipMenu`), `useMediaActions` or the native controls module, keep a
  one-tap Download beside **Save or share** on Android.

## Fixes for problems agents reported

Requested on 2026-12-27. These close gaps agents reported through `t3_feedback` that
upstream had not fixed at `7a2c738511d`. Drop each one once upstream has its own
version, keeping upstream's field and parameter names.

- **Programs meant to outlive T3 on Windows.** The job object that holds an agent
  session's processes allows explicit breakaway (`JOB_OBJECT_LIMIT_BREAKAWAY_OK`).
  A launch with `CREATE_BREAKAWAY_FROM_JOB` no longer fails with "Access is denied",
  and that program survives the session's end. Everything else still joins the job
  and ends with it: never use the silent breakaway flag, which lets every child out.
- **Permission mode of scheduled tasks.** `schedule_task` takes `runtimeMode` when it
  creates or updates a task, up to the caller's own mode. Omitting it uses the
  caller's mode for a new task and keeps the stored mode on an update. A task bound
  to a thread runs at that thread's mode, so the tool refuses `runtimeMode` there;
  agents still cannot change a thread's permission mode.
- **Delegates waiting for a usage limit.** `delegate_task` and `task_status` results
  add `resumesAt` when the child failed on a usage limit and automatic resume will
  continue it. The settle check and this field share `pendingLimitResume` in the
  orchestrator, so they cannot disagree. A delegate on a linked environment does not
  report it.
- **Attachments on linked environments.** The upload, discard and send attachment
  tools take `environmentId`, as `t3_thread_send` does. The file is uploaded to the
  linked environment, and `t3_thread_launch` there accepts such uploads.
- **Tool descriptions.** `t3_thread_launch` says which model a launch on a linked
  environment uses, `t3_environment_link` asks for the `.ts.net` name instead of a
  `100.x` address, and `html_preview` states its character limit.

## Open questions

Requested on 2026-12-30. An agent that runs many subthreads asks things its user does not
need to answer right away. In prose those questions scroll out of sight and the agent keeps
repeating them. `t3_open_question` keeps them in a list per thread, and the agent keeps
working. The user answers some or all of them, and the answers go out as one message.

- **Thread state, not a runtime request.** `thread.openQuestions` holds the list. A runtime
  request means the agent is blocked: Stop and settle cancel it, it takes over the message
  box, and it moves the thread out of Working. None of that may happen here. Blocking
  questions and Codex's own async questions keep upstream's path and panel.
- **Where it shows.** One row above the message box, closed by default and always visible
  while questions are open. It stacks above a blocking question. On both mobile apps the row
  opens a sheet. Thread lists show a question mark and a count after the title in every
  layout, also on snoozed and settled rows. It adds to the thread's status, never replaces it
  and is not a layout item. A closed group or project folder shows the total it hides.
- **Going back to the source.** Asking also writes a completed `t3_open_question` tool item
  under an id clients can derive (`openQuestionItemId`). It renders as a sent message, so it
  uses the existing jump to a message. Do not rely on the tool's own result for this: some
  providers drop it.
- **Edits and answers.** Each edit raises `revision`, and an answer to an older wording is
  refused as a whole. Clients hold such an answer back until the user confirms it. Ids are
  never reused. Answers steer a running turn where the provider can, otherwise they queue.
- **Getting agents to use it.** The tool description alone was not enough: Sonnet and Haiku
  asked at the end of a reply, and Codex models used their own `request_user_input_async`,
  which skips this list. The line in `orchestrationInstructions.ts` fixes both. Keep its
  exception for a question card the user asked for. Rerun `evals/mcp-tool-use/cases/open-questions.ndjson`
  and `draft-before-question-sent-in-full` when either text changes.
- **Lifecycle.** Open questions stop automatic settling. Asking wakes a snoozed thread,
  editing does not. Delegated threads cannot ask; they put the question in their final reply.
  Forks start without questions. A thread moved to another machine leaves the list behind,
  and its continuation prompt names what was open.

When merging, keep the shared logic in `packages/client-runtime/src/state/openQuestions.ts`
and `OpenQuestionDecider.ts`. If upstream ships its own list of async questions for every
provider, move to it as long as it stays out of the way of a running agent.

## Links & notes

Requested on 2027-01-01. Each thread works in its own worktree at its own address, and the
user had to search the conversation for it. `t3_thread_note` keeps a link or a short text in
a **Links & notes** section of the thread details panel.

- **Only what the user asks for.** An agent adds a note when the user asks to pin, save or
  keep something, or asks again for what it already gave in this thread. It never adds one
  unasked. The line in `orchestrationInstructions.ts` and the tool description both say so.
  Rerun `evals/mcp-tool-use/cases/thread-notes.ndjson` when either text changes.
- **Not called "pin".** Pinning already means pinning a thread, and agents mixed the two up.
- **Links and plain text only.** No HTML. Links must be http or https without a user name or
  password in them, and the real address shows under the label.
- **Other threads.** A manager can add a note to a child thread or its own by thread id. A
  delegated child also puts the link in its final reply, because the user may not open it.
- **Organizing, not activity.** `thread.notes` is on the thread, not on the thread list
  payload. Changes go out as `thread.tags-updated`, so they do not move the thread in lists
  and older clients can read them. Ids are never reused.
- **Forks and moves.** Forks start without notes, since a fork usually gets its own worktree
  and address. A thread moved to another machine leaves the list behind, and its
  continuation prompt names what was in it.
- **Users copy, open and remove.** They cannot add or edit notes themselves.

When merging, keep the rules in `ThreadNoteDecider.ts` and the shared logic in
`packages/client-runtime/src/state/threadNotes.ts`. If upstream ships its own per-thread
links, move to it as long as agents still add only what the user asked for.
