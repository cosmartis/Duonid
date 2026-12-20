/**
 * Usage : npm run pays:verifier FR
 * Liste ce qui manque pour qu'un pays puisse passer à « ouvert ».
 */
import { chargerPays, manquants } from "../src/lib/pays";

const codes = process.argv.slice(2).map((c) => c.toUpperCase());
const tous = chargerPays();
const cibles = codes.length ? codes : [...tous.keys()];
let erreur = false;
for (const code of cibles) {
  const p = tous.get(code);
  if (!p) {
    console.log(`${code} : aucun fichier config/pays/${code}.json`);
    erreur = true;
    continue;
  }
  const m = manquants(p);
  console.log(`\n${code} (état : ${p.etat}, vague ${p.vague ?? "-"})`);
  if (m.length === 0) console.log("  Complet : peut passer à « ouvert ».");
  else for (const x of m) console.log(`  - manque : ${x}`);
}
process.exit(erreur ? 1 : 0);
