namespace RealtimeChat.Application.Abstractions.Health;

public sealed record BackendReadinessResult(
    bool DatabaseHealthy,
    bool MediaConfigured,
    bool MediaHealthy);

public interface IBackendReadinessProbe
{
    Task<BackendReadinessResult> CheckAsync(CancellationToken cancellationToken);
}
