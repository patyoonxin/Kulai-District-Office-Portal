<?php

namespace App\Services;

use App\Models\ChatConversation;
use App\Models\ChatMessage;
use App\Models\Complaint;
use App\Models\ComplaintCategory;
use Carbon\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class AiReportAgentService
{
    public const KULAI_ZONES = [
        'Senai',
        'Kulai Town',
        'Saleng',
        'Indahpura',
        'Bukit Batu',
        'Sedenak',
    ];

    public function __construct(
        private readonly QueryCategorizationService $categorizationService
    ) {
    }

    /**
     * Execute an agentic natural-language report request using Gemini Function Calling.
     * Tools: get_complaint_metrics, get_hotspot_zones, get_chatbot_topics (NO sentiment).
     */
    public function generateReport(string $prompt): array
    {
        $apiKey = trim((string) config('services.gemini.key', env('GEMINI_API_KEY')));
        $toolsExecuted = [];
        $collectedData = [
            'complaint_metrics' => null,
            'hotspot_zones' => null,
            'chatbot_topics' => null,
        ];

        $aiNarrative = null;
        $aiFallbackUsed = false;

        if ($apiKey !== '') {
            $aiNarrative = $this->runGeminiFunctionCallingLoop($apiKey, $prompt, $toolsExecuted, $collectedData);
        }

        if (empty($toolsExecuted)) {
            $aiFallbackUsed = true;
            $this->runDeterministicTools($prompt, $toolsExecuted, $collectedData);
        }

        if (!is_array($aiNarrative)) {
            $aiFallbackUsed = true;
            $aiNarrative = $this->buildFallbackNarrative($prompt, $collectedData);
        }

        return [
            'prompt' => $prompt,
            'title' => $aiNarrative['title'] ?? 'Kulai District Office Analytical Report',
            'executive_summary' => $aiNarrative['executive_summary'] ?? '',
            'key_findings' => array_values($aiNarrative['key_findings'] ?? []),
            'recommended_actions' => array_values($aiNarrative['recommended_actions'] ?? []),
            'action_plan' => array_values($aiNarrative['action_plan'] ?? $this->buildFallbackActionPlan($collectedData)),
            'tools_executed' => $toolsExecuted,
            'data' => $collectedData,
            'ai_fallback' => $aiFallbackUsed,
            'generated_at' => Carbon::now()->toDateTimeString(),
        ];
    }

    /**
     * Tool 1: get_complaint_metrics(category, months, start_date, end_date)
     */
    public function getComplaintMetrics(?string $category = null, ?int $months = null, ?string $startDate = null, ?string $endDate = null): array
    {
        [$from, $to] = $this->resolveDateWindow($months, $startDate, $endDate);

        $query = Complaint::with('category')
            ->whereBetween('created_at', [$from, $to]);

        if (!empty($category)) {
            $matchedCat = $this->findCategoryByNameOrSynonym($category);
            $query->where(function ($q) use ($category, $matchedCat) {
                if ($matchedCat) {
                    $q->where('category_id', $matchedCat->id)
                        ->orWhereRaw('LOWER(category) = ?', [mb_strtolower($matchedCat->name)]);
                } else {
                    $q->whereRaw('LOWER(category) LIKE ?', ['%' . mb_strtolower(trim($category)) . '%']);
                }
            });
        }

        $complaints = $query->get();
        $total = $complaints->count();
        $resolved = $complaints->where('status', 'Resolved')->count();
        $inProgress = $complaints->where('status', 'In Progress')->count();
        $pending = $complaints->where('status', 'Pending')->count();
        $rejected = $complaints->where('status', 'Rejected')->count();

        $byCategory = [];
        foreach ($complaints as $c) {
            $catName = $this->resolveCategoryName($c);
            $byCategory[$catName] = ($byCategory[$catName] ?? 0) + 1;
        }
        arsort($byCategory);

        return [
            'period' => [
                'from' => $from->toDateString(),
                'to' => $to->toDateString(),
                'months' => $months,
                'category_filter' => $category ?: 'All',
            ],
            'total' => $total,
            'resolved' => $resolved,
            'in_progress' => $inProgress,
            'pending' => $pending,
            'rejected' => $rejected,
            'resolution_rate' => $total > 0 ? round(($resolved / $total) * 100, 1) : 0.0,
            'by_category' => $byCategory,
        ];
    }

    /**
     * Tool 2: get_hotspot_zones(category, months, start_date, end_date)
     */
    public function getHotspotZones(?string $category = null, ?int $months = null, ?string $startDate = null, ?string $endDate = null): array
    {
        [$from, $to] = $this->resolveDateWindow($months, $startDate, $endDate);

        $query = Complaint::with('category')
            ->whereBetween('created_at', [$from, $to]);

        if (!empty($category)) {
            $matchedCat = $this->findCategoryByNameOrSynonym($category);
            $query->where(function ($q) use ($category, $matchedCat) {
                if ($matchedCat) {
                    $q->where('category_id', $matchedCat->id)
                        ->orWhereRaw('LOWER(category) = ?', [mb_strtolower($matchedCat->name)]);
                } else {
                    $q->whereRaw('LOWER(category) LIKE ?', ['%' . mb_strtolower(trim($category)) . '%']);
                }
            });
        }

        $complaints = $query->get();
        $total = $complaints->count();

        $grouped = [];
        foreach (self::KULAI_ZONES as $z) {
            $grouped[$z] = [
                'zone' => $z,
                'count' => 0,
                'resolved' => 0,
                'categories' => [],
            ];
        }

        foreach ($complaints as $c) {
            $zone = self::normalizeZoneName($c->location);
            if (!isset($grouped[$zone])) {
                $grouped[$zone] = [
                    'zone' => $zone,
                    'count' => 0,
                    'resolved' => 0,
                    'categories' => [],
                ];
            }
            $grouped[$zone]['count']++;
            if ($c->status === 'Resolved') {
                $grouped[$zone]['resolved']++;
            }
            $catName = $this->resolveCategoryName($c);
            $grouped[$zone]['categories'][$catName] = ($grouped[$zone]['categories'][$catName] ?? 0) + 1;
        }

        uasort($grouped, fn($a, $b) => $b['count'] <=> $a['count']);

        $maxCount = !empty($grouped) ? max(array_column($grouped, 'count')) : 0;
        $zones = [];
        $rank = 1;
        foreach ($grouped as $g) {
            arsort($g['categories']);
            $dominant = array_key_first($g['categories']) ?? 'None';
            $sharePct = $total > 0 ? round(($g['count'] / $total) * 100, 1) : 0.0;
            $ratio = $maxCount > 0 ? ($g['count'] / $maxCount) : 0;
            $density = $g['count'] === 0
                ? 'Low'
                : ($ratio >= 0.67 ? 'High' : ($ratio >= 0.34 ? 'Medium' : 'Low'));

            $zones[] = [
                'rank' => $rank++,
                'zone' => $g['zone'],
                'count' => $g['count'],
                'share_pct' => $sharePct,
                'dominant_category' => $dominant,
                'density' => $density,
                'resolved' => $g['resolved'],
                'resolution_rate' => $g['count'] > 0 ? round(($g['resolved'] / $g['count']) * 100, 1) : 0.0,
            ];
        }

        return [
            'period' => [
                'from' => $from->toDateString(),
                'to' => $to->toDateString(),
                'category_filter' => $category ?: 'All',
            ],
            'total_complaints' => $total,
            'zones' => $zones,
        ];
    }

    /**
     * Tool 3: get_chatbot_topics(months) - strictly no sentiment
     */
    public function getChatbotTopics(?int $months = null): array
    {
        [$from, $to] = $this->resolveDateWindow($months, null, null);

        $totalConversations = ChatConversation::whereBetween('created_at', [$from, $to])->count();
        $totalMessages = ChatMessage::whereBetween('created_at', [$from, $to])->count();
        $userMessages = ChatMessage::whereBetween('created_at', [$from, $to])
            ->whereHas('sender', fn($q) => $q->where('role', 'user'))
            ->count();

        $topics = $this->categorizationService->getPersistedTopicBreakdown($from, $to);

        $typeCounts = ChatMessage::whereBetween('created_at', [$from, $to])
            ->whereHas('sender', fn($q) => $q->where('role', 'user'))
            ->whereNotNull('ai_type')
            ->selectRaw('ai_type, COUNT(*) as total')
            ->groupBy('ai_type')
            ->pluck('total', 'ai_type')
            ->toArray();

        return [
            'period' => [
                'from' => $from->toDateString(),
                'to' => $to->toDateString(),
                'months' => $months,
            ],
            'total_conversations' => $totalConversations,
            'total_messages' => $totalMessages,
            'user_messages' => $userMessages,
            'topics' => $topics,
            'by_type' => $typeCounts,
        ];
    }

    public static function normalizeZoneName(?string $location): string
    {
        $raw = trim((string) $location);
        if ($raw === '') {
            return 'Unspecified';
        }

        $lower = mb_strtolower($raw);
        $zoneMatchers = [
            'Senai' => ['senai'],
            'Kulai Town' => ['kulai town', 'bandar kulai', 'pekan kulai', 'kulaijaya'],
            'Saleng' => ['saleng'],
            'Indahpura' => ['indahpura', 'indah pura'],
            'Bukit Batu' => ['bukit batu'],
            'Sedenak' => ['sedenak'],
        ];

        foreach ($zoneMatchers as $zone => $needles) {
            foreach ($needles as $needle) {
                if (str_contains($lower, $needle)) {
                    return $zone;
                }
            }
        }

        if (str_contains($lower, 'kulai')) {
            return 'Kulai Town';
        }

        return $raw;
    }

    private function runGeminiFunctionCallingLoop(string $apiKey, string $prompt, array &$toolsExecuted, array &$collectedData): ?array
    {
        $model = trim((string) config('services.gemini.model', env('GEMINI_MODEL', 'gemini-3.8-flash')));
        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key={$apiKey}";

        $toolDeclarations = [[
            'functionDeclarations' => [
                [
                    'name' => 'get_complaint_metrics',
                    'description' => 'Retrieve complaint counts, resolution rate, status breakdown, and category counts for Pejabat Daerah Kulai.',
                    'parameters' => [
                        'type' => 'OBJECT',
                        'properties' => [
                            'category' => ['type' => 'STRING', 'description' => 'Optional category name (e.g. Cleanliness, Infrastructure, Public Facilities, Business Licensing, Public Safety).'],
                            'months' => ['type' => 'INTEGER', 'description' => 'Number of past months (3, 6, or 12).'],
                            'start_date' => ['type' => 'STRING', 'description' => 'Optional YYYY-MM-DD start date.'],
                            'end_date' => ['type' => 'STRING', 'description' => 'Optional YYYY-MM-DD end date.'],
                        ],
                    ],
                ],
                [
                    'name' => 'get_hotspot_zones',
                    'description' => 'Retrieve ranked Kulai district complaint hotspot zones with complaint count, share percentage, dominant category, and density level.',
                    'parameters' => [
                        'type' => 'OBJECT',
                        'properties' => [
                            'category' => ['type' => 'STRING', 'description' => 'Optional category name filter.'],
                            'months' => ['type' => 'INTEGER', 'description' => 'Number of past months (3, 6, or 12).'],
                            'start_date' => ['type' => 'STRING', 'description' => 'Optional YYYY-MM-DD start date.'],
                            'end_date' => ['type' => 'STRING', 'description' => 'Optional YYYY-MM-DD end date.'],
                        ],
                    ],
                ],
                [
                    'name' => 'get_chatbot_topics',
                    'description' => 'Retrieve chatbot conversation counts, persisted AI query topics, and query type distribution (no sentiment).',
                    'parameters' => [
                        'type' => 'OBJECT',
                        'properties' => [
                            'months' => ['type' => 'INTEGER', 'description' => 'Number of past months (3, 6, or 12).'],
                        ],
                    ],
                ],
            ],
        ]];

        $systemInstruction = "You are the Kulai District Office (Pejabat Daerah Kulai) Analytics Report Agent.\n"
            . "Always call the appropriate database tool(s) first to retrieve live figures before writing the report.\n"
            . "Never invent numbers and NEVER mention or perform sentiment analysis.\n"
            . "Write strictly in formal administrative English.\n"
            . "Once you have all tool outputs, respond ONLY with a valid JSON object (no markdown) with exact keys:\n"
            . '{"title":"...","executive_summary":"...","key_findings":["..."],"recommended_actions":["..."],"action_plan":[{"priority":"High|Medium|Low","action":"...","unit":"...","timeline":"...","outcome":"..."}]}';

        $contents = [[
            'role' => 'user',
            'parts' => [['text' => $prompt]],
        ]];

        try {
            for ($step = 0; $step < 4; $step++) {
                $response = Http::timeout(25)->withoutVerifying()->post($url, [
                    'systemInstruction' => ['parts' => [['text' => $systemInstruction]]],
                    'contents' => $contents,
                    'tools' => $toolDeclarations,
                ]);

                if (!$response->successful()) {
                    Log::warning('AiReportAgentService Gemini HTTP error', [
                        'status' => $response->status(),
                        'body' => mb_substr($response->body(), 0, 300),
                    ]);
                    return null;
                }

                $parts = $response->json()['candidates'][0]['content']['parts'] ?? [];
                $functionCalls = array_values(array_filter($parts, fn($p) => isset($p['functionCall'])));

                if (!empty($functionCalls)) {
                    $contents[] = ['role' => 'model', 'parts' => $parts];
                    $responseParts = [];

                    foreach ($functionCalls as $fcPart) {
                        $name = $fcPart['functionCall']['name'] ?? '';
                        $args = $fcPart['functionCall']['args'] ?? [];
                        $result = $this->executeTool($name, $args, $toolsExecuted, $collectedData);

                        $responseParts[] = [
                            'functionResponse' => [
                                'name' => $name,
                                'response' => ['result' => $result],
                            ],
                        ];
                    }

                    $contents[] = ['role' => 'user', 'parts' => $responseParts];
                    continue;
                }

                $textPart = '';
                foreach ($parts as $p) {
                    if (isset($p['text'])) {
                        $textPart .= $p['text'];
                    }
                }

                $clean = trim(preg_replace('/```json|```/i', '', $textPart));
                $decoded = json_decode($clean, true);
                if (is_array($decoded) && isset($decoded['title'])) {
                    return $decoded;
                }

                return null;
            }
        } catch (\Throwable $e) {
            Log::warning('AiReportAgentService exception: ' . $e->getMessage());
        }

        return null;
    }

    private function executeTool(string $name, array $args, array &$toolsExecuted, array &$collectedData): array
    {
        $category = isset($args['category']) && $args['category'] !== '' ? (string) $args['category'] : null;
        $months = isset($args['months']) && is_numeric($args['months']) ? (int) $args['months'] : null;
        $startDate = isset($args['start_date']) ? (string) $args['start_date'] : null;
        $endDate = isset($args['end_date']) ? (string) $args['end_date'] : null;

        $result = match ($name) {
            'get_complaint_metrics' => $this->getComplaintMetrics($category, $months, $startDate, $endDate),
            'get_hotspot_zones' => $this->getHotspotZones($category, $months, $startDate, $endDate),
            'get_chatbot_topics' => $this->getChatbotTopics($months),
            default => ['error' => "Unknown tool: {$name}"],
        };

        if ($name === 'get_complaint_metrics') {
            $collectedData['complaint_metrics'] = $result;
        } elseif ($name === 'get_hotspot_zones') {
            $collectedData['hotspot_zones'] = $result;
        } elseif ($name === 'get_chatbot_topics') {
            $collectedData['chatbot_topics'] = $result;
        }

        $toolsExecuted[] = [
            'tool' => $name,
            'args' => array_filter([
                'category' => $category,
                'months' => $months,
                'start_date' => $startDate,
                'end_date' => $endDate,
            ], fn($v) => $v !== null),
        ];

        return $result;
    }

    private function runDeterministicTools(string $prompt, array &$toolsExecuted, array &$collectedData): void
    {
        $lower = mb_strtolower($prompt);
        $months = str_contains($lower, '12') || str_contains($lower, 'year') || str_contains($lower, 'tahun') ? 12
            : (str_contains($lower, '3') ? 3 : 6);

        $category = null;
        $dbCategories = ComplaintCategory::where('is_active', true)->get();
        foreach ($dbCategories as $cat) {
            if (str_contains($lower, mb_strtolower($cat->name))) {
                $category = $cat->name;
                break;
            }
            $syns = is_string($cat->synonyms) ? (json_decode($cat->synonyms, true) ?? []) : ($cat->synonyms ?? []);
            foreach ($syns as $syn) {
                $synClean = mb_strtolower(trim((string) $syn));
                if ($synClean !== '' && str_contains($lower, $synClean)) {
                    $category = $cat->name;
                    break 2;
                }
            }
        }

        if (!$category) {
            $aliasMap = [
                'Business Licensing' => ['licence', 'license', 'lesen', 'permit', 'licensing'],
                'Cleanliness' => ['clean', 'kebersihan', 'sampah', 'waste', 'rubbish', 'trash'],
                'Infrastructure' => ['infra', 'road', 'pothole', 'jalan', 'longkang', 'drain', 'flood', 'banjir', 'street light', 'lampu'],
                'Public Facilities' => ['facilit', 'fasiliti', 'park', 'taman', 'toilet', 'tandas', 'hall', 'dewan'],
                'Public Safety' => ['safety', 'keselamatan', 'theft', 'kecurian', 'security', 'curi'],
            ];
            foreach ($aliasMap as $official => $keywords) {
                foreach ($keywords as $kw) {
                    if (str_contains($lower, $kw)) {
                        $category = $official;
                        break 2;
                    }
                }
            }
        }

        $wantsChatbot = str_contains($lower, 'chatbot') || str_contains($lower, 'topic') || str_contains($lower, 'intent') || str_contains($lower, 'query');
        $wantsHotspot = str_contains($lower, 'hotspot') || str_contains($lower, 'zone') || str_contains($lower, 'area') || str_contains($lower, 'kawasan');

        if ($wantsChatbot && !$wantsHotspot && !str_contains($lower, 'complaint')) {
            $this->executeTool('get_chatbot_topics', ['months' => $months], $toolsExecuted, $collectedData);
            return;
        }

        $this->executeTool('get_complaint_metrics', ['category' => $category, 'months' => $months], $toolsExecuted, $collectedData);
        if ($wantsHotspot || !$wantsChatbot) {
            $this->executeTool('get_hotspot_zones', ['category' => $category, 'months' => $months], $toolsExecuted, $collectedData);
        }
        if ($wantsChatbot) {
            $this->executeTool('get_chatbot_topics', ['months' => $months], $toolsExecuted, $collectedData);
        }
    }

    private function buildFallbackNarrative(string $prompt, array $data): array
    {
        $findings = [];
        $actions = [];

        if (!empty($data['complaint_metrics'])) {
            $m = $data['complaint_metrics'];
            $findings[] = "A total of {$m['total']} complaints were recorded ({$m['period']['from']} to {$m['period']['to']}) with a {$m['resolution_rate']}% resolution rate ({$m['resolved']} resolved, {$m['in_progress']} in progress, {$m['pending']} pending).";
            if ($m['pending'] > 0) {
                $actions[] = "Prioritise review of the {$m['pending']} pending complaints to improve district response turnaround.";
            }
        }

        if (!empty($data['hotspot_zones']['zones'])) {
            $top = $data['hotspot_zones']['zones'][0];
            if (($top['count'] ?? 0) > 0) {
                $findings[] = "{$top['zone']} recorded the highest complaint concentration with {$top['count']} cases ({$top['share_pct']}% share), predominantly under {$top['dominant_category']}.";
                $actions[] = "Coordinate targeted field inspections in {$top['zone']} focusing on {$top['dominant_category']}.";
            }
        }

        if (!empty($data['chatbot_topics'])) {
            $cb = $data['chatbot_topics'];
            $topTopic = $cb['topics'][0]['topic'] ?? 'None';
            $findings[] = "The portal chatbot logged {$cb['total_conversations']} conversations and {$cb['user_messages']} user messages, with {$topTopic} as the most frequent topic.";
            $actions[] = "Expand official FAQ guidance under {$topTopic} to address recurring public inquiries.";
        }

        if (empty($findings)) {
            $findings[] = 'No matching database records were found for the specified reporting criteria.';
        }
        if (empty($actions)) {
            $actions[] = 'Maintain routine monitoring and reassess incoming records in the next reporting cycle.';
        }

        return [
            'title' => 'Kulai District Office Analytical Report',
            'executive_summary' => "Official summary compiled from Kulai District Office portal records for request: \"{$prompt}\".",
            'key_findings' => $findings,
            'recommended_actions' => $actions,
            'action_plan' => $this->buildFallbackActionPlan($data),
        ];
    }

    private function buildFallbackActionPlan(array $data): array
    {
        $plan = [];

        if (!empty($data['complaint_metrics']) && ($data['complaint_metrics']['pending'] ?? 0) > 0) {
            $pending = $data['complaint_metrics']['pending'];
            $plan[] = [
                'priority' => 'High',
                'action' => "Audit and assign all {$pending} pending complaints to respective field officers.",
                'unit' => 'Complaint Management Unit',
                'timeline' => 'Within 7 Days',
                'outcome' => 'Reduce unresolved backlog and improve response SLA.',
            ];
        }

        if (!empty($data['hotspot_zones']['zones'])) {
            $top = $data['hotspot_zones']['zones'][0];
            if (($top['count'] ?? 0) > 0) {
                $cat = $top['dominant_category'] ?? 'General';
                $unit = match ($cat) {
                    'Cleanliness' => 'Public Health & Sanitation Unit',
                    'Infrastructure' => 'Engineering & Infrastructure Unit',
                    'Public Facilities' => 'Public Facilities Maintenance Unit',
                    'Business Licensing' => 'Licensing & Enforcement Unit',
                    'Public Safety' => 'District Safety & Monitoring Unit',
                    default => 'District Operations Unit',
                };
                $plan[] = [
                    'priority' => 'High',
                    'action' => "Conduct targeted field inspection in {$top['zone']} focusing on {$cat} ({$top['count']} cases).",
                    'unit' => $unit,
                    'timeline' => 'Within 14 Days',
                    'outcome' => "Lower complaint concentration in {$top['zone']}.",
                ];
            }
        }

        if (!empty($data['chatbot_topics']['topics'])) {
            $topTopic = $data['chatbot_topics']['topics'][0]['topic'] ?? 'General';
            $topCount = $data['chatbot_topics']['topics'][0]['count'] ?? 0;
            $plan[] = [
                'priority' => 'Medium',
                'action' => "Publish updated FAQ articles and self-service guides for {$topTopic} ({$topCount} recurring queries).",
                'unit' => 'Digital Services & ICT Unit',
                'timeline' => 'Within 14 Days',
                'outcome' => 'Increase first-contact resolution via portal chatbot.',
            ];
        }

        $plan[] = [
            'priority' => 'Low',
            'action' => 'Review monthly KPI trends and resolution rates during the district management briefing.',
            'unit' => 'District Administration Office',
            'timeline' => 'Monthly Cycle',
            'outcome' => 'Sustained service delivery accountability across all zones.',
        ];

        return $plan;
    }

    private function findCategoryByNameOrSynonym(string $term): ?ComplaintCategory
    {
        $needle = mb_strtolower(trim($term));
        $categories = ComplaintCategory::all();
        foreach ($categories as $cat) {
            if (mb_strtolower($cat->name) === $needle) {
                return $cat;
            }
            $syns = is_string($cat->synonyms) ? (json_decode($cat->synonyms, true) ?? []) : ($cat->synonyms ?? []);
            foreach ($syns as $syn) {
                if (mb_strtolower(trim((string) $syn)) === $needle) {
                    return $cat;
                }
            }
        }
        return null;
    }

    private function resolveDateWindow(?int $months, ?string $startDate, ?string $endDate): array
    {
        if ($startDate && $endDate) {
            return [
                Carbon::parse($startDate)->startOfDay(),
                Carbon::parse($endDate)->endOfDay(),
            ];
        }

        $windowMonths = in_array($months, [3, 6, 12], true) ? $months : 6;
        return [
            Carbon::now()->subMonths($windowMonths - 1)->startOfMonth(),
            Carbon::now()->endOfDay(),
        ];
    }

    private function resolveCategoryName(Complaint $complaint): string
    {
        if ($complaint->relationLoaded('category') && $complaint->getRelation('category')) {
            return $complaint->getRelation('category')->name;
        }
        return (string) ($complaint->getRawOriginal('category') ?: 'Uncategorized');
    }
}
