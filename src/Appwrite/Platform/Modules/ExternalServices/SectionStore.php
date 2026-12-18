<?php

namespace Appwrite\Platform\Modules\ExternalServices;

use Appwrite\Extend\Exception;
use Utopia\Database\Attribute;
use Utopia\Database\Collection;
use Utopia\Database\Database;
use Utopia\Database\Document;
use Utopia\Database\Exception\Duplicate;
use Utopia\Database\Exception\NotFound;
use Utopia\Database\Id;
use Utopia\Database\Index;
use Utopia\Database\Query;

final class SectionStore
{
    private const COLLECTION = 'externalServiceSections';

    public function __construct(private Database $db, private string $project) {}

    public function list(): array
    {
        return $this->db->getAuthorization()->skip(function () {
            $queries = [Query::equal('project', [$this->project]), Query::orderAsc('$sequence'), Query::limit(50)];
            $sections = [];
            try {
                $page = $this->db->find(self::COLLECTION, $queries);
            } catch (NotFound) {
                return [];
            }

            while ($page !== []) {
                foreach ($page as $document) {
                    $sections[] = $this->present($document);
                }
                $page = count($page) === 50
                    ? $this->db->find(self::COLLECTION, [...$queries, Query::cursorAfter($page[49])])
                    : [];
            }

            return $sections;
        });
    }

    public function get(string $id): array
    {
        return $this->db->getAuthorization()->skip(function () use ($id) {
            try {
                $document = $this->db->find(self::COLLECTION, [
                    Query::equal('project', [$this->project]), Query::equal('$id', [$id]), Query::limit(1),
                ])[0] ?? new Document;
            } catch (NotFound) {
                $document = new Document;
            }
            if ($document->isEmpty()) {
                throw new Exception(Exception::DOCUMENT_NOT_FOUND, 'External service section not found.');
            }

            return $this->present($document);
        });
    }

    public function create(string $name, string $environment): array
    {
        return $this->db->getAuthorization()->skip(function () use ($name, $environment) {
            $document = new Document([
                '$id' => Id::unique(),
                'project' => $this->project,
                'name' => $name,
                'environment' => $environment,
            ]);

            try {
                $saved = $this->db->createDocument(self::COLLECTION, $document);
            } catch (NotFound) {
                try {
                    $this->db->createCollection(Collection::create(
                        id: self::COLLECTION,
                        attributes: [
                            Attribute::string(key: 'project', size: 36, required: true),
                            Attribute::string(key: 'name', size: 128, required: true),
                            Attribute::string(key: 'environment', size: 10, required: true),
                        ],
                        indexes: [Index::key(key: 'external_section_project', attributes: ['project'])],
                    ));
                } catch (Duplicate) {
                    // A concurrent creation initialized the collection.
                }
                $saved = $this->db->createDocument(self::COLLECTION, $document);
            }

            return $this->present($saved);
        });
    }

    public static function deleteProject(Database $db, string $project): void
    {
        $db->getAuthorization()->skip(function () use ($db, $project) {
            try {
                $db->deleteDocuments(self::COLLECTION, [Query::equal('project', [$project])]);
            } catch (NotFound) {
                // No project has created sections yet.
            }
        });
    }

    private function present(Document $document): array
    {
        return [
            'id' => $document->getId(),
            'name' => $document->getAttribute('name'),
            'environment' => $document->getAttribute('environment'),
        ];
    }
}
