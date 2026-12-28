/** Lo que da la promesa, o `undefined` si tarda más de `ms`. */
export const atMost = <T>(ms: number, promise: Promise<T>): Promise<T | undefined> =>
  Promise.race([
    promise,
    new Promise<undefined>((resolve) => {
      setTimeout(resolve, ms, undefined);
    }),
  ]);
