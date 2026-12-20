/**
 * Analyse antivirus à l'envoi, derrière une interface remplaçable :
 * - « factice » : reconnaît le fichier de test EICAR (développement et tests) ;
 * - « clamav » : démon ClamAV (protocole INSTREAM), CLAMAV_HOST et CLAMAV_PORT.
 */
import { connect } from "node:net";

export interface Antivirus {
  analyser(data: Buffer): Promise<"sain" | "infecte">;
}

const EICAR = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

export class AntivirusFactice implements Antivirus {
  async analyser(data: Buffer) {
    return data.includes(Buffer.from(EICAR)) ? ("infecte" as const) : ("sain" as const);
  }
}

export class AntivirusClamav implements Antivirus {
  constructor(
    private host: string,
    private port: number,
  ) {}
  analyser(data: Buffer): Promise<"sain" | "infecte"> {
    return new Promise((resolve, reject) => {
      const s = connect({ host: this.host, port: this.port });
      let reponse = "";
      s.setTimeout(60_000, () => s.destroy(new Error("clamav_delai")));
      s.on("error", reject);
      s.on("data", (d) => (reponse += d.toString()));
      s.on("end", () => {
        if (/\bOK\b/.test(reponse)) resolve("sain");
        else if (/FOUND/.test(reponse)) resolve("infecte");
        else reject(new Error("clamav_reponse"));
      });
      s.on("connect", () => {
        s.write("zINSTREAM\0");
        for (let i = 0; i < data.length; i += 64 * 1024) {
          const bloc = data.subarray(i, i + 64 * 1024);
          const n = Buffer.alloc(4);
          n.writeUInt32BE(bloc.length);
          s.write(n);
          s.write(bloc);
        }
        s.end(Buffer.alloc(4));
      });
    });
  }
}

export function antivirusDepuisEnv(e: NodeJS.ProcessEnv = process.env): Antivirus {
  const nom = e.ANTIVIRUS ?? "factice";
  if (nom === "clamav") return new AntivirusClamav(e.CLAMAV_HOST ?? "clamav", Number(e.CLAMAV_PORT ?? 3310));
  if (nom === "factice") {
    if (e.NODE_ENV === "production") throw new Error("Antivirus factice interdit en production");
    return new AntivirusFactice();
  }
  throw new Error(`Antivirus inconnu : ${nom}`);
}
