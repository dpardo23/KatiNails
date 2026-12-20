#!/usr/bin/env bash
# Spike T-08: comportamiento de Supabase Auth local con captcha (Turnstile de prueba) y el hook
# "before user created". Imprime el código HTTP y el error de cada llamada, nunca contraseñas.
set -uo pipefail
API=http://127.0.0.1:56321/auth/v1
PUB="$(supabase status -o env 2>/dev/null | sed -n 's/^ANON_KEY="\(.*\)"$/\1/p')"
SEC="$(supabase status -o env 2>/dev/null | sed -n 's/^SERVICE_ROLE_KEY="\(.*\)"$/\1/p')"
MAIL=http://127.0.0.1:56324/api/v1/messages
PASS="spike-$(date +%s)-largo"
TOKEN="XXXX.DUMMY.TOKEN.XXXX"
correos() { curl -s "$MAIL" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("total",0))'; }
llamar() { # nombre, curl args…
  local nombre="$1"; shift
  local out; out="$(curl -s -w '\n%{http_code}' "$@")"
  local code="${out##*$'\n'}"; local body="${out%$'\n'*}"
  local resumen; resumen="$(printf '%s' "$body" | python3 -c 'import json,sys
try:
  d=json.load(sys.stdin)
except Exception:
  print("(sin JSON)"); raise SystemExit
print({k:d[k] for k in ("error","error_code","msg","message","code") if k in d} or ("con sesión" if "access_token" in d else ("usuaria " + str(d.get("id","?"))[:8]) if "id" in d else "ok"))')"
  printf '%-62s %s  %s\n' "$nombre" "$code" "$resumen"
}
antes="$(correos)"
E1="spike-api-$RANDOM@ejemplo.com"; E2="spike-directo-$RANDOM@ejemplo.com"

echo "== Crear usuarias"
llamar "1. API de administración (llave secreta, sin captcha)" -X POST "$API/admin/users" -H "apikey: $SEC" -H "authorization: Bearer $SEC" -H 'content-type: application/json' -d "{\"email\":\"$E1\",\"password\":\"$PASS\",\"email_confirm\":false,\"app_metadata\":{\"origin\":\"api\"}}"
llamar "2. /signup directo con la llave publicable y captcha" -X POST "$API/signup" -H "apikey: $PUB" -H 'content-type: application/json' -d "{\"email\":\"$E2\",\"password\":\"$PASS\",\"gotrue_meta_security\":{\"captcha_token\":\"$TOKEN\"}}"
llamar "3. /signup directo intentando poner origin=api" -X POST "$API/signup" -H "apikey: $PUB" -H 'content-type: application/json' -d "{\"email\":\"x$E2\",\"password\":\"$PASS\",\"data\":{\"origin\":\"api\"},\"app_metadata\":{\"origin\":\"api\"},\"gotrue_meta_security\":{\"captcha_token\":\"$TOKEN\"}}"
llamar "4. API de administración sin origin=api" -X POST "$API/admin/users" -H "apikey: $SEC" -H "authorization: Bearer $SEC" -H 'content-type: application/json' -d "{\"email\":\"y$E2\",\"password\":\"$PASS\"}"
sleep 2; echo "   correos nuevos en Mailpit: $(( $(correos) - antes ))"

echo "== Iniciar sesión (usuaria de la API)"
llamar "5. /token con llave publicable, sin captcha" -X POST "$API/token?grant_type=password" -H "apikey: $PUB" -H 'content-type: application/json' -d "{\"email\":\"$E1\",\"password\":\"$PASS\"}"
llamar "6. /token con llave publicable y captcha" -X POST "$API/token?grant_type=password" -H "apikey: $PUB" -H 'content-type: application/json' -d "{\"email\":\"$E1\",\"password\":\"$PASS\",\"gotrue_meta_security\":{\"captcha_token\":\"$TOKEN\"}}"
llamar "7. /token con llave secreta, sin captcha" -X POST "$API/token?grant_type=password" -H "apikey: $SEC" -H "authorization: Bearer $SEC" -H 'content-type: application/json' -d "{\"email\":\"$E1\",\"password\":\"$PASS\"}"
llamar "8. /recover directo sin captcha" -X POST "$API/recover" -H "apikey: $PUB" -H 'content-type: application/json' -d "{\"email\":\"$E1\"}"
llamar "9. /otp (enlace mágico) directo sin captcha" -X POST "$API/otp" -H "apikey: $PUB" -H 'content-type: application/json' -d "{\"email\":\"$E1\",\"create_user\":true}"

echo "== Por la Edge Function spike-cuenta (como lo haría la API)"
F=http://127.0.0.1:56321/functions/v1/spike-cuenta
E3="spike-fn-$RANDOM@ejemplo.com"
llamar "10. POST /registrations sin token de Turnstile" -X POST "$F/registrations" -H 'content-type: application/json' -d "{\"email\":\"$E3\",\"password\":\"$PASS\"}"
SESSION_JSON="$(curl -s -X POST "$F/registrations" -H 'content-type: application/json' -d "{\"email\":\"$E3\",\"password\":\"$PASS\",\"turnstileToken\":\"$TOKEN\"}")"
printf '%-62s %s\n' "11. POST /registrations con token" "$(printf '%s' "$SESSION_JSON" | python3 -c 'import json,sys; d=json.load(sys.stdin); print("con sesión" if "access_token" in d else d)')"
AT="$(printf '%s' "$SESSION_JSON" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("access_token",""))')"
RT="$(printf '%s' "$SESSION_JSON" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("refresh_token",""))')"
llamar "12. La app usa la sesión: GET /user" "$API/user" -H "apikey: $PUB" -H "authorization: Bearer $AT"
llamar "13. La app renueva la sesión (refresh_token, sin captcha)" -X POST "$API/token?grant_type=refresh_token" -H "apikey: $PUB" -H 'content-type: application/json' -d "{\"refresh_token\":\"$RT\"}"
llamar "14. POST /sessions con token" -X POST "$F/sessions" -H 'content-type: application/json' -d "{\"email\":\"$E3\",\"password\":\"$PASS\",\"turnstileToken\":\"$TOKEN\"}"
llamar "15. POST /sessions con contraseña mala" -X POST "$F/sessions" -H 'content-type: application/json' -d "{\"email\":\"$E3\",\"password\":\"mala-mala-mala\",\"turnstileToken\":\"$TOKEN\"}"
llamar "16. POST /sessions sin token" -X POST "$F/sessions" -H 'content-type: application/json' -d "{\"email\":\"$E3\",\"password\":\"$PASS\"}"
sleep 2; echo "   correos nuevos en Mailpit en toda la prueba: $(( $(correos) - antes ))"
