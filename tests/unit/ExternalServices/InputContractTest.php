<?php

declare(strict_types=1);

namespace Tests\Unit\ExternalServices;

use Appwrite\Platform\Modules\ExternalServices\ItemContract;
use PHPUnit\Framework\TestCase;
use UnexpectedValueException;

final class InputContractTest extends TestCase
{
    public function test_input_metadata_and_constraints(): void
    {
        $schema = json_decode(<<<'JSON'
            {
                "type": "object",
                "properties": {
                    "date": {"type": "string", "format": "date", "title": "Arrival"},
                    "adults": {"type": "integer", "minimum": 1, "maximum": 6, "default": 2},
                    "city": {"type": "string", "minLength": 2, "maxLength": 80, "description": "Enter a city."},
                    "options": {"type": "object", "properties": {"flexible": {"type": "boolean"}}}
                },
                "required": ["date", "adults", "city"],
                "additionalProperties": false
            }
            JSON, flags: JSON_THROW_ON_ERROR);
        $contract = new ItemContract($schema, input: true);
        $valid = ['date' => '2028-02-29', 'adults' => 2, 'city' => 'بغداد', 'options' => (object) ['flexible' => false]];

        $this->assertTrue($contract->matches((object) $valid));
        $this->assertFalse($contract->matches((object) array_replace($valid, ['date' => '2027-02-29'])));
        $this->assertFalse($contract->matches((object) array_replace($valid, ['adults' => 0])));
        $this->assertFalse($contract->matches((object) array_replace($valid, ['adults' => 7])));
        $this->assertFalse($contract->matches((object) array_replace($valid, ['adults' => '2'])));
        $this->assertFalse($contract->matches((object) array_replace($valid, ['city' => 'ب'])));
        $this->assertFalse($contract->matches((object) ($valid + ['unknown' => true])));
        unset($valid['adults']);
        $this->assertFalse($contract->matches((object) $valid));
    }

    public function test_a_default_must_satisfy_its_field_constraints(): void
    {
        $schema = json_decode('{"type":"object","properties":{"count":{"type":"number","minimum":0,"default":-1}}}', flags: JSON_THROW_ON_ERROR);

        $this->expectException(UnexpectedValueException::class);
        new ItemContract($schema, input: true);
    }
}
