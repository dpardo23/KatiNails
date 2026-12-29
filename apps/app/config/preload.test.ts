import { describe, expect, it } from 'vitest';
import { buildPreloadRules, type Chunk } from './preload.ts';

const piece = (name: string, imports: string[] = [], source?: string): Chunk => ({
  fileName: `assets/${name}.js`,
  isEntry: false,
  facadeModuleId: source === undefined ? null : `/repo/src/${source}`,
  imports: imports.map((imported) => `assets/${imported}.js`),
});
const route = (name: string, imports: string[] = []) =>
  piece(name, imports, `routes/${name}.tsx?tsr-split=component`);

const shared = [
  { ...piece('index', ['react']), isEntry: true },
  piece('react', ['runtime']),
  piece('runtime'),
  piece('form', ['react', 'api']),
  // Se importan entre sí.
  piece('api', ['form', 'runtime']),
];
const register = route('register', ['index', 'api']);
const recover = route('recover');

describe('RNF-REN-001 · Piezas adelantadas de cada ruta', () => {
  it('lleva la pieza de la ruta y lo que importa, sin repetir ni lo que ya pide index.html', () => {
    const rules = buildPreloadRules([
      ...shared,
      route('login', ['form', 'index']),
      register,
      recover,
    ]);
    const link =
      '  Link: </assets/login.js>; rel=modulepreload, </assets/form.js>; rel=modulepreload, </assets/api.js>; rel=modulepreload';
    expect(rules).toContain(`\n/login\n${link}\n/login/\n${link}\n`);
    expect(rules).toContain('\n/recover\n  Link: </assets/recover.js>; rel=modulepreload\n');
  });

  it('falla si no aparece la pieza de una ruta', () => {
    expect(() => buildPreloadRules([...shared, route('login'), recover])).toThrow(
      'No aparece la pieza de la ruta /register',
    );
  });

  it('falla si una línea pasa el límite de Cloudflare', () => {
    const many = Array.from({ length: 60 }, (_, index) => piece(`shared-${String(index)}`));
    const login = route(
      'login',
      many.map((_, index) => `shared-${String(index)}`),
    );
    expect(() => buildPreloadRules([...shared, ...many, login, register, recover])).toThrow(
      /\/login .* 2000/,
    );
  });
});
