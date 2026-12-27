import { useAtomValue } from "@effect/atom-react";
import { savedConnectionOutcomeText } from "@t3tools/client-runtime/saved-connection-request";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  OrchestrationV2ProjectedTurnItem,
  OrchestrationV2TurnItem,
} from "@t3tools/contracts/orchestrationV2";
import type { SavedConnectionRespondInput } from "@t3tools/contracts/savedConnectionRequest";
import { T, useGT, useMessages } from "gt-react";
import { useRef, useState } from "react";
import { randomUUID } from "../../lib/utils";
import { executeSavedConnection } from "../../connection/onboarding";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";

type Card = Extract<OrchestrationV2TurnItem, { type: "saved_connection_request" }>;

export function SavedConnectionRequestCard(props: {
  environmentId: EnvironmentId;
  item: Card;
  visibility: OrchestrationV2ProjectedTurnItem["visibility"];
}) {
  const { item, environmentId } = props;
  const gt = useGT();
  const m = useMessages();
  const respond = useAtomCommand(serverEnvironment.respondSavedConnectionRequest, {
    reportFailure: false,
    reportDefect: false,
  });
  const execute = useAtomCommand(executeSavedConnection, {
    reportFailure: false,
    reportDefect: false,
  });
  const allowed = useAtomValue(
    serverEnvironment.respondSavedConnectionRequest.permissionAtom(environmentId),
  );
  const inFlight = useRef(false);
  const completion = useRef<SavedConnectionRespondInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsReceipt, setNeedsReceipt] = useState(false);

  const submit = async (action: "claim" | "decline" | "receipt") => {
    if (action !== "receipt") {
      const claimId = randomUUID();
      const claimed = await respond({
        environmentId,
        input: {
          threadId: item.threadId,
          turnItemId: item.id,
          answer: action === "decline" ? { type: "decline" } : { type: "claim", claimId },
        },
      });
      if (claimed._tag === "Failure") {
        setError(gt`Could not answer this card. Refresh the thread and try again.`);
        return;
      }
      if (action === "decline" || claimed.value.request.connectionStatus !== "claimed") return;
      // The token goes straight from the ephemeral response to normal onboarding.
      // No React state, toast, log, or persisted completion holds it.
      const result = await execute({
        request: claimed.value.request,
        pairingUrl: claimed.value.pairingUrl,
        sourceEnvironmentId: environmentId,
      });
      completion.current = {
        threadId: item.threadId,
        turnItemId: item.id,
        answer: {
          type: "complete",
          claimId,
          outcome:
            result._tag === "Success" ? result.value : { type: "failed", reason: "client_failed" },
        },
      };
    }
    if (completion.current === null) return;
    const finished = await respond({ environmentId, input: completion.current });
    if (finished._tag === "Failure") {
      setNeedsReceipt(true);
      setError(
        gt`The app finished the action but could not notify the agent. Retry sending its result.`,
      );
    } else {
      completion.current = null;
      setNeedsReceipt(false);
    }
  };
  // Promise.finally rather than a finally block, which React Compiler cannot analyze.
  const send = (action: "claim" | "decline" | "receipt") => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    return submit(action).finally(() => {
      inFlight.current = false;
      setBusy(false);
    });
  };
  const actionable = props.visibility === "local" && item.connectionStatus === "pending";
  return (
    <div
      data-v2-item-type={item.type}
      className="flex min-w-0 flex-col gap-3 rounded-xl border border-border/60 bg-card p-4"
    >
      <p className="text-sm font-medium">
        {busy
          ? gt`Updating saved connections...`
          : savedConnectionOutcomeText({ ...item, turnItemId: item.id }, m)}
      </p>
      {actionable ? (
        <>
          <p className="text-xs text-muted-foreground">
            {item.operation === "remove"
              ? gt`This forgets the connection, credentials, and cached threads on this device. The remote machine stays running.`
              : gt`This app will redeem the pairing link and save the connection.`}
          </p>
          <div className="flex items-center gap-2">
            <Button
              disabled={busy || !allowed}
              variant={item.operation === "remove" ? "destructive" : "default"}
              onClick={() => void send("claim")}
            >
              {item.operation === "add"
                ? gt({ context: "verb, saves a connection" })`Add`
                : gt({ context: "verb, forgets a saved connection" })`Remove`}
            </Button>
            <Button
              disabled={busy || !allowed}
              variant="ghost-muted"
              onClick={() => void send("decline")}
            >
              <T>Decline</T>
            </Button>
          </div>
        </>
      ) : null}
      {props.visibility === "local" &&
      item.connectionStatus === "claimed" &&
      !busy &&
      !needsReceipt ? (
        <Button disabled={!allowed} variant="outline" onClick={() => void send("claim")}>
          <T>Check request</T>
        </Button>
      ) : null}
      {needsReceipt ? (
        <Button disabled={busy || !allowed} variant="outline" onClick={() => void send("receipt")}>
          <T>Send result again</T>
        </Button>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
