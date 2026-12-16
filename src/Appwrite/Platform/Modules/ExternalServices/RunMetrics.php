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
            $this->stages[] = [
                'stage' => $stage,
                'functionId' => $functionId,
                'durationMs' => self::milliseconds($start),
                'success' => $items !== null,
                'itemCount' => $items === null ? null : count($items),
            ];
        }
    }

    public function finish(?int $itemCount): array
    {
        return [
            'durationMs' => self::milliseconds($this->startedAt),
            'success' => $itemCount !== null,
            'itemCount' => $itemCount,
            'stages' => $this->stages,
        ];
    }

    private static function milliseconds(int|float $start): int
    {
        return (int) round((hrtime(true) - $start) / 1_000_000);
    }
}
