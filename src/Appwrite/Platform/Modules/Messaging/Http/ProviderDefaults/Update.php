<?php

namespace Appwrite\Platform\Modules\Messaging\Http\ProviderDefaults;

use Appwrite\Extend\Exception;
use Appwrite\Messaging\ProviderDefaults;
use Appwrite\Messaging\WhatsAppProject;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\System\System;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

class Update extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'updateMessagingProviderDefaults';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(Action::HTTP_REQUEST_METHOD_PATCH)
            ->setHttpPath('/v1/messaging/provider-defaults')
            ->desc('Set or clear a default provider for email or SMS')
            ->groups(['api', 'messaging'])
            ->label('scope', 'project.write')
            ->label('audits.event', 'messaging.providerDefault.update')
            ->label('audits.resource', 'project/{project.$id}')
            ->param('type', '', new WhiteList([MESSAGE_TYPE_EMAIL, MESSAGE_TYPE_SMS]), 'Channel type.')
            ->param('providerId', '', new Text(255, 0), 'Provider ID. Pass an empty string to clear the default.')
            ->inject('project')
            ->inject('dbForProject')
            ->inject('dbForPlatform')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $type, string $providerId, Document $project, Database $dbForProject, Database $dbForPlatform, Response $response): void
    {
        if ($project->isEmpty() || $project->getId() === 'console') {
            throw new Exception(Exception::PROJECT_NOT_FOUND);
        }

        $selection = null;
        if ($providerId !== '') {
            if (! (new UID($dbForProject->getMaxUidLength()))->isValid($providerId)) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Invalid provider ID.');
            }

            $provider = $dbForProject->getAuthorization()->skip(fn () => $dbForProject->getDocument('providers', $providerId));
            if ($provider->isEmpty()) {
                throw new Exception(Exception::PROVIDER_NOT_FOUND);
            }

            if (! $provider->getAttribute('enabled', false) || $provider->getAttribute('type') !== $type) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Select an enabled provider for this channel.');
            }

            $kind = $provider->getAttribute('provider');
            $credentials = $provider->getAttribute('credentials', []);
            $options = $provider->getAttribute('options', []);
            if ($kind === 'whatsapp-web') {
                $token = System::getEnv('_APP_WHATSAPP_WEB_TOKEN', '');
                if (! (new WhatsAppProject($dbForPlatform))->isBound($project) || $token === '' || ! \hash_equals($token, $credentials['authToken'] ?? '')) {
                    throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Link WhatsApp Web on this server before selecting it.');
                }
            }

            if ($type === MESSAGE_TYPE_EMAIL && empty($options['fromEmail'])) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Configure a sender email for this provider before selecting it.');
            }

            $selection = [
                'id' => $providerId,
                'sequence' => $provider->getSequence(),
                'provider' => [
                    '$id' => $providerId,
                    'provider' => $kind,
                    'credentials' => $credentials,
                    'options' => $options,
                ],
            ];
        }

        $authorization = $dbForPlatform->getAuthorization();
        $updated = $authorization->skip(fn () => $dbForPlatform->withTransaction(function () use ($dbForPlatform, $project, $type, $selection) {
            $current = $dbForPlatform->getDocument('projects', $project->getId(), forUpdate: true);
            $smtp = $current->getAttribute('smtp', []);
            $defaults = $smtp[ProviderDefaults::STORAGE_KEY] ?? [];
            if ($selection === null) {
                unset($defaults[$type]);
            } else {
                $defaults[$type] = $selection;
            }

            $smtp[ProviderDefaults::STORAGE_KEY] = $defaults;

            return $dbForPlatform->updateDocument('projects', $project->getId(), new Document(['smtp' => $smtp]));
        }));
        $authorization->skip(fn () => $dbForPlatform->purgeCachedDocument('projects', $project->getId()));

        $response->dynamic(ProviderDefaults::ids($updated), Response::MODEL_PREFERENCES);
    }
}
