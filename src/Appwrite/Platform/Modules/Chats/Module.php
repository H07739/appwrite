<?php

namespace Appwrite\Platform\Modules\Chats;

use Appwrite\Platform\Modules\Chats\Services\Http;
use Utopia\Platform\Module as PlatformModule;

class Module extends PlatformModule
{
    public function __construct()
    {
        $this->addService('http', new Http());
    }
}
