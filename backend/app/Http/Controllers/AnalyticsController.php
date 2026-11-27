<?php

namespace App\Http\Controllers;

use App\Models\ChatConversation;
use App\Models\ChatMessage;
use App\Models\Complaint;
use App\Models\ComplaintCategory;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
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
     * UC028: Export Analytics Report
     */
    public function export(Request $request): JsonResponse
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
        ]);

        $format = $validated['format'];
        $type = $validated['type'] ?? 'monthly';

        $reportResponse = $this->generate($request);
        $reportData = json_decode($reportResponse->getContent(), true);

        return response()->json([
            'status' => 'ready',
            'format' => $format,
            'report_type' => $type,
            'exported_at' => Carbon::now()->toDateTimeString(),
            'data' => $reportData,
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

        $messages = $userMessagesQuery->orderBy('created_at', 'desc')->get();
        $categoryKeywords = [
            'Kebersihan' => ['sampah', 'sarap', 'buang', 'kotor', 'waste', 'berbau', 'bersih'],
            'Infrastruktur' => ['jalan', 'rosak', 'longkang', 'banjir', 'lampu', 'tiang', 'parit'],
            'Fasiliti' => ['fasiliti', 'tandas', 'taman', 'padang', 'gelanggang', 'facility'],
            'Lesen' => ['lesen', 'license', 'renew', 'perniagaan', 'permit', 'business'],
            'Status Aduan' => ['status', 'semak', 'check', 'progress', 'update', 'tracker'],
            'Pertanyaan Am' => ['jumpa', 'pegawai', 'officer', 'waktu', 'hour', 'office', 'telefon', 'contact'],
            'Salam' => ['hello', 'hi', 'helo', 'hai', 'salam', 'selamat'],
        ];

        $grouped = [];
        foreach ($messages as $msg) {
            $msgLower = mb_strtolower($msg->message);
            $matched = 'Lain-lain';
            $maxScore = 0;

            foreach ($categoryKeywords as $topic => $keywords) {
                $score = 0;
                foreach ($keywords as $kw) {
                    if (str_contains($msgLower, $kw)) {
                        $score++;
                    }
                }
                if ($score > $maxScore) {
                    $maxScore = $score;
                    $matched = $topic;
                }
            }

            if (!isset($grouped[$matched])) {
                $grouped[$matched] = ['topic' => $matched, 'count' => 0, 'messages' => []];
            }
            $grouped[$matched]['count']++;
            if (count($grouped[$matched]['messages']) < 5 && !in_array($msg->message, $grouped[$matched]['messages'], true)) {
                $grouped[$matched]['messages'][] = $msg->message;
            }
        }

        uasort($grouped, fn($a, $b) => $b['count'] <=> $a['count']);
        $commonQuestions = array_values(array_map(fn($g) => [
            'topic' => $g['topic'],
            'count' => $g['count'],
            'pct' => $userMessages > 0 ? round(($g['count'] / $userMessages) * 100, 1) . '%' : '0%',
            'messages' => $g['messages'],
        ], $grouped));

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
            'common_questions' => $commonQuestions,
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

    private function resolveCategoryName(Complaint $complaint): string
    {
        if ($complaint->relationLoaded('category') && $complaint->getRelation('category')) {
            return $complaint->getRelation('category')->name;
        }

        return (string) ($complaint->getRawOriginal('category') ?: 'Uncategorized');
    }
}
