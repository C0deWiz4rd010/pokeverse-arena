/** Lets the browser draw what has changed before something long keeps it busy. */

/** Longer than two frames of a slow phone. A tab in the background draws none at all. */
const NO_FRAME_MS = 200;

export const painted = (): Promise<void> =>
  new Promise((resolve) => {
    const late = setTimeout(resolve, NO_FRAME_MS);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        clearTimeout(late);
        resolve();
      }),
    );
  });
