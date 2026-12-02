<?php

namespace App\Services;

use App\Models\ChatConversation;
use App\Models\ChatMessage;
use App\Models\Complaint;
use App\Models\ComplaintCategory;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * AI-Powered Escalation Intelligence
 * ------------------------------------------------------------------
 * When a citizen is handed over from the AI chatbot to a human admin,
 * Gemini analyses the whole story (AI chatbot transcript + live chat)
 * and gives the admin:
 *
 *   1. Enquiry classification  — enquiry type, topic category, urgency
 *   2. Information extraction  — complaint reference, location, dates,
 *                                 requested action, key details
 *   3. Conversation summary    — short summary + suggested next step
 *
 * No database schema change: everything is kept in Laravel's cache
 * (CACHE_STORE=database → the existing `cache` table).
 *
 *   escalation:transcript:{conversationId}  chatbot hand-off transcript(s)
 *   escalation:insight:{conversationId}     latest AI analysis
 */
class EscalationIntelligenceService
{
    public const ENQUIRY_TYPES = [
        'Complaint Follow-up',
        'New Complaint / Report',
        'Information Request',
        'Account / Technical Issue',
        'Feedback / Suggestion',
        'Other',
    ];

    public const URGENCY_LEVELS = ['High', 'Medium', 'Low'];

    private const MAX_SESSIONS = 5;            // chatbot hand-offs kept per conversation
    private const MAX_TRANSCRIPT_MESSAGES = 40; // per hand-off
    private const MAX_LIVE_MESSAGES = 40;      // latest live-chat messages sent to Gemini
    private const MAX_MESSAGE_CHARS = 1000;

    /* ================================================================
     | Chatbot hand-off transcript
     * ================================================================ */

    /**
     * Save the AI chatbot conversation that happened before the hand-off.
     * Returns true when the transcript is new/changed (→ re-analyse).
     */
    public function storeTranscript(int $conversationId, array $messages): bool
    {
        $clean = collect($messages)
            ->filter(fn ($m) => is_array($m) && trim((string) ($m['text'] ?? '')) !== '')
            ->map(fn ($m) => [
                'sender' => ($m['sender'] ?? '') === 'user' ? 'user' : 'bot',
                'text' => mb_substr(trim((string) $m['text']), 0, self::MAX_MESSAGE_CHARS),
                'timestamp' => isset($m['timestamp']) ? (string) $m['timestamp'] : null,
            ])
            ->take(-self::MAX_TRANSCRIPT_MESSAGES)
            ->values()
            ->all();

        // Nothing useful unless the citizen actually typed something.
        if (! collect($clean)->contains('sender', 'user')) {
            return false;
        }

        $sessions = $this->getTranscriptSessions($conversationId);
        $hash = md5(json_encode($clean));

        if (! empty($sessions) && end($sessions)['hash'] === $hash) {
            return false; // same transcript already stored
        }

        $newSession = [
            'hash' => $hash,
            'received_at' => now()->toISOString(),
            'messages' => $clean,
        ];

        // The browser keeps one growing chatbot session. If the new transcript
        // starts with the same first message, it is the same session → replace it.
        $last = end($sessions);
        if ($last && ($last['messages'][0] ?? null) == ($clean[0] ?? null)) {
            $sessions[count($sessions) - 1] = $newSession;
        } else {
            $sessions[] = $newSession;
        }

        Cache::forever($this->transcriptKey($conversationId), array_slice($sessions, -self::MAX_SESSIONS));

        return true;
    }

    public function getTranscriptSessions(int $conversationId): array
    {
        return Cache::get($this->transcriptKey($conversationId), []);
    }

    /* ================================================================
     | Insight (AI analysis result)
     * ================================================================ */

    public function getInsight(int $conversationId): ?array
    {
        return Cache::get($this->insightKey($conversationId));
    }

    /** Insights for many conversations at once (admin inbox). */
    public function getInsights(array $conversationIds): array
    {
        if (empty($conversationIds)) {
            return [];
        }

        $keys = array_map(fn ($id) => $this->insightKey($id), $conversationIds);
        $values = Cache::many($keys);

        $result = [];
        foreach ($conversationIds as $i => $id) {
            $result[$id] = $values[$keys[$i]] ?? null;
        }

        return $result;
    }

