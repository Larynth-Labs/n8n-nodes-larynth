import type {
	IDataObject,
	IHookFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { BASE_URL, EVENTS, buildSubscription, verifySignature } from '../../lib/larynth';

export class LarynthTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Larynth Trigger',
		name: 'larynthTrigger',
		icon: { light: 'file:larynth.light.svg', dark: 'file:larynth.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description: 'Starts a workflow when something happens in Larynth',
		defaults: {
			name: 'Larynth Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'larynthApi',
				required: true,
			},
		],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				options: EVENTS,
				default: 'call.ended',
				required: true,
			},
			{
				displayName: 'Agent Names or IDs',
				name: 'assistantIds',
				type: 'multiOptions',
				typeOptions: { loadOptionsMethod: 'getAssistants' },
				default: [],
				description:
					'Only trigger for these agents. Leave empty for all agents. Choose from the list, or specify IDs using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
		],
	};

	methods = {
		loadOptions: {
			async getAssistants(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const options: INodePropertyOptions[] = [];
				let cursor: string | undefined;
				do {
					const qs: IDataObject = { limit: 100 };
					if (cursor) qs.after = cursor;
					const response = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'larynthApi',
						{ method: 'GET', url: `${BASE_URL}/v1/assistants`, qs, json: true },
					)) as { data?: Array<{ id: string; name?: string }>; next_cursor?: string | null };
					for (const assistant of response.data ?? []) {
						options.push({ name: assistant.name ?? assistant.id, value: assistant.id });
					}
					cursor = response.next_cursor ?? undefined;
				} while (cursor);
				return options;
			},
		},
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				const id = staticData.webhookId as string | undefined;
				if (!id) return false;
				const options: IHttpRequestOptions = {
					method: 'GET',
					url: `${BASE_URL}/v1/webhooks/${encodeURIComponent(id)}`,
					json: true,
					ignoreHttpStatusErrors: true,
					returnFullResponse: true,
				};
				const response = (await this.helpers.httpRequestWithAuthentication.call(
					this,
					'larynthApi',
					options,
				)) as { statusCode: number; body: { url?: string } };
				if (response.statusCode === 404 || response.statusCode === 410) {
					delete staticData.webhookId;
					delete staticData.webhookSecret;
					return false;
				}
				if (response.statusCode >= 400) {
					throw new NodeApiError(this.getNode(), response as unknown as never);
				}
				return response.body?.url === this.getNodeWebhookUrl('default');
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				const event = this.getNodeParameter('event') as string;
				const assistantIds = this.getNodeParameter('assistantIds', []) as string[];
				const body = buildSubscription(
					this.getNodeWebhookUrl('default') as string,
					event,
					assistantIds,
				);
				const response = (await this.helpers.httpRequestWithAuthentication.call(
					this,
					'larynthApi',
					{ method: 'POST', url: `${BASE_URL}/v1/webhooks`, body, json: true },
				)) as { id?: string; secret?: string };
				if (!response.id || !response.secret) {
					throw new NodeOperationError(
						this.getNode(),
						'Larynth did not return a webhook id and signing secret',
					);
				}
				staticData.webhookId = response.id;
				staticData.webhookSecret = response.secret;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				const id = staticData.webhookId as string | undefined;
				if (!id) return true;
				const response = (await this.helpers.httpRequestWithAuthentication.call(
					this,
					'larynthApi',
					{
						method: 'DELETE',
						url: `${BASE_URL}/v1/webhooks/${encodeURIComponent(id)}`,
						json: true,
						ignoreHttpStatusErrors: true,
						returnFullResponse: true,
					},
				)) as { statusCode: number };
				if (response.statusCode >= 400 && response.statusCode !== 404) {
					return false;
				}
				delete staticData.webhookId;
				delete staticData.webhookSecret;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const staticData = this.getWorkflowStaticData('node');
		const secret = staticData.webhookSecret as string | undefined;
		const req = this.getRequestObject();
		const raw = (req as unknown as { rawBody?: Buffer | string }).rawBody;
		const rawBody =
			raw === undefined ? JSON.stringify(this.getBodyData()) : raw.toString();
		const valid =
			secret !== undefined &&
			verifySignature(
				secret,
				this.getHeaderData() as Record<string, string | string[] | undefined>,
				rawBody,
			);
		if (!valid) {
			const res = this.getResponseObject();
			res.status(401).json({ error: 'invalid signature' });
			return { noWebhookResponse: true };
		}
		return {
			workflowData: [this.helpers.returnJsonArray(this.getBodyData())],
		};
	}
}
