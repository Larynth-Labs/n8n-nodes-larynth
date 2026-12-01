import { createHmac, timingSafeEqual } from 'crypto';

export const BASE_URL = 'https://api-us.larynth.com';

export const EVENTS = [
	{ name: 'Call Ended', value: 'call.ended' },
	{ name: 'Call Summary Ready', value: 'call.analyzed' },
	{ name: 'New Booking', value: 'booking.created' },
	{ name: 'Booking Cancelled', value: 'booking.cancelled' },
	{ name: 'New Inbox Message or Callback Request', value: 'inbox.item.created' },
];

export const TOLERANCE_SECONDS = 300;

export function buildSubscription(url: string, event: string, assistantIds: string[]) {
	const body: Record<string, unknown> = {
		url,
		description: 'n8n',
		event_types: [event],
		metadata: { source: 'n8n' },
	};
	if (assistantIds.length > 0) {
		body.assistant_ids = assistantIds;
	}
	return body;
}

export function buildContactBody(fields: Record<string, unknown>) {
	const body: Record<string, unknown> = {};
	for (const key of ['first_name', 'last_name', 'email', 'company', 'notes']) {
		const value = fields[key];
		if (typeof value === 'string' && value !== '') {
			body[key] = value;
		}
	}
	if (typeof fields.tags === 'string' && fields.tags.trim() !== '') {
		body.tags = fields.tags
			.split(',')
			.map((tag) => tag.trim())
			.filter((tag) => tag !== '');
	}
	if (fields.custom_fields !== undefined && fields.custom_fields !== '') {
		body.custom_fields =
			typeof fields.custom_fields === 'string'
				? JSON.parse(fields.custom_fields)
				: fields.custom_fields;
	}
	return body;
}

export function verifySignature(
	secret: string,
	headers: Record<string, string | string[] | undefined>,
	rawBody: string,
	nowSeconds: number = Math.floor(Date.now() / 1000),
): boolean {
	const id = single(headers['webhook-id']);
	const timestamp = single(headers['webhook-timestamp']);
	const signatures = single(headers['webhook-signature']);
	if (!id || !timestamp || !signatures || !secret.startsWith('whsec_')) {
		return false;
	}
	const ts = Number(timestamp);
	if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > TOLERANCE_SECONDS) {
		return false;
	}
	const key = Buffer.from(secret.slice('whsec_'.length), 'base64');
	const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${rawBody}`).digest();
	for (const candidate of signatures.split(' ')) {
		const [version, value] = candidate.split(',');
		if (version !== 'v1' || !value) continue;
		const given = Buffer.from(value, 'base64');
		if (given.length === expected.length && timingSafeEqual(given, expected)) {
			return true;
		}
	}
	return false;
}

function single(value: string | string[] | undefined): string {
	return Array.isArray(value) ? (value[0] ?? '') : (value ?? '');
}

export function problemMessage(body: unknown): string | undefined {
	if (!body || typeof body !== 'object') {
		return undefined;
	}
	const problem = body as {
		errors?: Array<{ message?: string; location?: string }>;
		detail?: string;
		title?: string;
		message?: string;
	};
	const first = Array.isArray(problem.errors) ? problem.errors[0] : undefined;
	if (first && first.message) {
		const field =
			typeof first.location === 'string' ? first.location.replace(/^(path|query|body)\./, '') : '';
		return field ? `${field}: ${first.message}` : first.message;
	}
	return problem.detail || problem.title || problem.message || undefined;
}

export function apiErrorMessage(error: unknown): string | undefined {
	const candidate = error as {
		response?: { data?: unknown; body?: unknown };
		cause?: { response?: { data?: unknown; body?: unknown } };
	};
	const body =
		candidate?.response?.data ??
		candidate?.response?.body ??
		candidate?.cause?.response?.data ??
		candidate?.cause?.response?.body;
	if (typeof body === 'string') {
		try {
			return problemMessage(JSON.parse(body));
		} catch {
			return undefined;
		}
	}
	return problemMessage(body);
}
