<?php

namespace Appwrite\Messaging;

use Appwrite\Auth\ServerOperator;
use Appwrite\Extend\Exception;
use Appwrite\Utopia\Database\Documents\User;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\System\System;

final class WhatsAppProject
{
    private const string COLLECTION = 'whatsAppSettings';

    private const string DOCUMENT = 'bridge';

    public function __construct(private readonly Database $database) {}

    public function isBound(Document $project): bool
    {
        $legacy = System::getEnv('_APP_WHATSAPP_WEB_PROJECT_ID', '');

        return $legacy !== ''
            ? WhatsAppPhoneLogin::isConfigured($project)
            : $this->matches($this->binding(), $project);
    }

    public function bind(Document $project, User $user): void
    {
        if ($project->isEmpty() || $project->getId() === 'console') {
            throw new Exception(Exception::PROJECT_NOT_FOUND);
        }

        $legacy = System::getEnv('_APP_WHATSAPP_WEB_PROJECT_ID', '');
        if ($legacy !== '') {
            if ($legacy !== $project->getId()) {
                throw new Exception(Exception::GENERAL_RESOURCE_LOCKED, 'WAHA is already assigned to another project.');
            }

            return;
        }

        $binding = $this->binding();
        if (! $binding->isEmpty()) {
            $this->assertMatches($binding, $project);

            return;
        }

        if (! ServerOperator::canConfigure($this->database, $user)) {
            throw new Exception(Exception::USER_UNAUTHORIZED, 'A server administrator must set up WAHA for this project.');
        }

        $authorization = $this->database->getAuthorization();
        try {
            $authorization->skip(fn () => $this->database->createDocument(self::COLLECTION, new Document([
                '$id' => self::DOCUMENT,
                'projectId' => $project->getId(),
                'projectInternalId' => $project->getSequence(),
            ])));
        } catch (Duplicate) {
            // Another request can claim the singleton while the permission check is running.
            $this->database->purgeCachedDocument(self::COLLECTION, self::DOCUMENT);
            $this->assertMatches($this->binding(), $project);
        }
    }

    private function binding(): Document
    {
        return $this->database->getAuthorization()->skip(fn () => $this->database->getDocument(self::COLLECTION, self::DOCUMENT));
    }

    private function assertMatches(Document $binding, Document $project): void
    {
        if (! $this->matches($binding, $project)) {
            throw new Exception(Exception::GENERAL_RESOURCE_LOCKED, 'WAHA is already assigned to another project.');
        }
    }

    private function matches(Document $binding, Document $project): bool
    {
        return ! $binding->isEmpty()
            && $binding->getAttribute('projectId') === $project->getId()
            && (string) $binding->getAttribute('projectInternalId') === (string) $project->getSequence();
    }
}
