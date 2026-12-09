#!/bin/bash
# Agente SEO/AEO semanal (protocolo: docs/seo/protocolo-semanal.md).
# Lo lanza launchd los lunes (tools/launchd/net.traduccionesjuradas.seo-semanal.plist).
# Trabaja en una copia limpia de origin/main; aplica su acción de la semana (máx. 1) a main si los tests pasan y avisa de lo decidido.
set -uo pipefail

REPO=/Users/juan/Code/HBTJ/traduccionesjuradas-net
WT="$HOME/.seo-semanal/wt"
DATE=$(date +%Y-%m-%d)
BR="seo/semana-$DATE"
RESUMEN="qa/seo/semana-$DATE.md"
CLAUDE=/opt/homebrew/bin/claude
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"

echo "=== $(date) seo-semanal $DATE"
cd "$REPO" || exit 1
git fetch -q origin main || exit 1
git worktree remove --force "$WT" 2>/dev/null
rm -rf "$WT"
mkdir -p "$(dirname "$WT")"
git worktree add -q -B "$BR" "$WT" origin/main || exit 1
ln -s "$REPO/node_modules" "$WT/node_modules"
ln -s "$REPO/.env.local" "$WT/.env.local"
[ -f "$REPO/.env" ] && ln -s "$REPO/.env" "$WT/.env"
cd "$WT" || exit 1
mkdir -p qa/seo
for d in "$REPO"/qa/seo/auditoria-*; do [ -d "$d" ] && ln -sfn "$d" "qa/seo/$(basename "$d")"; done
ls "$REPO"/qa/seo/semana-*.md >/dev/null 2>&1 && cp "$REPO"/qa/seo/semana-*.md qa/seo/ 2>/dev/null
[ -f "$REPO/qa/seo/indexacion-pedidas.txt" ] && ln -sf "$REPO/qa/seo/indexacion-pedidas.txt" qa/seo/indexacion-pedidas.txt
npx velite build >/dev/null 2>&1 || echo "velite falló"

PROMPT="Eres el agente SEO/AEO semanal de traduccionesjuradas.net. Hoy es $DATE. Sigue AL PIE DE LA LETRA docs/seo/protocolo-semanal.md (léelo primero) y la bitácora docs/seo/bitacora.md. Trabajas en $WT, una copia limpia de main: no salgas de esta carpeta. Nada inventado: cada cifra de Search Console con su ventana, cada norma con su URL oficial abierta y comprobada. Como mucho UNA acción. Al terminar deja el resumen para Juan en $RESUMEN (≤25 líneas, español) y la entrada nueva al final de docs/seo/bitacora.md. Decides tú: si la acción cumple el protocolo, aplícala (la publica el script). No hagas git commit ni push."

env -u ANTHROPIC_API_KEY "$CLAUDE" -p "$PROMPT" \
  --model fable \
  --permission-mode acceptEdits \
  --allowedTools "Read" "Edit" "Write" "Grep" "Glob" "WebFetch" "WebSearch" \
    "Bash(npx tsx:*)" "Bash(node:*)" "Bash(npx tsc:*)" "Bash(npm run test:unit:*)" \
    "Bash(node scripts/gsc-cannibalization.mjs:*)" "Bash(curl:*)" "Bash(bash scripts/project-map.sh:*)" "Bash(git diff:*)" "Bash(git log:*)" "Bash(git status:*)" "Bash(ls:*)" "Bash(cat:*)" "Bash(grep:*)" \
  --output-format text > "qa/seo/semana-$DATE.log" 2>&1
echo "claude terminó con código $?"

[ -f "$RESUMEN" ] || echo "El agente no dejó resumen. Mira $WT/qa/seo/semana-$DATE.log" > "$RESUMEN"

PR=""
git add docs app components content lib public src 2>/dev/null
if ! git diff --cached --quiet; then
  if npx tsc --noEmit --skipLibCheck >/dev/null 2>&1 && npm run -s test:unit >/dev/null 2>&1; then
    if ! git commit -q -m "seo(semana $DATE): decisión del agente semanal

$(head -c 1500 "$RESUMEN")

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>"; then
      printf '\n\nNO PUBLICADO: el commit falló (hook). El cambio sigue en %s, rama %s.\n' "$WT" "$BR" >> "$RESUMEN"
      KEEP=1
    fi
    [ -z "${KEEP:-}" ] && git pull -q --rebase origin main
    if [ -n "${KEEP:-}" ]; then :
    elif git push -q origin "HEAD:main"; then
      if git diff --quiet HEAD~1 HEAD -- app components content lib public src; then PR=""; else PR="publicado en main: $(git rev-parse --short HEAD)"; fi
    else
      git push -q -u origin "$BR" && PR=$(gh pr create --base main --head "$BR" --title "SEO semana $DATE (no se pudo publicar solo)" --body-file "$RESUMEN" 2>/dev/null | tail -1)
    fi
  else
    printf '\n\nNO PUBLICADO: tsc o tests en rojo; el cambio se descarta.\n' >> "$RESUMEN"
  fi
fi

cp "$RESUMEN" "$REPO/qa/seo/" 2>/dev/null
npx tsx --env-file=.env.local scripts/seo-semanal-aviso.ts "$RESUMEN" "$PR"

[ -z "${KEEP:-}" ] && cd "$REPO" && git worktree remove --force "$WT"
echo "=== fin $(date) PR=${PR:-ninguno}"
