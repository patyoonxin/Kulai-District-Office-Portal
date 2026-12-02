<?php

namespace App\Jobs;

use App\Events\EscalationInsightUpdated;
use App\Models\ChatConversation;
use App\Services\EscalationIntelligenceService;
use Illuminate\Contracts\Queue\ShouldBeUniqueUntilProcessing;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Background AI analysis of an escalated conversation.
 *
 * Runs on the queue (php artisan queue:work) so citizens never wait for
 * Gemini when sending a message. "Unique until processing" + a short
 * delay means a burst of messages produces ONE analysis, not one each.
 */
class AnalyseEscalation implements ShouldQueue, ShouldBeUniqueUntilProcessing
{
    use Queueable;

    public int $tries = 2;

    public int $uniqueFor = 120;

    public function __construct(public int $conversationId) {}

    public function uniqueId(): string
    {
        return (string) $this->conversationId;
    }

    public function handle(EscalationIntelligenceService $service): void
    {
        $conversation = ChatConversation::with('user:id,name')->find($this->conversationId);
        if (! $conversation) {
            return;
        }

        $before = $service->getInsight($conversation->id);
        $insight = $service->analyse($conversation);

        // Only notify admins when the analysis actually changed.
        if ($insight && ($insight['analysed_at'] ?? null) !== ($before['analysed_at'] ?? null)) {
            try {
                broadcast(new EscalationInsightUpdated($conversation->id, $insight));
            } catch (\Throwable $e) {
                report($e);
            }
        }
    }

    /**
     * Queue an analysis a few seconds from now (lets quick follow-up
     * messages arrive first). Never breaks the caller.
     */
    public static function queue(int $conversationId): void
    {
        try {
            static::dispatch($conversationId)->delay(now()->addSeconds(3));
        } catch (\Throwable $e) {
            report($e);
        }
    }
}
