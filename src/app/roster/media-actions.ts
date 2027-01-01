"use server";

import { fileId } from "../../staff-media";
import { loadRoster, rosterIdentity } from "./data";
import { mediaList } from "./media-data";

export async function readMedia(employee?: string) {
  const actor = await rosterIdentity();
  if (!actor || (employee !== undefined && !fileId(employee)))
    return { message: "Sign in as HR to view staff files." } as const;
  return mediaList(actor.id, employee);
}

export async function reloadMediaRoster() {
  const actor = await rosterIdentity();
  if (!actor) return { message: "Sign in as HR to reload the roster." } as const;
  return loadRoster(actor.id);
}
