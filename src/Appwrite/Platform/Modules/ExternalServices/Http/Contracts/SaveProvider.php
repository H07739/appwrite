<?php

namespace Appwrite\Platform\Modules\ExternalServices\Http\Contracts;

use Appwrite\Extend\Exception;
use Appwrite\Platform\Modules\ExternalServices\ContractCatalog;
use Appwrite\Platform\Modules\ExternalServices\ContractOperation;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Admin;
use Appwrite\Utopia\Database\Documents\User;
use Appwrite\Utopia\Response;
use stdClass;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Validator\JSON\ObjectValidator;
use Utopia\Validator\Nullable;
use Utopia\Validator\Range;
use Utopia\Validator\Text;

class SaveProvider extends Admin
{
    public static function getName(): string
    {
        return 'saveExternalContractProvider';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/external-service-sections/:sectionId/contracts/:contractId/providers')
            ->desc('Save a provider implementing every contract operation')
            ->param('sectionId', '', new UID, 'Section ID.')
            ->param('contractId', '', new UID, 'Contract ID.')
            ->param('name', '', new Text(128), 'Provider name.')
            ->param('bindings', null, new ObjectValidator(12288), 'Node.js, Python, or Go function IDs keyed by operation ID.')
            ->param('providerId', null, new Nullable(new UID), 'Existing provider ID for updates.', true)
            ->param('timeoutSeconds', null, new Nullable(new Range(0, ContractOperation::MAX_TIMEOUT, Range::TYPE_INTEGER)), 'Provider timeout in seconds. Use 0 to inherit the default. Omit to keep an existing value.', true)
            ->inject('project')
            ->inject('user')
            ->inject('mode')
            ->inject('dbForPlatform')
            ->inject('dbForProject')
            ->inject('response')
            ->callback($this->action(...));
        $this->adminRoute();
    }

    public function action(string $sectionId, string $contractId, string $name, mixed $bindings, ?string $providerId, ?int $timeoutSeconds, Document $project, User $user, string $mode, Database $db, Database $projectDb, Response $response): void
    {
        $this->authorize($project, $user, $mode, $db);
        $bindings = json_decode(json_encode($bindings, JSON_THROW_ON_ERROR), flags: JSON_THROW_ON_ERROR);
        if (! $bindings instanceof stdClass || trim($name) === '') {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Enter a provider name and its function bindings.');
        }
        $catalog = new ContractCatalog($db, (string) $project->getSequence());
        $response->addHeader('Cache-Control', 'private, no-store')->json($catalog->saveProvider($projectDb, $sectionId, $contractId, $providerId, trim($name), $bindings, $timeoutSeconds));
    }
}
