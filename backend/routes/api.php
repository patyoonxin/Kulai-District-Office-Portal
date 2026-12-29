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
use App\Models\User;


use App\Http\Controllers\AuthController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\AdminUserController;
use App\Http\Controllers\ForgotPasswordController;
use App\Http\Controllers\AdminProfileController;
use App\Http\Controllers\DashboardController;

//Faq routes
Route::get('/faq', [FaqController::class, 'index']);
Route::get('/faq/{id}', [FaqController::class, 'show']);
Route::post('/faq', [FaqController::class, 'store']);
Route::put('/faq/{id}', [FaqController::class, 'update']);
Route::delete('/faq/{id}', [FaqController::class, 'destroy']);

//Chatbot route
Route::post('/chat', [ChatbotController::class, 'chat']);

//Real Agent Chat conversation and message routes
Route::post('/conversations', [ChatConversationController::class, 'store']);
Route::get('/conversations', [ChatConversationController::class, 'index'])->middleware(['auth:sanctum', 'admin']);
Route::get('/conversations/{id}', [ChatConversationController::class, 'show']);
Route::post('/messages', [ChatMessageController::class, 'store']);
Route::get('/messages/{conversationId}', [ChatMessageController::class, 'index']);
Route::patch('/messages/{conversationId}/read', [ChatMessageController::class, 'markAsRead']);

/*
|--------------------------------------------------------------------------
| Complaint Management Subsystem
|--------------------------------------------------------------------------
| Portal Rasmi Pejabat Daerah Kulai — Complaint Management API Routes
|
| User-facing routes are protected by authentication (sanctum recommended).
| Admin-facing routes are additionally protected by the 'admin' middleware
| to ensure only administrators can manage and respond to complaints.
*/

/*
|--------------------------------------------------------------------------
| User Routes (Authenticated)
|--------------------------------------------------------------------------
| These endpoints allow registered users to submit, view, and search
| their own complaints. The auth middleware ensures only logged-in
| users can access these resources.
*/
Route::prefix('complaints')->group(function () {

    // Submit a new complaint with attachments
    Route::post('/', [UserComplaintController::class, 'store']);

    // List the authenticated user's complaint history
    Route::get('/', [UserComplaintController::class, 'index']);

    // Search and filter the authenticated user's complaints
    Route::get('/search', [UserComplaintController::class, 'search']);

    // View full details of a specific user-owned complaint
    Route::get('/{id}', [UserComplaintController::class, 'show']);
});

/*
|--------------------------------------------------------------------------
| Admin Routes (Authenticated + Admin Role)
|--------------------------------------------------------------------------
| These endpoints allow administrators to view all complaints,
| search across the entire system, respond to complaints, and
| update the progress status of any record.
*/
Route::prefix('admin/complaints')->group(function () {

    // View paginated list of all complaints
    Route::get('/', [AdminComplaintController::class, 'index']);

    // Search across all complaints with advanced filters
    Route::get('/search', [AdminComplaintController::class, 'search']);

    // View full details of any complaint
    Route::get('/{id}', [AdminComplaintController::class, 'show']);

    // Submit an official admin response to a complaint
    Route::post('/{id}/respond', [AdminComplaintController::class, 'respond'])
        ->middleware(['auth:sanctum', 'admin']);

    // Update the status of a complaint
    Route::patch('/{id}/status', [AdminComplaintController::class, 'updateStatus'])
        ->middleware(['auth:sanctum', 'admin']);
});

/*
|--------------------------------------------------------------------------
| Complaint Category Routes
|--------------------------------------------------------------------------
| Public endpoint to fetch active categories for the user form.
| Admin endpoints for full CRUD management of dynamic categories.
*/
Route::get('/complaint-categories/active', [ComplaintCategoryController::class, 'active']);

Route::prefix('admin/complaint-categories')->group(function () {
    Route::get('/', [ComplaintCategoryController::class, 'index']);
    Route::post('/', [ComplaintCategoryController::class, 'store'])->middleware(['auth:sanctum', 'admin']);
    Route::get('/{id}', [ComplaintCategoryController::class, 'show']);
    Route::put('/{id}', [ComplaintCategoryController::class, 'update'])->middleware(['auth:sanctum', 'admin']);
    Route::delete('/{id}', [ComplaintCategoryController::class, 'destroy'])->middleware(['auth:sanctum', 'admin']);
});

