/** Between `sm` and `lg` the cells stand closer together, so a whole row fits a tablet. */
const TIGHT = 'sm:max-lg:*:not-first:ps-2! sm:max-lg:*:not-last:pe-2!';
/**
 * Below `sm` a row of the ledger tables is a small block instead of a line that scrolls sideways: name and
 * total first, then direction, quantity × unit price and date, then the price source. One class per cell.
 */
export const ROW = {
	head: `max-sm:sr-only ${TIGHT}`,
	row: `align-top ${TIGHT} max-sm:grid max-sm:grid-cols-[auto_auto_minmax(min-content,1fr)_auto] max-sm:gap-x-2 max-sm:gap-y-1.5 max-sm:px-4 max-sm:py-3 max-sm:*:p-0!`,
	name: 'sm:min-w-40 max-sm:col-span-3 max-sm:row-start-1',
	total: 'num font-medium text-ink max-sm:col-start-4 max-sm:row-start-1',
	fact: 'max-sm:row-start-2',
	quantity: 'num max-sm:row-start-2',
	unit: "num max-sm:row-start-2 max-sm:text-start max-sm:before:text-muted max-sm:before:content-['×_'] max-[22.5rem]:col-span-2",
	date: 'max-sm:col-start-4 max-sm:row-start-2 max-sm:text-end max-[22.5rem]:col-span-full! max-[22.5rem]:row-start-3!',
	wide: 'max-sm:col-span-full max-sm:row-start-3 max-[22.5rem]:row-start-4!',
	/** A column of its own only in a table as wide as a 1440 screen gives; else under the date. */
	owner: '@max-[80rem]:hidden'
} as const;

/**
 * Column widths of the ledger as parts of the card's width; the item gets the rest. So the columns stand
 * still from page to page, and the items of a contract, a table of their own, line up with the row above.
 */
export const WIDTH = {
	date: '@min-[60rem]:w-[11cqw] @min-[80rem]:w-[8cqw] @min-[140rem]:w-[7cqw]',
	owner: '@min-[80rem]:w-[12cqw] @min-[140rem]:w-[10cqw]',
	direction: '@min-[60rem]:w-[8cqw] @min-[140rem]:w-[6cqw]',
	quantity: '@min-[60rem]:w-[9cqw] @min-[140rem]:w-[8cqw]',
	unit: '@min-[60rem]:w-[11cqw] @min-[80rem]:w-[10cqw] @min-[140rem]:w-[9cqw]',
	total: '@min-[60rem]:w-[9cqw] @min-[140rem]:w-[8cqw]',
	source: '@min-[60rem]:w-[27cqw] @min-[80rem]:w-[22cqw] @min-[140rem]:w-[34cqw]'
} as const;

/** The summary of a `<details>` in a row, with a target taller than its small text. */
export const ROW_SUMMARY =
	'-my-1 inline-flex cursor-pointer list-none items-center gap-1 py-1 text-xs text-accent hover:underline pointer-coarse:-my-2.5 pointer-coarse:py-2.5';

/** The way back ("Back to the ledger", "All jobs") above the title of a sub-page. */
export const BACK =
	'inline-flex items-center gap-1.5 text-sm text-accent hover:underline pointer-coarse:-mt-3 pointer-coarse:-mb-1 pointer-coarse:py-3';
