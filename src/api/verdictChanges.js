let last = Promise.resolve();

/**
 * The page's one queue of changes to `My verdicts`: `send` is called once every earlier change has been answered or
 * has failed. Each answer holds all the lines, so changes sent together could leave an older score in the file, or
 * older lines on screen. Returns the outcome of `send()`.
 */
export function changeVerdicts(send) {
  const change = last.then(send);
  last = change.catch(() => {});
  return change;
}
