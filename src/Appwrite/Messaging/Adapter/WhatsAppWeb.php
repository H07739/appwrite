<?php

namespace Appwrite\Messaging\Adapter;

use Utopia\Client\Destinations;
use Utopia\Client\Destinations\Anywhere;
use Utopia\Messaging\Adapter\SMS;
use Utopia\Messaging\Messages\SMS as SMSMessage;
use Utopia\Messaging\Response;

final class WhatsAppWeb extends SMS
{
    public function __construct(private readonly string $authToken)
    {
        parent::__construct();
    }

    public function getName(): string
    {
        return 'WhatsApp Web';
    }

    public function getMaxMessagesPerRequest(): int
    {
        return 1;
    }

    protected function destinations(): Destinations
    {
        // The only destination is the bridge on the self-hosted Docker network.
        return new Anywhere;
    }

    /** @return array{status: string, qr?: string, engine?: 'waha'} */
    public function getPairing(): array
    {
        $result = $this->request(
            method: 'GET',
            url: 'http://whatsapp-web:9205/pairing',
            headers: ['Authorization: Bearer '.$this->authToken],
            timeout: 10,
            connectTimeout: 2,
        );

        if ($result['statusCode'] !== 200 || ! is_array($result['response'])) {
            return ['status' => 'unavailable'];
        }

        $pairing = $result['response'];
        $engine = ($pairing['engine'] ?? null) === 'waha' ? ['engine' => 'waha'] : [];

        if (($pairing['status'] ?? '') === 'linked') {
            return ['status' => 'linked', ...$engine];
        }

        if (($pairing['status'] ?? '') === 'qr' && is_string($pairing['qr'] ?? null)) {
            return ['status' => 'qr', 'qr' => $pairing['qr'], ...$engine];
        }

        return ['status' => 'waiting', ...$engine];
    }

    protected function process(SMSMessage $message): array
    {
        $recipient = $message->getTo()[0];
        $response = new Response($this->getType());
        $result = $this->request(
            method: 'POST',
            url: 'http://whatsapp-web:9205/send',
            headers: [
                'Content-Type: application/json',
                'Authorization: Bearer '.$this->authToken,
            ],
            body: [
                'id' => $message->getMetadata()['sendId'] ?? '',
                'to' => $recipient,
                'text' => $message->getContent(),
            ],
            timeout: 170,
            connectTimeout: 3,
        );

        if ($result['statusCode'] === 200) {
            $response->setDeliveredTo(1);
            $response->addResult($recipient);
        } else {
            $response->addResult($recipient, $result['response']['message'] ?? 'WhatsApp Web bridge is unavailable.', code: $result['statusCode']);
        }

        return $response->toArray();
    }
}
