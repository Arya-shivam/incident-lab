import { useState } from 'react';
import { ArrowUpRight, Check, X } from 'lucide-react';
import type { CatalogCard, CheckResult, DomainCard } from '@incident-lab/shared';

const minutes = (duration: string) => Number(/\d+/.exec(duration)?.[0] ?? 999);

// The gentlest lab to begin with: Guided, then shortest.
export function firstLab(labs: CatalogCard[] | null) {
  return labs?.filter((lab): lab is DomainCard => lab.kind === 'domain' && lab.difficulty === 'Guided').sort((a, b) => minutes(a.duration) - minutes(b.duration))[0];
}

const hiddenKey = 'incident-lab:start-here:hidden';

export function StartHere({ labs, start, busy }: { labs: CatalogCard[] | null; start: (lab: DomainCard) => void; busy: boolean }) {
  const [hidden, setHidden] = useState(() => localStorage.getItem(hiddenKey) === '1');
  const lab = firstLab(labs);
  if (hidden || !lab) return null;
  const steps = ['Open a broken project. It runs on your own computer.', 'Press Check. It fails, and that is the starting point.', 'Find the cause, fix it, and press Check again until it passes.'];
  return <section className="start-here" aria-labelledby="start-here-title">
    <button className="start-here-close text-button" aria-label="Hide this guide" onClick={() => { localStorage.setItem(hiddenKey, '1'); setHidden(true); }}><X size={15} /></button>
    <p className="start-here-kicker">New here?</p>
    <h2 id="start-here-title">Fix your first bug in about {lab.duration.replace(/\s*min.*/, '')} minutes</h2>
    <p className="muted">No experience with incidents needed. Each lab is a small project with one thing broken. You can read hints, and the assistant only explains and never edits your code.</p>
    <ol>{steps.map(step => <li key={step}>{step}</li>)}</ol>
    <div className="start-here-actions">
      <button className="primary-button" disabled={busy} onClick={() => start(lab)}>Start with “{lab.title}” <ArrowUpRight size={14} /></button>
      <span className="muted">Picked for you: {lab.language}, {lab.difficulty.toLowerCase()}</span>
    </div>
  </section>;
}

// One plain sentence about what to do now, from what the learner has already done.
export function nextStep(results: CheckResult[], running: boolean): { done: number; text: string } {
  const latest = results[0];
  if (!running) return { done: 0, text: 'Press Resume to start the workspace. Your files are saved.' };
  if (!latest) return { done: 1, text: 'Read the brief on the left, then press Check to see what fails first.' };
  if (latest.status === 'running' || latest.status === 'queued') return { done: 2, text: 'Checking your files. This takes a few seconds.' };
  if (latest.status === 'failed') return { done: 2, text: 'A check failed. Open Checks, read the first failure, change the code, and press Check again.' };
  if (latest.status === 'passed') return { done: 4, text: 'All checks pass. Press Submit snapshot to save your result, then read the debrief.' };
  return { done: 2, text: 'The checks could not run. Retry, or look at Logs for the reason.' };
}

const labels = ['Read the brief', 'See it fail', 'Fix the code', 'Pass the checks', 'Submit'];

export function NextStep({ results, running }: { results: CheckResult[]; running: boolean }) {
  const [open, setOpen] = useState(() => localStorage.getItem('incident-lab:next-step:closed') !== '1');
  const { done, text } = nextStep(results, running);
  const toggle = () => { localStorage.setItem('incident-lab:next-step:closed', open ? '1' : '0'); setOpen(!open); };
  return <div className="next-step" role="status">
    <ol aria-label="Progress">{labels.map((label, index) => <li key={label} className={index < done ? 'done' : index === done ? 'now' : ''} aria-current={index === done ? 'step' : undefined}>
      <span>{index < done ? <Check size={11} aria-hidden="true" /> : index + 1}</span>{label}</li>)}</ol>
    {open && <p>{text}</p>}
    <button className="text-button" onClick={toggle}>{open ? 'Hide tip' : 'Show tip'}</button>
  </div>;
}
