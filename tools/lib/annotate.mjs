/**
 * Why a check failed, as an annotation: the log of a run needs a login on GitHub, its annotations do
 * not. Elsewhere this does nothing. `level`: 'error', or 'warning' while the check is still repeated.
 */
export function annotate(level, title, output) {
  if (!process.env.GITHUB_ACTIONS) return;
  const faults = output.split('\n').filter((line) => /✘|Error/.test(line));
  const text = (faults.length ? faults : output.trim().split('\n')).slice(-10).join('\n');
  const safe = text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  console.log(`\n::${level} title=${title}::${safe}`);
}
