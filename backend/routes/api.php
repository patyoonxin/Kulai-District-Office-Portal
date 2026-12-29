<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

use App\Http\Controllers\FaqController;
use App\Http\Controllers\ChatbotController;
use App\Http\Controllers\ChatConversationController;
use App\Http\Controllers\ChatMessageController;
use App\Http\Controllers\EscalationController;
use App\Http\Controllers\UserComplaintController;
use App\Http\Controllers\AdminComplaintController;
use App\Http\Controllers\ComplaintCategoryController;
use App\Http\Controllers\AnalyticsController;
use App\Http\Controllers\ChatbotAnalyticsController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\AdminUserController;
use App\Http\Controllers\ForgotPasswordController;
use App\Http\Controllers\AdminProfileController;
use App\Http\Controllers\DashboardController;
use App\Models\Faq;
use App\Models\User;

/*
|--------------------------------------------------------------------------
| Public Authentication & Password Reset Routes (UC001, UC002)
|--------------------------------------------------------------------------
*/
Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);
Route::post('/send-otp', [AuthController::class, 'sendOtp']);
Route::post('/verify-otp', [AuthController::class, 'verifyOtp']);
Route::post('/auth/forgot-password/send-otp', [ForgotPasswordController::class, 'sendOtp']);
Route::post('/auth/forgot-password/reset', [ForgotPasswordController::class, 'resetPassword']);

/*
|--------------------------------------------------------------------------
| Public Read-Only Routes (FAQs UC029-UC031 & Active Complaint Categories)
|--------------------------------------------------------------------------
*/
Route::get('/faq', [FaqController::class, 'index']);
Route::get('/faq/search', [FaqController::class, 'search']);
Route::get('/faq-categories', [FaqController::class, 'categories']);
Route::get('/faq/{id}', [FaqController::class, 'show']);

Route::get('/complaint-categories/active', [ComplaintCategoryController::class, 'active']);

/*
|--------------------------------------------------------------------------
| Citizen Chatbot & Real-Time Chat Routes (UC008-UC011, UC014, UC034)
|--------------------------------------------------------------------------
*/
Route::post('/chat', [ChatbotController::class, 'chat']);
Route::post('/conversations', [ChatConversationController::class, 'store']);
Route::get('/conversations/has/{userId}', [ChatConversationController::class, 'hasConversation']);
Route::get('/conversations/{id}', [ChatConversationController::class, 'show']);
Route::post('/messages', [ChatMessageController::class, 'store']);
Route::get('/messages/{conversationId}', [ChatMessageController::class, 'index']);
Route::patch('/messages/{conversationId}/read', [ChatMessageController::class, 'markAsRead']);

/*
|--------------------------------------------------------------------------
| Citizen Complaint Routes (UC015-UC018)
|--------------------------------------------------------------------------
*/
Route::prefix('complaints')->group(function () {
    Route::post('/', [UserComplaintController::class, 'store']);
    Route::get('/', [UserComplaintController::class, 'index']);
    Route::get('/search', [UserComplaintController::class, 'search']);
    Route::post('/suggest-category', [UserComplaintController::class, 'suggestCategory']);
    Route::get('/{id}', [UserComplaintController::class, 'show']);
});

/*
|--------------------------------------------------------------------------
| Authenticated User Routes (All Roles: User, Staff, Admin)
|--------------------------------------------------------------------------
*/
Route::middleware('auth:sanctum')->group(function () {
    // Profile & Password (UC004, UC005, UC006)
    Route::get('/profile', function (Request $request) {
        return response()->json($request->user());
    });
    Route::put('/profile', [ProfileController::class, 'updateProfile']);
    Route::put('/profile/email', [ProfileController::class, 'updateEmail']);
    Route::post('/change-password', [ProfileController::class, 'changePassword']);
    Route::get('/me', [AdminUserController::class, 'me']);

    // Notifications (UC035)
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::patch('/notifications/read-all', [NotificationController::class, 'markAllAsRead']);
    Route::patch('/notifications/{id}/read', [NotificationController::class, 'markAsRead']);

    // Escalation handoff from citizen (UC011)
    Route::post('/conversations/{id}/handoff', [EscalationController::class, 'handoff']);
});

