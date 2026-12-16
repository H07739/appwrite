<?php

namespace Appwrite\Functions;

use Utopia\Database\Document;

final class SynchronousExecution
{
    public ?Document $result = null;

    public function __construct(
        public readonly int $timeout,
        public readonly ?string $runtimeBody = null,
        public readonly ?string $functionSequence = null,
    ) {}
}
