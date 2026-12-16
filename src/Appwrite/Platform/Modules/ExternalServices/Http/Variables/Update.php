<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Variables;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ExternalServices\EndpointStore;
use Appwrite\Platform\Modules\ExternalServices\VariableStore;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Validator\JSON\ObjectValidator;
use Utopia\Validator\Nullable;
use Utopia\Validator\Text;

class Update extends VariablesAction
{
    public static function getName(): string
    {
        return 'updateExternalServiceVariable';
    }

    public function __construct()
    {
        $this->define(self::HTTP_REQUEST_METHOD_PUT, 'Save an external service variable and its access rules', hasKey: true);
        $this->param('value', null, new Nullable(new Text(4096, 0)), 'New value, up to 4096 bytes. Omit to keep the existing value.', true)
            ->param('permissions', null, new ObjectValidator(24576), 'Object containing the allowed provider invocations.')
            ->inject('project')->inject('user')->inject('mode')->inject('dbForPlatform')->inject('dbForProject')->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $endpointId, string $key, ?string $value, mixed $permissions, Document $project, User $user, string $mode, Database $db, Database $dbForProject, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $grants = (array) $permissions;
        $access = $grants['access'] ?? null;
        if (! preg_match('/^[A-Za-z_][A-Za-z0-9_]{0,127}$/D', $key) || ! is_array($access) || ! array_is_list($access)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a valid variable name and provider access list.');
        }

        if ($value !== null && strlen($value) > 4096) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Variable values can contain at most 4096 bytes.');
        }

        $projectId = (string) $project->getSequence();
        $endpoints = new EndpointStore($db, $projectId);
        $service = $this->useService($endpoints, $endpointId);
        $store = new VariableStore($db, $projectId, $service['sequence']);
        $store->prepare();

        $saved = null;
        $endpoints->withCurrentEndpoint($endpointId, $service['sequence'], function () use ($access, $service, $endpoints, $dbForProject, $store, $key, $value, &$saved) {
            $targets = [$service['id'] => $endpoints->get($service['id'], includeSequence: true)];
            $grants = [];
            $functions = [];
            foreach ($access as $entry) {
                $grant = (array) $entry;
                $targetId = $grant['endpointId'] ?? null;
                $environment = $grant['environment'] ?? null;
                $functionId = $grant['functionId'] ?? null;
                if (! is_string($targetId) || ! is_string($functionId) || ! in_array($environment, ['test', 'production'], true)) {
                    throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Choose a service operation, environment and provider function.');
                }
                $target = $targets[$targetId] ??= $endpoints->get($targetId, includeSequence: true);
                if (($target['parentSequence'] ?? $target['sequence']) !== $service['sequence']
                    || ! in_array($functionId, $target['configuration']->{$environment}->providers, true)) {
                    throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Choose providers configured for this service and environment.');
                }
                $function = $functions[$functionId] ??= $dbForProject->getAuthorization()->skip(fn () => $dbForProject->getDocument('functions', $functionId));
                if ($function->isEmpty()) {
                    throw new Exception(Exception::FUNCTION_NOT_FOUND, 'A selected provider function was not found.');
                }
                $grants[$targetId.':'.$environment.':'.$functionId] = [
                    'endpointId' => $targetId,
                    'endpointSequence' => $target['sequence'],
                    'environment' => $environment,
                    'functionId' => $functionId,
                    'functionSequence' => (string) $function->getSequence(),
                ];
            }
            $saved = $store->save($key, $value, array_values($grants));
        });
        if ($saved === null) {
            throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'External service endpoint not found.');
        }

        $response->addHeader('Cache-Control', 'private, no-store')->json($saved);
    }
}
