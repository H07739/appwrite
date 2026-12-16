<?php

namespace Appwrite\Functions;

use Closure;
use Executor\Exception\Timeout;
use Utopia\Database\Document;

final class SynchronousExecution
{
    public ?Document $result = null;

    /** @var list<string> */
    public array $protectedValues = [];

    public function __construct(
        public readonly int $timeout,
        public readonly ?string $runtimeBody = null,
        public readonly ?string $functionSequence = null,
        private readonly ?Closure $remoteRunner = null,
        public readonly ?float $deadline = null,
    ) {}

    public function remainingTimeout(): int
    {
        if ($this->deadline === null) {
            return $this->timeout;
        }
        $remaining = $this->deadline - microtime(true);
        if ($remaining <= 0) {
            throw new Timeout('The provider deadline elapsed.');
        }

        return min($this->timeout, max(1, (int) ceil($remaining)));
    }

    public function runRemote(Closure $execute): array
    {
        return $this->remoteRunner === null ? $execute() : ($this->remoteRunner)($execute);
    }
}
