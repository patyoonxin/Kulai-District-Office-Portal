<?php

namespace App\Http\Controllers;

use App\Models\ChatConversation;
use App\Models\ChatMessage;
use App\Models\Complaint;
use App\Models\ComplaintCategory;
use App\Models\User;
use App\Services\AiReportAgentService;
use App\Services\QueryCategorizationService;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;

class AnalyticsController extends Controller
{
    private const KULAI_ZONES = [
        'Senai',
        'Kulai Town',
        'Saleng',
        'Indahpura',
        'Bukit Batu',
        'Sedenak',
    ];

    public function __construct(
        private readonly QueryCategorizationService $categorizationService,
        private readonly AiReportAgentService $reportAgentService
    ) {
    }
    /**
     * UC027: Generate Analytics Report
     *
     * Supports backend filters (months / start_date + end_date, category_id / category, zone)
     * and separates output payloads by report type:
     *   - monthly : filtered complaint metrics, trends, and rows
     *   - chatbot : chatbot conversations, messages, daily sessions, and common topics
     *   - full    : combined complaint and chatbot datasets
     */
    public function generate(Request $request): JsonResponse
    {
        $validated = $this->validateFilters($request);
        $type = $validated['type'] ?? 'monthly';
        [$from, $to, $monthsCount] = $this->resolveDateRange($validated);

        $payload = [
            'report_type' => $type,
            'generated_at' => Carbon::now()->toDateTimeString(),
            'filters' => [
                'months' => $validated['months'] ?? null,
                'start_date' => $from?->toDateString(),
                'end_date' => $to?->toDateString(),
                'category_id' => $validated['category_id'] ?? null,
                'category' => $validated['category'] ?? null,
                'zone' => $validated['zone'] ?? null,
            ],
        ];

        if ($type === 'monthly' || $type === 'full') {
            $complaints = $this->fetchFilteredComplaints($validated, $from, $to);
            $payload = array_merge(
                $payload,
                $this->compileComplaintDataset($complaints, $to, $monthsCount)
            );
        }

        if ($type === 'chatbot' || $type === 'full') {
            $payload['chatbot'] = $this->compileChatbotDataset($from, $to);
        }

        return response()->json($payload);
    }

