import { useNavigation, type StaticScreenProps } from "@react-navigation/native";
import { errorDisplayMessage } from "@t3tools/client-runtime/errors";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import {
  selectThreadNotes,
  threadNoteCopyText,
  threadNoteDetail,
} from "@t3tools/client-runtime/state/thread-notes";
import { AuthOrchestrationOperateScope } from "@t3tools/contracts/auth";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ThreadNote } from "@t3tools/contracts/threadNote";
import { T, useGT, useMessages } from "gt-react-native";

import { AppText as Text } from "../../components/ui/AppText";
import * as Dialog from "../../components/ui/Dialog";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListSection } from "../../components/ui/ListSection";
import { Menu } from "../../components/ui/Menu";
import { ScreenContent } from "../../components/ui/ScreenContent";
import { SheetFormScrollView } from "../../components/ui/SheetFormScrollView";
import { SheetHeader } from "../../components/ui/SheetHeader";
import { SheetPane } from "../../components/ui/SheetPane";
import { copyTextWithHaptic } from "../../lib/copyTextWithHaptic";
import { tryOpenWebLink } from "../../lib/openExternalUrl";
import { useEnvironmentScope } from "../../state/session";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useThreadStructureValue } from "../../state/use-thread-detail";

/** The web details panel's Links & notes: tap opens a link or copies a fact, long press has the rest. */
export function ThreadNotesSheet({ route }: StaticScreenProps<ScopedThreadRef>) {
  const { environmentId, threadId } = route.params;
  const gt = useGT();
  const m = useMessages();
  const navigation = useNavigation();
  const notes = useThreadStructureValue({ environmentId, threadId }, selectThreadNotes);
  const canRemove = useEnvironmentScope(environmentId, AuthOrchestrationOperateScope);
  const removeNote = useAtomCommand(threadEnvironment.removeNote, { reportFailure: false });

  const copy = (note: ThreadNote) => copyTextWithHaptic(threadNoteCopyText(note));
  const open = async (note: ThreadNote) => {
    if (note.url === null) return copy(note);
    if (!(await tryOpenWebLink(note.url))) Dialog.alert(gt`Could not open the link`, note.url);
  };
  const remove = async (note: ThreadNote) => {
    const result = await removeNote({ environmentId, input: { threadId, noteId: note.id } });
    if (result._tag === "Success" || isAtomCommandInterrupted(result)) return;
    Dialog.alert(
      gt`Could not remove the note`,
      errorDisplayMessage(squashAtomCommandFailure(result), m) ?? gt`Try again.`,
    );
  };

  return (
    <SheetPane>
      <SheetHeader title={gt`Links & notes`} onClose={() => navigation.goBack()} />
      <ScreenContent>
        <SheetFormScrollView>
          {notes.length === 0 ? (
            <Text className="pt-6 text-center text-sm text-foreground-muted">
              <T>Nothing is kept here. Ask the agent to pin a link or note.</T>
            </Text>
          ) : (
            <ListSection separated>
              {notes.map((note) => (
                <Menu
                  key={note.id}
                  shouldOpenOnLongPress
                  title={note.label}
                  actions={[
                    {
                      id: "copy",
                      title: note.url === null ? gt`Copy text` : gt`Copy link`,
                      image: "doc.on.doc",
                    },
                    ...(canRemove
                      ? [
                          {
                            id: "remove",
                            title: gt`Remove`,
                            image: "trash",
                            attributes: { destructive: true },
                          },
                        ]
                      : []),
                  ]}
                  onPressAction={({ nativeEvent }) =>
                    nativeEvent.event === "remove" ? void remove(note) : copy(note)
                  }
                >
                  <ListActionRow
                    icon={note.url === null ? "doc.text" : "link"}
                    label={note.label}
                    description={threadNoteDetail(note)}
                    onPress={() => void open(note)}
                  />
                </Menu>
              ))}
            </ListSection>
          )}
        </SheetFormScrollView>
      </ScreenContent>
    </SheetPane>
  );
}
