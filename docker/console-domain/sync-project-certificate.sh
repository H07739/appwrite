#!/bin/sh
# Publish an externally managed project's public certificate to Appwrite.
set -eu

domain="${1:?Provide the project's DNS hostname}"
case "$domain" in
  *[!a-z0-9.-]* | .* | *..* | *.) exit 2 ;;
esac
printf '%s\n' "$domain" | grep -Eq '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])?$'

if [ -n "${RENEWED_DOMAINS:-}" ]; then
  case " $RENEWED_DOMAINS " in
    *" $domain "*) ;;
    *) exit 0 ;;
  esac
fi

lineage="/etc/letsencrypt/live/$domain"
openssl verify -verify_hostname "$domain" -untrusted "$lineage/chain.pem" "$lineage/cert.pem"

docker exec -i appwrite sh -eu -c '
  directory="/storage/certificates/$1"
  mkdir -p "$directory"
  temporary="$(mktemp "$directory/.cert.XXXXXX")"
  trap '\''test ! -f "$temporary" || unlink "$temporary"'\'' EXIT
  cat > "$temporary"
  chmod 0644 "$temporary"
  mv "$temporary" "$directory/cert.pem"
' sh "$domain" < "$lineage/cert.pem"
