<?php

namespace App\Notifications;

use App\Models\Complaint;
use Illuminate\Notifications\Notification;

/**
 * ADP2 V2 — UC034 View Notifications.
 *
 * In-app (database) notification sent to the complaint owner when an
 * administrator changes the complaint's status. Portal only — no email/SMS.
 */
class ComplaintStatusUpdated extends Notification
{
    private const STATUS_MS = [
        'Pending'     => 'Belum Diproses',
        'In Progress' => 'Dalam Tindakan',
        'Resolved'    => 'Selesai',
        'Rejected'    => 'Ditolak',
    ];

    public function __construct(
        public Complaint $complaint,
        public string $oldStatus,
        public string $newStatus,
    ) {}

    public function via(object $notifiable): array
    {
        return ['database'];
    }

    public function toArray(object $notifiable): array
    {
        $ref = $this->complaint->record_id;
        $statusMs = self::STATUS_MS[$this->newStatus] ?? $this->newStatus;

        return [
            'kind'         => 'status_updated',
            'complaint_id' => $this->complaint->id,
            'record_id'    => $ref,
            'title'        => $this->complaint->title,
            'old_status'   => $this->oldStatus,
            'new_status'   => $this->newStatus,
            'message'      => "Your complaint #{$ref} has been updated to {$this->newStatus}.",
            'message_ms'   => "Aduan anda #{$ref} telah dikemas kini kepada {$statusMs}.",
        ];
    }
}
