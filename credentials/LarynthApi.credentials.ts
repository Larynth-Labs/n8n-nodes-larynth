import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class LarynthApi implements ICredentialType {
	name = 'larynthApi';

	displayName = 'Larynth API';

	icon = { light: 'file:larynth.light.svg', dark: 'file:larynth.dark.svg' } as const;

	documentationUrl = 'https://docs.larynth.com';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'Create a key in the Larynth dashboard under Settings, API keys',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api-us.larynth.com',
			url: '/v1/me',
		},
	};
}
