import { describe, expect, it } from "vitest";
import { blocsConsecutifs, echapper, genererIcs, plier } from "@/lib/agenda/ics";
import { addDays } from "@/lib/dates";

describe("agenda iCalendar", () => {
  it("regroupe les nuits consécutives chez le même parent, sans parent ignoré", () => {
    const nuits = [
      ...["2026-12-19", "2026-12-20", "2026-12-21"].map((n) => ({ nuit: n, parent: "a", nom: "Ingrid" })),
      { nuit: "2026-12-22", parent: "b", nom: "Jordan" },
      { nuit: "2026-12-23", parent: null, nom: "" },
      { nuit: "2026-12-24", parent: "b", nom: "Jordan" },
    ];
    expect(blocsConsecutifs(nuits)).toEqual([
      { debut: "2026-12-19", fin: "2026-12-21", parent: "a", nom: "Ingrid" },
      { debut: "2026-12-22", fin: "2026-12-22", parent: "b", nom: "Jordan" },
      { debut: "2026-12-24", fin: "2026-12-24", parent: "b", nom: "Jordan" },
    ]);
  });

  it("journées entières : la fin est exclusive, y compris au changement d'heure et d'année", () => {
    const ics = genererIcs({
      nomAgenda: "DuoNid · Julian, Thiago",
      domaine: "app.example.test",
      prefixeUid: "x",
      titre: (n) => `Chez ${n}`,
      blocs: [
        { debut: "2026-03-28", fin: "2026-03-30", parent: "p", nom: "Ingrid" },
        { debut: "2026-12-31", fin: "2027-01-01", parent: "q", nom: "Jordan" },
      ],
      maintenant: new Date("2026-12-20T10:00:00Z"),
    });
    expect(ics).toContain("DTSTART;VALUE=DATE:20260328\r\nDTEND;VALUE=DATE:20260331");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270102");
    expect(ics).toContain("X-WR-CALNAME:DuoNid · Julian\\, Thiago");
    expect(ics).toContain("DTSTAMP:20261220T100000Z");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });

  it("échappe les caractères spéciaux et plie les longues lignes sans couper un caractère", () => {
    expect(echapper("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne");
    const long = "SUMMARY:" + "é".repeat(60);
    const plie = plier(long);
    expect(plie.split("\r\n ").join("")).toBe(long);
    for (const l of plie.split("\r\n")) expect(Buffer.byteLength(l)).toBeLessThanOrEqual(75);
  });

  it("une année de nuits donne des blocs contigus", () => {
    const nuits = Array.from({ length: 365 }, (_, i) => {
      const n = addDays("2026-01-01", i);
      const p = Math.floor(i / 7) % 2 ? "b" : "a";
      return { nuit: n, parent: p, nom: p };
    });
    const blocs = blocsConsecutifs(nuits);
    expect(blocs.length).toBe(53);
    for (let i = 1; i < blocs.length; i++) expect(addDays(blocs[i - 1].fin, 1)).toBe(blocs[i].debut);
  });
});
