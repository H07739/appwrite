<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Executions;

use Appwrite\Abuse\Limit;
use Appwrite\Event\Event;
use Appwrite\Event\Publisher\Delete as DeletePublisher;
use Appwrite\Event\Publisher\Func as FunctionPublisher;
use Appwrite\Extend\Exception;
use Appwrite\Functions\SynchronousExecution;
use Appwrite\Geo\Geo;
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
            ->desc('Run configured providers and the optional result filter')
            ->groups(['api', 'external-services'])
            ->label('scope', ['executions.write', 'execution.write'])
            ->label('abuse.enforce', true)
            ->label('abuse', [Limit::attempts(['projectId', 'url', 'ip'], 60, seconds: 60, everyone: true)])
            ->param('endpointId', '', new UID, 'Endpoint ID.')
            ->param('environment', '', new WhiteList(['test', 'production'], true), 'Endpoint environment.')
            ->param('parentId', null, new Nullable(new UID), 'Main service ID for an operation.', true)
            ->param('input', [], new ObjectValidator(65536), 'JSON object passed to each provider.', true)
            ->param('stream', false, new Boolean, 'Deliver provider outcomes as newline-delimited JSON.', true)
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
        // JSON object validators can represent an empty object as an empty PHP array.
        $input = is_string($input) ? json_decode($input, depth: 32) : $input;
        if (is_array($input) && ($input === [] || ! array_is_list($input))) {
            $input = (object) $input;
        }
        if (! $input instanceof stdClass) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Input must be a JSON object.');
        }
        $inputSchema = $endpoint['configuration']->inputSchema ?? null;
        if ($inputSchema !== null && ! (new ItemContract($inputSchema, input: true))->matches($input)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Request input does not match this endpoint’s input schema.');
        }

        $profile = $endpoint['configuration']->{$environment};
        if ($profile->providers === []) {
            throw new Exception(Exception::GENERAL_RESOURCE_LOCKED, 'Configure providers for this environment before calling the endpoint.');
        }

        $functionIds = [...$profile->providers, ...($profile->filter === '' ? [] : [$profile->filter])];
        $providerSequences = [];
        $unavailable = [];
        foreach ($functionIds as $id) {
            $function = $authorization->skip(fn () => $dbForProject->getDocument('functions', $id));
            if ($function->isEmpty() || ! $function->getAttribute('enabled')) {
                if ($stream) {
                    $unavailable[$id] = true;

                    continue;
                }
                throw new Exception(Exception::FUNCTION_NOT_FOUND, 'A configured function is unavailable.');
            }
            if (! $authorization->isValid(new Input('execute', $function->getAttribute('execute', [])))) {
                throw new Exception(Exception::USER_UNAUTHORIZED);
            }
            if ($id !== $profile->filter) {
                $providerSequences[$id] = (string) $function->getSequence();
            }
        }

        $variables = (new VariableStore($dbForPlatform, $projectSequence, $endpoint['parentSequence'] ?? $endpoint['sequence']))
            ->forProviders($endpoint['sequence'], $environment, $providerSequences);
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
        $execute = function (string $functionId, string $body, int $timeout) use (
            $response, $request, $project, $dbForProject, $dbForPlatform, $user, $queueForEvents, $publisherForFunctions,
            $geo, $store, $proofForToken, $executor, $platform, $authorization, $publisherForDeletes, $executionsRetentionCount, $bus,
            $variables, $providerSequences, $gate, $remoteRunner, $unavailable, $requestCoroutine
        ): ?Document {
            if (isset($unavailable[$functionId])) {
                return null;
            }
            $runtimeBody = null;
            if (isset($variables[$functionId])) {
                $event = json_decode($body, flags: JSON_THROW_ON_ERROR);
                $event->variables = (object) $variables[$functionId];
                $runtimeBody = json_encode($event, JSON_THROW_ON_ERROR);
                if (strlen($runtimeBody) > Pipeline::MAX_BYTES) {
                    return null;
                }
            }
            $capture = new SynchronousExecution($timeout, $runtimeBody, $runtimeBody === null ? null : $providerSequences[$functionId], $remoteRunner);
            if ($requestCoroutine !== null) {
                Server::inheritRequestContext($requestCoroutine);
            }
            $gate?->pop();
            try {
                (new CreateExecution)->action(
                    functionId: $functionId, body: $body, async: false, path: '/', method: 'POST',
                    headers: ['content-type' => 'application/json'], scheduledAt: null, response: $response, request: $request,
                    project: $project, dbForProject: $dbForProject, dbForPlatform: $dbForPlatform, user: $user,
                    queueForEvents: clone $queueForEvents, publisherForFunctions: $publisherForFunctions, geo: $geo, store: $store,
                    proofForToken: $proofForToken, executor: $executor, platform: $platform, authorization: $authorization,
                    publisherForDeletes: $publisherForDeletes, executionsRetentionCount: $executionsRetentionCount, bus: $bus, capture: $capture,
                );
            } catch (Exception $error) {
                if ($error->getType() === Exception::USER_UNAUTHORIZED) {
                    throw $error;
                }

                return null;
            } finally {
                $gate?->push(true);
            }

            return $capture->result;
        };

        $response->addHeader('Cache-Control', 'private, no-store');
        $metrics = new RunMetrics;
        $pipeline = new Pipeline;
        $record = function (array $run) use ($dbForPlatform, $projectSequence, $endpoints, $endpointId, $endpoint, $environment): void {
            try {
                (new MetricsStore($dbForPlatform, $projectSequence))->record($endpoints, $endpointId, $endpoint['sequence'], $environment, $run);
            } catch (Throwable $error) {
                error_log('External service metrics write failed: '.$error::class);
            }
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
}
