<?php

namespace Appwrite\Functions;

use Closure;
use Utopia\Database\Document;

final class SynchronousExecution
{
    public ?Document $result = null;

    public function __construct(
        public readonly int $timeout,
        public readonly ?string $runtimeBody = null,
        public readonly ?string $functionSequence = null,
        private readonly ?Closure $remoteRunner = null,
    ) {}

    public function runRemote(Closure $execute): array
    {
        return $this->remoteRunner === null ? $execute() : ($this->remoteRunner)($execute);
    }
}
