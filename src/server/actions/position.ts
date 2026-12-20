"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "../session";
import * as position from "../position";
import { runAction, type ActionState } from "./result";

export async function partagerPositionAction(groupId: string, lat: number, lng: number, precision: number): Promise<ActionState> {
  return runAction(async () => {
    const fin = await position.partagerPosition(await getCurrentUser(), groupId, { lat, lng, precision });
    return { ok: true, data: { finLe: fin.toISOString() } };
  });
}

export async function arreterPositionAction(groupId: string): Promise<ActionState> {
  return runAction(async () => {
    await position.arreterPosition(await getCurrentUser(), groupId);
    revalidatePath("/enfants");
    return { ok: true };
  });
}
