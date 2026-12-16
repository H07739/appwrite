<?php

namespace Appwrite\Platform\Modules\VisitorMap;

use Appwrite\Platform\Modules\VisitorMap\Services\Http;
use Utopia\Platform\Module as PlatformModule;

class Module extends PlatformModule
{
    public function __construct()
    {
        $this->addService('http', new Http());
    }
}
