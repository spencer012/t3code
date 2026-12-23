import { ThreadId } from "@t3tools/contracts/baseSchemas";
import { describe, expect, it } from "vite-plus/test";

import { fileChipMenu, fileChipShareSource, resolveFileChipTarget } from "./fileChipMenu";

describe("resolveFileChipTarget", () => {
  it("resolves a workspace-relative link to both paths", () => {
    expect(resolveFileChipTarget("src/app.ts:12", "/repo")).toEqual({
      fullPath: "/repo/src/app.ts",
      relativePath: "src/app.ts",
    });
  });
});

describe("file chip downloads", () => {
  const threadId = ThreadId.make("thread-1");

  it.each([
    [
      "/tmp/maria-counter/maria-counter-final.mp4",
      "/tmp/maria-counter/maria-counter-final.mp4",
      "video/mp4",
    ],
  ])("offers a host download for %s", (href, path, mimeType) => {
    const target = resolveFileChipTarget(href, "/repo")!;
    expect(fileChipMenu(target).actions).toContainEqual({
      id: "save",
      title: "Save or share",
    });
    expect(fileChipMenu(target, undefined, () => "video").actions).toEqual(
      expect.arrayContaining([
        { id: "save-to-library", title: "Save video" },
        { id: "save", title: "Share" },
      ]),
    );
    expect(fileChipShareSource(target, threadId)).toEqual({
      name: path.split("/").at(-1),
      mimeType,
      resource: { _tag: "media-file", threadId, path },
    });
  });

  it("offers Download to the Downloads folder only for files the gallery does not take", () => {
    const page = resolveFileChipTarget("/repo/la-trip-guide.html", "/repo")!;
    const video = resolveFileChipTarget("/repo/clip.mp4", "/repo")!;
    const ids = (menu: ReturnType<typeof fileChipMenu>) => menu.actions.map(({ id }) => id);
    expect(ids(fileChipMenu(page, undefined, () => null, false, true))).toContain("download");
    expect(ids(fileChipMenu(page, undefined, () => null))).not.toContain("download");
    expect(ids(fileChipMenu(video, undefined, () => "video", false, true))).not.toContain(
      "download",
    );
  });
});
