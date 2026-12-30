import type { Attachment } from 'svelte/attachments';

/**
 * ApexCharts animations for every chart: the first draw animates, updates redraw at once. Animating an
 * update morphs the old line into the new one, and on some series (the Input cost chart of Pure Improved
 * Exile Booster when switching to Full chain) the morph writes an unreadable SVG path: the update
 * throws "parser Error" and the chart keeps its old line.
 */
export const CHART_ANIMATIONS = { enabled: true, dynamicAnimation: { enabled: false } };

/** Space kept between a chart tooltip and the edge of the screen, in px. */
const EDGE = 8;

/**
 * Keeps the ApexCharts tooltips under `node` inside the viewport. ApexCharts places a tooltip beside the
 * hovered point and only roughly within the chart, so a wide tooltip on a narrow chart (or a bar near the
 * edge) runs off the screen and scrolls the page sideways. Each time ApexCharts moves a tooltip, it is
 * shifted back with `translate`.
 */
export const containTooltips: Attachment<HTMLElement> = (node) => {
	const observer = new MutationObserver(() => {
		const width = document.documentElement.clientWidth;
		for (const tip of node.querySelectorAll<HTMLElement>('.apexcharts-tooltip')) {
			const parent = tip.offsetParent;
			if (!parent) continue;
			// Where ApexCharts put it: its box lags behind while the tooltip slides there.
			const left = parent.getBoundingClientRect().left + (parseFloat(tip.style.left) || 0);
			const right = left + tip.offsetWidth;
			// Too wide for the screen: the start stays visible.
			const shift = Math.round(
				left < EDGE ? EDGE - left : right > width - EDGE ? Math.max(width - EDGE - right, EDGE - left) : 0
			);
			const translate = shift === 0 ? '' : `${shift}px`;
			// Setting it changes `style` again; the next pass finds nothing to change.
			if (tip.style.translate !== translate) tip.style.translate = translate;
		}
	});
	observer.observe(node, { subtree: true, attributes: true, attributeFilter: ['style'] });
	return () => observer.disconnect();
};

/** Colours for ApexCharts, which cannot read the CSS tokens of `app.css`: the same values, per theme. */
export const chartColors = (dark: boolean) =>
	dark
		? {
				gain: '#4dc78c',
				loss: '#fb8b83',
				accent: '#4fc0f5',
				unsold: '#2c8a57',
				lossSoft: '#a85a55',
				input: '#2d88e2',
				job: '#a25492',
				violet: '#c0a2fb',
				warn: '#e9b95c',
				orange: '#f0954d',
				text: '#a0aec1',
				grid: '#324058',
				surface: '#1d2738'
			}
		: {
				gain: '#0a7446',
				loss: '#b92b23',
				accent: '#0369a1',
				unsold: '#44ad7a',
				lossSoft: '#e59a94',
				input: '#3f93ee',
				job: '#8a3aa8',
				violet: '#6d3fc4',
				warn: '#c98300',
				orange: '#c2580c',
				text: '#50607a',
				grid: '#d5dde8',
				surface: '#ffffff'
			};
