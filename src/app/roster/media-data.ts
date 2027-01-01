import "server-only";
import { audit, client } from "../access";
import { type MediaDirectory, type StaffDocument } from "../../staff-media";

export async function mediaList(actor: string, employee?: string) {
  const { data, error } = await client(undefined, true).rpc("read_staff_media", {
    p_actor: actor, p_employee: employee ?? null,
  });
  if (error || !data) {
    const ref = audit("roster_media_failed", actor, true);
    return { message: `Could not load staff files. Reference: ${ref}` } as const;
  }
  return { data: data as MediaDirectory & { documents: StaffDocument[] } };
}
