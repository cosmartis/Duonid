/**
 * Sauvegardes, à lancer sur le serveur :
 *   npm run sauvegarde -- maintenant              sauvegarde immédiate
 *   npm run sauvegarde -- tester [AAAA-MM-JJ]     restauration complète dans une base temporaire, puis comparaison
 *   npm run sauvegarde -- restaurer AAAA-MM-JJ    remplace la base par la sauvegarde de ce jour (demande confirmation)
 */
import { createInterface } from "node:readline/promises";
import { cleDepuisEnv, restaurer, sauvegarder, stockageSauvegardeDepuisEnv, testerRestauration } from "../src/lib/sauvegarde";

const [cmd, arg] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL manquante");
const stockage = stockageSauvegardeDepuisEnv();
const cle = cleDepuisEnv();
const aujourdhui = new Date().toISOString().slice(0, 10);

if (cmd === "maintenant") {
  const r = await sauvegarder({ databaseUrl: url, stockage, cle });
  console.log(`Sauvegarde faite et relue : ${r.cle} (${Math.round(r.taille / 1024)} Ko).`);
} else if (cmd === "tester") {
  const r = await testerRestauration({ databaseUrl: url, jour: arg ?? aujourdhui, stockage, cle });
  console.log(`Restauration testée : ${r.tables} tables, ${r.lignes} lignes.`);
  if (r.ecarts.length) {
    console.log(`Tables différentes (activité depuis la sauvegarde ?) : ${r.ecarts.join(", ")}`);
    process.exitCode = 1;
  } else console.log("Identique à la base actuelle.");
} else if (cmd === "restaurer" && arg) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ok = await rl.question(`La base actuelle sera remplacée par la sauvegarde du ${arg}. Tape RESTAURER pour continuer : `);
  rl.close();
  if (ok.trim() !== "RESTAURER") {
    console.log("Rien n'a été changé.");
  } else {
    await restaurer({ jour: arg, cibleUrl: url, stockage, cle });
    console.log("Restauration terminée.");
  }
} else {
  console.log("Commandes : maintenant | tester [AAAA-MM-JJ] | restaurer AAAA-MM-JJ");
  process.exitCode = 1;
}
