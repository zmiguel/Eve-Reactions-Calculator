// jsdom lacks matchMedia; ApexCharts and the theme code query it.
if (typeof window !== 'undefined' && !window.matchMedia) {
	window.matchMedia = (query: string) =>
		({
			matches: false,
			media: query,
			onchange: null,
			addListener: () => {},
			removeListener: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
			dispatchEvent: () => false
		}) as MediaQueryList;
}

// jsdom has no layout: `bind:clientWidth` and its kin only need the observer to exist.
globalThis.ResizeObserver ??= class {
	observe() {}
	unobserve() {}
	disconnect() {}
};

// Charts are drawn once their plot has a width.
if (typeof Element !== 'undefined')
	Object.defineProperty(Element.prototype, 'clientWidth', { configurable: true, get: () => 800 });

// The search lists scroll their active option into view.
if (typeof Element !== 'undefined') Element.prototype.scrollIntoView ??= () => {};

// jsdom lacks the <dialog> methods: the app's dialogs open with showModal() and close with close().
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
	HTMLDialogElement.prototype.show = function (this: HTMLDialogElement) {
		this.open = true;
	};
	HTMLDialogElement.prototype.showModal = HTMLDialogElement.prototype.show;
	HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
		this.open = false;
	};
}

// jsdom lacks the Web Animations API that Svelte transitions run on: finish at once.
if (typeof Element !== 'undefined' && !Element.prototype.animate) {
	Element.prototype.animate = function () {
		const animation = {
			onfinish: null as (() => void) | null,
			currentTime: 0,
			cancel() {},
			finish() {}
		};
		queueMicrotask(() => animation.onfinish?.());
		return animation as unknown as Animation;
	};
}
