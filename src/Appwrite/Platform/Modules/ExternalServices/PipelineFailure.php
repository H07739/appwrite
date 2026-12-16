<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use RuntimeException;

final class PipelineFailure extends RuntimeException
{
    public function __construct(public readonly string $stage, public readonly ?int $provider = null, public readonly string $reason = 'invalid_output')
    {
        parent::__construct('An external service did not return a successful response matching its item contract.');
    }
}
