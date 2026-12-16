<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use JsonException;
use stdClass;
use UnexpectedValueException;
use Utopia\Database\Validator\UID;

final class ContractOperation
{
    public const MAX_TIMEOUT = 24;

    private const MAX_SETTINGS_BYTES = 4096;

    private const MAX_SETTINGS_DEPTH = 16;

    public function __construct(public readonly string $mode, public readonly bool $fallback = false, public readonly bool $requireOfferId = false) {}

    public static function fromConfiguration(stdClass $configuration): ?self
    {
        $contract = $configuration->contract ?? null;
        if ($contract === null) {
            return null;
        }

        if (! $contract instanceof stdClass || ! in_array($contract->mode ?? null, ['stream', 'direct'], true)
            || array_diff(array_keys(get_object_vars($contract)), ['mode', 'readOnly', 'fallback', 'requireOfferId']) !== []) {
            throw new UnexpectedValueException('A contract operation needs mode stream or direct.');
        }
        foreach (['readOnly', 'fallback', 'requireOfferId'] as $flag) {
            if (property_exists($contract, $flag) && ! is_bool($contract->{$flag})) {
                throw new UnexpectedValueException('Contract operation flags must be boolean.');
            }
        }
        $fallback = $contract->fallback ?? false;
        $requireOfferId = $contract->requireOfferId ?? false;
        if (($fallback && ($contract->mode !== 'direct' || ! ($contract->readOnly ?? false)))
            || ($requireOfferId && $contract->mode !== 'direct') || ($fallback && $requireOfferId)) {
            throw new UnexpectedValueException('Fallback requires a read-only direct operation without a required offer ID.');
        }
        if (! ($configuration->inputSchema ?? null) instanceof stdClass) {
            throw new UnexpectedValueException('A contract operation needs an input schema.');
        }
        new ItemContract($configuration->inputSchema, input: true, strict: true);
        new ItemContract($configuration->resultSchema, strict: true);

        return new self($contract->mode, $fallback, $requireOfferId);
    }

    public static function options(mixed $options, array $functions): stdClass
    {
        if (! $options instanceof stdClass || array_diff(array_keys((array) $options), $functions) !== []) {
            throw new UnexpectedValueException('Provider options must be keyed by configured adapter function IDs.');
        }
        $validator = new UID;
        $seen = [];
        foreach ($functions as $function) {
            $entry = property_exists($options, $function) ? $options->{$function} : new stdClass;
            if (! $entry instanceof stdClass || array_diff(array_keys((array) $entry), ['id', 'enabled', 'priority', 'timeoutSeconds', 'settings']) !== []) {
                throw new UnexpectedValueException('Invalid provider binding options.');
            }
            if (property_exists($entry, 'settings')) {
                self::validateSettings($entry->settings);
            }
            $id = property_exists($entry, 'id') ? $entry->id : $function;
            $enabled = property_exists($entry, 'enabled') ? $entry->enabled : true;
            $priority = property_exists($entry, 'priority') ? $entry->priority : 0;
            $timeout = property_exists($entry, 'timeoutSeconds') ? $entry->timeoutSeconds : self::MAX_TIMEOUT;
            if (! is_string($id) || ! $validator->isValid($id) || isset($seen[$id]) || ! is_bool($enabled)
                || ! is_int($priority) || $priority < 0 || $priority > 10000
                || ! is_int($timeout) || $timeout < 1 || $timeout > self::MAX_TIMEOUT) {
                throw new UnexpectedValueException('Provider bindings need distinct IDs, a boolean enabled flag, priority from 0 to 10000 and a timeout from 1 to 24 seconds.');
            }
            $seen[$id] = true;
        }

        return $options;
    }

    private static function validateSettings(mixed $settings): void
    {
        if (! $settings instanceof stdClass) {
            throw new UnexpectedValueException('Provider settings must be a JSON object.');
        }
        try {
            $json = json_encode($settings, JSON_THROW_ON_ERROR, self::MAX_SETTINGS_DEPTH);
        } catch (JsonException $exception) {
            throw new UnexpectedValueException('Provider settings cannot exceed 16 levels of JSON nesting.', previous: $exception);
        }
        if (strlen($json) > self::MAX_SETTINGS_BYTES) {
            throw new UnexpectedValueException('Provider settings cannot exceed 4 KiB of JSON.');
        }
    }

    /** @param array<string, string> $providerSequences Authorized adapter function IDs and their sequences. */
    public static function settingsForProviders(stdClass $profile, array $providerSequences): array
    {
        $settings = [];
        foreach (array_keys($providerSequences) as $functionId) {
            $binding = $profile->providerOptions->{$functionId} ?? null;
            if (isset($binding->settings)) {
                $settings[$functionId] = $binding->settings;
            }
        }

        return $settings;
    }

    /** @return list<array{id: string, functionId: string, priority: int, timeout: int}> */
    public function providers(stdClass $profile): array
    {
        $providers = [];
        foreach ($profile->providers as $function) {
            $entry = $profile->providerOptions->{$function} ?? null;
            if (! ($entry->enabled ?? true)) {
                continue;
            }
            $providers[] = [
                'id' => $entry->id ?? $function,
                'functionId' => $function,
                'priority' => $entry->priority ?? 0,
                'timeout' => $entry->timeoutSeconds ?? self::MAX_TIMEOUT,
            ];
        }
        usort($providers, static fn (array $a, array $b): int => $a['priority'] <=> $b['priority']);

        return $providers;
    }

    /** @param list<array{id: string, functionId: string, priority: int, timeout: int}> $providers */
    public function target(array $providers, string $id, ?string $offerId): array
    {
        foreach ($providers as $provider) {
            if ($provider['id'] === $id) {
                return $this->fallback && $offerId === null
                    ? [$provider, ...array_values(array_filter($providers, static fn (array $other): bool => $other['id'] !== $id))]
                    : [$provider];
            }
        }

        return [];
    }
}
