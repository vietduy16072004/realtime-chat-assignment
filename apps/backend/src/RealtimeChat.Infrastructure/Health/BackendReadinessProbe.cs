using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Minio;
using Minio.DataModel.Args;
using RealtimeChat.Application.Abstractions.Health;
using RealtimeChat.Infrastructure.Media;
using RealtimeChat.Infrastructure.Persistence;

namespace RealtimeChat.Infrastructure.Health;

public sealed class BackendReadinessProbe(
    RealtimeChatDbContext dbContext,
    IConfiguration configuration) : IBackendReadinessProbe
{
    public async Task<BackendReadinessResult> CheckAsync(CancellationToken cancellationToken)
    {
        var databaseHealthy = await CheckDatabaseAsync(cancellationToken);
        var mediaOptions = MediaStorageOptions.TryFromConfiguration(configuration);
        var mediaHealthy = mediaOptions is null || await CheckMediaAsync(mediaOptions, cancellationToken);
        return new(databaseHealthy, mediaOptions is not null, mediaHealthy);
    }

    private async Task<bool> CheckDatabaseAsync(CancellationToken cancellationToken)
    {
        try { return await dbContext.Database.CanConnectAsync(cancellationToken); }
        catch (Exception exception) when (exception is not OperationCanceledException) { return false; }
    }

    private static async Task<bool> CheckMediaAsync(
        MediaStorageOptions options, CancellationToken cancellationToken)
    {
        try
        {
            using var client = new MinioClient()
                .WithEndpoint(options.Endpoint)
                .WithCredentials(options.AccessKey, options.SecretKey)
                .WithSSL(options.UseSsl)
                .Build();
            return await client.BucketExistsAsync(
                new BucketExistsArgs().WithBucket(options.BucketName), cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException) { return false; }
    }
}
