#!/usr/bin/env bash
# Creates the private key that signs shared builds. Run it once, then keep the folder safe and backed up.
# If the key is lost, people must uninstall Dino before they can install a newer version.
set -euo pipefail

folder="${1:-$HOME/.dino-release-key}"
if [[ -e "$folder/dino-release.p12" ]]; then
  echo "A key already exists in $folder. It was not changed." >&2
  exit 1
fi

umask 077
mkdir -p "$folder"
password="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
DINO_NEW_PASSWORD="$password" keytool -genkeypair -noprompt \
  -keystore "$folder/dino-release.p12" -storetype PKCS12 \
  -storepass:env DINO_NEW_PASSWORD -keypass:env DINO_NEW_PASSWORD \
  -alias dino -keyalg RSA -keysize 4096 -validity 10000 -dname "CN=Dino Browser" >/dev/null 2>&1
base64 -w0 "$folder/dino-release.p12" >"$folder/ANDROID_KEYSTORE_BASE64.txt"
printf '%s' "$password" >"$folder/ANDROID_KEYSTORE_PASSWORD.txt"
printf '%s' "$password" >"$folder/ANDROID_KEY_PASSWORD.txt"
printf '%s' dino >"$folder/ANDROID_KEY_ALIAS.txt"

cat <<DONE
Created your signing key in $folder

1. Back up that folder somewhere private. Never add it to Git or share it.
2. On GitHub, open Settings > Secrets and variables > Actions.
3. Add one repository secret for each .txt file. Use the file's name without
   ".txt" as the secret's name, and its contents as the value.
DONE
