<?php

namespace App\Notifications;

use App\Models\Complaint;
use App\Models\ComplaintResponse;
use Illuminate\Notifications\Notification;

/**
 * ADP2 V2 — UC034 View Notifications.
 *
 * In-app (database) notification sent to the complaint owner when an
 * administrator adds a response. Portal only — no email/SMS.
 */
class ComplaintResponseAdded extends Notification
{
    public function __construct(
        public Complaint $complaint,
        public ComplaintResponse $response,
    ) {}

    public function via(object $notifiable): array
    {
        return ['database'];
    }

    public function toArray(object $notifiable): array
    {
        $ref = $this->complaint->record_id;

        return [
            'kind'         => 'response_added',
            'complaint_id' => $this->complaint->id,
            'record_id'    => $ref,
            'title'        => $this->complaint->title,
            'response_id'  => $this->response->id,
            'message'      => "You have received a new response for complaint #{$ref}.",
            'message_ms'   => "Anda telah menerima maklum balas baharu bagi aduan #{$ref}.",
        ];
    }
}
