<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use stdClass;
use UnexpectedValueException;

final class ItemContract
{
    private const TYPES = ['object', 'array', 'string', 'integer', 'number', 'boolean', 'null'];

    public function __construct(private readonly stdClass $schema)
    {
        if (($schema->type ?? null) !== 'object') {
            throw new UnexpectedValueException('The item schema must have type object.');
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
        if (array_diff(array_keys(get_object_vars($schema)), $allowed) !== []) {
            throw new UnexpectedValueException('The item schema uses an unsupported keyword.');
        }

        if ($type === 'object') {
            $properties = property_exists($schema, 'properties') ? $schema->properties : new stdClass;
            $required = property_exists($schema, 'required') ? $schema->required : [];
            if (! $properties instanceof stdClass || ! is_array($required) || ! array_is_list($required)
                || (property_exists($schema, 'additionalProperties') && ! is_bool($schema->additionalProperties))) {
                throw new UnexpectedValueException('Invalid object properties, required fields or additionalProperties.');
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
            }
        }

        if ($type === 'array') {
            if (! ($schema->items ?? null) instanceof stdClass) {
                throw new UnexpectedValueException('An array schema needs an items schema.');
            }
            $this->checkSchema($schema->items, $depth + 1);
        }
    }

    public function matches(mixed $item): bool
    {
        return $this->accepts($this->schema, $item);
    }

    private function accepts(stdClass $schema, mixed $value): bool
    {
        return match ($schema->type) {
            'object' => $value instanceof stdClass && $this->matchesObject($schema, $value),
            'array' => is_array($value) && array_is_list($value) && array_all($value, fn (mixed $item) => $this->accepts($schema->items, $item)),
            'string' => is_string($value),
            'integer' => is_int($value),
            'number' => is_int($value) || (is_float($value) && is_finite($value)),
            'boolean' => is_bool($value),
            'null' => $value === null,
            default => false,
        };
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
