<?php

namespace Appwrite\Platform\Modules\ProjectTasks;

use Appwrite\Platform\Modules\ProjectTasks\Services\Http;
use Utopia\Platform\Module as PlatformModule;

class Module extends PlatformModule
{
    public function __construct()
    {
        $this->addService('http', new Http());
    }
}
