import {
  deriveLogicalProjectKeyFromSettings,
  selectProjectGroupingSettings,
} from "@t3tools/client-runtime/state/project-grouping";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";

import { persistClientSettingsUpdate } from "./hooks/useSettings";

/** Sets the machine new threads in `project`'s group start on; null clears it. */
export function setProjectDefaultEnvironment(
  project: EnvironmentProject,
  environmentId: EnvironmentId | null,
) {
  return persistClientSettingsUpdate((current) => {
    const key = deriveLogicalProjectKeyFromSettings(
      project,
      selectProjectGroupingSettings(current),
    );
    const projectDefaultEnvironments = { ...current.projectDefaultEnvironments };
    if (environmentId === null) delete projectDefaultEnvironments[key];
    else projectDefaultEnvironments[key] = environmentId;
    return { ...current, projectDefaultEnvironments };
  });
}
