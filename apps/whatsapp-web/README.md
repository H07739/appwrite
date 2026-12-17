# WhatsApp Web provider

The bridge runs alongside self-hosted Appwrite and uses WAHA's NOWEB engine to send messages from a linked personal WhatsApp account. The Docker deployment keeps WAHA private and stores its linked session in the `waha-session` volume.

With `./bin/appwrite-fork init` and `./bin/appwrite-fork deploy`, set up WAHA from the chosen project in the Console. The server administrator assigns the bridge to the project by adding the provider.

For a standalone bridge deployment, set `WHATSAPP_SEND_TOKEN` to a 64-character hexadecimal secret in the bridge's private environment file. Generate it with `openssl rand -hex 32`. Set the same secret as `_APP_WHATSAPP_WEB_TOKEN` in the Appwrite Compose environment. The bridge serves one linked account. If the containers use a Docker network other than `appwrite`, set `WHATSAPP_APPWRITE_NETWORK` to its name.

```sh
docker compose --env-file "$HOME/.config/appwrite-whatsapp-web/bridge.env" \
  -f apps/whatsapp-web/compose.yml up -d --build
```

For a standalone deployment, recreate the Appwrite API container after setting the shared token.

1. In the configured project's Console, open **Messaging → Providers → Add provider → SMS → WhatsApp Web** and click **Generate QR code**.
2. On your phone, open WhatsApp and choose **Linked devices → Link a device**. Scan the code shown in the Console. The provider is enabled after the dashboard confirms the link.
3. Use an SMS target with an international phone number. If multiple SMS providers are enabled, assign WhatsApp Web explicitly to the target. Create your text message through the SMS channel.

On existing installs, scan the new WAHA code in the existing provider. A linked browser can continue sending during pairing. After WAHA links, it takes over and Appwrite records a successful provider submission when WAHA returns a message ID. If the bridge reports an uncertain send, check the chat before sending another copy. Unlink either device through **Linked devices** on the phone.

Keep the token and the session volumes private. Changes to WhatsApp Web can require updates to the bridge.

## Phone login OTP

In the project, enable Phone authentication in Auth and link the provider in Messaging. Set WhatsApp Web as the default sending provider in its Settings tab. The regular phone login APIs then deliver the code through WhatsApp Web. Redeem the returned token ID with `account.createSession({ tokenId, secret })`. Phone verification and SMS MFA keep their existing delivery settings.