/*
|--------------------------------------------------------------------------
| Staff & Admin Routes (auth:sanctum + staff_or_admin)
|--------------------------------------------------------------------------
| Based on V2 Use Case Diagram:
| - AI-Powered Chat & Support: UC010, UC012, UC013, UC014
| - FAQs & Knowledge Base: UC032, UC043
| - Staff/Admin Profile: UC004, UC005, UC006
*/
Route::middleware(['auth:sanctum', 'staff_or_admin'])->group(function () {
    // Real Agent Inbox & AI Escalation Intelligence (UC010, UC012, UC013, UC014)
    Route::get('/conversations', [ChatConversationController::class, 'index']);
    Route::get('/admin/conversations/{id}/insights', [EscalationController::class, 'show']);
    Route::post('/admin/conversations/{id}/insights', [EscalationController::class, 'refresh']);

    // FAQ Management — Staff & Admin (UC032, UC040, UC041, UC043)
    Route::prefix('admin/faq')->group(function () {
        Route::get('/', [FaqController::class, 'adminIndex']);
        Route::get('/submissions', [FaqController::class, 'submissionsIndex']);
        Route::post('/submissions', [FaqController::class, 'storeSubmission']);
        Route::put('/submissions/{submissionId}', [FaqController::class, 'resubmitSubmission']);
        Route::post('/semantic-check', [FaqController::class, 'semanticCheck']);
        Route::post('/{id}/merge-keywords', [FaqController::class, 'mergeKeywords']);
        Route::get('/{id}/versions', [FaqController::class, 'versions']);
        Route::patch('/{id}/extend-expiry', [FaqController::class, 'extendExpiry']);
    });

    // Staff / Admin Profile (UC004-UC006)
    Route::get('/admin/profile', [AdminProfileController::class, 'getProfile']);
    Route::put('/admin/profile', [AdminProfileController::class, 'update']);
    Route::post('/admin/change-password', [AdminProfileController::class, 'changePassword']);
});

