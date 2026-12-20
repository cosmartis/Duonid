#!/usr/bin/env bash
# Inspection du VPS en LECTURE SEULE, avant toute installation de DuoNid.
# Ne modifie rien, n'arrête rien, n'affiche aucun mot de passe ni variable d'environnement.
# Usage : bash inspecter-vps.sh > rapport-vps.txt
set -u

titre() { printf '\n===== %s =====\n' "$1"; }

titre "Système"
uname -srm
[ -r /etc/os-release ] && . /etc/os-release && echo "$PRETTY_NAME"
echo "Processeurs : $(nproc 2>/dev/null)"
free -h 2>/dev/null | sed -n '1,2p'
df -h / 2>/dev/null | tail -1

titre "Docker"
if command -v docker >/dev/null 2>&1; then
  docker --version
  docker compose version 2>/dev/null || echo "docker compose : absent"
  echo "-- Conteneurs (nom, image, état, ports) :"
  docker ps -a --format '{{.Names}}\t{{.Image}}\t{{.Status}}\t{{.Ports}}' 2>/dev/null || echo "(droits insuffisants : relancer avec sudo)"
  echo "-- Réseaux :"
  docker network ls --format '{{.Name}}\t{{.Driver}}' 2>/dev/null
  echo "-- Projets compose :"
  docker compose ls 2>/dev/null
else
  echo "Docker absent"
fi

titre "Ports en écoute"
(ss -tlnp 2>/dev/null || netstat -tlnp 2>/dev/null) | awk 'NR==1 || /LISTEN/'

titre "Proxy inverse ou serveur web"
for p in nginx caddy traefik apache2 httpd haproxy; do
  if pgrep -x "$p" >/dev/null 2>&1; then echo "Processus actif : $p"; fi
done
for d in /etc/nginx/sites-enabled /etc/nginx/conf.d /etc/caddy /etc/traefik /etc/apache2/sites-enabled; do
  [ -d "$d" ] && { echo "Dossier présent : $d"; ls -1 "$d" 2>/dev/null | sed 's/^/  /'; }
done
docker ps --format '{{.Names}} {{.Image}}' 2>/dev/null | grep -Ei 'nginx|caddy|traefik|proxy|npm|haproxy' | sed 's/^/Conteneur proxy : /'

titre "Outils déjà installés (à ne pas toucher)"
docker ps --format '{{.Names}} {{.Image}}' 2>/dev/null | grep -Ei 'n8n|bot|postgres|mysql|maria|redis|mongo' | sed 's/^/  /'
systemctl list-units --type=service --state=running --no-pager 2>/dev/null | grep -Ei 'n8n|bot|postgres|mysql|nginx|caddy|docker' | sed 's/^/  /'

titre "Pare-feu"
(ufw status 2>/dev/null || echo "ufw : absent ou droits insuffisants") | head -20

titre "Domaine"
for h in "${1:-}" ; do
  [ -n "$h" ] && { echo "DNS de $h :"; getent hosts "$h" || echo "  pas de réponse"; }
done
echo "Adresse publique du serveur :"
hostname -I 2>/dev/null

echo
echo "Fin de l'inspection. Rien n'a été modifié."