/*
|--------------------------------------------------------------------------
| Analytics & Reports Routes (UC027, UC028)
|--------------------------------------------------------------------------
| UC027 Generate Analytics Report : GET  /api/admin/analytics/generate
| UC028 Export Analytics Report   : POST /api/admin/analytics/export
| Summary stats for dashboard     : GET  /api/admin/analytics/summary
*/
// Dashboard: latest registered users & latest FAQ updates
Route::get('/admin/users/latest', function () {
    $users = User::where('role', 'user')
        ->orderBy('created_at', 'desc')
        ->limit(5)
        ->get(['id', 'name', 'email', 'created_at']);
    return response()->json($users);
});

Route::get('/admin/faq/latest', function () {
    $faqs = Faq::orderBy('updated_at', 'desc')
        ->limit(5)
        ->get(['id', 'question', 'category', 'updated_at']);
    return response()->json($faqs);
});

Route::middleware(['auth:sanctum', 'admin'])->prefix('admin/analytics')->group(function () {
    Route::get('/summary', [AnalyticsController::class, 'summary']);
    Route::get('/generate', [AnalyticsController::class, 'generate']);
    Route::post('/export', [AnalyticsController::class, 'export']);
    Route::get('/hotspots', [AnalyticsController::class, 'hotspots']);
    Route::post('/ai-report', [AnalyticsController::class, 'aiReport']);
    Route::post('/ai-report/pdf', [AnalyticsController::class, 'aiReportPdf']);
});

/*
|--------------------------------------------------------------------------
| Chatbot Analytics Routes (UC022)
|--------------------------------------------------------------------------
| UC022 Analyze Chatbot Interactions : GET /api/admin/chatbot/analyze
*/
Route::middleware(['auth:sanctum', 'admin'])->prefix('admin/chatbot')->group(function () {
    Route::get('/analyze', [ChatbotAnalyticsController::class, 'analyze']);
    Route::get('/interpret', [ChatbotAnalyticsController::class, 'interpretQueries']);
    Route::get('/categorize', [ChatbotAnalyticsController::class, 'categorizeQueries']);
    Route::post('/categorize', [ChatbotAnalyticsController::class, 'categorizeQueries']);
    Route::post('/generate-faq', [ChatbotAnalyticsController::class, 'generateFaqFromConversations']);
    Route::post('/save-faq', [ChatbotAnalyticsController::class, 'saveSelectedFaq']);
});



//Faq routes

// UC029: View FAQ List
Route::get('/faq', [FaqController::class, 'index']);

// UC031: Search FAQ
Route::get('/faq/search', [FaqController::class, 'search']);

// UC030: View FAQ Details
Route::get('/faq/{id}', [FaqController::class, 'show']);

// FAQ categories
Route::get('/faq-categories', [FaqController::class, 'categories']);

// UC032: Admin FAQ Management
Route::prefix('admin')->group(function () {
    Route::get('/faq', [FaqController::class, 'adminIndex']);
    Route::post('/faq', [FaqController::class, 'store']);
    Route::put('/faq/{id}', [FaqController::class, 'update']);
    Route::delete('/faq/{id}', [FaqController::class, 'destroy']);
});




//Faq routes
Route::get('/faq', [FaqController::class, 'index']);
Route::get('/faq/{id}', [FaqController::class, 'show']);
Route::post('/faq', [FaqController::class, 'store']);
Route::put('/faq/{id}', [FaqController::class, 'update']);
Route::delete('/faq/{id}', [FaqController::class, 'destroy']);

//Chatbot route
Route::post('/chat', [ChatbotController::class, 'chat']);

//Real Agent Chat conversation and message routes
Route::post('/conversations', [ChatConversationController::class, 'store']);
Route::get('/conversations', [ChatConversationController::class, 'index'])->middleware(['auth:sanctum', 'admin']);
Route::get('/conversations/has/{userId}', [ChatConversationController::class, 'hasConversation']);
Route::get('/conversations/{id}', [ChatConversationController::class, 'show']);

