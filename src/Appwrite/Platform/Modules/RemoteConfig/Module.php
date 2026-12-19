<?php

namespace Appwrite\Platform\Modules\RemoteConfig;

use Appwrite\Platform\Modules\RemoteConfig\Services\Http;
use Utopia\Platform\Module as PlatformModule;

class Module extends PlatformModule
{
    public function __construct()
    {
        $this->addService('http', new Http());
    }
}
