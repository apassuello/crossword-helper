// The block under the grid (docs/superpowers/plans/2026-12-26-procedure-visible.md): the current step, what
// to do now, and the next step, all as the CLI gives them. `current` is false while it is asked for again.
// It is no live region: it changes after every edit.

export default function ProcedureBlock({ line, current }) {
  if (!line?.steps) return null;
  const { current: step, following, pool } = line.steps;
  const currentStep = [
    `${step.title}.`,
    step.progress && `${step.progress}.`,
    pool && `Pool: ${pool.on_grid} of ${pool.total} on the grid.`,
  ]
    .filter(Boolean)
    .join(' ');
  const now = line.text.replace(/^Next: /, '');
  return (
    <div className="xw-procedure" role="group" aria-label="Where you are" aria-busy={current ? undefined : true}>
      <dl>
        <dt>Current step</dt>
        <dd>{currentStep}</dd>
        <dt>Now</dt>
        <dd>{now.charAt(0).toUpperCase() + now.slice(1)}</dd>
        {following && (
          <>
            <dt>Next step</dt>
            <dd>{following.title}</dd>
          </>
        )}
      </dl>
    </div>
  );
}
