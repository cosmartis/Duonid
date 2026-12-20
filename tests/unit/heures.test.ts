import { describe, expect, it } from "vitest";
import { heureLocale, instantLocal, prochainCreneau, rappelLendemain } from "@/lib/dates/heures";

describe("heures locales", () => {
  it("convertit une heure locale, y compris les jours de changement d'heure", () => {
    expect(instantLocal("2026-12-20", "18:00", "Europe/Paris").toISOString()).toBe("2026-12-20T17:00:00.000Z");
    expect(instantLocal("2027-07-01", "18:00", "Europe/Paris").toISOString()).toBe("2027-07-01T16:00:00.000Z");
    expect(instantLocal("2027-03-28", "18:00", "Europe/Paris").toISOString()).toBe("2027-03-28T16:00:00.000Z");
    expect(instantLocal("2027-03-14", "18:00", "America/Toronto").toISOString()).toBe("2027-03-14T22:00:00.000Z");
    // 2 h 30 n'existe pas le 28 mars 2027 à Paris : on avance.
    expect(heureLocale(instantLocal("2027-03-28", "02:30", "Europe/Paris"), "Europe/Paris")).toBe(3);
  });

  it("respecte les heures calmes du destinataire, sauf urgence", () => {
    const soir = new Date("2026-12-20T21:30:00Z"); // 22 h 30 à Paris
    expect(prochainCreneau(soir, "Europe/Paris").toISOString()).toBe("2026-12-21T07:00:00.000Z");
    expect(prochainCreneau(soir, "Europe/Paris", true)).toBe(soir);
    const nuit = new Date("2026-12-21T04:00:00Z"); // 5 h à Paris
    expect(prochainCreneau(nuit, "Europe/Paris").toISOString()).toBe("2026-12-21T07:00:00.000Z");
    const jour = new Date("2026-12-21T10:00:00Z");
    expect(prochainCreneau(jour, "Europe/Paris")).toBe(jour);
    // Même instant, autre destinataire : 16 h 30 à Montréal, envoi immédiat.
    expect(prochainCreneau(soir, "America/Toronto")).toBe(soir);
  });

  it("rappel le lendemain à 18 h chez le destinataire", () => {
    expect(rappelLendemain(new Date("2026-12-20T22:30:00Z"), "Europe/Paris").toISOString()).toBe("2026-12-21T17:00:00.000Z");
    expect(rappelLendemain(new Date("2026-12-20T22:30:00Z"), "America/Toronto").toISOString()).toBe("2026-12-21T23:00:00.000Z");
  });
});
