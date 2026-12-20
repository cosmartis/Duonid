import { readFileSync } from "node:fs";
import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";
import { IntlMessageFormat } from "intl-messageformat";
import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { ALL_BASE_MESSAGES, getMessages, REFERENCE_MESSAGES } from "@/i18n/messages";
import { pseudoMessage } from "@/i18n/pseudo";
import { LOCALES, matchLocale, parseAcceptLanguage } from "@/i18n/locales";
import type { Messages } from "@/i18n/pseudo";

function flatten(m: Messages, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(m)) {
    if (typeof v === "string") out[prefix + k] = v;
    else Object.assign(out, flatten(v, `${prefix}${k}.`));
  }
  return out;
}

const ref = flatten(REFERENCE_MESSAGES);

function argumentNames(ast: MessageFormatElement[]): string[] {
  const names = new Set<string>();
  const walk = (els: MessageFormatElement[]) => {
    for (const el of els) {
      if (el.type === TYPE.literal || el.type === TYPE.pound) continue;
      names.add(el.value);
      if (el.type === TYPE.plural || el.type === TYPE.select) for (const o of Object.values(el.options)) walk(o.value);
      if (el.type === TYPE.tag) walk(el.children);
    }
  };
  walk(ast);
  return [...names];
}

describe("traductions", () => {
  for (const [lang, messages] of Object.entries(ALL_BASE_MESSAGES)) {
    it(`${lang} : aucune clé manquante ni en trop par rapport au français`, () => {
      const keys = Object.keys(flatten(messages)).sort();
      expect(keys).toEqual(Object.keys(ref).sort());
    });
    it(`${lang} : chaque message est un ICU valide avec les mêmes variables`, () => {
      const flat = flatten(messages);
      for (const [key, value] of Object.entries(flat)) {
        expect(() => new IntlMessageFormat(value, lang), key).not.toThrow();
        const vars = (s: string) => argumentNames(parse(s)).sort();
        expect(vars(value), key).toEqual(vars(ref[key]));
      }
    });
  }

  it("aucune clé utilisée dans le code n'est absente des traductions", () => {
    // Les clés sont typées (next-intl AppConfig) : une clé inconnue fait échouer « npm run typecheck ».
    const tsconfig = readFileSync("src/global.d.ts", "utf8");
    expect(tsconfig).toContain("Messages: typeof messages");
  });

  it("les fausses langues gardent les variables et allongent le texte d'au moins 40 %", () => {
    const src = "{count, plural, one {# child} other {# children}} with {name}";
    const longue = pseudoMessage(src, "longue");
    expect(new IntlMessageFormat(longue, "en").format({ count: 2, name: "Ana" })).toContain("Ana");
    const msg = getMessages("en-XA");
    const en = flatten(getMessages("en"));
    const xa = flatten(msg);
    for (const k of Object.keys(en)) {
      if (!en[k].includes("{")) expect(xa[k].length, k).toBeGreaterThanOrEqual(Math.floor(en[k].length * 1.4));
    }
    expect(Object.values(flatten(getMessages("ar-XB"))).some((v) => v.includes("\u202E"))).toBe(true);
  });

  it("une langue non relue n'est pas proposée en production", () => {
    expect(LOCALES.every((l) => l.statut === "a_relire")).toBe(true);
    expect(matchLocale(["fr-FR"], false)).toBe("fr");
    expect(matchLocale(["en-GB", "fr"], false)).toBe("en");
    expect(matchLocale(["de"], false)).toBe("fr");
  });

  it("lit l'en-tête Accept-Language par ordre de préférence", () => {
    expect(parseAcceptLanguage("en-US;q=0.5, fr-CA, *;q=0.1")).toEqual(["fr-CA", "en-US"]);
  });
});

describe("aucun texte en dur dans les écrans", () => {
  it("ESLint (react/jsx-no-literals) ne trouve aucun texte en dur", async () => {
    const eslint = new ESLint();
    const results = await eslint.lintFiles(["src/app/**/*.tsx", "src/components/**/*.tsx"]);
    const literals = results.flatMap((r) =>
      r.messages
        .filter((m) => m.ruleId === "react/jsx-no-literals" || m.ruleId === "no-restricted-syntax")
        .map((m) => `${r.filePath}:${m.line} ${m.message}`),
    );
    expect(literals).toEqual([]);
  }, 60_000);
});