Route::post('/messages', [ChatMessageController::class, 'store']);
Route::get('/messages/{conversationId}', [ChatMessageController::class, 'index']);
Route::patch('/messages/{conversationId}/read', [ChatMessageController::class, 'markAsRead']);

/*
|--------------------------------------------------------------------------
| AI-Powered Escalation Intelligence (AI Chatbot Subsystem V2)
|--------------------------------------------------------------------------
| Citizen sends the AI chatbot transcript at hand-off; admins read the AI
| classification, extracted information and conversation summary.
*/
Route::middleware('auth:sanctum')->group(function () {
    Route::post('/conversations/{id}/handoff', [EscalationController::class, 'handoff']);

    Route::middleware('admin')->group(function () {
        Route::get('/admin/conversations/{id}/insights', [EscalationController::class, 'show']);
        Route::post('/admin/conversations/{id}/insights', [EscalationController::class, 'refresh']);
    });
});

//Auth routes
Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);
Route::post('/send-otp', [AuthController::class, 'sendOtp']);
Route::post('/verify-otp', [AuthController::class, 'verifyOtp']);

//Profile routes
Route::middleware('auth:sanctum')->get('/profile', function (Request $request) {
    return response()->json($request->user()); });
Route::middleware('auth:sanctum')->put('/profile', [ProfileController::class, 'updateProfile']);
Route::middleware('auth:sanctum')->put('/profile/email', [ProfileController::class, 'updateEmail']);
Route::middleware('auth:sanctum')->post('/change-password', [ProfileController::class, 'changePassword']);

// Admin profile
Route::get('/admin/profile', [AdminProfileController::class, 'show']);
Route::put('/admin/profile', [AdminProfileController::class, 'update']);
Route::post('/admin/change-password', [AdminProfileController::class, 'changePassword']);

// Admin users
/*Route::get('/admin/users', [AdminUserController::class, 'index']);
Route::put('/admin/users/{id}', [AdminUserController::class, 'update']);
Route::patch('/admin/users/{id}/role', [AdminUserController::class, 'updateRole']);
Route::delete('/admin/users/{id}', [AdminUserController::class, 'destroy']); */
Route::middleware('auth:sanctum')->get('/admin/profile', [AdminProfileController::class, 'getProfile']);

// User Management — Admin only (Staff blocked)
Route::middleware(['auth:sanctum', 'admin'])->prefix('admin/users')->group(function () {
    Route::get('/', [AdminUserController::class, 'index']);
    Route::post('/', [AdminUserController::class, 'store']);
    Route::put('/{id}', [AdminUserController::class, 'update']);
    Route::patch('/{id}/role', [AdminUserController::class, 'updateRole']);
    Route::delete('/{id}', [AdminUserController::class, 'destroy']);
});

// Dashboard stats
Route::get('/dashboard/stats', [DashboardController::class, 'stats']);
Route::middleware('auth:sanctum')->group(function () {
    Route::get('/me', [AdminUserController::class, 'me']);

    Route::get('/users', [AdminUserController::class, 'index']);
    //Route::post('/admin/users', [AdminUserController::class, 'store']);
    Route::put('/users/{id}', [AdminUserController::class, 'update']);
    Route::patch('/users/{id}/role', [AdminUserController::class, 'updateRole']);
    Route::delete('/users/{id}', [AdminUserController::class, 'destroy']);
});


//Forgot password routes
Route::post('auth/forgot-password/send-otp', [ForgotPasswordController::class, 'sendOtp']);
Route::post('auth/forgot-password/reset', [ForgotPasswordController::class, 'resetPassword']);
/*
|--------------------------------------------------------------------------
| Complaint Management Subsystem
|--------------------------------------------------------------------------
| Portal Rasmi Pejabat Daerah Kulai — Complaint Management API Routes
|
| User-facing routes are protected by authentication (sanctum recommended).
| Admin-facing routes are additionally protected by the 'admin' middleware
| to ensure only administrators can manage and respond to complaints.
*/

