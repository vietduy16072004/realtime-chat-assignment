using Microsoft.AspNetCore.Cors.Infrastructure;

namespace RealtimeChat.Api.Configuration;

public static class FrontendCorsServiceCollectionExtensions
{
    public static IServiceCollection AddFrontendCors(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var allowedOrigins = configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
        services.AddCors(options => options.AddPolicy(CorsPolicyNames.Frontend, policy =>
        {
            if (allowedOrigins.Length > 0) policy.WithOrigins(allowedOrigins);
            policy.WithHeaders(
                    "Authorization",
                    "Content-Type",
                    "X-Requested-With",
                    "X-SignalR-User-Agent")
                .WithMethods("GET", "POST", "PATCH", "DELETE", "OPTIONS")
                .AllowCredentials();
        }));

        return services;
    }
}
