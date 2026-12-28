import { beforeEach, describe, expect, it, vi } from 'vitest';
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

  it.each([
    { label: 'sí', keep: true, place: 'el almacenamiento que dura' },
    { label: 'no', keep: false, place: 'el almacenamiento que se borra al cerrar el navegador' },
  ])('HU-CUE-003 · Duración de la sesión: marcado $label, se guarda en $place', ({ keep }) => {
    const [target, other] = keep ? [permanent, temporary] : [temporary, permanent];
    other.setItem('session', 'vieja');
    storage.start('session', 'nueva', keep);
    expect(target.getItem('session')).toBe('nueva');
    expect(other.getItem('session')).toBeNull();
    expect(storage.getItem('session')).toBe('nueva');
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

  describe('con una sesión distinta en cada lugar', () => {
    beforeEach(() => {
      storage.start('session', 'de Ana', false);
      // Otra persona entró en otra pestaña y quiso mantener la suya.
      permanent.setItem('session', 'de Bea');
    });

    it.each([
      { label: 'sin recargar', reload: false },
      { label: 'después de recargar', reload: true },
    ])('HU-CUE-003 · la renovación queda donde estaba: $label', ({ reload }) => {
      const current = reload ? new SessionStorage(permanent, temporary) : storage;
      current.setItem('session', 'de Ana, renovada');
      expect(temporary.getItem('session')).toBe('de Ana, renovada');
      expect(permanent.getItem('session')).toBe('de Bea');
    });
  });

  it('HU-CUE-003 · la elección de un guardado que falla no vale para el siguiente', () => {
    temporary.setItem('session', 'vieja');
    vi.spyOn(permanent, 'setItem').mockImplementationOnce(() => {
      throw new Error('lleno');
    });
    expect(() => {
      storage.start('session', 'nueva', true);
    }).toThrow('lleno');
    storage.setItem('session', 'renovada');
    expect(temporary.getItem('session')).toBe('renovada');
    expect(permanent.getItem('session')).toBeNull();
  });

  describe('al olvidar la que el servidor rechazó', () => {
    const ana = JSON.stringify({ access_token: 'token-ana' });
    const bea = JSON.stringify({ access_token: 'token-bea' });

    it('HU-CUE-003 · la quita solo de donde se leyó', () => {
      temporary.setItem('session', ana);
      permanent.setItem('session', bea);
      storage.forget('session', 'token-ana');
      expect(temporary.getItem('session')).toBeNull();
      expect(permanent.getItem('session')).toBe(bea);
    });

    it('HU-CUE-003 · si ya hay otra guardada, no la quita', () => {
      permanent.setItem('session', bea);
      storage.forget('session', 'token-ana');
      expect(permanent.getItem('session')).toBe(bea);
    });
  });

  it('al borrarla, no queda en ningún lugar', () => {
    permanent.setItem('session', 'a');
    temporary.setItem('session', 'b');
    storage.removeItem('session');
    expect(storage.getItem('session')).toBeNull();
  });
});
