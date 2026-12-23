# Letras

Archivos `woff2` con solo las letras latinas, tal como los sirve Google Fonts. Se guardan en el
proyecto para no depender de otro dominio (la CSP permite letras solo de `'self'`).

| Archivo                       | Letra       | Peso | Uso         | SHA-256                                                            |
| ----------------------------- | ----------- | ---- | ----------- | ------------------------------------------------------------------ |
| `poppins-latin-400.woff2`     | Poppins     | 400  | App y sitio | `7d93459d86585bfcdbb7e0376056226adb25821ee54b96236fe2123e9560929f` |
| `poppins-latin-500.woff2`     | Poppins     | 500  | App y sitio | `cd36de204aca2d5fa263a731f7c20009b5e3d754ba1f1e03c33e93a48f3e7446` |
| `poppins-latin-600.woff2`     | Poppins     | 600  | App y sitio | `f4e80d9dfd374d02989b87a27b5ed4cb78fbb177c27f1478e9a8b0afb7513149` |
| `poppins-latin-800.woff2`     | Poppins     | 800  | Solo sitio  | `60bf0aba6526436f3930c58c12047687fbb6bff4dd180cce4613458ed3439ea2` |
| `great-vibes-latin-400.woff2` | Great Vibes | 400  | Solo sitio  | `c59dc73d29daf142ef2431f455d21464172374aa750d793a79d608735db2d856` |

## Origen

- Poppins v24 y Great Vibes v21 de `fonts.gstatic.com`, subconjunto `latin`, bajados el 22 dic 2026.
- Licencia SIL Open Font License 1.1: `OFL-poppins.txt` y `OFL-great-vibes.txt`, copiadas de
  `google/fonts` en los commits `fed5da597e27464f90d03bc888ebfd428998aa36` (Poppins) y
  `c1eda9233c33ad7775b27efd794f931095cf6133` (Great Vibes).

## Comprobar las huellas

```sh
sha256sum packages/config/fonts/*.woff2
```
