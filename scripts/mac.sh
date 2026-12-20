#!/bin/sh
# Builds Storyview.app in ~/Applications: a Dock icon and a window on Storyview, which starts the server of this
# checkout when none runs. Build it again after a change to macos/.
set -e
root=$(cd "$(dirname "$0")/.." && pwd)
target="$HOME/Applications/Storyview.app"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
app="$work/Storyview.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
swiftc -O -o "$app/Contents/MacOS/Storyview" "$root/macos/Storyview.swift"

cat >"$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>Storyview</string>
  <key>CFBundleDisplayName</key><string>Storyview</string>
  <key>CFBundleIdentifier</key><string>io.storyview.app</string>
  <key>CFBundleExecutable</key><string>Storyview</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleIconFile</key><string>storyview</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict>
</plist>
PLIST
# The checkout goes in as data, never through a shell string: its path can hold spaces or quotes.
plutil -replace StoryviewRoot -string "$root" "$app/Contents/Info.plist"

# The icon of the repo on the macOS grid: its 44-unit tile at 824 of 1024 pixels, like the other icons in the Dock.
sed 's|viewBox="0 0 48 48"|width="1024" height="1024" viewBox="-3.33 -3.33 54.67 54.67"|' "$root/app/icon.svg" >"$work/icon.svg"
grep -q 'viewBox="-3.33' "$work/icon.svg"
sips -s format png "$work/icon.svg" --out "$work/icon.png" >/dev/null
mkdir "$work/icon.iconset"
for size in 16 32 128 256 512; do
  sips -z "$size" "$size" "$work/icon.png" --out "$work/icon.iconset/icon_${size}x${size}.png" >/dev/null
  sips -z $((size * 2)) $((size * 2)) "$work/icon.png" --out "$work/icon.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
iconutil -c icns "$work/icon.iconset" -o "$app/Contents/Resources/storyview.icns"

codesign --force --sign - "$app"
codesign --verify --strict "$app"
mkdir -p "$HOME/Applications"
rm -rf "$target"
mv "$app" "$target"
echo "$target"
