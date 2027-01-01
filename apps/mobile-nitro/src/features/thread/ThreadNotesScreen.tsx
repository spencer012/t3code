import { useAtomValue } from "@effect/atom-react";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  runAtomCommand,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  selectThreadNotes,
  threadNoteCopyText,
  threadNoteDetail,
} from "@t3tools/client-runtime/state/thread-notes";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ThreadNote } from "@t3tools/contracts/threadNote";
import { msg } from "gt-i18n";
import { useRoute } from "nitro-ui-navigation";
import { Text, View } from "nitro-ui-renderer";
import { useState } from "react";

import { m as mNow, useMessages } from "../../i18n/messages.ts";
import { copyText, openUrl } from "../../platform/native.ts";
import type { DetailRoutes } from "../../routes.ts";
import { appAtomRegistry } from "../../state/registry.ts";
import { useEnvironmentScope } from "../../state/server.ts";
import { environmentThreadDetails, threadEnvironment } from "../../state/threads.ts";
import { ContextMenu } from "../../ui/ContextMenu.tsx";
import { GroupedRow, GroupedSection } from "../../ui/Grouped.tsx";
import { NavigationBar } from "../../ui/NavigationBar.tsx";
import { ScrollPage } from "../../ui/ScrollPage.tsx";
import { useTheme } from "../../ui/theme.ts";
import { alert } from "../../ui/uikit.ts";

const copy = (note: ThreadNote) => copyText(threadNoteCopyText(note));

/** apps/mobile's ThreadNotesSheet: tap opens a link or copies a fact, long press has the rest. */
export function ThreadNotesScreen() {
  const theme = useTheme();
  const m = useMessages();
  const params = useRoute().params as DetailRoutes["ThreadNotes"];
  const [threadRef] = useState(() => ({
    environmentId: params.environmentId,
    threadId: params.threadId,
  }));
  const { environmentId, threadId } = threadRef;
  const notes = useAtomValue(
    environmentThreadDetails.structureValueAtom(threadRef, selectThreadNotes),
  );
  const canRemove = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);

  const remove = async (note: ThreadNote) => {
    const result = await runAtomCommand(
      appAtomRegistry,
      threadEnvironment.removeNote,
      { environmentId, input: { threadId, noteId: note.id } },
      { reportFailure: false },
    );
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    alert(
      mNow(msg("Could not remove the note")),
      errorDisplayMessage(squashAtomCommandFailure(result), mNow) ?? mNow(msg("Try again.")),
    );
  };

  return (
    <View layout={{ flex: 1 }} style={{ background: theme.screen }}>
      <NavigationBar title={{ text: m(msg("Links & notes")) }} />
      <ScrollPage lazy gap={20} paddingTop={16} paddingBottom={24} paddingHorizontal={16}>
        {notes.length === 0 ? (
          <Text key="empty" fontSize={14} color={theme.muted} textAlign="center" numberOfLines={0}>
            {m(msg("Nothing is kept here. Ask the agent to pin a link or note."))}
          </Text>
        ) : (
          <GroupedSection key="notes" separated>
            {notes.map((note) => (
              <ContextMenu
                key={note.id}
                title={note.label}
                items={[
                  {
                    id: "copy",
                    title: note.url === null ? m(msg("Copy text")) : m(msg("Copy link")),
                    systemImage: "doc.on.doc",
                  },
                  ...(canRemove
                    ? [
                        {
                          id: "remove",
                          title: m(msg("Remove")),
                          systemImage: "trash",
                          destructive: true,
                        },
                      ]
                    : []),
                ]}
                onSelect={(id) => (id === "remove" ? void remove(note) : copy(note))}
              >
                <GroupedRow
                  icon={note.url === null ? "doc.text" : "link"}
                  title={note.label}
                  subtitle={threadNoteDetail(note)}
                  onPress={() => (note.url === null ? copy(note) : openUrl(note.url))}
                />
              </ContextMenu>
            ))}
          </GroupedSection>
        )}
      </ScrollPage>
    </View>
  );
}
