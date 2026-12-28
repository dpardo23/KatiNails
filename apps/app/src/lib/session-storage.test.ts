import { beforeEach, describe, expect, it } from 'vitest';
import { SessionStorage } from './session-storage.ts';

class MemoryStorage {
  readonly items = new Map<string, string>();
  getItem(key: string) {
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.items.set(key, value);
  }
  removeItem(key: string) {
    this.items.delete(key);
  }
}

describe('HU-CUE-001 · Mantener sesión iniciada', () => {
  let permanent: MemoryStorage;
  let temporary: MemoryStorage;
  let storage: SessionStorage;

  beforeEach(() => {
    permanent = new MemoryStorage();
    temporary = new MemoryStorage();
    storage = new SessionStorage(permanent, temporary);
  });

  it('marcada, la guarda solo en el lugar permanente', () => {
    temporary.setItem('session', 'vieja');
    storage.keepSession(true);
    storage.setItem('session', 'nueva');
    expect(permanent.getItem('session')).toBe('nueva');
    expect(temporary.getItem('session')).toBeNull();
    expect(storage.getItem('session')).toBe('nueva');
  });

  it('sin marcar, la guarda solo en la pestaña', () => {
    permanent.setItem('session', 'vieja');
    storage.keepSession(false);
    storage.setItem('session', 'nueva');
    expect(temporary.getItem('session')).toBe('nueva');
    expect(permanent.getItem('session')).toBeNull();
  });

  it.each([
    { label: 'sí', keep: true, place: 'el almacenamiento que dura' },
    { label: 'no', keep: false, place: 'el almacenamiento que se borra al cerrar el navegador' },
  ])('HU-CUE-003 · Duración de la sesión: marcado $label, se guarda en $place', ({ keep }) => {
    storage.keepSession(keep);
    storage.setItem('session', 'nueva');
    expect(permanent.getItem('session')).toBe(keep ? 'nueva' : null);
    expect(temporary.getItem('session')).toBe(keep ? null : 'nueva');
  });

  it('al renovarla después de recargar, la deja donde estaba', () => {
    permanent.setItem('session', 'vieja');
    storage.setItem('session', 'renovada');
    expect(permanent.getItem('session')).toBe('renovada');

    const other = new SessionStorage(new MemoryStorage(), temporary);
    temporary.setItem('session', 'vieja');
    other.setItem('session', 'renovada');
    expect(temporary.getItem('session')).toBe('renovada');
  });

  it('al borrarla, no queda en ningún lugar', () => {
    permanent.setItem('session', 'a');
    temporary.setItem('session', 'b');
    storage.removeItem('session');
    expect(storage.getItem('session')).toBeNull();
  });
});
