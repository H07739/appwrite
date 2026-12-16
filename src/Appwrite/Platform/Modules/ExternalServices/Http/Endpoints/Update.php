<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Endpoints;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ExternalServices\ContractOperation;
use Appwrite\Platform\Modules\ExternalServices\EndpointStore;
use Appwrite\Platform\Modules\ExternalServices\ItemContract;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use stdClass;
use UnexpectedValueException;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Boolean;
use Utopia\Validator\JSON\ObjectValidator;
use Utopia\Validator\Nullable;
use Utopia\Validator\Text;

class Update extends Admin
{
    public static function getName(): string
    {
        return 'updateExternalServiceEndpoint';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_PUT)
            ->setHttpPath('/v1/external-services/:endpointId')
            ->desc('Save an external service endpoint')
            ->label('audits.event', 'externalService.endpoint.update')
            ->label('audits.resource', 'externalService/{request.endpointId}')
            ->param('endpointId', '', new UID, 'Endpoint ID.')
            ->param('name', '', new Text(128), 'Endpoint display name.')
            ->param('configuration', null, new ObjectValidator(24576), 'Provider and filter functions for each environment and the input and item contracts.')
            ->param('parentId', null, new Nullable(new UID), 'Main endpoint under which the new operation is grouped.', true)
            ->param('createOnly', false, new Boolean, 'Refuse to overwrite an existing endpoint.', true)
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('dbForProject')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $endpointId, string $name, mixed $configuration, ?string $parentId, bool $createOnly, Document $project, User $user, string $mode, Database $db, Database $dbForProject, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $name = trim($name);
        if ($name === '') {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter an endpoint name.');
        }

        $configuration = json_decode(json_encode($configuration, JSON_THROW_ON_ERROR), flags: JSON_THROW_ON_ERROR);
        if (! $configuration instanceof stdClass || ! ($configuration->resultSchema ?? null) instanceof stdClass) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'A result item schema is required.');
        }

        $resultSchema = $configuration->resultSchema;
        $providerSchema = $configuration->providerSchema ?? $resultSchema;
        $inputSchema = $configuration->inputSchema ?? null;
        if (! $providerSchema instanceof stdClass) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'The provider item schema must be an object.');
        }
        if ($inputSchema !== null && ! $inputSchema instanceof stdClass) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'The input schema must be an object.');
        }
        try {
            $contract = ContractOperation::fromConfiguration($configuration);
            new ItemContract($resultSchema);
            new ItemContract($providerSchema);
            if ($inputSchema !== null) {
                new ItemContract($inputSchema, input: true);
            }
        } catch (UnexpectedValueException $error) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, $error->getMessage());
        }

        $profiles = [];
        $functionIds = [];
        $functionIdValidator = new UID($dbForProject->getMaxUidLength());
        foreach (['test', 'production'] as $environment) {
            $profile = $configuration->{$environment} ?? new stdClass;
            $providers = $profile->providers ?? [];
            $filter = $profile->filter ?? '';
            if (! $profile instanceof stdClass || ! is_array($providers) || ! array_is_list($providers)
                || ! array_all($providers, fn (mixed $id) => is_string($id) && $functionIdValidator->isValid($id))
                || count(array_unique($providers)) !== count($providers)
                || ! is_string($filter) || ($filter !== '' && (! $functionIdValidator->isValid($filter) || in_array($filter, $providers, true)))) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, "Select distinct {$environment} providers and a separate optional filter.");
            }
            $profiles[$environment] = ['providers' => $providers, 'filter' => $filter];
            if ($contract !== null) {
                try {
                    $options = ContractOperation::options(
                        property_exists($profile, 'providerOptions') ? $profile->providerOptions : new stdClass,
                        $providers,
                    );
                } catch (UnexpectedValueException $error) {
                    throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, $error->getMessage());
                }
                $profiles[$environment]['providerOptions'] = $options;
            } elseif (property_exists($profile, 'providerOptions')) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Provider options require a contract operation.');
            }
            $functionIds = [...$functionIds, ...$providers, ...($filter === '' ? [] : [$filter])];
        }

        $dbForProject->getAuthorization()->skip(function () use ($dbForProject, $functionIds) {
            foreach (array_unique($functionIds) as $id) {
                if ($dbForProject->getDocument('functions', $id)->isEmpty()) {
                    throw new Exception(Exception::FUNCTION_NOT_FOUND, 'A selected function does not belong to this project.');
                }
            }
        });

        $stored = json_encode([
            ...$profiles,
            ...($contract === null ? [] : ['contract' => $configuration->contract]),
            'providerSchema' => $configuration->providerSchema ?? null,
            'resultSchema' => $resultSchema,
            'inputSchema' => $inputSchema,
        ], JSON_THROW_ON_ERROR);
        $store = new EndpointStore($db, (string) $project->getSequence());
        $response->addHeader('Cache-Control', 'private, no-store')->json($store->save($endpointId, $name, $stored, $createOnly, $parentId ?? ''));
    }
}
