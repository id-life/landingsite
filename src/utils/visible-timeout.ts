type VisibilityDocument = Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;

/**
 * A setTimeout that counts only the time the page is visible, and its cancel function. A tab opened in the background
 * draws no frame (the browser holds requestAnimationFrame, and the experience renders from it, MOT-03), so wall time
 * spent hidden says nothing about whether a load has stalled: the deadline waits while the page is hidden and runs
 * on from where it stopped when it is shown.
 */
export function setVisibleTimeout(
  callback: () => void,
  ms: number,
  doc: VisibilityDocument = document,
  now: () => number = () => performance.now(),
): () => void {
  let remaining = ms;
  let startedAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;

  const stop = () => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    remaining -= now() - startedAt;
  };
  const start = () => {
    if (done || timer !== undefined) return;
    startedAt = now();
    timer = setTimeout(fire, Math.max(0, remaining));
  };
  const onVisibility = () => (doc.visibilityState === 'hidden' ? stop() : start());
  const cancel = () => {
    done = true;
    doc.removeEventListener('visibilitychange', onVisibility);
    stop();
  };
  function fire() {
    timer = undefined;
    if (done) return;
    cancel();
    callback();
  }

  doc.addEventListener('visibilitychange', onVisibility);
  if (doc.visibilityState !== 'hidden') start();
  return cancel;
}
