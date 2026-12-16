<?php

declare(strict_types=1);

namespace Tests\Unit\ExternalServices;

use Appwrite\Platform\Modules\ExternalServices\ItemContract;
use PHPUnit\Framework\TestCase;
use UnexpectedValueException;

final class ResultContractTest extends TestCase
{
    public function test_display_settings_do_not_change_result_validation(): void
    {
        $schema = json_decode(<<<'JSON'
            {
                "type": "object",
                "title": "Prices",
                "properties": {
                    "total": {"type": "number", "title": "Total", "description": "Including tax", "x-currency": "currency"},
                    "currency": {"type": "string", "x-hidden": true}
                },
                "required": ["total", "currency"]
            }
            JSON, flags: JSON_THROW_ON_ERROR);

        $contract = new ItemContract($schema);
        $this->assertTrue($contract->matches((object) ['total' => 20, 'currency' => 'USD']));
        $this->assertFalse($contract->matches((object) ['total' => '20', 'currency' => 'USD']));
        $this->assertFalse($contract->matches((object) ['total' => 20]));
    }

    public function test_currency_columns_must_reference_a_declared_string_field(): void
    {
        $schema = json_decode('{"type":"object","properties":{"total":{"type":"integer","x-currency":"currency"},"currency":{"type":"integer"}}}', flags: JSON_THROW_ON_ERROR);

        $this->expectException(UnexpectedValueException::class);
        new ItemContract($schema);
    }

    public function test_column_visibility_must_be_a_boolean(): void
    {
        $schema = json_decode('{"type":"object","properties":{"id":{"type":"string","x-hidden":"true"}}}', flags: JSON_THROW_ON_ERROR);

        $this->expectException(UnexpectedValueException::class);
        new ItemContract($schema);
    }

    public function test_actions_use_a_declared_string_field_without_requiring_it(): void
    {
        $schema = json_decode(<<<'JSON'
            {
                "type": "object",
                "properties": {
                    "reference": {"type": "string", "x-hidden": true},
                    "number": {"type": "integer"}
                },
                "x-operations": [
                    {"endpointId": "hotel-details", "label": "Hotel details", "field": "reference"}
                ]
            }
            JSON, flags: JSON_THROW_ON_ERROR);

        $contract = new ItemContract($schema);
        $this->assertTrue($contract->matches((object) ['reference' => 'selection']));
        $this->assertTrue($contract->matches((object) ['number' => 1]));

        $schema->{'x-operations'}[0]->field = 'number';
        $this->expectException(UnexpectedValueException::class);
        new ItemContract($schema);
    }
}
