import type { JobRow } from './types.js';

/** Whether later jobs of the user took the whole output of a job: realized and expected are 0 then. */
export const passedOn = (job: Pick<JobRow, 'output'>): boolean =>
	!!job.output && job.output.usedQty === job.output.quantity;

export const PASSED_ON = 'Later jobs of yours used the whole output, so its profit is counted in theirs.';
