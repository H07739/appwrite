<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Executions;

use Appwrite\Abuse\Limit;
use Appwrite\Event\Event;
use Appwrite\Event\Publisher\Delete as DeletePublisher;
use Appwrite\Event\Publisher\Func as FunctionPublisher;
use Appwrite\Extend\Exception;
use Appwrite\Functions\SynchronousExecution;
use Appwrite\Geo\Geo;
use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use Appwrite\Platform\Modules\ExternalServices\ContractOperation;
use Appwrite\Platform\Modules\ExternalServices\EndpointStore;
use Appwrite\Platform\Modules\ExternalServices\ItemContract;
use Appwrite\Platform\Modules\ExternalServices\MetricsStore;
use Appwrite\Platform\Modules\ExternalServices\Pipeline;
use Appwrite\Platform\Modules\ExternalServices\PipelineFailure;
use Appwrite\Platform\Modules\ExternalServices\RunMetrics;
use Appwrite\Platform\Modules\ExternalServices\VariableStore;
use Appwrite\Platform\Modules\Functions\Http\Executions\Create as CreateExecution;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use Closure;
use Executor\Executor;
use stdClass;
use Swoole\Coroutine;
use Swoole\Coroutine\Channel;
use Throwable;
use Utopia\Auth\Proofs\Token;
use Utopia\Auth\Store;
use Utopia\Bus\Bus;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\Authorization;
use Utopia\Database\Validator\Authorization\Input;
use Utopia\Database\Validator\UID;
use Utopia\Http\Adapter\Swoole\Request;
use Utopia\Http\Adapter\Swoole\Server;
use Utopia\Http\Exception\Disconnected;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Validator\Boolean;
use Utopia\Validator\JSON\ObjectValidator;
use Utopia\Validator\Nullable;
use Utopia\Validator\Text;
use Utopia\Validator\WhiteList;

