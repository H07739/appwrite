<?php

namespace Appwrite\Platform\Modules\RemoteConfig\Services;

use Appwrite\Platform\Modules\RemoteConfig\Http\Entries;
use Appwrite\Platform\Modules\RemoteConfig\Http\Values;
use Utopia\Platform\Service;

class Http extends Service
{
    public function __construct()
    {
        $this->type = self::TYPE_HTTP;
        $this->addAction(Entries\XList::getName(), Entries\XList::class);
        $this->addAction(Entries\Create::getName(), Entries\Create::class);
        $this->addAction(Entries\Update::getName(), Entries\Update::class);
        $this->addAction(Entries\UpdateSettings::getName(), Entries\UpdateSettings::class);
        $this->addAction(Entries\Delete::getName(), Entries\Delete::class);
        $this->addAction(Values\Get::getName(), Values\Get::class);
    }
}
