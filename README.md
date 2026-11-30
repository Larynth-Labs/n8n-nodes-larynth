# n8n-nodes-larynth

n8n community nodes for [Larynth](https://larynth.com). Start workflows from calls, bookings and inbox messages, and look up or update contacts and calls.

## Install

In n8n, open Settings, Community Nodes, Install, and enter `@larynth/n8n-nodes-larynth`. Self-hosted instances can also run `npm install @larynth/n8n-nodes-larynth` in the n8n user folder.

## Credentials

Create an API key in the Larynth dashboard under Settings, API keys, using the `integration` preset. In n8n add a "Larynth API" credential and paste the key. The credential test calls `GET /v1/me`.

## Larynth Trigger

Activating a workflow subscribes a webhook in Larynth. Deactivating it removes the webhook. Every delivery is checked against its Standard Webhooks signature and rejected if it does not match.

| Event | Larynth type |
| --- | --- |
| Call Ended | `call.ended` |
| Call Summary Ready | `call.analyzed` |
| New Booking | `booking.created` |
| Booking Cancelled | `booking.cancelled` |
| New Inbox Message or Callback Request | `inbox.item.created` |

The optional Agent field limits the trigger to the chosen agents.

## Larynth node

| Resource | Operation |
| --- | --- |
| Contact | Upsert by Phone, Find by Phone |
| Call | Get |

Phone numbers use E.164 format, for example `+14155550123`.

## Development

```
npm install
npm run build
npm run lint
npm test
```

## Data

Calls, transcripts and contact details pass through your n8n instance. Your n8n deployment is your own data processor. Do not route protected health information to tools without a business associate agreement.

## License

MIT, Renewbyte Labs Ltd.