/*
|--------------------------------------------------------------------------
| Admin-Only Routes (auth:sanctum + admin)
|--------------------------------------------------------------------------
| Based on V2 Use Case Diagram:
| - User Management: UC007
| - Complaint Management (Admin): UC019, UC020, UC021, UC033, UC036
| - Analysis & Reporting: UC022-UC028, UC037-UC039
*/
Route::middleware(['auth:sanctum', 'admin'])->group(function () {
    // User Management (UC007)
    Route::prefix('admin/users')->group(function () {
        Route::get('/latest', function () {
            $users = User::where('role', 'user')
                ->orderBy('created_at', 'desc')
                ->limit(5)
                ->get(['id', 'name', 'email', 'created_at']);
            return response()->json($users);
        });
        Route::get('/', [AdminUserController::class, 'index']);
        Route::post('/', [AdminUserController::class, 'store']);
        Route::put('/{id}', [AdminUserController::class, 'update']);
        Route::patch('/{id}/role', [AdminUserController::class, 'updateRole']);
        Route::delete('/{id}', [AdminUserController::class, 'destroy']);
    });

    // Legacy user management aliases (Admin-only)
    Route::get('/users', [AdminUserController::class, 'index']);
    Route::put('/users/{id}', [AdminUserController::class, 'update']);
    Route::patch('/users/{id}/role', [AdminUserController::class, 'updateRole']);
    Route::delete('/users/{id}', [AdminUserController::class, 'destroy']);

    // Complaint Management — Admin Only (UC019, UC020, UC021, UC036)
    Route::prefix('admin/complaints')->group(function () {
        Route::get('/', [AdminComplaintController::class, 'index']);
        Route::get('/search', [AdminComplaintController::class, 'search']);
        Route::get('/{id}', [AdminComplaintController::class, 'show']);
        Route::post('/{id}/respond', [AdminComplaintController::class, 'respond']);
        Route::patch('/{id}/status', [AdminComplaintController::class, 'updateStatus']);
        Route::patch('/{id}/priority', [AdminComplaintController::class, 'updatePriority']);
        Route::post('/{id}/suggest-reply', [AdminComplaintController::class, 'suggestReply'])
            ->middleware('throttle:10,1');
    });

    // Complaint Categories — Admin Only (UC033)
    Route::prefix('admin/complaint-categories')->group(function () {
        Route::get('/', [ComplaintCategoryController::class, 'index']);
        Route::post('/', [ComplaintCategoryController::class, 'store']);
        Route::get('/{id}', [ComplaintCategoryController::class, 'show']);
        Route::put('/{id}', [ComplaintCategoryController::class, 'update']);
        Route::delete('/{id}', [ComplaintCategoryController::class, 'destroy']);
    });

    // FAQ Governance — Admin Only (UC032 direct publish/delete, UC044, UC045 restore, UC046 Recycle Bin)
    Route::prefix('admin/faq')->group(function () {
        Route::get('/bin', [FaqController::class, 'binIndex']);
        Route::post('/', [FaqController::class, 'store']);
        Route::put('/{id}', [FaqController::class, 'update']);
        Route::delete('/{id}', [FaqController::class, 'destroy']);
        Route::post('/{id}/restore', [FaqController::class, 'restore']);
        Route::delete('/{id}/force', [FaqController::class, 'forceDestroy']);
        Route::post('/{id}/versions/{versionId}/restore', [FaqController::class, 'restoreVersion']);
        Route::post('/submissions/{submissionId}/approve', [FaqController::class, 'approveSubmission']);
        Route::post('/submissions/{submissionId}/reject', [FaqController::class, 'rejectSubmission']);
    });

    // Dashboard & Analytics Summary (UC025-UC028, UC037-UC039)
    Route::get('/dashboard/stats', [DashboardController::class, 'stats']);
    Route::get('/admin/faq/latest', function () {
        $faqs = Faq::orderBy('updated_at', 'desc')
            ->limit(5)
            ->get(['id', 'question', 'category', 'updated_at']);
        return response()->json($faqs);
    });

    Route::prefix('admin/analytics')->group(function () {
        Route::get('/summary', [AnalyticsController::class, 'summary']);
        Route::get('/generate', [AnalyticsController::class, 'generate']);
        Route::post('/export', [AnalyticsController::class, 'export']);
        Route::get('/hotspots', [AnalyticsController::class, 'hotspots']);
        Route::post('/ai-report', [AnalyticsController::class, 'aiReport'])
            ->middleware('throttle:15,1');
        Route::post('/ai-report/pdf', [AnalyticsController::class, 'aiReportPdf'])
            ->middleware('throttle:15,1');
    });

    // Chatbot Analytics — Admin Only (UC022, UC023, UC024)
    Route::prefix('admin/chatbot')->group(function () {
        Route::get('/analyze', [ChatbotAnalyticsController::class, 'analyze']);
        Route::get('/interpret', [ChatbotAnalyticsController::class, 'interpretQueries'])
            ->middleware('throttle:15,1');
        Route::get('/categorize', [ChatbotAnalyticsController::class, 'categorizeQueries']);
        Route::post('/categorize', [ChatbotAnalyticsController::class, 'categorizeQueries'])
            ->middleware('throttle:15,1');
        Route::post('/generate-faq', [ChatbotAnalyticsController::class, 'generateFaqFromConversations']);
        Route::post('/save-faq', [ChatbotAnalyticsController::class, 'saveSelectedFaq']);
    });
});
