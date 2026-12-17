<?php

namespace Appwrite\Platform\Modules\Support\Services;

use Appwrite\Platform\Modules\Support\Http\Agents\Create as CreateSupportAgent;
use Appwrite\Platform\Modules\Support\Http\Agents\Delete as DeleteSupportAgent;
use Appwrite\Platform\Modules\Support\Http\Agents\Update as UpdateSupportAgent;
use Appwrite\Platform\Modules\Support\Http\Agents\XList as ListSupportAgents;
use Appwrite\Platform\Modules\Support\Http\Centers\Create as CreateSupportCenter;
use Appwrite\Platform\Modules\Support\Http\Conversations\Call\Update as UpdateSupportCall;
use Appwrite\Platform\Modules\Support\Http\Conversations\Create as CreateSupportConversation;
use Appwrite\Platform\Modules\Support\Http\Conversations\Get as GetSupportConversation;
use Appwrite\Platform\Modules\Support\Http\Conversations\Messages\Create as CreateSupportMessage;
use Appwrite\Platform\Modules\Support\Http\Conversations\Update as UpdateSupportConversationAssignment;
use Appwrite\Platform\Modules\Support\Http\Delivery\Get as GetSupportPhoneOtpDelivery;
use Appwrite\Platform\Modules\Support\Http\Get as GetSupportOverview;
use Appwrite\Platform\Modules\Support\Http\Settings\Get as GetSupportCallSettings;
use Appwrite\Platform\Modules\Support\Http\Settings\Update as UpdateSupportCallSettings;
use Utopia\Platform\Service;

class Http extends Service
{
    public function __construct()
    {
        $this->type = self::TYPE_HTTP;
        $this->addAction('createSupportAgent', CreateSupportAgent::class);
        $this->addAction('listSupportAgents', ListSupportAgents::class);
        $this->addAction('updateSupportAgent', UpdateSupportAgent::class);
        $this->addAction('deleteSupportAgent', DeleteSupportAgent::class);
        $this->addAction('getSupportPhoneOtpDelivery', GetSupportPhoneOtpDelivery::class);
        $this->addAction('getSupportOverview', GetSupportOverview::class);
        $this->addAction('getSupportCallSettings', GetSupportCallSettings::class);
        $this->addAction('updateSupportCallSettings', UpdateSupportCallSettings::class);
        $this->addAction('createSupportCenter', CreateSupportCenter::class);
        $this->addAction('createSupportConversation', CreateSupportConversation::class);
        $this->addAction('getSupportConversation', GetSupportConversation::class);
        $this->addAction('updateSupportConversationAssignment', UpdateSupportConversationAssignment::class);
        $this->addAction('createSupportMessage', CreateSupportMessage::class);
        $this->addAction('updateSupportCall', UpdateSupportCall::class);
    }
}
