#!/usr/bin/env bash
set -eu

PLIST_BUDDY="${PLIST_BUDDY:-/usr/libexec/PlistBuddy}"
SOURCE_PLIST="${PROJECT_DIR}/AIPEER/GoogleService-Info.plist"
INFO_PLIST="${BUILT_PRODUCTS_DIR}/${INFOPLIST_PATH}"
BUNDLED_PLIST="$(dirname "${INFO_PLIST}")/GoogleService-Info.plist"

if [ ! -f "${SOURCE_PLIST}" ]; then
  rm -f "${BUNDLED_PLIST}"
  echo "warning: ios/AIPEER/GoogleService-Info.plist is missing, so phone login is turned off in this iOS build. See docs/development/SETUP.md (Phone login on iOS)."
  exit 0
fi

read_key() {
  "${PLIST_BUDDY}" -c "Print :$1" "${SOURCE_PLIST}" 2>/dev/null || true
}

GOOGLE_APP_ID="$(read_key GOOGLE_APP_ID)"
REVERSED_CLIENT_ID="$(read_key REVERSED_CLIENT_ID)"
PLIST_BUNDLE_ID="$(read_key BUNDLE_ID)"

if [ -z "${GOOGLE_APP_ID}" ]; then
  echo "error: ${SOURCE_PLIST} has no GOOGLE_APP_ID. Download it again from Firebase console > Project settings > Your apps > iOS app."
  exit 1
fi

if [ -n "${PLIST_BUNDLE_ID}" ] && [ "${PLIST_BUNDLE_ID}" != "${PRODUCT_BUNDLE_IDENTIFIER}" ]; then
  echo "warning: GoogleService-Info.plist is for bundle ID ${PLIST_BUNDLE_ID}, but this build uses ${PRODUCT_BUNDLE_IDENTIFIER}. Register ${PRODUCT_BUNDLE_IDENTIFIER} as an iOS app in Firebase and use that plist, or phone login will fail."
fi

cp "${SOURCE_PLIST}" "${BUNDLED_PLIST}"

EXISTING_URL_TYPES="$("${PLIST_BUDDY}" -c "Print :CFBundleURLTypes" "${INFO_PLIST}" 2>/dev/null || true)"

has_scheme() {
  printf '%s\n' "${EXISTING_URL_TYPES}" | sed 's/^[[:space:]]*//' | grep -Fx -- "$1" >/dev/null
}

MISSING_SCHEMES=""
for scheme in "app-$(printf '%s' "${GOOGLE_APP_ID}" | tr ':' '-')" "${REVERSED_CLIENT_ID}"; do
  if [ -n "${scheme}" ] && ! has_scheme "${scheme}"; then
    MISSING_SCHEMES="${MISSING_SCHEMES} ${scheme}"
  fi
done

if [ -z "${MISSING_SCHEMES}" ]; then
  exit 0
fi

if [ -z "${EXISTING_URL_TYPES}" ]; then
  "${PLIST_BUDDY}" -c "Add :CFBundleURLTypes array" "${INFO_PLIST}"
fi

"${PLIST_BUDDY}" -c "Add :CFBundleURLTypes:0 dict" -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes array" "${INFO_PLIST}"
for scheme in ${MISSING_SCHEMES}; do
  "${PLIST_BUDDY}" -c "Add :CFBundleURLTypes:0:CFBundleURLSchemes: string ${scheme}" "${INFO_PLIST}"
done

echo "note: Registered Firebase phone auth URL schemes:${MISSING_SCHEMES}"