    /**
     * UC028: Export Analytics Report (JSON metadata or real server-side PDF download)
     */
    public function export(Request $request): JsonResponse|Response
    {
        $validated = $request->validate([
            'format' => ['required', 'in:csv,pdf'],
            'type' => ['nullable', 'in:monthly,chatbot,full'],
            'months' => ['nullable', 'integer', 'in:3,6,12'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'category_id' => ['nullable', 'integer', 'exists:complaint_categories,id'],
            'category' => ['nullable', 'string', 'max:100'],
            'zone' => ['nullable', 'string', 'max:100'],
            'download' => ['nullable', 'boolean'],
        ]);

        $format = $validated['format'];
        $type = $validated['type'] ?? 'monthly';

        $reportResponse = $this->generate($request);
        $reportData = json_decode($reportResponse->getContent(), true);

        if ($format === 'pdf' && ($request->boolean('download') || $request->header('Accept') === 'application/pdf')) {
            $titles = [
                'monthly' => 'Monthly Complaint Analytics Report',
                'chatbot' => 'Chatbot Interaction Analytics Report',
                'full' => 'Comprehensive District Portal Analytics Report',
            ];

            $rows = $reportData['rows'] ?? [];
            $priorityQueue = array_slice(array_values(array_filter(
                $rows,
                fn($r) => in_array($r['status'] ?? '', ['Pending', 'In Progress'], true)
            )), 0, 8);

            $scopeLabel = $this->formatScopeLabel($validated);
            $summaryText = match ($type) {
                'chatbot' => sprintf(
                    'Official chatbot analytics report for Kulai District Office covering %s. A total of %d conversations and %d messages (%d citizen queries) were recorded, categorised using persisted AI topic classification.',
                    $scopeLabel,
                    $reportData['chatbot']['total_conversations'] ?? 0,
                    $reportData['chatbot']['total_messages'] ?? 0,
                    $reportData['chatbot']['user_messages'] ?? 0
                ),
                'full' => sprintf(
                    'Comprehensive portal performance report for Kulai District Office (%s), consolidating %d public complaints (%s%% resolution rate) alongside %d chatbot conversations and persisted topic insights.',
                    $scopeLabel,
                    $reportData['summary']['total'] ?? 0,
                    $reportData['summary']['resolution_rate'] ?? 0,
                    $reportData['chatbot']['total_conversations'] ?? 0
                ),
                default => sprintf(
                    'Official monthly complaint analytics report for Kulai District Office (%s). A total of %d complaints were recorded with a %s%% resolution rate (%d resolved, %d in progress, %d pending).',
                    $scopeLabel,
                    $reportData['summary']['total'] ?? 0,
                    $reportData['summary']['resolution_rate'] ?? 0,
                    $reportData['summary']['resolved'] ?? 0,
                    $reportData['summary']['in_progress'] ?? 0,
                    $reportData['summary']['pending'] ?? 0
                ),
            };

            $standardActionPlan = [];
            if (($reportData['summary']['pending'] ?? 0) > 0) {
                $standardActionPlan[] = [
                    'priority' => 'High',
                    'action' => 'Review and assign ' . $reportData['summary']['pending'] . ' pending complaint(s) to relevant district officers.',
                    'unit' => 'Complaint Management Unit',
                    'timeline' => 'Within 7 Days',
                    'outcome' => 'Reduce unresolved backlog and meet response targets.',
                ];
            }
            if (!empty($reportData['hotspots'][0]) && ($reportData['hotspots'][0]['count'] ?? 0) > 0) {
                $topZ = $reportData['hotspots'][0];
                $standardActionPlan[] = [
                    'priority' => 'High',
                    'action' => "Schedule targeted field inspection in {$topZ['zone']} addressing {$topZ['dominant_category']} ({$topZ['count']} complaints).",
                    'unit' => 'District Operations Unit',
                    'timeline' => 'Within 14 Days',
                    'outcome' => "Lower complaint concentration in {$topZ['zone']}.",
                ];
            }
            if (!empty($reportData['chatbot']['common_questions'][0])) {
                $topT = $reportData['chatbot']['common_questions'][0];
                $standardActionPlan[] = [
                    'priority' => 'Medium',
                    'action' => "Update portal FAQ guidance for recurring topic: {$topT['topic']} ({$topT['count']} citizen queries).",
                    'unit' => 'Digital Services & ICT Unit',
                    'timeline' => 'Within 14 Days',
                    'outcome' => 'Improve citizen self-service resolution rate.',
                ];
            }

            $pdfData = [
                'logo_base64' => $this->getJataLogoBase64(),
                'doc_ref' => 'PDK/ANL/' . Carbon::now()->format('Y/md-His'),
                'prepared_by' => $request->user()?->name ?? 'Portal Administrator',
                'report_scope' => $scopeLabel,
                'title' => $titles[$type] ?? 'Official Analytics Report',
                'generated_at' => Carbon::now()->format('d M Y, h:i A'),
                'executive_summary' => $summaryText,
                'complaint_metrics' => $reportData['summary'] ?? null,
                'by_status' => $reportData['by_status'] ?? null,
                'resolution_by_category' => $reportData['resolution_by_category'] ?? null,
                'monthly_breakdown' => $reportData['monthly_breakdown'] ?? null,
                'hotspot_zones' => isset($reportData['hotspots']) ? ['zones' => $reportData['hotspots']] : null,
                'chatbot_topics' => isset($reportData['chatbot']) ? [
                    'total_conversations' => $reportData['chatbot']['total_conversations'] ?? 0,
                    'total_messages' => $reportData['chatbot']['total_messages'] ?? 0,
                    'user_messages' => $reportData['chatbot']['user_messages'] ?? 0,
                    'topics' => $reportData['chatbot']['common_questions'] ?? [],
                ] : null,
                'priority_queue' => $priorityQueue,
                'action_plan' => $standardActionPlan,
                'rows' => array_slice($rows, 0, 40),
            ];

            $filename = str_replace(' ', '_', $pdfData['title']) . '_' . Carbon::now()->format('Y-m-d') . '.pdf';

            if (class_exists(Pdf::class)) {
                return Pdf::loadView('reports.analytics_pdf', $pdfData)
                    ->setPaper('a4', 'portrait')
                    ->download($filename);
            }

            return response(view('reports.analytics_pdf', $pdfData)->render(), 200, [
                'Content-Type' => 'text/html; charset=UTF-8',
            ]);
        }

        return response()->json([
            'status' => 'ready',
            'format' => $format,
            'report_type' => $type,
            'exported_at' => Carbon::now()->toDateTimeString(),
            'data' => $reportData,
        ]);
    }

    /**
     * Agentic AI Report Assistant preview endpoint (Gemini Function Calling, no sentiment).
     */
    public function aiReport(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'prompt' => ['required', 'string', 'min:3', 'max:600'],
        ]);

