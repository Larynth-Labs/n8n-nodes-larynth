import { createHmac } from 'crypto';
import { describe, expect, it } from 'vitest';

import {
	apiErrorMessage,
	buildContactBody,
	buildSubscription,
	problemMessage,
	verifySignature,
} from '../lib/larynth';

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

describe('api error messages', () => {
	const validation = {
		title: 'Validation failed',
		detail: 'validation failed',
		errors: [
			{
				message: 'expected string to match pattern ^[a-z0-9]{2,8}_[0-9A-HJKMNP-TV-Z]{26}$',
				location: 'path.call_id',
			},
		],
	};

	it('prefers the first field error with its field name', () => {
		expect(problemMessage(validation)).toBe(
			'call_id: expected string to match pattern ^[a-z0-9]{2,8}_[0-9A-HJKMNP-TV-Z]{26}$',
		);
	});

	it('falls back to detail, then title', () => {
		expect(problemMessage({ detail: 'e164 is not valid', title: 'Bad' })).toBe('e164 is not valid');
		expect(problemMessage({ title: 'Not found' })).toBe('Not found');
		expect(problemMessage({})).toBeUndefined();
		expect(problemMessage(undefined)).toBeUndefined();
	});

	it('reads the problem body from an axios style error', () => {
		expect(apiErrorMessage({ response: { status: 422, data: validation } })).toMatch(/^call_id: /);
	});

	it('reads a JSON string body and a wrapped cause', () => {
		expect(apiErrorMessage({ response: { body: JSON.stringify(validation) } })).toMatch(/^call_id: /);
		expect(apiErrorMessage({ cause: { response: { data: { detail: 'gone' } } } })).toBe('gone');
		expect(apiErrorMessage(new Error('socket hang up'))).toBeUndefined();
	});
});