/*
|--------------------------------------------------------------------------
| User Routes (Authenticated)
|--------------------------------------------------------------------------
| These endpoints allow registered users to submit, view, and search
| their own complaints. The auth middleware ensures only logged-in
| users can access these resources.
*/
Route::prefix('complaints')->group(function () {

    // Submit a new complaint with attachments
    Route::post('/', [UserComplaintController::class, 'store']);

    // List the authenticated user's complaint history
    Route::get('/', [UserComplaintController::class, 'index']);

    // Search and filter the authenticated user's complaints
    Route::get('/search', [UserComplaintController::class, 'search']);

    // AI-powered category suggestion using Gemini
    Route::post('/suggest-category', [UserComplaintController::class, 'suggestCategory']);

    // View full details of a specific user-owned complaint
    Route::get('/{id}', [UserComplaintController::class, 'show']);
});

/*
|--------------------------------------------------------------------------
| Admin Routes (Authenticated + Admin Role)
|--------------------------------------------------------------------------
| These endpoints allow administrators to view all complaints,
| search across the entire system, respond to complaints, and
| update the progress status of any record.
*/
Route::prefix('admin/complaints')->group(function () {

    // View paginated list of all complaints
    Route::get('/', [AdminComplaintController::class, 'index']);

    // Search across all complaints with advanced filters
    Route::get('/search', [AdminComplaintController::class, 'search']);

    // View full details of any complaint
    Route::get('/{id}', [AdminComplaintController::class, 'show']);

    // Submit an official admin response to a complaint
    Route::post('/{id}/respond', [AdminComplaintController::class, 'respond'])
        ->middleware(['auth:sanctum', 'admin']);

    // Update the status of a complaint
    Route::patch('/{id}/status', [AdminComplaintController::class, 'updateStatus'])
        ->middleware(['auth:sanctum', 'admin']);
});

/*
|--------------------------------------------------------------------------
| Complaint Category Routes
|--------------------------------------------------------------------------
| Public endpoint to fetch active categories for the user form.
| Admin endpoints for full CRUD management of dynamic categories.
*/
Route::get('/complaint-categories/active', [ComplaintCategoryController::class, 'active']);

Route::prefix('admin/complaint-categories')->group(function () {
    Route::get('/', [ComplaintCategoryController::class, 'index']);
    Route::post('/', [ComplaintCategoryController::class, 'store'])->middleware(['auth:sanctum', 'admin']);
    Route::get('/{id}', [ComplaintCategoryController::class, 'show']);
    Route::put('/{id}', [ComplaintCategoryController::class, 'update'])->middleware(['auth:sanctum', 'admin']);
    Route::delete('/{id}', [ComplaintCategoryController::class, 'destroy'])->middleware(['auth:sanctum', 'admin']);
});

/*
|--------------------------------------------------------------------------
| ADP2 Version 2 — Complaint Management Improvements
|--------------------------------------------------------------------------
| All routes here require a Sanctum token (issued at login).
|
| Improvement 1 — AI Urgency Level : PATCH /api/admin/complaints/{id}/priority
| Improvement 2 — Notification Bell: GET   /api/notifications
|                                    PATCH /api/notifications/read-all
|                                    PATCH /api/notifications/{id}/read
| Improvement 4 — AI-Drafted Reply : POST  /api/admin/complaints/{id}/suggest-reply
| (Improvement 3 — Resolution Proof extends /respond and /status above.)
*/
Route::middleware('auth:sanctum')->group(function () {

    // UC034 View Notifications — scoped to the authenticated user
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::patch('/notifications/read-all', [NotificationController::class, 'markAllAsRead']);
    Route::patch('/notifications/{id}/read', [NotificationController::class, 'markAsRead']);

    Route::middleware('admin')->prefix('admin/complaints')->group(function () {
        // Manual urgency override (UC021)
        Route::patch('/{id}/priority', [AdminComplaintController::class, 'updatePriority']);

        // UC035 Generate Draft Response — rate-limited to protect the Gemini quota
        Route::post('/{id}/suggest-reply', [AdminComplaintController::class, 'suggestReply'])
            ->middleware('throttle:10,1');
    });
});
