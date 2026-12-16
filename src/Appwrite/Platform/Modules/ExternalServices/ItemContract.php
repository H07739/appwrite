<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use stdClass;
use UnexpectedValueException;
use Utopia\Database\Validator\UID;

final class ItemContract
{
    private const TYPES = ['object', 'array', 'string', 'integer', 'number', 'boolean', 'null'];

    public function __construct(private readonly stdClass $schema, private readonly bool $input = false, private readonly bool $strict = false)
    {
        if (($schema->type ?? null) !== 'object') {
            throw new UnexpectedValueException('The schema must have type object.');
        }

        $this->checkSchema($schema, 0);
    }

    private function checkSchema(stdClass $schema, int $depth): void
    {
        $type = $schema->type ?? null;
        if ($depth > 8 || ! in_array($type, self::TYPES, true)) {
            throw new UnexpectedValueException('The item schema has an invalid type or nesting depth.');
        }

        $allowed = match ($type) {
            'object' => ['type', 'properties', 'required', 'additionalProperties'],
            'array' => ['type', 'items'],
            default => ['type'],
        };
        $allowed = [...$allowed, 'title', 'description'];
        if (in_array($type, ['string', 'integer', 'number', 'boolean', 'null'], true)) {
            $allowed[] = 'enum';
        }
        if ($this->input) {
            $allowed = [...$allowed, 'default', ...match ($type) {
                'string' => ['format', 'minLength', 'maxLength'],
                'integer', 'number' => ['minimum', 'maximum'],
                default => [],
            }];
            $this->checkInputKeywords($schema);
        } elseif ($depth === 0) {
            $allowed[] = 'x-operations';
        } elseif ($depth === 1) {
            $allowed[] = 'x-hidden';
            if ($type === 'number' || $type === 'integer') {
                $allowed[] = 'x-currency';
            }
        }
        if (array_diff(array_keys(get_object_vars($schema)), $allowed) !== []) {
            throw new UnexpectedValueException('The item schema uses an unsupported keyword.');
        }
        foreach (['title', 'description'] as $keyword) {
            if (property_exists($schema, $keyword) && ! is_string($schema->{$keyword})) {
                throw new UnexpectedValueException('Schema titles and descriptions must be strings.');
            }
        }
        if (property_exists($schema, 'x-hidden') && ! is_bool($schema->{'x-hidden'})) {
            throw new UnexpectedValueException('The x-hidden column setting must be a boolean.');
        }

        if (property_exists($schema, 'enum')
            && (! is_array($schema->enum) || ! array_is_list($schema->enum) || $schema->enum === []
                || ! array_all($schema->enum, fn (mixed $value) => $this->matchesType($schema, $value)))) {
            throw new UnexpectedValueException('Schema enum values must match the declared type.');
        }

        if ($type === 'object') {
            if ($this->strict && ($schema->additionalProperties ?? true) !== false) {
                throw new UnexpectedValueException('Every contract object must set additionalProperties to false.');
            }
            $properties = property_exists($schema, 'properties') ? $schema->properties : new stdClass;
            $required = property_exists($schema, 'required') ? $schema->required : [];
            if (! $properties instanceof stdClass || ! is_array($required) || ! array_is_list($required)
                || (property_exists($schema, 'additionalProperties') && ! is_bool($schema->additionalProperties))) {
                throw new UnexpectedValueException('Invalid object properties, required fields or additionalProperties.');
            }
            if (property_exists($schema, 'x-operations')) {
                $this->checkOperations($schema->{'x-operations'}, $properties);
            }
            foreach ($required as $key) {
                if (! is_string($key) || ! property_exists($properties, $key)) {
                    throw new UnexpectedValueException('Every required field must be declared with a type.');
                }
            }
            foreach ($properties as $child) {
                if (! $child instanceof stdClass) {
                    throw new UnexpectedValueException('Each field needs a schema object.');
                }
                $this->checkSchema($child, $depth + 1);
                if (property_exists($child, 'x-currency')) {
                    $currencyField = $child->{'x-currency'};
                    if (! is_string($currencyField) || ($properties->{$currencyField}->type ?? null) !== 'string') {
                        throw new UnexpectedValueException('The x-currency setting must name a string field in the result schema.');
                    }
                }
            }
        }

        if ($type === 'array') {
            if (! ($schema->items ?? null) instanceof stdClass) {
                throw new UnexpectedValueException('An array schema needs an items schema.');
            }
            $this->checkSchema($schema->items, $depth + 1);
        }

        if ($this->input && property_exists($schema, 'default') && ! $this->accepts($schema, $schema->default)) {
            throw new UnexpectedValueException('An input default must match its field schema.');
        }
    }