    /** True when new messages / transcript arrived since the last analysis. */
    public function isStale(ChatConversation $conversation): bool
    {
        $insight = $this->getInsight($conversation->id);

        return ! $insight || ($insight['fingerprint'] ?? null) !== $this->fingerprint($conversation);
    }

    /**
     * Run the AI analysis (skipped when nothing changed, unless $force).
     * On failure the previous insight is kept and the error is recorded.
     */
    public function analyse(ChatConversation $conversation, bool $force = false): ?array
    {
        $fingerprint = $this->fingerprint($conversation);
        $previous = $this->getInsight($conversation->id);

        if (! $force && $previous && ($previous['fingerprint'] ?? null) === $fingerprint) {
            return $previous;
        }

        $sessions = $this->getTranscriptSessions($conversation->id);
        $liveMessages = $this->liveMessages($conversation->id);

        $hasCitizenText = collect($liveMessages)->contains(fn ($m) => $m->sender_id == $conversation->user_id)
            || ! empty($sessions);

        if (! $hasCitizenText) {
            return $previous; // nothing to analyse yet
        }

        try {
            $ai = $this->callGemini($this->buildPrompt($conversation, $sessions, $liveMessages));
            $insight = $this->normalise($ai, $conversation);
            $insight['status'] = 'ok';
            $insight['error'] = null;
        } catch (\Throwable $e) {
            Log::warning('Escalation analysis failed', [
                'conversation_id' => $conversation->id,
                'error' => $e->getMessage(),
            ]);

            $insight = $previous ?? ['status' => 'failed'];
            $insight['status'] = $previous ? 'stale' : 'failed';
            $insight['error'] = 'AI analysis is temporarily unavailable. Please try again.';
        }

        $insight['conversation_id'] = $conversation->id;
        $insight['fingerprint'] = $fingerprint;
        $insight['analysed_at'] = now()->toISOString();
        $insight['sources'] = [
            'chatbot_messages' => collect($sessions)->sum(fn ($s) => count($s['messages'])),
            'live_messages' => count($liveMessages),
        ];

        Cache::forever($this->insightKey($conversation->id), $insight);

        return $insight;
    }

    /* ================================================================
     | Internals
     * ================================================================ */

    private function liveMessages(int $conversationId)
    {
        return ChatMessage::with('sender:id,name,role')
            ->where('conversation_id', $conversationId)
            ->orderByDesc('id')
            ->limit(self::MAX_LIVE_MESSAGES)
            ->get()
            ->reverse()
            ->values();
    }

    /** Changes whenever a new live message or chatbot transcript arrives. */
    private function fingerprint(ChatConversation $conversation): string
    {
        $lastMessageId = ChatMessage::where('conversation_id', $conversation->id)->max('id') ?? 0;
        $sessions = $this->getTranscriptSessions($conversation->id);
        $transcriptHash = implode(',', array_column($sessions, 'hash'));

        return md5($lastMessageId.'|'.$transcriptHash);
    }

    private function categoryNames(): array
    {
        $names = ComplaintCategory::where('is_active', true)->orderBy('name')->pluck('name')->all();
        $names[] = 'General';

        return array_values(array_unique($names));
    }

