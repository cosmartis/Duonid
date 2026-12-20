import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/** Signes autorisés en dur dans les écrans (ponctuation, séparateurs). Tout texte passe par les traductions. */
export const ALLOWED_LITERALS = ["·", "•", "—", "/", ":", "(", ")", "+", "-"];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/app/**/*.tsx", "src/components/**/*.tsx"],
    rules: {
      "react/jsx-no-literals": ["error", { noStrings: false, allowedStrings: ALLOWED_LITERALS, ignoreProps: true }],
      // Interdit les propriétés physiques left/right dans le style en ligne (écriture de droite à gauche).
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='style'] Property[key.name=/^(marginLeft|marginRight|paddingLeft|paddingRight|left|right|textAlign)$/]",
          message: "Utilise les propriétés logiques (marginInline…, insetInline…) pour l'écriture de droite à gauche.",
        },
      ],
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "dist/**", "wordpress/**", "src/generated/**", "playwright-report/**", "test-results/**"]),
]);

export default eslintConfig;
