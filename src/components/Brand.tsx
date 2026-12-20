import Image from "next/image";
import logo from "../../public/brand/logo-duonid.png";
import icon from "../../public/icons/icon-192.png";

/** Logo complet (pages d'accueil) et icône seule (en-tête). Le texte alternatif est le nom configuré. */
export function Logo({ width = 240 }: { width?: number }) {
  return <Image src={logo} alt={process.env.APP_NAME ?? ""} width={width} priority className="brand-logo" />;
}

export function BrandIcon({ size = 32 }: { size?: number }) {
  return <Image src={icon} alt="" width={size} height={size} aria-hidden="true" />;
}
