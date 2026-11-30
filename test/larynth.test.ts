import { createHmac } from 'crypto';
import { describe, expect, it } from 'vitest';

import { buildContactBody, buildSubscription, verifySignature } from '../lib/larynth';

const keyBytes = Buffer.from('0123456789abcdef0123456789abcdef');
const secret = `whsec_${keyBytes.toString('base64')}`;
const body = '{"id":"evt_1","type":"call.ended"}';
const now = 1_800_000_000;

function sign(id: string, ts: string, payload: string) {
	return `v1,${createHmac('sha256', keyBytes).update(`${id}.${ts}.${payload}`).digest('base64')}`;
}

function headers(signature: string, ts = String(now)) {
	return { 'webhook-id': 'msg_1', 'webhook-timestamp': ts, 'webhook-signature': signature };
}

describe('verifySignature', () => {
	it('accepts a valid signature', () => {
		expect(verifySignature(secret, headers(sign('msg_1', String(now), body)), body, now)).toBe(true);
	});

	it('accepts when one of several signatures matches', () => {
		const sig = `v1,AAAA ${sign('msg_1', String(now), body)}`;
		expect(verifySignature(secret, headers(sig), body, now)).toBe(true);
	});

	it('rejects a tampered body', () => {
		const sig = sign('msg_1', String(now), body);
		expect(verifySignature(secret, headers(sig), body + ' ', now)).toBe(false);
	});

	it('rejects a wrong secret', () => {
		const other = `whsec_${Buffer.from('another-secret-another-secret!!').toString('base64')}`;
		expect(verifySignature(other, headers(sign('msg_1', String(now), body)), body, now)).toBe(false);
	});

	it('rejects a stale timestamp', () => {
		const ts = String(now - 3600);
		expect(verifySignature(secret, headers(sign('msg_1', ts, body), ts), body, now)).toBe(false);
	});

	it('rejects missing headers', () => {
		expect(verifySignature(secret, {}, body, now)).toBe(false);
	});
});

describe('request building', () => {
	it('builds a subscription with source and agent filter', () => {
		expect(buildSubscription('https://n8n.example/webhook/x', 'call.ended', ['a1'])).toEqual({
			url: 'https://n8n.example/webhook/x',
			description: 'n8n',
			event_types: ['call.ended'],
			metadata: { source: 'n8n' },
			assistant_ids: ['a1'],
		});
	});

	it('omits assistant_ids when no agent is chosen', () => {
		expect(buildSubscription('u', 'call.ended', [])).not.toHaveProperty('assistant_ids');
	});

	it('builds a partial contact body', () => {
		expect(
			buildContactBody({ first_name: 'Ada', email: '', tags: 'vip, lead', custom_fields: '{"a":1}' }),
		).toEqual({ first_name: 'Ada', tags: ['vip', 'lead'], custom_fields: { a: 1 } });
	});
});
