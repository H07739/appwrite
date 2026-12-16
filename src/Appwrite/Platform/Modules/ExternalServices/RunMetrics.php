<?php

namespace Appwrite\Platform\Modules\ExternalServices;

final class RunMetrics
{
    private int|float $startedAt;

    private array $stages = [];

    public function __construct()
    {
        $this->startedAt = hrtime(true);
    }

    /** @param callable(): array $execute */
    public function measure(string $stage, string $functionId, callable $execute): array
    {
        $start = hrtime(true);
        $items = null;
        try {
            $items = $execute();

            return $items;
        } finally {
            $this->record($stage, $functionId, self::milliseconds($start), $items === null ? null : count($items));
        }
    }

    public function record(string $stage, string $functionId, int $duration, ?int $itemCount): void
    {
        $this->stages[] = [
            'stage' => $stage,
            'functionId' => $functionId,
            'durationMs' => $duration,
            'success' => $itemCount !== null,
            'itemCount' => $itemCount,
        ];
    }

    public function finish(?int $itemCount, ?bool $success = null): array
    {
        return [
            'durationMs' => self::milliseconds($this->startedAt),
            'success' => $success ?? ($itemCount !== null),
            'itemCount' => $itemCount,
            'stages' => $this->stages,
        ];
    }

    public static function milliseconds(int|float $start): int
    {
        return (int) round((hrtime(true) - $start) / 1_000_000);
    }
}
