<?php

declare(strict_types=1);

namespace Tests\Unit\Auth;

use Appwrite\Auth\PhoneOtpRateLimits;
use PHPUnit\Framework\TestCase;
use Utopia\Database\Document;

final class PhoneOtpRateLimitsTest extends TestCase
{
    public function test_projects_without_a_setting_keep_the_original_hourly_limits(): void
    {
        $project = new Document(['$id' => 'otp-project', 'auths' => ['maxSessions' => 5]]);
        $this->assertNull(PhoneOtpRateLimits::configured($project));

        [$number, $ip] = PhoneOtpRateLimits::attempts();
        $this->assertSame([10, 10], [$number->limit, $ip->limit]);
        $this->assertSame([3600, 3600], [$number->seconds, $ip->seconds]);
        $this->assertSame(['url', 'ip'], $ip->by);
    }

    public function test_custom_limits_have_a_project_scoped_ip_counter(): void
    {
        $project = new Document([
            '$id' => 'otp-project',
            'auths' => [PhoneOtpRateLimits::KEY => ['perNumber' => 4, 'perIp' => 18]],
        ]);
        [$number, $ip] = PhoneOtpRateLimits::attempts(PhoneOtpRateLimits::configured($project));

        $this->assertSame([4, 18], [$number->limit, $ip->limit]);
        $this->assertSame(['projectId', 'url', 'param.phone'], $number->by);
        $this->assertSame(['projectId', 'url', 'ip'], $ip->by);
        $this->assertTrue(PhoneOtpRateLimits::settings($project)->getAttribute('custom'));
    }
}
