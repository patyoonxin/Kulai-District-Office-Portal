<?php

namespace App\Http\Controllers;

use App\Events\EscalationInsightUpdated;
use App\Jobs\AnalyseEscalation;
use App\Models\ChatConversation;
use App\Services\EscalationIntelligenceService;
use Illuminate\Http\Request;

/**
 * AI-Powered Escalation Intelligence endpoints.
 *
 *   POST /api/conversations/{id}/handoff           citizen  — send AI chatbot transcript
 *   GET  /api/admin/conversations/{id}/insights    admin    — read analysis + transcript
 *   POST /api/admin/conversations/{id}/insights    admin    — (re)analyse now
 */
class EscalationController extends Controller
{
    public function __construct(private EscalationIntelligenceService $service) {}

    /**
     * Citizen moved from the AI chatbot to a live agent: store the chatbot
     * conversation so it can be included in the escalation summary.
     */
    public function handoff(Request $request, $id)
    {
        $request->validate([
            'messages' => 'required|array|max:200',
            'messages.*.sender' => 'required|string|in:user,bot',
            'messages.*.text' => 'required|string|max:5000',
            'messages.*.timestamp' => 'nullable|string|max:64',
        ]);

        $conversation = ChatConversation::findOrFail($id);

        // A citizen may only attach a transcript to their OWN conversation.
        if ((int) $conversation->user_id !== (int) $request->user()->id) {
            return response()->json(['message' => 'Forbidden.'], 403);
        }

        $changed = $this->service->storeTranscript($conversation->id, $request->input('messages'));

        if ($changed) {
            AnalyseEscalation::queue($conversation->id);
        }

        return response()->json([
            'message' => $changed ? 'Hand-off transcript received' : 'Transcript unchanged',
            'stored' => $changed,
        ]);
    }

    /** Admin: current analysis + the chatbot transcript before hand-off. */
    public function show($id)
    {
        $conversation = ChatConversation::findOrFail($id);
        $insight = $this->service->getInsight($conversation->id);

        return response()->json([
            'conversation_id' => $conversation->id,
            'insight' => $this->publicInsight($insight),
            'is_stale' => $this->service->isStale($conversation),
            'transcript' => $this->service->getTranscriptSessions($conversation->id),
        ]);
    }

    /**
     * Admin: analyse immediately (used when the queue worker is not running,
     * or when the admin presses "Re-analyse").
     */
    public function refresh(Request $request, $id)
    {
        $conversation = ChatConversation::with('user:id,name')->findOrFail($id);
        $insight = $this->service->analyse($conversation, (bool) $request->boolean('force'));

        if ($insight) {
            try {
                broadcast(new EscalationInsightUpdated($conversation->id, $insight));
            } catch (\Throwable $e) {
                report($e);
            }
        }

        return response()->json([
            'conversation_id' => $conversation->id,
            'insight' => $this->publicInsight($insight),
            'is_stale' => false,
            'transcript' => $this->service->getTranscriptSessions($conversation->id),
        ]);
    }

    private function publicInsight(?array $insight): ?array
    {
        if ($insight) {
            unset($insight['fingerprint']);
        }

        return $insight;
    }
}
