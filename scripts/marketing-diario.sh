#!/bin/bash
# Agente de marketing diario (protocolo: docs/marketing/protocolo-diario.md). launchd L-V 8:15.
# No toca el repo: publica en Facebook, pide reseñas y deja borradores en /Users/Shared/marketing-tjnet/hoy.
set -uo pipefail
REPO=/Users/juan/Code/HBTJ/traduccionesjuradas-net
OUT=/Users/Shared/marketing-tjnet/hoy
DATE=$(date +%Y-%m-%d)
CLAUDE=/opt/homebrew/bin/claude
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin"
mkdir -p "$OUT"
# Si el Mac estaba apagado a las 8:15, launchd lo lanza al cargar (RunAtLoad): una vez al día, solo L-V.
[ "$(date +%u)" -le 5 ] || exit 0
[ -f "$OUT/resumen-$DATE.md" ] && exit 0
cd "$REPO" || exit 1
echo "=== $(date) marketing-diario $DATE"

PROMPT="Eres el agente de marketing de traduccionesjuradas.net. Hoy es $DATE ($(LC_ALL=es_ES.UTF-8 date +%A)). Sigue AL PIE DE LA LETRA docs/marketing/protocolo-diario.md (léelo primero) y lee /Users/Shared/marketing-tjnet/bitacora.md para no repetir. Nada inventado: precios de lib/dinero/tariff-fr.ts, normas con URL oficial abierta. No edites nada del repositorio: escribe solo en /Users/Shared/marketing-tjnet. Lo único que sale fuera sin Juan: reseñas (scripts/resenas-semanal.ts) y Facebook (scripts/facebook-publicar.ts). Termina dejando $OUT/resumen-$DATE.md (≤15 líneas, español) y la entrada del día al final de la bitácora. No hagas git commit."

env -u ANTHROPIC_API_KEY "$CLAUDE" -p "$PROMPT" \
  --model sonnet \
  --permission-mode acceptEdits \
  --add-dir /Users/Shared/marketing-tjnet /Users/Shared/alianzas-tjnet \
  --allowedTools "Read" "Write" "Edit" "Grep" "Glob" "WebFetch" "WebSearch" \
    "Bash(npx tsx --env-file=.env.local scripts/resenas-semanal.ts:*)" \
    "Bash(npx tsx --env-file=.env.local scripts/facebook-publicar.ts:*)" \
    "Bash(npx tsx --env-file=.env.local scripts/atribucion.ts:*)" \
    "Bash(node scripts/fb-imagen.cjs:*)" "Bash(ls:*)" "Bash(cat:*)" "Bash(grep:*)" "Bash(date:*)" \
  --output-format text > "$OUT/log-$DATE.txt" 2>&1
echo "claude terminó con código $?"

[ -f "$OUT/resumen-$DATE.md" ] || echo "El agente no dejó resumen. Mira $OUT/log-$DATE.txt" > "$OUT/resumen-$DATE.md"
npx tsx --env-file=.env.local scripts/marketing-aviso.ts "$OUT/resumen-$DATE.md"
echo "=== fin $(date)"
