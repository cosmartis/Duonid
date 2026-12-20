"use client";

import { useEffect } from "react";
import { marquerLuAction } from "@/server/actions/enfants";

/** Note « lu » quand le message reçu s'affiche vraiment à l'écran. */
export function MarquerLu({ ids }: { ids: string[] }) {
  const cle = ids.join(",");
  useEffect(() => {
    for (const id of cle.split(",").filter(Boolean)) void marquerLuAction(id);
  }, [cle]);
  return null;
}
