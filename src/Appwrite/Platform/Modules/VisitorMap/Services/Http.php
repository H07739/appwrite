<?php

namespace Appwrite\Platform\Modules\VisitorMap\Services;

use Appwrite\Platform\Modules\VisitorMap\Http\Record;
use Appwrite\Platform\Modules\VisitorMap\Http\XList;
use Utopia\Platform\Service;

class Http extends Service
{
    public function __construct()
    {
        $this->type = self::TYPE_HTTP;
        $this->addAction(Record::getName(), Record::class);
        $this->addAction(XList::getName(), XList::class);
    }
}
