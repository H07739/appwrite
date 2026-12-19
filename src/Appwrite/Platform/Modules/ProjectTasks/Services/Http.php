<?php

namespace Appwrite\Platform\Modules\ProjectTasks\Services;

use Appwrite\Platform\Modules\ProjectTasks\Http\Tasks;
use Utopia\Platform\Service;

class Http extends Service
{
    public function __construct()
    {
        $this->type = self::TYPE_HTTP;
        $this->addAction(Tasks\XList::getName(), Tasks\XList::class);
        $this->addAction(Tasks\Create::getName(), Tasks\Create::class);
        $this->addAction(Tasks\Update::getName(), Tasks\Update::class);
        $this->addAction(Tasks\Delete::getName(), Tasks\Delete::class);
    }
}
