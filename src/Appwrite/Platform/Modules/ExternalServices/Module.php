<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use Appwrite\Platform\Modules\ExternalServices\Services\Http;
use Utopia\Platform\Module as PlatformModule;

class Module extends PlatformModule
{
    public function __construct()
    {
        $this->addService('http', new Http);
    }
}
