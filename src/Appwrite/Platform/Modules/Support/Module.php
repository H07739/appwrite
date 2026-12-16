<?php

namespace Appwrite\Platform\Modules\Support;

use Appwrite\Platform\Modules\Support\Services\Http;
use Utopia\Platform\Module as PlatformModule;

class Module extends PlatformModule
{
    public function __construct()
    {
        $this->addService('http', new Http);
    }
}
