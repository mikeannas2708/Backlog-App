#!/bin/sh
cd "$(dirname "$0")" || exit 1
command -v node >/dev/null || { echo "Node.js fehlt. Bitte zuerst von https://nodejs.org installieren."; exit 1; }
[ -d node_modules ] || npm install --omit=dev || exit 1
(sleep 3; open http://localhost:3000) &
npm start