        $report = $this->reportAgentService->generateReport($validated['prompt']);

        return response()->json($report);
    }

    /**
     * Official server-side PDF generation for the Agentic AI Report Assistant.
     */
    public function aiReportPdf(Request $request): Response|JsonResponse
    {
        $validated = $request->validate([
            'prompt' => ['nullable', 'string', 'min:3', 'max:600'],
            'report' => ['nullable', 'array'],
        ]);

        $report = $validated['report'] ?? null;
        if (!is_array($report) || empty($report['title'])) {
            if (empty($validated['prompt'])) {
                return response()->json([
                    'message' => 'A prompt or pre-generated report payload is required.',
                ], 422);
            }
            $report = $this->reportAgentService->generateReport($validated['prompt']);
        }

        // Enrich AI PDF with live category resolution & unresolved priority queue
        $allComplaints = Complaint::with('category')->orderBy('created_at', 'desc')->get();
        $resByCat = [];
        foreach ($allComplaints as $c) {
            $catName = $this->resolveCategoryName($c);
            if (!isset($resByCat[$catName])) {
                $resByCat[$catName] = ['total' => 0, 'resolved' => 0, 'rate' => 0];
            }
            $resByCat[$catName]['total']++;
            if ($c->status === 'Resolved') {
                $resByCat[$catName]['resolved']++;
            }
        }
        foreach ($resByCat as $catName => $s) {
            $resByCat[$catName]['rate'] = $s['total'] > 0 ? round(($s['resolved'] / $s['total']) * 100, 1) : 0;
        }

        $priorityQueue = $allComplaints
            ->filter(fn($c) => in_array($c->status, ['Pending', 'In Progress'], true))
            ->sortBy('created_at')
            ->take(6)
            ->map(fn($c) => [
                'record_id' => $c->record_id,
                'title' => $c->title,
                'category' => $this->resolveCategoryName($c),
                'zone' => $this->normalizeZoneName($c->location),
                'status' => $c->status,
                'created_at' => $c->created_at?->format('d M Y'),
            ])
            ->values()
            ->toArray();

        $pdfData = [
            'logo_base64' => $this->getJataLogoBase64(),
            'doc_ref' => 'PDK/AI-RPT/' . Carbon::now()->format('Y/md-His'),
            'prepared_by' => $request->user()?->name ?? 'Portal Administrator',
            'report_scope' => 'AI-Assisted Analytical Request',
            'title' => $report['title'] ?? 'Pejabat Daerah Kulai Analytical Report',
            'prompt' => $report['prompt'] ?? ($validated['prompt'] ?? ''),
            'generated_at' => Carbon::now()->format('d M Y, h:i A'),
            'executive_summary' => $report['executive_summary'] ?? '',
            'key_findings' => $report['key_findings'] ?? [],
            'recommended_actions' => $report['recommended_actions'] ?? [],
            'action_plan' => $report['action_plan'] ?? [],
            'tools_executed' => $report['tools_executed'] ?? [],
            'complaint_metrics' => $report['data']['complaint_metrics'] ?? null,
            'hotspot_zones' => $report['data']['hotspot_zones'] ?? null,
            'chatbot_topics' => $report['data']['chatbot_topics'] ?? null,
            'resolution_by_category' => !empty($report['data']['complaint_metrics']) ? $resByCat : null,
            'priority_queue' => !empty($report['data']['complaint_metrics']) ? $priorityQueue : [],
        ];

        $filename = 'PDK_Official_AI_Report_' . Carbon::now()->format('Y-m-d_His') . '.pdf';

        if (class_exists(Pdf::class)) {
            return Pdf::loadView('reports.analytics_pdf', $pdfData)
                ->setPaper('a4', 'portrait')
                ->download($filename);
        }

        return response(view('reports.analytics_pdf', $pdfData)->render(), 200, [
            'Content-Type' => 'text/html; charset=UTF-8',
        ]);
    }

    /**
     * Quick filtered summary stats for the analytics dashboard metrics cards.
     */
    public function summary(Request $request): JsonResponse
    {
        $validated = $this->validateFilters($request);
        [$from, $to] = $this->resolveDateRange($validated);
        $complaints = $this->fetchFilteredComplaints($validated, $from, $to);

        $total = $complaints->count();
        $resolved = $complaints->where('status', 'Resolved')->count();
        $inProgress = $complaints->where('status', 'In Progress')->count();
        $pending = $complaints->where('status', 'Pending')->count();
        $rejected = $complaints->where('status', 'Rejected')->count();

        return response()->json([
            'total' => $total,
            'resolved' => $resolved,
            'in_progress' => $inProgress,
            'pending' => $pending,
            'rejected' => $rejected,
            'resolution_rate' => $total > 0 ? round(($resolved / $total) * 100, 1) : 0,
        ]);
    }

    /**
     * Kulai District Complaint Hotspots ranked by zone.
     */
    public function hotspots(Request $request): JsonResponse
    {
        $validated = $this->validateFilters($request);
        [$from, $to] = $this->resolveDateRange($validated);
        $complaints = $this->fetchFilteredComplaints($validated, $from, $to);

        return response()->json([
            'generated_at' => Carbon::now()->toDateTimeString(),
            'total_complaints' => $complaints->count(),
            'filters' => [
                'months' => $validated['months'] ?? null,
                'start_date' => $from?->toDateString(),
                'end_date' => $to?->toDateString(),
                'category_id' => $validated['category_id'] ?? null,
                'category' => $validated['category'] ?? null,
                'zone' => $validated['zone'] ?? null,
            ],
            'hotspots' => $this->compileHotspots($complaints),
        ]);
    }

    private function validateFilters(Request $request): array
    {
        return $request->validate([
            'type' => ['nullable', 'in:monthly,chatbot,full'],
            'months' => ['nullable', 'integer', 'in:3,6,12'],
            'start_date' => ['nullable', 'date'],
            'end_date' => ['nullable', 'date', 'after_or_equal:start_date'],
            'category_id' => ['nullable', 'integer', 'exists:complaint_categories,id'],
            'category' => ['nullable', 'string', 'max:100'],
            'zone' => ['nullable', 'string', 'max:100'],
        ]);
    }

    private function resolveDateRange(array $validated): array
    {
        if (!empty($validated['start_date']) || !empty($validated['end_date'])) {
            $from = !empty($validated['start_date'])
                ? Carbon::parse($validated['start_date'])->startOfDay()
                : Carbon::now()->subMonths(12)->startOfDay();
            $to = !empty($validated['end_date'])
                ? Carbon::parse($validated['end_date'])->endOfDay()
                : Carbon::now()->endOfDay();
            $monthsCount = max(1, min(12, (int) $from->diffInMonths($to) + 1));

            return [$from, $to, $monthsCount];
        }

        if (!empty($validated['months'])) {
            $months = (int) $validated['months'];

            return [
                Carbon::now()->subMonths($months - 1)->startOfMonth(),
                Carbon::now()->endOfDay(),
                $months,
            ];
        }

        return [null, null, 12];
    }

    private function fetchFilteredComplaints(array $validated, ?Carbon $from, ?Carbon $to): Collection
    {
        /** @var Builder $query */
        $query = Complaint::with(['user', 'category']);

        if ($from && $to) {
            $query->whereBetween('created_at', [$from, $to]);
        }

        if (!empty($validated['category_id'])) {
            $catModel = ComplaintCategory::find($validated['category_id']);
            $query->where(function ($q) use ($validated, $catModel) {
                $q->where('category_id', $validated['category_id']);
                if ($catModel) {
                    $q->orWhere(function ($legacy) use ($catModel) {
                        $legacy->whereNull('category_id')
                            ->whereRaw('LOWER(category) = ?', [mb_strtolower($catModel->name)]);
                    });
                }
            });
        } elseif (!empty($validated['category'])) {
            $catName = trim($validated['category']);
            $catModel = ComplaintCategory::whereRaw('LOWER(name) = ?', [mb_strtolower($catName)])->first();
            $query->where(function ($q) use ($catName, $catModel) {
                if ($catModel) {
                    $q->where('category_id', $catModel->id);
                }
                $q->orWhereRaw('LOWER(category) = ?', [mb_strtolower($catName)]);
            });
        }

        $complaints = $query->orderBy('created_at', 'desc')->get();

        if (!empty($validated['zone'])) {
            $targetZone = mb_strtolower(trim($validated['zone']));
            $complaints = $complaints->filter(function (Complaint $c) use ($targetZone) {
                $normalized = mb_strtolower($this->normalizeZoneName($c->location));
                $raw = mb_strtolower((string) $c->location);
                return $normalized === $targetZone || str_contains($raw, $targetZone);
            })->values();
        }

        return $complaints;
    }

    private function compileComplaintDataset(Collection $complaints, ?Carbon $to, int $monthsCount): array
    {
        $total = $complaints->count();
        $resolved = $complaints->where('status', 'Resolved')->count();
        $inProgress = $complaints->where('status', 'In Progress')->count();
        $pending = $complaints->where('status', 'Pending')->count();
        $rejected = $complaints->where('status', 'Rejected')->count();
        $resolutionRate = $total > 0 ? round(($resolved / $total) * 100, 1) : 0;

        $byStatus = [
            'Pending' => $pending,
            'In Progress' => $inProgress,
            'Resolved' => $resolved,
            'Rejected' => $rejected,
        ];

        $byCategory = [];
        $resolutionByCategory = [];

        foreach ($complaints as $complaint) {
            $catName = $this->resolveCategoryName($complaint);
            $byCategory[$catName] = ($byCategory[$catName] ?? 0) + 1;

            if (!isset($resolutionByCategory[$catName])) {
                $resolutionByCategory[$catName] = [
                    'total' => 0,
                    'resolved' => 0,
                    'rate' => 0,
                ];
            }

            $resolutionByCategory[$catName]['total']++;
            if ($complaint->status === 'Resolved') {
                $resolutionByCategory[$catName]['resolved']++;
            }
        }

        arsort($byCategory);
        foreach ($resolutionByCategory as $catName => $stats) {
            $resolutionByCategory[$catName]['rate'] = $stats['total'] > 0
                ? round(($stats['resolved'] / $stats['total']) * 100, 1)
                : 0;
        }

        $anchorEnd = $to ? $to->copy()->startOfMonth() : Carbon::now()->startOfMonth();
        $monthly = [];
        for ($i = $monthsCount - 1; $i >= 0; $i--) {
            $month = $anchorEnd->copy()->subMonths($i);
            $ym = $month->format('Y-m');
            $monthComplaints = $complaints->filter(
                fn($c) => $c->created_at && Carbon::parse($c->created_at)->format('Y-m') === $ym
            );
            $monthly[] = [
                'month' => $month->format('M Y'),
                'count' => $monthComplaints->count(),
                'received' => $monthComplaints->count(),
                'resolved' => $monthComplaints->where('status', 'Resolved')->count(),
            ];
        }

        $totalUsers = User::where('role', 'user')->count();
        $newUsersThisMonth = User::where('role', 'user')
            ->whereMonth('created_at', Carbon::now()->month)
            ->whereYear('created_at', Carbon::now()->year)
            ->count();

        $rows = $complaints->take(100)->map(fn(Complaint $c) => [
            'record_id' => $c->record_id,
            'title' => $c->title,
            'category' => $this->resolveCategoryName($c),
            'category_id' => $c->category_id,
            'status' => $c->status,
            'location' => $c->location,
            'zone' => $this->normalizeZoneName($c->location),
            'user_name' => $c->user?->name ?? '-',
            'created_at' => $c->created_at?->format('d M Y'),
            'updated_at' => $c->updated_at?->format('d M Y'),
        ])->values()->toArray();

        return [
            'summary' => [
                'total' => $total,
                'resolved' => $resolved,
                'in_progress' => $inProgress,
                'pending' => $pending,
                'rejected' => $rejected,
                'resolution_rate' => $resolutionRate,
                'total_users' => $totalUsers,
                'new_users_month' => $newUsersThisMonth,
            ],
            'by_status' => $byStatus,
            'by_category' => $byCategory,
            'monthly_breakdown' => $monthly,
            'resolution_by_category' => $resolutionByCategory,
            'hotspots' => $this->compileHotspots($complaints),
            'rows' => $rows,
        ];
    }

    private function compileChatbotDataset(?Carbon $from, ?Carbon $to): array
    {
        $convQuery = ChatConversation::query();
        $msgQuery = ChatMessage::query();

        if ($from && $to) {
            $convQuery->whereBetween('created_at', [$from, $to]);
            $msgQuery->whereBetween('created_at', [$from, $to]);
        }

        $totalConversations = (clone $convQuery)->count();
        $totalMessages = (clone $msgQuery)->count();
        $userMessagesQuery = (clone $msgQuery)->whereHas('sender', fn($q) => $q->where('role', 'user'));
        $userMessages = (clone $userMessagesQuery)->count();
        $adminReplies = (clone $msgQuery)->whereHas('sender', fn($q) => $q->where('role', 'admin'))->count();

        $dailySessions = [];
        for ($i = 29; $i >= 0; $i--) {
            $date = Carbon::now()->subDays($i);
            $count = ChatConversation::whereDate('created_at', $date->toDateString())->count();
            $dailySessions[] = [
                'day' => $date->format('d/m'),
                'sessions' => $count,
            ];
        }

        return [
            'total_conversations' => $totalConversations,
            'total_messages' => $totalMessages,
            'user_messages' => $userMessages,
            'admin_replies' => $adminReplies,
            'stats' => [
                'open' => (clone $convQuery)->where('status', 'open')->count(),
                'closed' => (clone $convQuery)->where('status', 'closed')->count(),
                'pending' => (clone $convQuery)->where('status', 'pending')->count(),
            ],
            'daily_sessions' => $dailySessions,
            'common_questions' => $this->categorizationService->getPersistedTopicBreakdown($from, $to),
        ];
    }

    private function compileHotspots(Collection $complaints): array
    {
        $total = $complaints->count();
        $grouped = [];

        foreach (self::KULAI_ZONES as $zone) {
            $grouped[$zone] = [
                'zone' => $zone,
                'count' => 0,
                'resolved' => 0,
                'categories' => [],
            ];
        }

        foreach ($complaints as $complaint) {
            $zone = $this->normalizeZoneName($complaint->location);
            if (!isset($grouped[$zone])) {
                $grouped[$zone] = [
                    'zone' => $zone,
                    'count' => 0,
                    'resolved' => 0,
                    'categories' => [],
                ];
            }
            $grouped[$zone]['count']++;
            if ($complaint->status === 'Resolved') {
                $grouped[$zone]['resolved']++;
            }
            $catName = $this->resolveCategoryName($complaint);
            $grouped[$zone]['categories'][$catName] = ($grouped[$zone]['categories'][$catName] ?? 0) + 1;
        }

        uasort($grouped, fn($a, $b) => $b['count'] <=> $a['count']);

        $maxCount = !empty($grouped) ? max(array_column($grouped, 'count')) : 0;
        $hotspots = [];
        $rank = 1;

        foreach ($grouped as $g) {
            arsort($g['categories']);
            $dominant = array_key_first($g['categories']) ?? 'None';
            $sharePct = $total > 0 ? round(($g['count'] / $total) * 100, 1) : 0.0;
            $ratio = $maxCount > 0 ? ($g['count'] / $maxCount) : 0;
            $density = $g['count'] === 0
                ? 'Low'
                : ($ratio >= 0.67 ? 'High' : ($ratio >= 0.34 ? 'Medium' : 'Low'));

            $hotspots[] = [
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

        return $hotspots;
    }

    private function normalizeZoneName(?string $location): string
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

    private function getJataLogoBase64(): ?string
    {
        $candidates = [
            base_path('../portal_pejabat_daerah_kulai/src/image/logo.png'),
            public_path('images/jata-johor.png'),
            public_path('logo.png'),
        ];

        foreach ($candidates as $path) {
            if (is_file($path) && is_readable($path)) {
                $mime = mime_content_type($path) ?: 'image/png';
                return 'data:' . $mime . ';base64,' . base64_encode(file_get_contents($path));
            }
        }

        return null;
    }

    private function formatScopeLabel(array $validated): string
    {
        $parts = [];
        if (!empty($validated['start_date']) || !empty($validated['end_date'])) {
            $parts[] = ($validated['start_date'] ?? 'Start') . ' to ' . ($validated['end_date'] ?? 'Present');
        } elseif (!empty($validated['months'])) {
            $parts[] = 'Last ' . $validated['months'] . ' Months';
        } else {
            $parts[] = 'All Time';
        }
        if (!empty($validated['zone'])) {
            $parts[] = 'Zone: ' . $validated['zone'];
        }
        if (!empty($validated['category_id'])) {
            $cat = ComplaintCategory::find($validated['category_id']);
            if ($cat) {
                $parts[] = 'Category: ' . $cat->name;
            }
        }
        return implode(' | ', $parts);
    }

    private function resolveCategoryName(Complaint $complaint): string
    {
        if ($complaint->relationLoaded('category') && $complaint->getRelation('category')) {
            return $complaint->getRelation('category')->name;
        }

        return (string) ($complaint->getRawOriginal('category') ?: 'Uncategorized');
    }
}