class Create extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'createExternalServiceExecution';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/external-services/:endpointId/:environment')
            ->httpAlias('/v1/external-services/:parentId/operations/:endpointId/:environment')
            ->httpAlias('/v1/external-service-sections/:sectionId/contracts/:contractId/operations/:endpointId/:environment')
            ->desc('Run configured providers and the optional result filter')
            ->groups(['api', 'external-services'])
            ->label('scope', ['executions.write', 'execution.write'])
            ->label('abuse.enforce', true)
            ->label('abuse', [Limit::attempts(['projectId', 'url', 'ip'], 60, seconds: 60, everyone: true)])
            ->param('endpointId', '', new UID(), 'Endpoint ID.')
            ->param('environment', '', new WhiteList(['test', 'production'], true), 'Endpoint environment.')
            ->param('parentId', null, new Nullable(new UID()), 'Main service ID for an operation.', true)
            ->param('input', [], new ObjectValidator(65536), 'JSON object passed to each provider.', true)
            ->param('stream', false, new Boolean(), 'Deliver provider outcomes as newline-delimited JSON.', true)
            ->param('providerId', null, new Nullable(new UID()), 'Target provider ID for a direct contract operation.', true)
            ->param('offerId', null, new Nullable(new Text(4096)), 'Provider-specific offer reference for a direct operation.', true)
            ->param('sectionId', null, new Nullable(new UID()), 'Section ID.', true)
            ->param('contractId', null, new Nullable(new UID()), 'Contract ID.', true)
            ->inject('response')
            ->inject('request')
            ->inject('project')
            ->inject('dbForProject')
            ->inject('dbForPlatform')
            ->inject('user')
            ->inject('mode')
            ->inject('queueForEvents')
            ->inject('publisherForFunctions')
            ->inject('geo')
            ->inject('store')
            ->inject('proofForToken')
            ->inject('executor')
            ->inject('platform')
            ->inject('authorization')
            ->inject('publisherForDeletes')
            ->inject('executionsRetentionCount')
            ->inject('bus')
            ->callback($this->action(...));
    }

    public function action(
        string $endpointId,
        string $environment,
        ?string $parentId,
        mixed $input,
        bool $stream,
        ?string $providerId,
        ?string $offerId,
        ?string $sectionId,
        ?string $contractId,
        Response $response,
        Request $request,
        Document $project,
        Database $dbForProject,
        Database $dbForPlatform,
        User $user,
        string $mode,
        Event $queueForEvents,
        FunctionPublisher $publisherForFunctions,
        Geo $geo,
        Store $store,
        Token $proofForToken,
        Executor $executor,
        array $platform,
        Authorization $authorization,
        DeletePublisher $publisherForDeletes,
        int $executionsRetentionCount,
        Bus $bus,
    ): void {
        $roles = $authorization->getRoles();
        if ($project->isEmpty() || $project->getId() === 'console' || ($user->isEmpty() && ! $user->isKey($roles))
            || ($environment === 'test' && ($mode !== APP_MODE_ADMIN
                || ! (in_array(User::ROLE_OWNER, $roles, true) || in_array(User::ROLE_ADMIN, $roles, true))))) {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }

        $projectSequence = (string) $project->getSequence();
        $endpoints = new EndpointStore($dbForPlatform, $projectSequence);
        $path = rtrim((string) parse_url($request->getURI(), PHP_URL_PATH), '/');
        $sectionExecution = str_starts_with($path, '/v1/external-service-sections/');
        if ($sectionExecution) {
            if ($sectionId === null || $contractId === null || $parentId !== null
                || $path !== "/v1/external-service-sections/{$sectionId}/contracts/{$contractId}/operations/{$endpointId}/{$environment}") {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'Contract operation not found at this URL.');
            }
            $endpoint = (new ContractCatalog($dbForPlatform, $projectSequence))->execution($sectionId, $contractId, $endpointId, $environment, $providerId);
        } else {
            $endpoint = $endpoints->get($endpointId, includeSequence: true);
            if ($parentId !== ($endpoint['parentId'] ?? null)) {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'External service endpoint not found at this URL.');
            }
            if ($parentId !== null) {
                $path = rtrim((string) parse_url($request->getURI(), PHP_URL_PATH), '/');
                if (! str_ends_with($path, '/'.$parentId.'/operations/'.$endpointId.'/'.$environment)
                    || $endpoints->get($parentId, includeSequence: true)['sequence'] !== $endpoint['parentSequence']) {
                    throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'External service endpoint not found at this URL.');
                }
            }
        }
        // The parsed HTTP parameter uses associative arrays for nested JSON objects.
        // Decode the equivalent JSON body to preserve the distinction between {} and [].
        if (is_array($input)) {
            $payload = json_decode($request->getRawPayload(), depth: 64);
            $bodyInput = $payload instanceof stdClass ? ($payload->input ?? null) : null;
            $reconstructed = json_encode($bodyInput);
            if ($bodyInput instanceof stdClass && $reconstructed !== false && json_decode($reconstructed, true, 64) === $input) {
                $input = $bodyInput;
            } elseif ($input === [] || ! array_is_list($input)) {
                $input = json_decode(json_encode((object) $input, JSON_THROW_ON_ERROR), depth: 32);
            }
        } elseif (is_string($input)) {
            $input = json_decode($input, depth: 32);
        }
        if (! $input instanceof stdClass) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Input must be a JSON object.');
        }
        $inputSchema = $endpoint['configuration']->inputSchema ?? null;
        if ($inputSchema !== null && ! (new ItemContract($inputSchema, input: true))->matches($input)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Request input does not match this endpoint’s input schema.');
        }

        $configuration = $endpoint['configuration'];
        $profile = $configuration->{$environment};
        $contract = ContractOperation::fromConfiguration($configuration);
        $providers = $contract?->providers($profile) ?? [];
        if ($contract?->mode === 'direct') {
            if ($providerId === null || ($contract->requireOfferId && $offerId === null)) {
                throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'This operation requires a provider ID and its configured offer reference.');
            }
            $providers = $contract->target($providers, $providerId, $offerId);
            if ($providers === []) {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'The requested provider is unavailable for this operation.');
            }
        } elseif ($providerId !== null || $offerId !== null) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Provider and offer selection requires a direct contract operation.');
        }
        $stream = $contract === null ? $stream : $contract->mode === 'stream';
        $functionProviders = $contract === null ? $profile->providers : array_column($providers, 'functionId');
        if ($functionProviders === []) {
            throw new Exception(Exception::GENERAL_RESOURCE_LOCKED, 'Configure providers for this environment before calling the endpoint.');
        }

        $functionIds = [...$functionProviders, ...($profile->filter === '' ? [] : [$profile->filter])];
        $providerSequences = [];
        $functionSequences = [];
        $unavailable = [];
        foreach ($functionIds as $id) {
            $function = $authorization->skip(fn () => $dbForProject->getDocument('functions', $id));
            if ($function->isEmpty() || ! $function->getAttribute('enabled') || ($sectionExecution && ! ContractCatalog::isSupportedFunction($function))) {
                if ($stream || $contract !== null) {
                    $unavailable[$id] = true;

                    continue;
                }
                throw new Exception(Exception::FUNCTION_NOT_FOUND, 'A configured function is unavailable.');
            }
            if (! $authorization->isValid(new Input('execute', $function->getAttribute('execute', [])))) {
                throw new Exception(Exception::USER_UNAUTHORIZED);
            }
            $functionSequences[$id] = (string) $function->getSequence();
            if ($id !== $profile->filter) {
                $providerSequences[$id] = (string) $function->getSequence();
            }
        }

        $variables = $sectionExecution ? [] : (new VariableStore($dbForPlatform, $projectSequence, $endpoint['parentSequence'] ?? $endpoint['sequence']))
            ->forProviders($endpoint['sequence'], $environment, $providerSequences);
        $providerSettings = $contract === null ? [] : ContractOperation::settingsForProviders($profile, $providerSequences);
        // The request shares its database and authorization state. Serialize
        // preparation and bookkeeping, releasing the lock around executor I/O.
        $requestCoroutine = $stream ? Coroutine::getCid() : null;
        $gate = $stream ? new Channel(1) : null;
        $gate?->push(true);
        $remoteRunner = $gate === null ? null : static function (Closure $remote) use ($gate): array {
            $gate->push(true);
            try {
                return $remote();
            } finally {
                $gate->pop();
            }
        };
        $providerStatus = null;
        $providerOutcome = null;
        $execute = function (string $functionId, string $body, int $timeout, ?float $deadline = null) use (
            $response,
            $request,
            $project,
            $dbForProject,
            $dbForPlatform,
            $user,
            $queueForEvents,
            $publisherForFunctions,
            $geo,
            $store,
            $proofForToken,
            $executor,
            $platform,
            $authorization,
            $publisherForDeletes,
            $executionsRetentionCount,
            $bus,
            $variables,
            $providerSettings,
            $providerSequences,
            $functionSequences,
            $gate,
            $remoteRunner,
            $unavailable,
            $requestCoroutine,
            $sectionExecution,
            &$providerStatus
        ): ?Document {
            if (isset($unavailable[$functionId])) {
                if ($deadline !== null) {
                    throw new PipelineFailure('provider', reason: 'unavailable');
                }

                return null;
            }
            $runtimeBody = null;
            if (isset($variables[$functionId]) || isset($providerSettings[$functionId])) {
                $event = json_decode($body, flags: JSON_THROW_ON_ERROR);
                if (isset($variables[$functionId])) {
                    $event->variables = (object) $variables[$functionId];
                }
                if (isset($providerSettings[$functionId])) {
                    $event->providerSettings = $providerSettings[$functionId];
                }
                $runtimeBody = json_encode($event, JSON_THROW_ON_ERROR);
                if (strlen($runtimeBody) > Pipeline::MAX_BYTES) {
                    return null;
                }
            }
            $sequence = $deadline === null
                ? ($runtimeBody === null ? null : $providerSequences[$functionId])
                : $functionSequences[$functionId];
            $capture = new SynchronousExecution($timeout, $runtimeBody, $sequence, $remoteRunner, $deadline);
            if ($requestCoroutine !== null) {
                Server::inheritRequestContext($requestCoroutine);
            }
            $gate?->pop();
            try {
                (new CreateExecution())->action(
                    functionId: $functionId,
                    body: $body,
                    async: false,
                    path: '/',
                    method: 'POST',
                    headers: ['content-type' => 'application/json'],
                    scheduledAt: null,
                    response: $response,
                    request: $request,
                    project: $project,
                    dbForProject: $dbForProject,
                    dbForPlatform: $dbForPlatform,
                    user: $user,
                    queueForEvents: clone $queueForEvents,
                    publisherForFunctions: $publisherForFunctions,
                    geo: $geo,
                    store: $store,
                    proofForToken: $proofForToken,
                    executor: $executor,
                    platform: $platform,
                    authorization: $authorization,
                    publisherForDeletes: $publisherForDeletes,
                    executionsRetentionCount: $executionsRetentionCount,
                    bus: $bus,
                    capture: $capture,
                );
            } catch (Exception $error) {
                if ($error->getType() === Exception::USER_UNAUTHORIZED) {
                    throw $error;
                }

                if ($deadline !== null) {
                    throw new PipelineFailure('provider', reason: $error->getType() === Exception::FUNCTION_SYNCHRONOUS_TIMEOUT ? 'timeout' : 'execution_failed');
                }

                return null;
            } finally {
                $gate?->push(true);
            }

            if ($sectionExecution) {
                $status = $capture->result?->getAttribute('responseStatusCode');
                $providerStatus = is_int($status) && $status >= 100 && $status <= 599 ? $status : null;
            }

            if ($deadline !== null && $capture->result !== null) {
                $body = $capture->result->getAttribute('responseBody', '');
                if (is_string($body) && strlen($body) <= Pipeline::MAX_BYTES) {
                    $credentials = array_filter([...array_values($variables[$functionId] ?? []), ...$capture->protectedValues], static fn (string $value): bool => $value !== '');
                    $payload = json_decode($body, depth: 32);
                    if (self::containsCredential($payload, $credentials)) {
                        throw new PipelineFailure('provider', reason: 'invalid_output');
                    }
                }
            }

            return $capture->result;
        };

        $response->addHeader('Cache-Control', 'private, no-store');
        $metrics = new RunMetrics();
        $pipeline = new Pipeline();
        $record = function (array $run) use (
            $dbForPlatform,
            $projectSequence,
            $endpoints,
            $endpointId,
            $endpoint,
            $environment,
            $sectionExecution,
            $sectionId,
            $contractId,
            $providerId,
            &$providerOutcome,
            &$providerStatus,
        ): void {
            try {
                if ($sectionExecution) {
                    if ($providerOutcome !== null && isset($run['stages'][0]['functionId'])) {
                        (new ContractCatalog($dbForPlatform, $projectSequence))->recordProviderRun(
                            $sectionId,
                            $contractId,
                            $providerId,
                            $endpointId,
                            $endpoint['sequence'],
                            $environment,
                            $run,
                            $providerOutcome,
                            $providerStatus,
                            $run['stages'][0]['functionId'],
                        );
                    }

                    return;
                }
                (new MetricsStore($dbForPlatform, $projectSequence))->record($endpoints, $endpointId, $endpoint['sequence'], $environment, $run);
            } catch (Throwable $error) {
                error_log('External service metrics write failed: '.$error::class);
            }
        };
        $correlationId = $contract === null ? null : bin2hex(random_bytes(16));
        $log = static function (array $event) use ($project, $endpointId, $environment, $sectionExecution, &$providerOutcome): void {
            unset($event['data'], $event['normalizedData']);
            if ($sectionExecution && in_array($event['type'], ['provider_result', 'provider_error'], true)) {
                $providerOutcome = $event;
            }
            error_log(json_encode(['component' => 'external_services', 'projectId' => $project->getId(), 'endpointId' => $endpointId, 'environment' => $environment, ...$event], JSON_THROW_ON_ERROR));
        };

        if ($stream) {
            $response->setContentType('application/x-ndjson', Response::CHARSET_UTF8)
                ->addHeader('X-Accel-Buffering', 'no');
            $connected = true;
            $send = static function (array $event, bool $end = false) use ($response, &$connected): void {
                if (! $connected) {
                    return;
                }
                try {
                    $response->chunk(json_encode($event, JSON_THROW_ON_ERROR)."\n", $end);
                } catch (Disconnected) {
                    $connected = false;
                }
            };

            if ($contract !== null) {
                $completed = $pipeline->runContract(
                    $endpointId,
                    $environment,
                    $input,
                    null,
                    $configuration,
                    $contract,
                    $providers,
                    $correlationId,
                    $execute,
                    static function (array $event) use ($send, $log, $metrics, $environment): void {
                        $log($event);
                        $done = $event['type'] === 'done';
                        if ($done && $environment === 'test') {
                            $event['metrics'] = $metrics->finish($event['status'] === 'failed' ? null : count($event['data']), $event['status'] === 'complete');
                        }
                        $send($event, $done);
                    },
                    $metrics,
                );
                $record($metrics->finish($completed['status'] === 'failed' ? null : count($completed['data']), $completed['status'] === 'complete'));

                return;
            }

            $completed = $pipeline->runStream($endpointId, $environment, $input, $endpoint['configuration'], $execute, $send, $metrics);
            $run = $metrics->finish(
                $completed['status'] === 'failed' ? null : count($completed['data']),
                $completed['status'] === 'complete',
            );
            $record($run);
            if ($environment === 'test') {
                $completed['metrics'] = $run;
            }
            $send($completed, true);

            return;
        }

        if ($contract !== null) {
            $result = $pipeline->runContract($endpointId, $environment, $input, $offerId, $configuration, $contract, $providers, $correlationId, $execute, $log, $metrics);
            $run = $metrics->finish($result['status'] === 'failed' ? null : count($result['data']), $result['status'] !== 'failed');
            $record($run);
            $details = $environment === 'test' ? ['metrics' => $run] : [];
            if ($result['status'] === 'failed') {
                $response->setStatusCode(Response::STATUS_CODE_BAD_GATEWAY)->json([
                    'type' => 'external_service_failed', 'message' => (new PipelineFailure('provider'))->getMessage(),
                    'providerId' => $providerId, 'correlationId' => $correlationId, ...$details,
                ]);
            } else {
                $response->json(['data' => $result['data'], 'providerId' => $result['providerId'], 'correlationId' => $correlationId, ...$details]);
            }

            return;
        }

        $items = null;
        $failure = null;
        try {
            $items = $pipeline->run($endpointId, $environment, $input, $endpoint['configuration'], $execute, $metrics);
        } catch (PipelineFailure $error) {
            $failure = $error;
        } finally {
            $run = $metrics->finish($items === null ? null : count($items));
            $record($run);
        }

        $details = $environment === 'test' ? ['metrics' => $run] : [];
        if ($failure !== null) {
            $response->setStatusCode(Response::STATUS_CODE_BAD_GATEWAY)->json([
                'type' => 'external_service_failed', 'message' => $failure->getMessage(),
                'stage' => $failure->stage, 'provider' => $failure->provider,
                ...$details,
            ]);

            return;
        }

        $response->json(['data' => $items, ...$details]);
    }

    private static function containsCredential(mixed $value, array $credentials): bool
    {
        if ($credentials === []) {
            return false;
        }
        if (is_array($value) || $value instanceof stdClass) {
            foreach ($value as $key => $item) {
                if ((is_string($key) && self::containsCredential($key, $credentials)) || self::containsCredential($item, $credentials)) {
                    return true;
                }
            }

            return false;
        }

        return is_scalar($value) && array_any($credentials, static fn (string $secret): bool => (string) $value === $secret || (strlen($secret) >= 8 && str_contains((string) $value, $secret)));
    }
}
