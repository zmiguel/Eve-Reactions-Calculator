import { bytesToBase64Url } from '@reactions/engine';

/** Random URL-safe token (default 32 bytes). */
export function randomToken(bytes = 32): string {
	return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

export async function sha256Hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** HMAC-SHA256 key from a base64 secret of at least 32 bytes (`SESSION_SECRET`). */
export async function hmacKey(secretB64: string): Promise<CryptoKey> {
	const raw = Uint8Array.from(atob(secretB64.trim()), (c) => c.charCodeAt(0));
	if (raw.length < 32) throw new Error('SESSION_SECRET must be at least 32 bytes (base64)');
	return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
