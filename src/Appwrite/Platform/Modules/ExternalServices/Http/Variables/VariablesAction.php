<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Variables;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ExternalServices\EndpointStore;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Admin;
use Utopia\Database\Validator\UID;
use Utopia\Validator\Text;

abstract class VariablesAction extends Admin
{
    protected function define(string $method, string $description, bool $hasKey = false): void
    {
        $this->setHttpMethod($method)
            ->setHttpPath('/v1/external-services/:endpointId/variables'.($hasKey ? '/:key' : ''))
            ->desc($description)
            ->param('endpointId', '', new UID, 'Main service ID.');
        if ($hasKey) {
            $this->param('key', '', new Text(128), 'Variable name.');
        }
        $this->adminRoute();
    }

    protected function useService(EndpointStore $endpoints, string $endpointId): array
    {
        $endpoint = $endpoints->get($endpointId, includeSequence: true);
        if (isset($endpoint['parentId'])) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Manage variables from the main service.');
        }

        return $endpoint;
    }
}
