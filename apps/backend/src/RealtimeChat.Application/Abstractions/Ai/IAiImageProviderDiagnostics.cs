namespace RealtimeChat.Application.Abstractions.Ai;

public enum AiImageConnectionStatus
{
    Disabled,
    NotConfigured,
    Connected,
    InvalidCredential,
    RateLimited,
    ProviderUnavailable,
}

public enum AiImageModelStatus
{
    Unknown,
    Available,
    Unavailable,
}

public enum AiImageGenerationStatus
{
    NotVerified,
    Available,
    QuotaUnavailable,
    VerificationRequired,
    RateLimited,
    ProviderUnavailable,
}

public enum AiImageDiagnosticDetail
{
    None,
    ModelLookupRateLimited,
    ModelLookupUnavailable,
}

public sealed record AiImageProviderDiagnosticResult(
    bool Enabled,
    bool Configured,
    string Provider,
    string ConfiguredModel,
    AiImageConnectionStatus ConnectionStatus,
    AiImageModelStatus ModelStatus,
    AiImageGenerationStatus GenerationStatus,
    AiImageDiagnosticDetail Detail = AiImageDiagnosticDetail.None);

public interface IAiImageProviderDiagnostics
{
    Task<AiImageProviderDiagnosticResult> CheckAsync(CancellationToken cancellationToken);
}
