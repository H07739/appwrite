<?php

namespace Appwrite\Platform\Modules\Chats\Services;

use Appwrite\Platform\Modules\Chats\Http as Routes;
use Utopia\Platform\Service;

class Http extends Service
{
    public function __construct()
    {
        $this->type = self::TYPE_HTTP;
        $this->addAction(Routes\Status::getName(), Routes\Status::class);
        $this->addAction(Routes\Settings::getName(), Routes\Settings::class);
        $this->addAction(Routes\Configure::getName(), Routes\Configure::class);
        $this->addAction(Routes\Rooms::getName(), Routes\Rooms::class);
        $this->addAction(Routes\Create::getName(), Routes\Create::class);
        $this->addAction(Routes\Preferences::getName(), Routes\Preferences::class);
        $this->addAction(Routes\Messages::getName(), Routes\Messages::class);
        $this->addAction(Routes\Send::getName(), Routes\Send::class);
        $this->addAction(Routes\Change::getName(), Routes\Change::class);
    }
}
