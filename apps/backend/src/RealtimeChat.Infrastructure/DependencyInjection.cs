using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Abstractions.Realtime;
using RealtimeChat.Infrastructure.Authentication;
using RealtimeChat.Infrastructure.Persistence;
using RealtimeChat.Infrastructure.Persistence.Repositories;
using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Infrastructure.Media;
using RealtimeChat.Application.Abstractions.Health;
using RealtimeChat.Infrastructure.Health;
using RealtimeChat.Application.Abstractions.Ai;
using RealtimeChat.Infrastructure.Ai;
using RealtimeChat.Infrastructure.Configuration;

namespace RealtimeChat.Infrastructure;

public static class DependencyInjection
{
    public static IServiceCollection AddInfrastructure(
        this IServiceCollection services,
        IConfiguration configuration)
    {
        var jwtOptions = JwtOptions.FromConfiguration(configuration);
        var connectionString = configuration.GetConnectionString("RealtimeChat");
        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException(
                "Connection string 'ConnectionStrings:RealtimeChat' is required. " +
                "Configure it with User Secrets or an environment variable.");
        }

        services.AddDbContext<RealtimeChatDbContext>(options =>
            options.UseNpgsql(
                connectionString,
                npgsql => npgsql.MigrationsAssembly(typeof(RealtimeChatDbContext).Assembly.FullName)));

        services.AddSingleton(jwtOptions);
        services.AddSingleton(ChatAssistantOptions.FromConfiguration(configuration));
        services.AddSingleton<IPasswordHashingService, IdentityPasswordHashingService>();
        services.AddSingleton<ITokenService, JwtTokenService>();
        services.AddSingleton<IRefreshTokenService, RefreshTokenService>();
        services.AddScoped<IUserRepository, UserRepository>();
        services.AddScoped<IRefreshTokenRepository, RefreshTokenRepository>();
        services.AddScoped<IConversationRepository, ConversationRepository>();
        services.AddScoped<IMessageRepository, MessageRepository>();
        services.AddScoped<IMessageReceiptRepository, MessageReceiptRepository>();
        services.AddScoped<IMediaAssetRepository, MediaAssetRepository>();
        services.AddScoped<IIntegrationRepository, IntegrationRepository>();
        services.AddScoped<IRealtimeAudienceRepository, RealtimeAudienceRepository>();
        services.AddScoped<IUnitOfWork, UnitOfWork>();
        services.AddScoped<IBackendReadinessProbe, BackendReadinessProbe>();
        services.AddSingleton<IImageProcessor, ImageSharpImageProcessor>();
        services.AddSingleton(_ => MediaStorageOptions.FromConfiguration(configuration));
        services.AddSingleton<IMediaObjectStorage, MinioMediaObjectStorage>();
        services.AddSingleton<IMediaCleanupReporter, MediaCleanupReporter>();
        var aiImageOptions = AiImageOptions.FromConfiguration(configuration);
        services.AddSingleton(aiImageOptions);
        services.AddHttpClient<OpenAiImageGenerator>(client =>
            client.Timeout = TimeSpan.FromSeconds(aiImageOptions.OpenAI.TimeoutSeconds));
        services.AddTransient<IAiImageGenerator>(provider =>
            provider.GetRequiredService<OpenAiImageGenerator>());
        services.AddTransient<IAiImageProviderDiagnostics>(provider =>
            provider.GetRequiredService<OpenAiImageGenerator>());

        return services;
    }
}
