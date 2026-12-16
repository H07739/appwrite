<?php

namespace Appwrite\Platform\Modules\Messaging\Http\Providers\WhatsAppWeb;

use Appwrite\Event\Event;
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
use Utopia\Validator\Boolean;
use Utopia\Validator\Nullable;
use Utopia\Validator\Text;

class Update extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'updateWhatsAppWebProvider';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(Action::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/messaging/providers/whatsapp-web/:providerId')
            ->desc('Update WhatsApp Web provider')
            ->groups(['api', 'messaging'])
            ->label('audits.event', 'provider.update')
            ->label('audits.resource', 'provider/{response.$id}')
            ->label('event', 'providers.[providerId].update')
            ->label('scope', 'providers.write')
            ->label('resourceType', RESOURCE_TYPE_PROVIDERS)
            ->label('sdk', new Method(
                namespace: 'messaging',
                group: 'providers',
                name: 'updateWhatsAppWebProvider',
                description: <<<'EOT'
                    Update a provider for a self-hosted WhatsApp Web session.
                    EOT,
                auth: [AuthType::ADMIN, AuthType::KEY],
                responses: [
                    new SDKResponse(
                        code: Response::STATUS_CODE_OK,
                        model: Response::MODEL_PROVIDER,
                    ),
                ]
            ))
            ->param('providerId', '', fn (Database $dbForProject) => new UID($dbForProject->getMaxUidLength()), 'Provider ID.', false, ['dbForProject'])
            ->param('name', '', new Text(128), 'Provider name.', true)
            ->param('enabled', null, new Nullable(new Boolean), 'Set as enabled.', true)
            ->param('authToken', '', new Text(64, 64), 'WhatsApp Web bridge send token.', true)
            ->inject('queueForEvents')
            ->inject('dbForProject')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $providerId, string $name, ?bool $enabled, string $authToken, Event $queueForEvents, Database $dbForProject, Response $response): void
    {
        $provider = $dbForProject->getDocument('providers', $providerId);

        if ($provider->isEmpty()) {
            throw new Exception(Exception::PROVIDER_NOT_FOUND);
        }
        $providerAttr = $provider->getAttribute('provider');

        if ($providerAttr !== 'whatsapp-web') {
            throw new Exception(Exception::PROVIDER_INCORRECT_TYPE);
        }

        if (! empty($name)) {
            $provider->setAttribute('name', $name);
        }

        if ($authToken !== '') {
            if (! preg_match('/^[a-f0-9]{64}$/D', $authToken)) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Invalid WhatsApp Web bridge token.');
            }

            $provider->setAttribute('credentials', ['authToken' => $authToken]);
        }

        if ($enabled === true && ! $provider->getAttribute('enabled', false)) {
            $token = $provider->getAttribute('credentials', [])['authToken'] ?? '';
            if ((new WhatsAppWeb($token))->getPairing()['status'] !== 'linked') {
                throw new Exception(Exception::PROVIDER_MISSING_CREDENTIALS, 'Link the WhatsApp device before enabling this provider.');
            }
        }

        if ($enabled !== null) {
            $provider->setAttribute('enabled', $enabled);
        }

        $provider = $dbForProject->updateDocument('providers', $provider->getId(), $provider);

        $queueForEvents
            ->setParam('providerId', $provider->getId());

        $response
            ->dynamic($provider, Response::MODEL_PROVIDER);
    }
}
