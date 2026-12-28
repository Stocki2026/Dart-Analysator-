#!/bin/bash
# Baut dist/Dartwurf-Analysator.exe (braucht Go, zip und go-winres: go install github.com/tc-hib/go-winres@v0.3.3)
set -e
cd "$(dirname "$0")"; V=$(node -p "require('../package.json').version"); mkdir -p ../dist; rm -f app.zip
(cd ../src && zip -q -9 -X -r ../starter/app.zip .)
go-winres simply --arch amd64 --icon ../build/icon.png --manifest gui --product-name Dartwurf-Analysator --file-description Dartwurf-Analysator --original-filename Dartwurf-Analysator.exe --product-version "$V.0" --file-version "$V.0"
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-H windowsgui -s -w" -o ../dist/Dartwurf-Analysator.exe .
rm -f app.zip rsrc_windows_*.syso; ls -la ../dist/Dartwurf-Analysator.exe
