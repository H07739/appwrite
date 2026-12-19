<?php

namespace Appwrite\Platform\Modules\ProjectFeedback\Services;

use Appwrite\Platform\Modules\ProjectFeedback\Http\Feedback;
use Appwrite\Platform\Modules\ProjectFeedback\Http\Settings;
use Utopia\Platform\Service;

class Http extends Service
{
    public function __construct()
    {
        $this->type = self::TYPE_HTTP;
        $this->addAction(Feedback\XList::getName(), Feedback\XList::class);
        $this->addAction(Feedback\Create::getName(), Feedback\Create::class);
        $this->addAction(Settings\Update::getName(), Settings\Update::class);
        $this->addAction(Feedback\Update::getName(), Feedback\Update::class);
        $this->addAction(Feedback\Delete::getName(), Feedback\Delete::class);
    }
}
