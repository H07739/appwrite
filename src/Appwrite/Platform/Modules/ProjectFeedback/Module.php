<?php

namespace Appwrite\Platform\Modules\ProjectFeedback;

use Appwrite\Platform\Modules\ProjectFeedback\Services\Http;
use Utopia\Platform\Module as PlatformModule;

class Module extends PlatformModule
{
    public function __construct()
    {
        $this->addService('http', new Http());
    }
}
