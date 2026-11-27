<?php

namespace App\Services;

use App\Models\ChatMessage;
use App\Models\ComplaintCategory;
use Carbon\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class QueryCategorizationService
{
    private const ALLOWED_TYPES = [
        'Question',
        'Request',
        'Complaint',
        'Feedback',
        'Greeting',
        'Other',
    ];

    /**
     * Categorize only unprocessed user messages (categorized_at IS NULL),
     * with 1 automatic retry on failure, persisting results to chat_messages.
     */
    public function categorizeUnprocessed(int $batchLimit = 25): array
    {
        $allUserMessagesQuery = ChatMessage::with('sender')
            ->whereHas('sender', fn($q) => $q->where('role', 'user'));

        $totalUserMessages = (clone $allUserMessagesQuery)->count();

        if ($totalUserMessages === 0) {
            return [
                'no_data' => true,
                'categorize_failed' => false,
                'message' => 'No query data available for categorization.',
                'persisted_count' => 0,
                'unprocessed_count' => 0,
                'newly_categorized' => 0,
                'results' => [],
                'summary' => [],
                'total' => 0,
            ];
        }

        $unprocessed = (clone $allUserMessagesQuery)
            ->whereNull('categorized_at')
            ->orderBy('created_at', 'desc')
            ->limit($batchLimit)
            ->get();

        $newlyCategorized = 0;
        $failed = false;
        $errorMessage = null;

        if ($unprocessed->isNotEmpty()) {
            $categories = $this->getAllowedCategories();
            $parsed = $this->callGeminiWithSingleRetry($unprocessed, $categories);

            if ($parsed === null) {
                $failed = true;
                $errorMessage = 'Categorisation failed. Please try again.';
            } else {
                $now = Carbon::now();
                foreach ($unprocessed->values() as $idx => $msg) {
                    $item = $parsed[$idx] ?? null;
                    if (!is_array($item) || empty($item['topic'])) {
                        continue;
                    }

                    $topic = $this->normalizeTopic((string) $item['topic'], $categories);
                    $type = $this->normalizeType((string) ($item['type'] ?? 'Other'));
                    $intent = trim((string) ($item['intent'] ?? ''));

                    $msg->update([
                        'ai_topic' => $topic,
                        'ai_type' => $type,
                        'ai_intent' => $intent !== '' ? mb_substr($intent, 0, 255) : null,
                        'categorized_at' => $now,
                    ]);
                    $newlyCategorized++;
                }
            }
        }

        return $this->buildResponse($failed, $errorMessage, $newlyCategorized);
    }

    /**
     * Read current persisted categorization state from DB without calling Gemini.
     */
    public function getPersistedState(): array
    {
        $totalUserMessages = ChatMessage::whereHas('sender', fn($q) => $q->where('role', 'user'))->count();

        if ($totalUserMessages === 0) {
            return [
                'no_data' => true,
                'categorize_failed' => false,
                'message' => 'No query data available for categorization.',
                'persisted_count' => 0,
                'unprocessed_count' => 0,
                'newly_categorized' => 0,
                'results' => [],
                'summary' => [],
                'total' => 0,
            ];
        }

        return $this->buildResponse(false, null, 0);
    }

    /**
     * Build topic breakdown from persisted DB columns so analyze() and categorizeQueries() stay 100% consistent.
     */
    public function getPersistedTopicBreakdown(?Carbon $from = null, ?Carbon $to = null): array
    {
        $query = ChatMessage::whereHas('sender', fn($q) => $q->where('role', 'user'));

        if ($from) {
            $query->where('created_at', '>=', $from);
        }
        if ($to) {
            $query->where('created_at', '<=', $to);
        }

        $messages = $query->orderBy('created_at', 'desc')->get();
        $total = $messages->count();

        if ($total === 0) {
            return [];
        }

        $grouped = [];
        foreach ($messages as $msg) {
            $topic = $msg->ai_topic ?: 'Unprocessed';
            if (!isset($grouped[$topic])) {
                $grouped[$topic] = [
                    'topic' => $topic,
                    'count' => 0,
                    'messages' => [],
                ];
            }
            $grouped[$topic]['count']++;
            if (count($grouped[$topic]['messages']) < 5 && !in_array($msg->message, $grouped[$topic]['messages'], true)) {
                $grouped[$topic]['messages'][] = $msg->message;
            }
        }

        uasort($grouped, fn($a, $b) => $b['count'] <=> $a['count']);

        return array_values(array_map(fn($g) => [
            'topic' => $g['topic'],
            'count' => $g['count'],
            'pct' => $total > 0 ? round(($g['count'] / $total) * 100, 1) . '%' : '0%',
            'messages' => $g['messages'],
        ], $grouped));
    }

    private function buildResponse(bool $failed, ?string $errorMessage, int $newlyCategorized): array
    {
        $baseQuery = ChatMessage::with('sender')
            ->whereHas('sender', fn($q) => $q->where('role', 'user'));

        $persistedCount = (clone $baseQuery)->whereNotNull('categorized_at')->count();
        $unprocessedCount = (clone $baseQuery)->whereNull('categorized_at')->count();

        $messages = (clone $baseQuery)
            ->orderBy('created_at', 'desc')
            ->limit(50)
            ->get();

        $results = $messages->map(function ($msg) {
            $isPersisted = $msg->categorized_at !== null;
            return [
                'id' => $msg->id,
                'query' => $msg->message,
                'user_name' => $msg->sender?->name ?? 'Unknown',
                'topic' => $isPersisted ? $msg->ai_topic : 'Unprocessed',
                'type' => $isPersisted ? $msg->ai_type : null,
                'intent' => $isPersisted ? ($msg->ai_intent ?? '') : '',
                'status' => $isPersisted ? 'persisted' : 'unprocessed',
                'categorized_at' => $msg->categorized_at?->toDateTimeString(),
                'time' => Carbon::parse($msg->created_at)->diffForHumans(),
            ];
        })->values()->toArray();

        $summary = collect($results)
            ->where('status', 'persisted')
            ->groupBy('topic')
            ->map(fn($g) => $g->count())
            ->sortDesc()
            ->toArray();

        return [
            'no_data' => false,
            'categorize_failed' => $failed,
            'error' => $errorMessage,
            'message' => $errorMessage ?? ($newlyCategorized > 0
                ? "{$newlyCategorized} unprocessed queries categorised and saved."
                : 'Showing persisted AI categorisation results.'),
            'persisted_count' => $persistedCount,
            'unprocessed_count' => $unprocessedCount,
            'newly_categorized' => $newlyCategorized,
            'results' => $results,
            'summary' => $summary,
            'total' => count($results),
        ];
    }

    private function getAllowedCategories(): array
    {
        $dbCategories = ComplaintCategory::where('is_active', true)
            ->orderBy('name')
            ->pluck('name')
            ->toArray();

        if (empty($dbCategories)) {
            $dbCategories = ['Cleanliness', 'Infrastructure', 'Public Facilities', 'Business Licensing', 'Public Safety'];
        }

        return array_values(array_unique(array_merge($dbCategories, ['Complaint Status', 'General', 'Other'])));
    }

    /**
     * Call Gemini API with 1 automatic retry if the HTTP request fails or JSON is invalid.
     */
    private function callGeminiWithSingleRetry(Collection $messages, array $categories): ?array
    {
        $apiKey = trim((string) config('services.gemini.key', env('GEMINI_API_KEY')));
        if ($apiKey === '') {
            Log::warning('QueryCategorizationService: GEMINI_API_KEY is not configured.');
            return null;
        }

        $categoryList = implode(', ', $categories);
        $queryTypes = 'Question (asking for information), Request (asking for action/service), Complaint (reporting a problem), Feedback (giving opinion), Greeting (hello/hi/salam), Other (cannot classify)';

        $queryListStr = $messages->values()
            ->map(fn($m, $i) => ($i + 1) . '. ' . str_replace(["\r", "\n"], ' ', $m->message))
            ->implode("\n");

        $prompt = "You are a query classifier for Pejabat Daerah Kulai portal.\n"
            . "Classify each numbered user message below. Do NOT include sentiment.\n"
            . "Return ONLY a valid JSON array of objects in the exact same order, with keys:\n"
            . "- \"topic\": one of [{$categoryList}]\n"
            . "- \"type\": one of [{$queryTypes}] (use only the single word before the bracket)\n"
            . "- \"intent\": short phrase max 6 words in English\n\n"
            . "No markdown fences, no commentary.\n"
            . "Example: [{\"topic\":\"Cleanliness\",\"type\":\"Complaint\",\"intent\":\"Report uncollected household waste\"}]\n\n"
            . $queryListStr;

        $model = trim((string) config('services.gemini.model', env('GEMINI_MODEL', 'gemini-3.8-flash')));
        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key={$apiKey}";
        $payload = [
            'contents' => [
                ['parts' => [['text' => $prompt]]],
            ],
        ];

        $maxAttempts = 2; // Initial attempt + 1 automatic retry
        for ($attempt = 1; $attempt <= $maxAttempts; $attempt++) {
            try {
                $response = Http::timeout(45)->withoutVerifying()->post($url, $payload);

                if (!$response->successful()) {
                    Log::warning("QueryCategorizationService attempt {$attempt} HTTP error", [
                        'status' => $response->status(),
                        'body' => mb_substr($response->body(), 0, 300),
                    ]);
                    continue;
                }

                $raw = $response->json()['candidates'][0]['content']['parts'][0]['text'] ?? '';
                $clean = trim(preg_replace('/```json|```/i', '', $raw));
                $decoded = json_decode($clean, true);

                if (is_array($decoded) && count($decoded) === $messages->count()) {
                    return $decoded;
                }

                Log::warning("QueryCategorizationService attempt {$attempt} invalid JSON payload", [
                    'expected' => $messages->count(),
                    'decoded_count' => is_array($decoded) ? count($decoded) : 'non-array',
                ]);
            } catch (\Throwable $e) {
                Log::warning("QueryCategorizationService attempt {$attempt} exception: " . $e->getMessage());
            }
        }

        return null;
    }

    private function normalizeTopic(string $topic, array $allowed): string
    {
        $trimmed = trim($topic);
        foreach ($allowed as $cat) {
            if (mb_strtolower($cat) === mb_strtolower($trimmed)) {
                return $cat;
            }
        }
        return 'Other';
    }

    private function normalizeType(string $type): string
    {
        $trimmed = trim($type);
        foreach (self::ALLOWED_TYPES as $allowed) {
            if (mb_strtolower($allowed) === mb_strtolower($trimmed)) {
                return $allowed;
            }
        }
        return 'Other';
    }
}
