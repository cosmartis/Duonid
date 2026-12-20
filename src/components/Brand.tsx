import Image from "next/image";
import logo from "../../public/brand/logo-duonid.png";

/**
 * Logo complet, affiché tel quel dans l'application (choix de Hamid, 2026-12-20).
 * L'icône « D » sert seulement de favicon et d'icône d'application (src/app/icon.png, public/icons/).
 */
export function Logo({ width = 240 }: { width?: number }) {
  return <Image src={logo} alt={process.env.APP_NAME ?? ""} width={width} priority className="brand-logo" />;
}