    private function buildPrompt(ChatConversation $conversation, array $sessions, $liveMessages): string
    {
        $citizenName = $conversation->user?->name ?? 'Citizen';

        $transcriptText = '';
        foreach ($sessions as $i => $session) {
            $transcriptText .= "\n[AI chatbot session ".($i + 1).", handed over at {$session['received_at']}]\n";
            foreach ($session['messages'] as $m) {
                $who = $m['sender'] === 'user' ? 'CITIZEN' : 'AI CHATBOT';
                $transcriptText .= "{$who}: {$m['text']}\n";
            }
        }
        if ($transcriptText === '') {
            $transcriptText = "(no AI chatbot conversation before the hand-off)\n";
        }

        $liveText = '';
        foreach ($liveMessages as $m) {
            $isCitizen = $m->sender_id == $conversation->user_id;
            $who = $isCitizen ? 'CITIZEN' : 'ADMIN';
            $time = $m->created_at?->format('Y-m-d H:i');
            $liveText .= "[{$time}] {$who}: ".mb_substr($m->message, 0, self::MAX_MESSAGE_CHARS)."\n";
        }
        if ($liveText === '') {
            $liveText = "(no live chat messages yet)\n";
        }

        // Citizen's recent complaints, so "my lamp complaint" can be matched to a record.
        $complaintsText = Complaint::where('user_id', $conversation->user_id)
            ->latest()
            ->limit(5)
            ->get(['record_id', 'title', 'status', 'location', 'created_at'])
            ->map(fn ($c) => "- {$c->record_id} | {$c->title} | status: {$c->status} | location: {$c->location} | submitted: {$c->created_at?->format('Y-m-d')}")
            ->implode("\n") ?: '(none)';

        $types = implode(', ', self::ENQUIRY_TYPES);
        $categories = implode(', ', $this->categoryNames());
        $today = now()->format('Y-m-d');

        return <<<PROMPT
You are an escalation assistant for the Kulai District Office (Pejabat Daerah Kulai) citizen portal.
A citizen was handed over from the AI chatbot to a human administrator. Analyse the conversation
and prepare a briefing so the administrator understands the case immediately.

Today's date: {$today}
Citizen name: {$citizenName}

=== PART 1: AI CHATBOT CONVERSATION BEFORE HAND-OFF ===
{$transcriptText}
=== PART 2: LIVE CHAT WITH ADMINISTRATOR ===
{$liveText}
=== CITIZEN'S RECENT COMPLAINTS (from the database) ===
{$complaintsText}

Instructions:
- Focus on the citizen's MOST RECENT unresolved enquiry; older resolved topics are background only.
- The conversation may be in English or Malay. Write ALL output in English.
- enquiry_type: exactly one of: {$types}.
- category: exactly one of: {$categories}. Use "General" if none fits.
- urgency:
  High   = safety risk, health hazard, flooding, fallen tree/pole, exposed wires, emergency,
           or a citizen who is very distressed / repeatedly waiting with no response.
  Medium = a problem affecting daily life that needs action soon, or follow-up on a delayed case.
  Low    = general information request, feedback, or no action needed.
- Extract only facts the citizen actually stated. Use null (or an empty list) when not mentioned.
  Never invent locations, dates or reference numbers.
- complaint_reference: a complaint ID such as CMP-20260630-E9A5 if the citizen mentions it, OR the ID
  from the "recent complaints" list when the citizen clearly refers to that complaint
  (e.g. same issue / title / location). Otherwise null.
- summary: 2-3 sentences, neutral and factual, for the administrator.
- suggested_next_step: one short, practical action for the administrator.
PROMPT;
    }

    private function responseSchema(): array
    {
        return [
            'type' => 'OBJECT',
            'properties' => [
                'enquiry_type' => ['type' => 'STRING', 'enum' => self::ENQUIRY_TYPES],
                'category' => ['type' => 'STRING'],
                'urgency' => ['type' => 'STRING', 'enum' => self::URGENCY_LEVELS],
                'urgency_reason' => ['type' => 'STRING'],
                'language' => ['type' => 'STRING', 'description' => 'Language the citizen used, e.g. English, Malay, Mixed'],
                'summary' => ['type' => 'STRING'],
                'suggested_next_step' => ['type' => 'STRING'],
                'extracted' => [
                    'type' => 'OBJECT',
                    'properties' => [
                        'complaint_reference' => ['type' => 'STRING', 'nullable' => true],
                        'location' => ['type' => 'STRING', 'nullable' => true],
                        'incident_date' => ['type' => 'STRING', 'nullable' => true],
                        'requested_action' => ['type' => 'STRING', 'nullable' => true],
                        'key_details' => ['type' => 'ARRAY', 'items' => ['type' => 'STRING']],
                    ],
                    'required' => ['key_details'],
                ],
            ],
            'required' => ['enquiry_type', 'category', 'urgency', 'urgency_reason', 'summary', 'suggested_next_step', 'extracted'],
        ];
    }

