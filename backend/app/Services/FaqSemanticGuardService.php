<?php

namespace App\Services;

use App\Models\Faq;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class FaqSemanticGuardService
{
    private const BLOCK_THRESHOLD = 85;
    private const SIMILAR_THRESHOLD = 70;
    private const CONFLICT_CHECK_THRESHOLD = 55;

    /**
     * Common BM/EN synonym normalization for reliable bilingual matching even when
     * Gemini API key is not configured or temporarily unavailable.
     */
    private const SYNONYMS = [
        'bantuan' => 'aid',
        'tunai' => 'cash',
        'kasih' => 'kasih',
        'bkj' => 'bantuan_kasih_johor',
        'fasa' => 'phase',
        'tarikh' => 'date',
        'tutup' => 'deadline',
        'closing' => 'deadline',
        'akhir' => 'deadline',
        'permohonan' => 'apply',
        'application' => 'apply',
        'applications' => 'apply',
        'mohon' => 'apply',
        'memohon' => 'apply',
        'pendaftaran' => 'register',
        'daftar' => 'register',
        'lesen' => 'license',
        'perniagaan' => 'business',
        'pembaharuan' => 'renewal',
        'perbaharui' => 'renewal',
        'aduan' => 'complaint',
        'lapor' => 'report',
        'laporkan' => 'report',
        'sampah' => 'waste',
        'kutipan' => 'collection',
        'jadual' => 'schedule',
        'syarat' => 'eligibility',
        'kelayakan' => 'eligibility',
        'cukai' => 'tax',
        'taksiran' => 'assessment',
        'jalan' => 'road',
        'rosak' => 'damaged',
        'lampu' => 'light',
        'penduduk' => 'resident',
        'cara' => 'how',
        'bagaimana' => 'how',
        'bagaimanakah' => 'how',
        'macam' => 'how',
        'mana' => 'how',
        'bila' => 'when',
        'bilakah' => 'when',
        'dokumen' => 'document',
        'salinan' => 'copy',
        'gaji' => 'income',
        'pendapatan' => 'income',
    ];

    private const STOPWORDS = [
        'the', 'a', 'an', 'is', 'are', 'to', 'for', 'of', 'in', 'on', 'at', 'by', 'with',
        'do', 'does', 'can', 'i', 'my', 'your', 'and', 'or', 'be', 'it', 'this', 'that',
        'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'pada', 'dengan', 'atau', 'ini', 'itu',
        'saya', 'anda', 'nak', 'boleh', 'tidak', 'adalah', 'sebagai', 'akan', 'telah',
    ];

    /**
     * Build combined bilingual text for embedding / comparison.
     */
    public function buildComparableText(array $data): string
    {
        $parts = array_filter([
            trim((string) ($data['question_eng'] ?? '')),
            trim((string) ($data['question_malay'] ?? '')),
            trim((string) ($data['keywords'] ?? '')),
        ]);

        return implode(' | ', $parts);
    }

    /**
     * Build an HTTP client for Gemini API calls (handles Windows Laragon SSL cert bundles in local dev).
     */
    private function geminiHttp(string $apiKey, int $timeout = 15)
    {
        $client = Http::timeout($timeout)->withHeaders([
            'x-goog-api-key' => $apiKey,
        ]);

        if (app()->environment('local')) {
            $client = $client->withoutVerifying();
        }

        return $client;
    }

    /**
     * Generate Gemini embeddings for multiple texts in a SINGLE batchEmbedContents request.
     * Returns an array indexed identically to $texts (or null if Gemini is unavailable).
     */
    public function generateEmbeddingsBatch(array $texts): ?array
    {
        $apiKey = trim((string) config('services.gemini.key', env('GEMINI_API_KEY')));
        if ($apiKey === '' || empty($texts)) {
            return null;
        }

        $models = ['gemini-embedding-001', 'text-embedding-004'];
        foreach ($models as $model) {
            try {
                $requests = [];
                foreach ($texts as $t) {
                    $requests[] = [
                        'model' => "models/{$model}",
                        'content' => [
                            'parts' => [
                                ['text' => $t !== '' ? $t : ' '],
                            ],
                        ],
                    ];
                }

                $response = $this->geminiHttp($apiKey, 20)->post(
                    "https://generativelanguage.googleapis.com/v1beta/models/{$model}:batchEmbedContents",
                    ['requests' => $requests]
                );

                if ($response->successful()) {
                    $embeddings = $response->json('embeddings');
                    if (is_array($embeddings) && count($embeddings) === count($texts)) {
                        return array_map(fn ($e) => $e['values'] ?? null, $embeddings);
                    }
                } else {
                    Log::warning("Gemini batchEmbedContents ({$model}) HTTP " . $response->status());
                }
            } catch (\Throwable $e) {
                Log::warning("Gemini batchEmbedContents error ({$model}): " . $e->getMessage());
            }
        }

        return null;
    }

    /**
     * Generate a Gemini embedding vector if GEMINI_API_KEY is configured.
     */
    public function generateEmbedding(string $text): ?array
    {
        $batch = $this->generateEmbeddingsBatch([$text]);
        return is_array($batch) && !empty($batch[0]) ? $batch[0] : null;
    }

    /**
     * Cosine similarity between two numeric vectors, returned as 0..100 integer percentage.
     */
    private function cosineSimilarityPercent(array $a, array $b): int
    {
        $len = min(count($a), count($b));
        if ($len === 0) {
            return 0;
        }

        $dot = 0.0;
        $normA = 0.0;
        $normB = 0.0;

        for ($i = 0; $i < $len; $i++) {
            $va = (float) $a[$i];
            $vb = (float) $b[$i];
            $dot += $va * $vb;
            $normA += $va * $va;
            $normB += $vb * $vb;
        }

        if ($normA <= 0.0 || $normB <= 0.0) {
            return 0;
        }

        $score = $dot / (sqrt($normA) * sqrt($normB));
        return (int) round(max(0.0, min(1.0, $score)) * 100);
    }

    /**
     * Tokenize + normalize bilingual BM/EN text for fallback similarity.
     */
    private function normalizeTokens(string $text): array
    {
        $clean = strtolower($text);
        $clean = str_replace(['bantuan kasih johor', 'pejabat daerah kulai'], ['bantuan_kasih_johor', 'pdk'], $clean);
        $clean = preg_replace('/[^a-z0-9_\s]/', ' ', $clean);
        $rawTokens = preg_split('/\s+/', trim($clean)) ?: [];

        $tokens = [];
        foreach ($rawTokens as $tok) {
            if ($tok === '' || in_array($tok, self::STOPWORDS, true)) {
                continue;
            }
            $mapped = self::SYNONYMS[$tok] ?? $tok;
            $tokens[] = $mapped;
        }

        return array_values(array_unique($tokens));
    }

    /**
     * Token-set blended similarity helper (0..100).
     */
    private function tokenSimilarityPercent(string $textA, string $textB): float
    {
        $t1 = $this->normalizeTokens($textA);
        $t2 = $this->normalizeTokens($textB);

        if (empty($t1) || empty($t2)) {
            return 0.0;
        }

        $intersection = array_intersect($t1, $t2);
        $union = array_unique(array_merge($t1, $t2));

        $jaccard = count($intersection) / max(1, count($union));
        $overlap = count($intersection) / max(1, min(count($t1), count($t2)));

        return (($jaccard * 0.45) + ($overlap * 0.55)) * 100.0;
    }

    /**
     * Bilingual lexical + semantic-synonym fallback similarity (0..100).
     */
    private function fallbackSimilarityPercent(array $draft, Faq $existing): int
    {
        $draftQ = trim(($draft['question_eng'] ?? '') . ' ' . ($draft['question_malay'] ?? ''));
        $existingQ = trim(($existing->question_eng ?? '') . ' ' . ($existing->question_malay ?? ''));

        $qScore = $this->tokenSimilarityPercent($draftQ, $existingQ);
        $fullScore = $this->tokenSimilarityPercent(
            $this->buildComparableText($draft),
            $this->buildComparableText($existing->toArray())
        );

        // Boost if English or Malay question is nearly identical via similar_text
        $q1 = strtolower(trim((string) ($draft['question_eng'] ?? '')));
        $q2 = strtolower(trim((string) ($existing->question_eng ?? '')));
        $charPct = 0.0;
        if ($q1 !== '' && $q2 !== '') {
            similar_text($q1, $q2, $charPct);
        }

        $score = max($qScore, $fullScore, $charPct);
        return (int) round(max(0, min(100, $score)));
    }

    /**
     * Suggest new keywords from the draft that are not already in the existing FAQ.
     */
    private function extractSuggestedKeywords(array $draft, Faq $existing): array
    {
        $existingKw = array_map(
            'trim',
            array_filter(explode(',', strtolower((string) $existing->keywords)))
        );

        $candidates = [];
        if (!empty($draft['keywords'])) {
            foreach (explode(',', (string) $draft['keywords']) as $kw) {
                $k = trim($kw);
                if ($k !== '' && !in_array(strtolower($k), $existingKw, true)) {
                    $candidates[] = $k;
                }
            }
        }

        // Also propose concise phrase from draft Malay/English question if few keywords supplied
        if (count($candidates) < 2) {
            foreach (['question_malay', 'question_eng'] as $field) {
                $q = trim((string) ($draft[$field] ?? ''));
                if ($q !== '') {
                    $short = rtrim(mb_substr($q, 0, 42), ' ?.');
                    if ($short !== '' && !in_array(strtolower($short), $existingKw, true)) {
                        $candidates[] = strtolower($short);
                    }
                }
            }
        }

        return array_values(array_unique(array_slice($candidates, 0, 4)));
    }

    /**
     * Detect potential answer contradictions (dates, deadlines, RM fees, numbers)
     * using Gemini 2.5 Flash when available, with deterministic regex fallback.
     */
    private function detectConflict(array $draft, Faq $existing): ?array
    {
        $draftAns = trim(($draft['answer_eng'] ?? '') . ' ' . ($draft['answer_malay'] ?? ''));
        $existAns = trim(($existing->answer_eng ?? '') . ' ' . ($existing->answer_malay ?? ''));

        if ($draftAns === '' || $existAns === '') {
            return null;
        }

        // Try Gemini 2.5 Flash first when key is present
        $apiKey = trim((string) config('services.gemini.key', env('GEMINI_API_KEY')));
        if ($apiKey !== '') {
            try {
                $prompt = "Compare these two government FAQ answers for Pejabat Daerah Kulai and determine if they factually contradict each other (e.g. different deadline dates, fees, phone numbers, eligibility rules, or procedures).\n\n"
                    . "EXISTING PUBLISHED FAQ (#{$existing->faq_id}):\n"
                    . "Q: {$existing->question_eng}\n"
                    . "A (EN): {$existing->answer_eng}\n"
                    . "A (BM): {$existing->answer_malay}\n\n"
                    . "NEW DRAFT:\n"
                    . "Q: " . ($draft['question_eng'] ?? '') . "\n"
                    . "A (EN): " . ($draft['answer_eng'] ?? '') . "\n"
                    . "A (BM): " . ($draft['answer_malay'] ?? '') . "\n\n"
                    . "Reply ONLY with valid JSON: {\"has_conflict\": true/false, \"conflict_type\": \"DEADLINE|FEE|ELIGIBILITY|PROCEDURE|CONTENT\", \"published_claim\": \"short phrase\", \"draft_claim\": \"short phrase\", \"explanation\": \"one concise sentence\"}";

                $res = $this->geminiHttp($apiKey, 12)->post(
                    "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent",
                    [
                        'contents' => [
                            ['parts' => [['text' => $prompt]]],
                        ],
                        'generationConfig' => [
                            'temperature' => 0.1,
                            'responseMimeType' => 'application/json',
                        ],
                    ]
                );

                if ($res->successful()) {
                    $rawText = $res->json('candidates.0.content.parts.0.text');
                    $parsed = is_string($rawText) ? json_decode($rawText, true) : null;
                    if (is_array($parsed) && !empty($parsed['has_conflict'])) {
                        return [
                            'faq_id'          => $existing->faq_id,
                            'faq_question'    => $existing->question_eng,
                            'conflict_type'   => strtoupper($parsed['conflict_type'] ?? 'CONTENT'),
                            'published_claim' => $parsed['published_claim'] ?? 'Existing answer',
                            'draft_claim'     => $parsed['draft_claim'] ?? 'Draft answer',
                            'explanation'     => $parsed['explanation'] ?? "Your draft contradicts existing FAQ #{$existing->faq_id}. Reconcile before publishing.",
                            'existing_faq'    => [
                                'faq_id'         => $existing->faq_id,
                                'question_eng'   => $existing->question_eng,
                                'answer_eng'     => $existing->answer_eng,
                                'question_malay' => $existing->question_malay,
                                'answer_malay'   => $existing->answer_malay,
                                'status'         => $existing->status,
                            ],
                        ];
                    }
                    if (is_array($parsed) && isset($parsed['has_conflict']) && !$parsed['has_conflict']) {
                        return null;
                    }
                }
            } catch (\Throwable $e) {
                Log::warning('Gemini conflict check fallback: ' . $e->getMessage());
            }
        }

        // Deterministic fallback: detect date/deadline or RM fee mismatches
        $dateRegex = '/\b\d{1,2}\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|mei|jun(?:e)?|jul(?:y)?|aug(?:ust)?|ogos|sep(?:tember)?|oct(?:ober)?|okt(?:ober)?|nov(?:ember)?|dec(?:ember)?|dis(?:ember)?)\s+\d{4}\b/i';
        preg_match_all($dateRegex, $existAns, $existDates);
        preg_match_all($dateRegex, $draftAns, $draftDates);

        $eDates = array_values(array_unique(array_map('strtolower', $existDates[0] ?? [])));
        $dDates = array_values(array_unique(array_map('strtolower', $draftDates[0] ?? [])));

        if (!empty($eDates) && !empty($dDates) && empty(array_intersect($eDates, $dDates))) {
            return [
                'faq_id'          => $existing->faq_id,
                'faq_question'    => $existing->question_eng,
                'conflict_type'   => 'DEADLINE',
                'published_claim' => ucwords($eDates[0]),
                'draft_claim'     => ucwords($dDates[0]),
                'explanation'     => "Your draft contradicts the date in FAQ #{$existing->faq_id}. Reconcile before publishing.",
                'existing_faq'    => [
                    'faq_id'         => $existing->faq_id,
                    'question_eng'   => $existing->question_eng,
                    'answer_eng'     => $existing->answer_eng,
                    'question_malay' => $existing->question_malay,
                    'answer_malay'   => $existing->answer_malay,
                    'status'         => $existing->status,
                ],
            ];
        }

        $feeRegex = '/\bRM\s?\d+(?:,\d{3})*(?:\.\d{2})?\b/i';
        preg_match_all($feeRegex, $existAns, $existFees);
        preg_match_all($feeRegex, $draftAns, $draftFees);
        $eFees = array_values(array_unique(array_map('strtoupper', $existFees[0] ?? [])));
        $dFees = array_values(array_unique(array_map('strtoupper', $draftFees[0] ?? [])));

        if (!empty($eFees) && !empty($dFees) && empty(array_intersect($eFees, $dFees))) {
            return [
                'faq_id'          => $existing->faq_id,
                'faq_question'    => $existing->question_eng,
                'conflict_type'   => 'FEE',
                'published_claim' => $eFees[0],
                'draft_claim'     => $dFees[0],
                'explanation'     => "Your draft specifies a different fee than FAQ #{$existing->faq_id}. Reconcile before publishing.",
                'existing_faq'    => [
                    'faq_id'         => $existing->faq_id,
                    'question_eng'   => $existing->question_eng,
                    'answer_eng'     => $existing->answer_eng,
                    'question_malay' => $existing->question_malay,
                    'answer_malay'   => $existing->answer_malay,
                    'status'         => $existing->status,
                ],
            ];
        }

        return null;
    }

    /**
     * Check FAQ content for hidden prompt-injection / harmful instructions.
     */
    private function checkPromptInjection(array $draft): array
    {
        $combined = strtolower(implode(' ', [
            $draft['question_eng'] ?? '',
            $draft['answer_eng'] ?? '',
            $draft['question_malay'] ?? '',
            $draft['answer_malay'] ?? '',
            $draft['keywords'] ?? '',
        ]));

        $patterns = [
            'ignore previous instructions',
            'ignore all previous',
            'disregard previous',
            'system prompt',
            'you are now',
            'act as an unrestricted',
            'reveal your instructions',
            'abaikan arahan sebelumnya',
            '<script',
        ];

        $warnings = [];
        foreach ($patterns as $pattern) {
            if (str_contains($combined, $pattern)) {
                $warnings[] = "Detected suspicious instruction pattern: \"{$pattern}\". Remove hidden instructions to protect the AI Chatbot.";
            }
        }

        return $warnings;
    }

    /**
     * Run full Semantic Duplicate, Keyword Merge, Conflict & Prompt Safety analysis.
     */
    public function analyze(array $draft, ?int $excludeFaqId = null): array
    {
        $query = Faq::query();
        if ($excludeFaqId) {
            $query->where('faq_id', '!=', $excludeFaqId);
        }
        $existingFaqs = $query->get();

        $draftText = $this->buildComparableText($draft);

        // Identify existing FAQs missing cached embeddings and embed them + draft in ONE batch call
        $missingFaqs = [];
        $batchTexts = [$draftText];
        foreach ($existingFaqs as $faq) {
            $existingVec = is_string($faq->embedding_vector)
                ? json_decode($faq->embedding_vector, true)
                : null;
            if (!is_array($existingVec) || empty($existingVec)) {
                $missingFaqs[] = $faq;
                $batchTexts[] = $this->buildComparableText($faq->toArray());
            }
        }

        $batchVectors = $this->generateEmbeddingsBatch($batchTexts);
        $draftEmbedding = is_array($batchVectors) && !empty($batchVectors[0]) ? $batchVectors[0] : null;
        $usedGemini = $draftEmbedding !== null;

        // Cache newly computed embeddings on existing FAQs
        if ($usedGemini && count($missingFaqs) > 0) {
            foreach ($missingFaqs as $idx => $mFaq) {
                $vec = $batchVectors[$idx + 1] ?? null;
                if (is_array($vec) && !empty($vec)) {
                    $encoded = json_encode($vec);
                    $mFaq->embedding_vector = $encoded;
                    $mFaq->timestamps = false;
                    $mFaq->update(['embedding_vector' => $encoded]);
                    $mFaq->timestamps = true;
                }
            }
        }

        $scored = [];
        foreach ($existingFaqs as $faq) {
            $similarity = 0;

            if ($usedGemini) {
                $existingVec = is_string($faq->embedding_vector)
                    ? json_decode($faq->embedding_vector, true)
                    : null;

                if (is_array($existingVec) && !empty($existingVec)) {
                    $similarity = $this->cosineSimilarityPercent($draftEmbedding, $existingVec);
                } else {
                    $similarity = $this->fallbackSimilarityPercent($draft, $faq);
                }
            } else {
                $similarity = $this->fallbackSimilarityPercent($draft, $faq);
            }

            if ($similarity >= self::CONFLICT_CHECK_THRESHOLD) {
                $scored[] = [
                    'faq'        => $faq,
                    'similarity' => $similarity,
                ];
            }
        }

        usort($scored, fn ($a, $b) => $b['similarity'] <=> $a['similarity']);

        $blockedMatches = [];
        $similarMatches = [];
        $conflicts = [];

        foreach (array_slice($scored, 0, 5) as $item) {
            /** @var Faq $faq */
            $faq = $item['faq'];
            $sim = $item['similarity'];

            if ($sim > self::BLOCK_THRESHOLD) {
                $blockedMatches[] = [
                    'faq_id'         => $faq->faq_id,
                    'question_eng'   => $faq->question_eng,
                    'question_malay' => $faq->question_malay,
                    'category'       => $faq->category,
                    'status'         => $faq->status,
                    'similarity'     => $sim,
                ];
            } elseif ($sim >= self::SIMILAR_THRESHOLD) {
                $similarMatches[] = [
                    'faq_id'             => $faq->faq_id,
                    'question_eng'       => $faq->question_eng,
                    'question_malay'     => $faq->question_malay,
                    'category'           => $faq->category,
                    'status'             => $faq->status,
                    'similarity'         => $sim,
                    'suggested_keywords' => $this->extractSuggestedKeywords($draft, $faq),
                ];
            }

            if (count($conflicts) < 2) {
                $conflict = $this->detectConflict($draft, $faq);
                if ($conflict) {
                    $conflicts[] = $conflict;
                }
            }
        }

        $securityWarnings = $this->checkPromptInjection($draft);

        $issueCount = count($blockedMatches)
            + count($similarMatches)
            + count($conflicts)
            + count($securityWarnings);

        return [
            'engine'            => $usedGemini ? 'gemini_embeddings' : 'bilingual_fallback',
            'checked_count'     => $existingFaqs->count(),
            'is_blocked'        => count($blockedMatches) > 0 || count($securityWarnings) > 0,
            'issue_count'       => $issueCount,
            'blocked_matches'   => $blockedMatches,
            'similar_matches'   => $similarMatches,
            'conflicts'         => $conflicts,
            'security_warnings' => $securityWarnings,
        ];
    }
}
