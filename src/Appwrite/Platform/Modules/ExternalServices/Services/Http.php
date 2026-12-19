<?php

namespace Appwrite\Platform\Modules\ExternalServices\Services;

use Appwrite\Platform\Modules\ExternalServices\Http\Contracts;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Delete;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Metrics;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\Update;
use Appwrite\Platform\Modules\ExternalServices\Http\Endpoints\XList;
use Appwrite\Platform\Modules\ExternalServices\Http\Executions\Create;
use Appwrite\Platform\Modules\ExternalServices\Http\Sections;
use Appwrite\Platform\Modules\ExternalServices\Http\Variables;
use Utopia\Platform\Service;

class Http extends Service
{
    public function __construct()
    {
        $this->type = self::TYPE_HTTP;
        $this->addAction(Contracts\XList::getName(), Contracts\XList::class);
        $this->addAction(Contracts\Create::getName(), Contracts\Create::class);
        $this->addAction(Contracts\CreateOperation::getName(), Contracts\CreateOperation::class);
        $this->addAction(Contracts\UpdateOperation::getName(), Contracts\UpdateOperation::class);
        $this->addAction(Contracts\DeleteProvider::getName(), Contracts\DeleteProvider::class);
        $this->addAction(Contracts\GetProviderMetrics::getName(), Contracts\GetProviderMetrics::class);
        $this->addAction(Contracts\SaveProvider::getName(), Contracts\SaveProvider::class);
        $this->addAction(Contracts\Providers\Status\Update::getName(), Contracts\Providers\Status\Update::class);
        $this->addAction(Contracts\Delete::getName(), Contracts\Delete::class);
        $this->addAction(Contracts\DeleteOperation::getName(), Contracts\DeleteOperation::class);
        $this->addAction(Sections\XList::getName(), Sections\XList::class);
        $this->addAction(Sections\Create::getName(), Sections\Create::class);
        $this->addAction(XList::getName(), XList::class);
        $this->addAction(Update::getName(), Update::class);
        $this->addAction(Delete::getName(), Delete::class);
        $this->addAction(Metrics::getName(), Metrics::class);
        $this->addAction(Create::getName(), Create::class);
        $this->addAction(Variables\XList::getName(), Variables\XList::class);
        $this->addAction(Variables\Update::getName(), Variables\Update::class);
        $this->addAction(Variables\Delete::getName(), Variables\Delete::class);
    }
}
