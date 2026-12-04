#!/bin/bash
# Agente SEO/AEO semanal (protocolo: docs/seo/protocolo-semanal.md).
# Lo lanza launchd los lunes (tools/launchd/net.traduccionesjuradas.seo-semanal.plist).
# Trabaja en una copia limpia de origin/main; si propone un cambio lo deja en una rama + PR y avisa por email. Nunca publica.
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
cd "$WT" || exit 1
mkdir -p qa/seo

PROMPT="Eres el agente SEO/AEO semanal de traduccionesjuradas.net. Hoy es $DATE. Sigue AL PIE DE LA LETRA docs/seo/protocolo-semanal.md (léelo primero) y la bitácora docs/seo/bitacora.md. Trabajas en $WT, una copia limpia de main: no salgas de esta carpeta. Nada inventado: cada cifra de Search Console con su ventana, cada norma con su URL oficial abierta y comprobada. Como mucho UNA acción. Al terminar deja el resumen para Juan en $RESUMEN (≤25 líneas, español) y la entrada nueva al final de docs/seo/bitacora.md. No hagas git commit ni push: lo hace el script."

env -u ANTHROPIC_API_KEY "$CLAUDE" -p "$PROMPT" \
  --model fable \
  --permission-mode acceptEdits \
  --allowedTools "Read" "Edit" "Write" "Grep" "Glob" "WebFetch" "WebSearch" \
    "Bash(npx tsx:*)" "Bash(node:*)" "Bash(npx tsc:*)" "Bash(npm run test:unit:*)" \
    "Bash(git diff:*)" "Bash(git log:*)" "Bash(git status:*)" "Bash(ls:*)" "Bash(cat:*)" "Bash(grep:*)" \
  --output-format text > "qa/seo/semana-$DATE.log" 2>&1
echo "claude terminó con código $?"

[ -f "$RESUMEN" ] || echo "El agente no dejó resumen. Mira $WT/qa/seo/semana-$DATE.log" > "$RESUMEN"

PR=""
git add docs app components content lib public 2>/dev/null
if ! git diff --cached --quiet; then
  git commit -q -m "seo(semana $DATE): propuesta del agente semanal

$(head -c 1500 "$RESUMEN")

Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>" \
  && git push -q -u origin "$BR" \
  && PR=$(gh pr create --base main --head "$BR" --title "SEO semana $DATE (agente semanal)" --body-file "$RESUMEN" 2>/dev/null | tail -1)
fi

cp "$RESUMEN" "$REPO/qa/seo/" 2>/dev/null
npx tsx --env-file=.env.local scripts/seo-semanal-aviso.ts "$RESUMEN" "$PR"

cd "$REPO" && git worktree remove --force "$WT"
echo "=== fin $(date) PR=${PR:-ninguno}"
