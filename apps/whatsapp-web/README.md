# WhatsApp Web provider

The bridge runs alongside self-hosted Appwrite and uses a linked WhatsApp Web browser session to send text from a personal account.

On the Appwrite host, create a private environment file with a 64-character hexadecimal `WHATSAPP_SEND_TOKEN`. Generate the value with `openssl rand -hex 32`. If the containers use a Docker network other than `appwrite`, set `WHATSAPP_APPWRITE_NETWORK` to its name.

```sh
docker compose --env-file "$HOME/.config/appwrite-whatsapp-web/bridge.env" \
  -f apps/whatsapp-web/compose.yml up -d --build
```

1. In Appwrite, open **Messaging → Providers → Create provider → SMS → WhatsApp Web**. If no provider exists, enter `WHATSAPP_SEND_TOKEN` as the bridge token and create the provider.
2. Scan the QR code shown in the configuration screen. In WhatsApp on your phone, choose **Linked devices → Link a device**. The provider's settings page also shows the code.
3. Enable the provider once the configuration screen shows that the account is linked.
4. Use an SMS target with an international phone number. If multiple SMS providers are enabled, assign WhatsApp Web explicitly to the target. Create your text message through the SMS channel.

Appwrite marks a send successful when WhatsApp Web shows the outgoing message in the chat. If the bridge reports an uncertain send, check the chat before sending another copy. Disconnect the browser from **Linked devices** on your phone.

Keep the token and the browser session volume private. Changes to WhatsApp Web can require updates to the bridge.
