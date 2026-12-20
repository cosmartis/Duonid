import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";
import { printAST } from "@formatjs/icu-messageformat-parser/printer.js";

/**
 * Fausses langues de test, générées depuis l'anglais :
 * - « longue » : textes allongés d'environ 40 % et accentués, pour repérer les débordements ;
 * - « rtl » : textes entourés de marques de droite à gauche, pour vérifier la mise en page RTL.
 * Les variables ICU ({nom}, pluriels…) sont conservées.
 */
const ACCENTS: Record<string, string> = {
  a: "á", e: "é", i: "í", o: "ó", u: "ú", A: "Á", E: "É", I: "Í", O: "Ó", U: "Ú", c: "ç", n: "ñ", y: "ý",
};

function transformText(text: string, mode: "longue" | "rtl"): string {
  if (mode === "rtl") return text.replace(/[A-Za-z]+/g, (w) => `\u202E${w}\u202C`);
  const accented = text.replace(/[aeiouAEIOUcny]/g, (ch) => ACCENTS[ch] ?? ch);
  const extra = Math.ceil(text.length * 0.4);
  return extra > 0 && text.trim() ? `${accented}${"~".repeat(extra)}` : accented;
}

function walk(elements: MessageFormatElement[], mode: "longue" | "rtl"): void {
  for (const el of elements) {
    if (el.type === TYPE.literal) el.value = transformText(el.value, mode);
    else if (el.type === TYPE.plural || el.type === TYPE.select) {
      for (const opt of Object.values(el.options)) walk(opt.value, mode);
    } else if (el.type === TYPE.tag) walk(el.children, mode);
  }
}

export function pseudoMessage(message: string, mode: "longue" | "rtl"): string {
  const ast = parse(message);
  walk(ast, mode);
  const out = printAST(ast);
  return mode === "longue" ? `[${out}]` : out;
}

export type Messages = { [key: string]: string | Messages };

export function pseudoMessages(messages: Messages, mode: "longue" | "rtl"): Messages {
  const out: Messages = {};
  for (const [k, v] of Object.entries(messages)) {
    out[k] = typeof v === "string" ? pseudoMessage(v, mode) : pseudoMessages(v, mode);
  }
  return out;
}
