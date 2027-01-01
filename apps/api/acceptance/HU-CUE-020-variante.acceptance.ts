import { test } from 'vitest';
import {
  expectVariantKept,
  expectVariantRestarted,
  newVariant,
  newVerifiedVariant,
} from './support/google-variant.ts';

// Varias solicitudes seguidas y cambios en la base.
const SLOW = { timeout: 90_000 };

// Se preparan fuera de las pruebas: si algo de esto falla, falla el archivo entero, y `test.fails` no
// lo esconde.
const unverified = await newVariant();
const verified = await newVerifiedVariant();

test.fails('HU-CUE-020 · Variante de su correo sin verificar (ADR-0081)', SLOW, async () => {
  await expectVariantRestarted(unverified);
});

// Ya pasa: entrar con Google nunca cambió la cuenta verificada de otra persona.
test('HU-CUE-020 · Variante de su correo ya verificada', SLOW, async () => {
  await expectVariantKept(verified);
});
