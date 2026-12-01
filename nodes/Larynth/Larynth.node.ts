import type {
	IDataObject,
	JsonObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { apiErrorMessage, BASE_URL, buildContactBody } from '../../lib/larynth';

export class Larynth implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Larynth',
		name: 'larynth',
		icon: { light: 'file:larynth.light.svg', dark: 'file:larynth.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Work with contacts and calls in Larynth',
		defaults: {
			name: 'Larynth',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'larynthApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Call', value: 'call' },
					{ name: 'Contact', value: 'contact' },
				],
				default: 'contact',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['contact'] } },
				options: [
					{
						name: 'Find by Phone',
						value: 'findByPhone',
						action: 'Find a contact by phone',
					},
					{
						name: 'Upsert by Phone',
						value: 'upsertByPhone',
						action: 'Create or update a contact by phone',
					},
				],
				default: 'upsertByPhone',
			},
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['call'] } },
				options: [{ name: 'Get', value: 'get', action: 'Get a call' }],
				default: 'get',
			},
			{
				displayName: 'Phone',
				name: 'phone',
				type: 'string',
				default: '',
				required: true,
				placeholder: '+14155550123',
				description: 'Phone number in E.164 format',
				displayOptions: { show: { resource: ['contact'] } },
			},
			{
				displayName: 'Call ID',
				name: 'callId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { resource: ['call'], operation: ['get'] } },
			},
			{
				displayName: 'Fields',
				name: 'fields',
				type: 'collection',
				placeholder: 'Add Field',
				default: {},
				displayOptions: { show: { resource: ['contact'], operation: ['upsertByPhone'] } },
				options: [
					{ displayName: 'Company', name: 'company', type: 'string', default: '' },
					{ displayName: 'Custom Fields', name: 'custom_fields', type: 'json', default: '{}' },
					{
						displayName: 'Email',
						name: 'email',
						type: 'string',
						placeholder: 'name@email.com',
						default: '',
					},
					{ displayName: 'First Name', name: 'first_name', type: 'string', default: '' },
					{ displayName: 'Last Name', name: 'last_name', type: 'string', default: '' },
					{ displayName: 'Notes', name: 'notes', type: 'string', default: '' },
					{
						displayName: 'Tags',
						name: 'tags',
						type: 'string',
						default: '',
						description: 'Comma-separated list of tags',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;

		for (let i = 0; i < items.length; i++) {
			try {
				let results: IDataObject[];
				if (resource === 'contact' && operation === 'upsertByPhone') {
					const phone = this.getNodeParameter('phone', i) as string;
					const fields = this.getNodeParameter('fields', i, {}) as IDataObject;
					const response = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'larynthApi',
						{
							method: 'PUT',
							url: `${BASE_URL}/v1/contacts/by-phone/${encodeURIComponent(phone)}`,
							body: buildContactBody(fields),
							json: true,
						},
					)) as IDataObject;
					results = [response];
				} else if (resource === 'contact' && operation === 'findByPhone') {
					const phone = this.getNodeParameter('phone', i) as string;
					const response = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'larynthApi',
						{ method: 'GET', url: `${BASE_URL}/v1/contacts`, qs: { phone }, json: true },
					)) as { data?: IDataObject[] };
					results = response.data ?? [];
				} else if (resource === 'call' && operation === 'get') {
					const callId = this.getNodeParameter('callId', i) as string;
					const response = (await this.helpers.httpRequestWithAuthentication.call(
						this,
						'larynthApi',
						{
							method: 'GET',
							url: `${BASE_URL}/v1/calls/${encodeURIComponent(callId)}`,
							json: true,
						},
					)) as IDataObject;
					results = [response];
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`Unsupported operation ${resource}:${operation}`,
						{ itemIndex: i },
					);
				}
				for (const result of results) {
					returnData.push({ json: result, pairedItem: { item: i } });
				}
			} catch (error) {
				const message = apiErrorMessage(error);
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: message ?? (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i, message });
			}
		}
		return [returnData];
	}
}
