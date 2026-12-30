import css from './welcome.css?inline';
import html from './welcome.html?raw';

const KEY = 'katinails.welcome';

declare global {
  interface Window {
    /** Lo pone MainActivity cuando se va la pantalla de carga de Android. */
    splashGone?: boolean;
  }
}

function isFirstOpen(): boolean {
  try {
    if (localStorage.getItem(KEY) !== null) return false;
    localStorage.setItem(KEY, '1');
    return true;
  } catch {
    return false;
  }
}

function splashGone(): Promise<void> {
  return new Promise((resolve) => {
    if (window.splashGone) {
      resolve();
      return;
    }
    window.addEventListener('splash-gone', () => {
      resolve();
    });
    // Si Android no avisa, no se queda tapando la app.
    setTimeout(resolve, 4500);
  });
}

/** Bienvenida de la app de Android: solo la primera vez, sigue el logo que dejó la pantalla de carga. */
export async function showWelcome(): Promise<void> {
  if (!isFirstOpen()) return;
  // Hoja creada por código: la política de seguridad no deja poner un <style> en la página.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  document.adoptedStyleSheets.push(sheet);
  const welcome = document.createElement('div');
  welcome.className = 'welcome';
  welcome.setAttribute('role', 'img');
  welcome.setAttribute('aria-label', 'Katinails');
  welcome.innerHTML = html;
  document.body.append(welcome);
  await splashGone();
  try {
    await play(welcome);
  } finally {
    welcome.remove();
  }
}

async function play(welcome: HTMLElement): Promise<void> {
  const animations: Animation[] = [];
  const animate = (
    target: Element | null,
    frames: Keyframe[],
    options: KeyframeAnimationOptions,
  ) => {
    const animation = target?.animate(frames, { fill: 'both', ...options });
    if (animation) animations.push(animation);
  };
  const part = (name: string) => welcome.querySelector(`.welcome-${name}`);
  const letters = welcome.querySelectorAll('.welcome-name path');

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    letters.forEach((letter) => {
      animate(letter, [{ opacity: 1 }, { opacity: 1 }], { duration: 0 });
    });
    animate(welcome, [{ opacity: 1 }, { opacity: 0 }], { delay: 900, duration: 200 });
  } else {
    const rise = 'cubic-bezier(.16,1,.3,1)';
    const jump = { duration: 620 };
    // El logo se agacha, salta, cae y se acomoda.
    animate(
      part('logo'),
      [
        { transform: 'translateY(0) scale(1,1)', easing: 'ease-out' },
        { transform: 'translateY(3px) scale(1.04,.94)', offset: 0.14, easing: rise },
        {
          transform: 'translateY(-34px) scale(1.06,1.06)',
          offset: 0.5,
          easing: 'cubic-bezier(.5,0,.8,.4)',
        },
        { transform: 'translateY(0) scale(1.03,.96)', offset: 0.8, easing: 'ease-out' },
        { transform: 'translateY(0) scale(1,1)' },
      ],
      jump,
    );
    animate(
      part('shadow'),
      [
        { opacity: 0, transform: 'scale(1)' },
        { opacity: 0.9, transform: 'scale(1)', offset: 0.14 },
        { opacity: 0.35, transform: 'scale(.72)', offset: 0.5 },
        { opacity: 0.9, transform: 'scale(1.04)', offset: 0.8 },
        { opacity: 0.7, transform: 'scale(1)' },
      ],
      jump,
    );
    animate(
      part('light'),
      [
        { opacity: 0, transform: 'scale(.5)' },
        { opacity: 1, transform: 'scale(1)', offset: 0.45 },
        { opacity: 0.5, transform: 'scale(1.08)' },
      ],
      { delay: 90, duration: 900, easing: 'ease-out' },
    );
    animate(part('shine'), [{ transform: 'translateX(0)' }, { transform: 'translateX(1300px)' }], {
      delay: 240,
      duration: 520,
      easing: 'ease-in-out',
    });
    letters.forEach((letter, index) => {
      animate(
        letter,
        [
          { opacity: 0, transform: 'translateY(90px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { delay: 520 + index * 32, duration: 380, easing: rise },
      );
    });
    // La app se abre en círculo desde el logo.
    const radius = Math.ceil(Math.hypot(innerWidth, innerHeight) / 2) + 4;
    animate(
      part('reveal'),
      [
        { clipPath: 'circle(0px at 50% 50%)' },
        { clipPath: `circle(${String(radius)}px at 50% 50%)` },
      ],
      { delay: 1480, duration: 340, easing: 'cubic-bezier(.6,0,.3,1)' },
    );
    animate(welcome, [{ opacity: 1 }, { opacity: 0 }], {
      delay: 1820,
      duration: 180,
      easing: 'ease-out',
    });
  }

  // Un toque la salta.
  welcome.addEventListener('pointerdown', () => {
    animations.forEach((animation) => {
      animation.finish();
    });
  });
  await Promise.all(animations.map((animation) => animation.finished));
}
