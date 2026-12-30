/**
 * Test shim for `$app/forms` (web-components project). `enhance` is a no-op attachment, so forms in
 * component tests behave like their no-JS version (submissions are not intercepted).
 */
export function enhance(_submit?: unknown) {
	return () => {};
}

export async function applyAction(): Promise<void> {}

export function deserialize<T>(text: string): T {
	return JSON.parse(text) as T;
}
