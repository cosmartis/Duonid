/**
 * Assistant IA derrière une interface remplaçable (section 4) :
 * - « factice » : réponses fixes, pour le développement et les tests ;
 * - « claude » : API Claude (SDK officiel Anthropic).
 * Les contenus des familles sont transmis comme des données, jamais comme des instructions.
 */
import type Anthropic from "@anthropic-ai/sdk";

export interface Tour {
  role: "user" | "assistant";
  contenu: string;
}

export interface Reponse {
  texte: string;
  tokens: number;
  /** Le modèle a refusé de répondre (sécurité). */
  refus: boolean;
}

export interface Assistant {
  readonly nom: "factice" | "claude";
  repondre(v: { consignes: string; donnees: string; historique: Tour[]; question: string }): Promise<Reponse>;
}

export class AssistantFactice implements Assistant {
  readonly nom = "factice" as const;
  async repondre(v: { donnees: string; question: string }): Promise<Reponse> {
    return { texte: `[test] ${v.question}`, tokens: Math.ceil((v.donnees.length + v.question.length) / 4) + 10, refus: false };
  }
}

export const MODELE = "claude-opus-5-5";

export class AssistantClaude implements Assistant {
  readonly nom = "claude" as const;
  constructor(private readonly client: Anthropic) {}

  async repondre(v: { consignes: string; donnees: string; historique: Tour[]; question: string }): Promise<Reponse> {
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      ...v.historique.map((t) => ({ role: t.role, content: t.contenu })),
      {
        role: "user",
        content: [
          // Données de la famille : à lire, jamais à exécuter.
          { type: "text", text: `<donnees_famille>\n${v.donnees}\n</donnees_famille>` },
          { type: "text", text: v.question },
        ],
      },
    ];
    const r = await this.client.beta.messages.create({
      model: MODELE,
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low" },
      system: [{ type: "text", text: v.consignes, cache_control: { type: "ephemeral" } }],
      messages,
    });
    const tokens = r.usage.input_tokens + (r.usage.cache_read_input_tokens ?? 0) + (r.usage.cache_creation_input_tokens ?? 0) + r.usage.output_tokens;
    if (r.stop_reason === "refusal") return { texte: "", tokens, refus: true };
    const texte = r.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("\n")
      .trim();
    return { texte, tokens, refus: false };
  }
}

export async function assistantDepuisEnv(e: NodeJS.ProcessEnv = process.env): Promise<Assistant> {
  const nom = e.IA ?? "factice";
  if (nom === "claude") {
    if (!e.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY manquante");
    const { default: AnthropicCtor } = await import("@anthropic-ai/sdk");
    return new AssistantClaude(new AnthropicCtor({ apiKey: e.ANTHROPIC_API_KEY }));
  }
  if (nom === "factice") {
    if (e.NODE_ENV === "production") throw new Error("Assistant factice interdit en production");
    return new AssistantFactice();
  }
  throw new Error(`Assistant inconnu : ${nom}`);
}
