<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )

    /*
    |--------------------------------------------------------------------------
    | Real-time broadcasting (Laravel Reverb)
    |--------------------------------------------------------------------------
    | Registers POST /api/broadcasting/auth. The React app authenticates
    | private WebSocket channels with its Sanctum bearer token.
    */
    ->withBroadcasting(
        __DIR__.'/../routes/channels.php',
        ['prefix' => 'api', 'middleware' => ['api', 'auth:sanctum']],
    )

    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->append(\App\Http\Middleware\CorsMiddleware::class);

        /*
        |--------------------------------------------------------------------------
        | Custom Middleware Aliases
        |--------------------------------------------------------------------------
        | Register route middleware aliases so they can be referenced
        | by a short name in route definitions (e.g., ->middleware('admin')).
        */
        $middleware->alias([
            'admin'          => \App\Http\Middleware\EnsureAdmin::class,
            'staff_or_admin' => \App\Http\Middleware\EnsureAdminOrStaff::class,
        ]);
    })

    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })
    ->create();