    private function checkOperations(mixed $operations, stdClass $properties): void
    {
        if (! is_array($operations) || ! array_is_list($operations)) {
            throw new UnexpectedValueException('Result operations must be a list.');
        }

        $validator = new UID;
        $seen = [];
        foreach ($operations as $operation) {
            if (! $operation instanceof stdClass || ! is_string($operation->endpointId ?? null)
                || ! $validator->isValid($operation->endpointId) || isset($seen[$operation->endpointId])
                || ! is_string($operation->label ?? null) || trim($operation->label) === ''
                || ! is_string($operation->field ?? null) || ($properties->{$operation->field}->type ?? null) !== 'string') {
                throw new UnexpectedValueException('Each result operation needs a distinct endpoint ID, a label, and a declared string field.');
            }
            $seen[$operation->endpointId] = true;
        }
    }

    private function checkInputKeywords(stdClass $schema): void
    {
        if (property_exists($schema, 'format') && $schema->format !== 'date') {
            throw new UnexpectedValueException('The supported input string format is date.');
        }
        foreach (['minLength', 'maxLength'] as $keyword) {
            if (property_exists($schema, $keyword) && (! is_int($schema->{$keyword}) || $schema->{$keyword} < 0)) {
                throw new UnexpectedValueException('Input length limits must be non-negative integers.');
            }
        }
        foreach (['minimum', 'maximum'] as $keyword) {
            if (property_exists($schema, $keyword) && ! $this->isNumber($schema->{$keyword})) {
                throw new UnexpectedValueException('Input range limits must be finite numbers.');
            }
        }
        if (($schema->minLength ?? 0) > ($schema->maxLength ?? PHP_INT_MAX)
            || ($schema->minimum ?? -INF) > ($schema->maximum ?? INF)) {
            throw new UnexpectedValueException('Input minimums cannot exceed maximums.');
        }
    }

    public function matches(mixed $item): bool
    {
        return $this->accepts($this->schema, $item);
    }

    private function accepts(stdClass $schema, mixed $value): bool
    {
        return (! isset($schema->enum) || in_array($value, $schema->enum, true))
            && $this->matchesType($schema, $value);
    }

    private function matchesType(stdClass $schema, mixed $value): bool
    {
        return match ($schema->type) {
            'object' => $value instanceof stdClass && $this->matchesObject($schema, $value),
            'array' => is_array($value) && array_is_list($value) && array_all($value, fn (mixed $item) => $this->accepts($schema->items, $item)),
            'string' => is_string($value) && $this->matchesString($schema, $value),
            'integer' => is_int($value) && $this->matchesRange($schema, $value),
            'number' => $this->isNumber($value) && $this->matchesRange($schema, $value),
            'boolean' => is_bool($value),
            'null' => $value === null,
            default => false,
        };
    }

    private function matchesString(stdClass $schema, string $value): bool
    {
        if (isset($schema->minLength) || isset($schema->maxLength)) {
            $length = mb_strlen($value, 'UTF-8');
            if ($length < ($schema->minLength ?? 0) || $length > ($schema->maxLength ?? PHP_INT_MAX)) {
                return false;
            }
        }

        return ! isset($schema->format)
            || (preg_match('/\A([0-9]{4})-([0-9]{2})-([0-9]{2})\z/', $value, $parts) === 1
                && checkdate((int) $parts[2], (int) $parts[3], (int) $parts[1]));
    }

    private function isNumber(mixed $value): bool
    {
        return is_int($value) || (is_float($value) && is_finite($value));
    }

    private function matchesRange(stdClass $schema, int|float $value): bool
    {
        return $value >= ($schema->minimum ?? -INF) && $value <= ($schema->maximum ?? INF);
    }

    private function matchesObject(stdClass $schema, stdClass $value): bool
    {
        $properties = $schema->properties ?? new stdClass;
        foreach (($schema->required ?? []) as $key) {
            if (! property_exists($value, $key)) {
                return false;
            }
        }
        foreach ($value as $key => $field) {
            if (property_exists($properties, $key)) {
                if (! $this->accepts($properties->{$key}, $field)) {
                    return false;
                }
            } elseif (($schema->additionalProperties ?? true) === false) {
                return false;
            }
        }

        return true;
    }
}
