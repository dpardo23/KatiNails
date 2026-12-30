// shortcut: espera fija entre los dos cierres. Sobra cuando la API compruebe cada sesión (HU-PER-005).
const SIGN_IN_SETTLE_MS = 1_000;

/** Da tiempo a que terminen los inicios de sesión en curso, para cerrarlos también. */
export const settleSignIns = () =>
  new Promise<void>((resolve) => setTimeout(resolve, SIGN_IN_SETTLE_MS));