    private function callGemini(string $prompt): array
    {
        $apiKey = config('services.gemini.key') ?: env('GEMINI_API_KEY');
        if (! $apiKey) {
            throw new \RuntimeException('GEMINI_API_KEY is not set.');
        }

        $model = env('GEMINI_ESCALATION_MODEL', 'gemini-2.5-flash');
        $url = "https://generativelanguage.googleapis.com/v1beta/models/{$model}:generateContent?key={$apiKey}";

        $payload = [
            'contents' => [['parts' => [['text' => $prompt]]]],
            'generationConfig' => [
                'temperature' => 0.2,
                'responseMimeType' => 'application/json',
                'responseSchema' => $this->responseSchema(),
            ],
        ];

        // Retry briefly on rate limit / overload.
        $attempts = 0;
        do {
            if ($attempts > 0) {
                sleep($attempts * 2);
            }
            $response = Http::timeout(30)->withoutVerifying()->post($url, $payload);
            $attempts++;
        } while (in_array($response->status(), [429, 503]) && $attempts <= 2);

        if (! $response->successful()) {
            throw new \RuntimeException('Gemini returned HTTP '.$response->status());
        }

        $text = $response->json('candidates.0.content.parts.0.text');
        $data = is_string($text) ? json_decode($text, true) : null;

        if (! is_array($data)) {
            throw new \RuntimeException('Gemini returned invalid JSON.');
        }

        return $data;
    }

    /** Validate Gemini's output and enrich it with real database records. */
    private function normalise(array $ai, ChatConversation $conversation): array
    {
        $pick = fn ($value, array $allowed, $default) => collect($allowed)
            ->first(fn ($a) => strcasecmp($a, trim((string) $value)) === 0) ?? $default;

        $extracted = is_array($ai['extracted'] ?? null) ? $ai['extracted'] : [];
        $clean = fn ($v) => (is_string($v) && trim($v) !== '' && strtolower(trim($v)) !== 'null') ? trim($v) : null;

        $insight = [
            'enquiry_type' => $pick($ai['enquiry_type'] ?? null, self::ENQUIRY_TYPES, 'Other'),
            'category' => $pick($ai['category'] ?? null, $this->categoryNames(), 'General'),
            'urgency' => $pick($ai['urgency'] ?? null, self::URGENCY_LEVELS, 'Medium'),
            'urgency_reason' => $clean($ai['urgency_reason'] ?? null),
            'language' => $clean($ai['language'] ?? null),
            'summary' => $clean($ai['summary'] ?? null) ?? 'No summary available.',
            'suggested_next_step' => $clean($ai['suggested_next_step'] ?? null),
            'extracted' => [
                'complaint_reference' => $clean($extracted['complaint_reference'] ?? null),
                'location' => $clean($extracted['location'] ?? null),
                'incident_date' => $clean($extracted['incident_date'] ?? null),
                'requested_action' => $clean($extracted['requested_action'] ?? null),
                'key_details' => array_values(array_filter(
                    array_map($clean, (array) ($extracted['key_details'] ?? [])),
                )),
            ],
            'related_complaint' => null,
        ];

        $insight['related_complaint'] = $this->findRelatedComplaint(
            $insight['extracted']['complaint_reference'],
            $conversation
        );

        return $insight;
    }

    /**
     * Cross-check the extracted reference against the complaints table.
     * Only the citizen's OWN complaints are linked.
     */
    private function findRelatedComplaint(?string $reference, ChatConversation $conversation): ?array
    {
        if (! $reference || ! preg_match('/CMP-\d{8}-[A-Z0-9]{4}/i', $reference, $m)) {
            return null;
        }

        $complaint = Complaint::where('record_id', strtoupper($m[0]))
            ->where('user_id', $conversation->user_id)
            ->first(['id', 'record_id', 'title', 'status', 'category', 'location', 'created_at']);

        return $complaint ? [
            'id' => $complaint->id,
            'record_id' => $complaint->record_id,
            'title' => $complaint->title,
            'status' => $complaint->status,
            'category' => $complaint->category,
            'location' => $complaint->location,
            'submitted_at' => $complaint->created_at?->toISOString(),
        ] : null;
    }

    private function transcriptKey(int $id): string
    {
        return "escalation:transcript:{$id}";
    }

    private function insightKey(int $id): string
    {
        return "escalation:insight:{$id}";
    }
}
