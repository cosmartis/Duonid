import "server-only";
import type { GroupMember, MemberRole } from "@/generated/prisma/client";
import { db } from "./db";
import { NotFoundError, UnauthenticatedError } from "./errors";
import type { SessionUser } from "./auth";

/**
 * Permissions par rôle. Les proches ne voient que le planning et les activités :
 * jamais l'argent, les messages, la santé, la position, les documents ni l'IA.
 */
export type Permission =
  | "famille.voir"
  | "famille.gerer"
  | "planning.voir"
  | "activites.voir"
  | "proches.gerer";

const MATRIX: Record<MemberRole, ReadonlySet<Permission>> = {
  PARENT: new Set<Permission>(["famille.voir", "famille.gerer", "planning.voir", "activites.voir", "proches.gerer"]),
  PROCHE: new Set<Permission>(["planning.voir", "activites.voir"]),
};

export function can(role: MemberRole, permission: Permission): boolean {
  return MATRIX[role].has(permission);
}

/**
 * Vérifie que l'utilisateur appartient au groupe avec la permission demandée.
 * Tout refus lève NotFoundError : impossible de savoir si le groupe existe.
 */
export async function requireMember(
  actor: SessionUser | null,
  groupId: string,
  permission: Permission,
): Promise<GroupMember> {
  if (!actor) throw new UnauthenticatedError();
  const m = await db.groupMember.findFirst({ where: { groupId, userId: actor.id, removedAt: null } });
  if (!m || !can(m.role, permission)) throw new NotFoundError();
  return m;
}
