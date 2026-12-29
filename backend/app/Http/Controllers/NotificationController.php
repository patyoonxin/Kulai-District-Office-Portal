<?php

namespace App\Http\Controllers;

use App\Models\Complaint;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * ADP2 V2 — UC034 View Notifications.
 *
 * In-app notifications for the authenticated user (Sanctum). Every query is
 * scoped to $request->user()->notifications(), so a user can only ever see
 * or change their own notifications — another user's ID simply returns 404.
 */
class NotificationController extends Controller
{
    /**
     * Latest notifications plus the unread counter for the bell.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        $limit = min(max((int) $request->query('limit', 20), 1), 50);

        $this->pruneOrphans($user);

        $notifications = $user->notifications()
            ->latest()
            ->limit($limit)
            ->get()
            ->map(fn ($n) => [
                'id'         => $n->id,
                'data'       => $n->data,
                'read_at'    => $n->read_at,
                'created_at' => $n->created_at,
            ]);

        return response()->json([
            'notifications' => $notifications,
            'unread_count'  => $user->unreadNotifications()->count(),
        ]);
    }

    /**
     * Mark one of the user's notifications as read.
     */
    public function markAsRead(Request $request, string $id): JsonResponse
    {
        $notification = $request->user()->notifications()->whereKey($id)->firstOrFail();
        $notification->markAsRead();

        return response()->json([
            'message'      => 'Notification marked as read.',
            'unread_count' => $request->user()->unreadNotifications()->count(),
        ]);
    }

    /**
     * Delete the user's notifications whose complaint no longer exists
     * (e.g. a record removed directly in the database), so the bell never
     * shows or links to deleted complaints.
     */
    private function pruneOrphans($user): void
    {
        $notifications = $user->notifications()->get(['id', 'data']);

        $complaintIds = $notifications
            ->map(fn ($n) => (int) ($n->data['complaint_id'] ?? 0))
            ->filter()
            ->unique();

        if ($complaintIds->isEmpty()) {
            return;
        }

        $existing = Complaint::whereIn('id', $complaintIds)->pluck('id')->flip();

        $orphanIds = $notifications
            ->filter(fn ($n) => isset($n->data['complaint_id']) && ! isset($existing[(int) $n->data['complaint_id']]))
            ->pluck('id');

        if ($orphanIds->isNotEmpty()) {
            $user->notifications()->whereIn('id', $orphanIds)->delete();
        }
    }

    /**
     * Mark all of the user's notifications as read.
     */
    public function markAllAsRead(Request $request): JsonResponse
    {
        $request->user()->unreadNotifications()->update(['read_at' => now()]);

        return response()->json([
            'message'      => 'All notifications marked as read.',
            'unread_count' => 0,
        ]);
    }
}
