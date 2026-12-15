<?php

namespace Appwrite\Platform\Modules\Messaging\Http\Providers\WhatsAppWeb\Pairing;

use Appwrite\Auth\Key;
use Appwrite\Extend\Exception;
use Appwrite\Messaging\Adapter\WhatsAppWeb;
use Appwrite\SDK\AuthType;
use Appwrite\SDK\Method;
use Appwrite\SDK\Response as SDKResponse;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Validator\UID;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class Get extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'getWhatsAppWebPairing';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(Action::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/messaging/providers/whatsapp-web/:providerId/pairing')
            ->desc('Get WhatsApp Web pairing')
            ->groups(['api', 'messaging'])
            ->label('scope', 'providers.write')
            ->label('docs', false)
            ->label('sdk', new Method(
                namespace: 'messaging',
                group: 'providers',
                name: 'getWhatsAppWebPairing',
                description: 'Get the pairing status and QR code for a linked-device session.',
                auth: [AuthType::ADMIN],
                responses: [new SDKResponse(code: Response::STATUS_CODE_OK, model: Response::MODEL_NONE)],
            ))
            ->param('providerId', '', fn (Database $dbForProject) => new UID($dbForProject->getMaxUidLength()), 'Provider ID.', false, ['dbForProject'])
            ->inject('mode')
            ->inject('apiKey')
            ->inject('dbForProject')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $providerId, string $mode, ?Key $apiKey, Database $dbForProject, Response $response): void
    {
        if ($mode !== APP_MODE_ADMIN || $apiKey !== null) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $provider = $dbForProject->getDocument('providers', $providerId);
        if ($provider->isEmpty()) {
            throw new Exception(Exception::PROVIDER_NOT_FOUND);
        }

        if ($provider->getAttribute('provider') !== 'whatsapp-web') {
            throw new Exception(Exception::PROVIDER_INCORRECT_TYPE);
        }

        $authToken = $provider->getAttribute('credentials', [])['authToken'] ?? '';
        $pairing = (new WhatsAppWeb($authToken))->getPairing();

        $response
            ->addHeader('Cache-Control', 'private, no-store')
            ->json($pairing);
    }
}
