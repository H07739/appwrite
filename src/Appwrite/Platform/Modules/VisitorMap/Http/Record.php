<?php

namespace Appwrite\Platform\Modules\VisitorMap\Http;

use Appwrite\Abuse\Limit;
use Appwrite\Extend\Exception;
use Appwrite\Geo\Geo;
use Appwrite\Platform\Modules\VisitorMap\Visits;
use Appwrite\Utopia\Request;
use Appwrite\Utopia\Response;
use Redis;
use Utopia\Database\Document;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;
use Utopia\Pools\Group;
use Utopia\Validator\Boolean;
use Utopia\Validator\Text;

class Record extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'recordWebsiteVisit';
    }

    public function __construct()
    {
        $this->setHttpMethod(self::HTTP_REQUEST_METHOD_POST)
            ->setHttpPath('/v1/visitor-map/visits')
            ->desc('Record website visit activity')
            ->groups(['api', 'visitor-map'])
            ->label('scope', 'public')
            ->label('abuse', [
                Limit::attempts(['projectId', 'url', 'ip'], 300, 60, everyone: true),
            ])
            ->param('visitId', '', new Text(32, 32), 'Random browser visit ID.')
            ->param('visible', false, new Boolean(), 'Whether the page is visible.')
            ->inject('project')
            ->inject('request')
            ->inject('response')
            ->inject('geo')
            ->inject('pools')
            ->callback($this->action(...));
    }

    public function action(string $visitId, bool $visible, Document $project, Request $request, Response $response, Geo $geo, Group $pools): void
    {
        if ($project->isEmpty() || $project->getId() === 'console') {
            throw new Exception(Exception::USER_UNAUTHORIZED);
        }
        if (!preg_match('/\A[a-f0-9]{32}\z/', $visitId)) {
            throw new Exception(Exception::GENERAL_ARGUMENT_INVALID, 'Invalid visit ID.');
        }

        $origin = $request->getOrigin();
        $host = parse_url($origin, PHP_URL_HOST);
        if (!is_string($host) || $host === '') {
            throw new Exception(Exception::GENERAL_UNKNOWN_ORIGIN);
        }

        $ip = $request->getIP();
        $country = $geo->get($ip)->getCountryCode();
        $id = hash('sha256', $origin . '|' . $visitId);
        $pools->get('visitorMap')->use(fn (Redis $redis) => (new Visits($redis, (string) $project->getSequence()))
            ->record($id, $ip, $country, $host, $visible));

        $response->addHeader('Cache-Control', 'no-store')->noContent();
    }
}
