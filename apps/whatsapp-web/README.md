# WhatsApp Web provider

The bridge runs alongside self-hosted Appwrite and uses a linked WhatsApp Web browser session to send text from a personal account.

On the Appwrite host, set `WHATSAPP_SEND_TOKEN` to a 64-character hexadecimal secret in the bridge's private environment file. Generate it with `openssl rand -hex 32`. Set the same secret as `_APP_WHATSAPP_WEB_TOKEN` in the Appwrite Compose environment and set `_APP_WHATSAPP_WEB_PROJECT_ID` to the project ID that can link the account. The bridge serves one linked account. If the containers use a Docker network other than `appwrite`, set `WHATSAPP_APPWRITE_NETWORK` to its name.

```sh
docker compose --env-file "$HOME/.config/appwrite-whatsapp-web/bridge.env" \
  -f apps/whatsapp-web/compose.yml up -d --build
```

Recreate the Appwrite API container after setting its two environment variables.

1. In the configured project's Console, open **Messaging → Providers → Add provider → SMS → WhatsApp Web** and click **Generate QR code**.
2. On your phone, open WhatsApp and choose **Linked devices → Link a device**. Scan the code shown in the Console. The provider is enabled after the dashboard confirms the link.
3. Use an SMS target with an international phone number. If multiple SMS providers are enabled, assign WhatsApp Web explicitly to the target. Create your text message through the SMS channel.

Appwrite marks a send successful when WhatsApp Web shows the outgoing message in the chat. If the bridge reports an uncertain send, check the chat before sending another copy. Disconnect the browser from **Linked devices** on your phone.

Keep the token and the browser session volume private. Changes to WhatsApp Web can require updates to the bridge.

## Phone login OTP

Set `_APP_WHATSAPP_WEB_PHONE_AUTH=enabled` in the Appwrite environment and recreate the API and Messaging worker containers. In the configured project, enable Phone authentication and link and enable the provider in Messaging. The regular phone login APIs then deliver the code through WhatsApp Web. Redeem the returned token ID with `account.createSession({ tokenId, secret })`. Phone verification and SMS MFA keep their existing delivery settings.
