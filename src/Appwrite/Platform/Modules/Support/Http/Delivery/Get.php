<?php

namespace Appwrite\Platform\Modules\Support\Http\Delivery;

use Appwrite\Abuse\Limit;
use Appwrite\Messaging\PhoneOtpDelivery;
use Appwrite\Utopia\Response;
use Utopia\Cache\Cache;
use Utopia\Database\Document;
use Utopia\Database\Validator\UID;
use Utopia\Platform\Action;
use Utopia\Platform\Scope\HTTP;

class Get extends Action
{
    use HTTP;

    public static function getName(): string
    {
        return 'getSupportPhoneOtpDelivery';
    }

    public function __construct()
    {
        $this
            ->setHttpMethod(self::HTTP_REQUEST_METHOD_GET)
            ->setHttpPath('/v1/support/phone-otp/:tokenId/delivery')
            ->desc('Get the delivery status of a support sign-in code')
            ->groups(['api', 'support'])
            ->label('scope', 'sessions.write')
            ->label('abuse.enforce', true)
            ->label('abuse', [Limit::attempts(['projectId', 'ip', 'url'], 90, seconds: 60)])
            ->param('tokenId', '', new UID(), 'The token ID returned when requesting the code.')
            ->inject('project')
            ->inject('cache')
            ->inject('response')
            ->callback($this->action(...));
    }

    public function action(string $tokenId, Document $project, Cache $cache, Response $response): void
    {
        $response->addHeader('Cache-Control', 'private, no-store')->json([
            'status' => PhoneOtpDelivery::get($cache, $project, $tokenId),
        ]);
    }
}
