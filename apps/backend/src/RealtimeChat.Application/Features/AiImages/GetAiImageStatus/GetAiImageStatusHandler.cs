using RealtimeChat.Application.Abstractions.Ai;
using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Features.Media;
using RealtimeChat.Contracts.AiImages;

namespace RealtimeChat.Application.Features.AiImages.GetAiImageStatus;

public sealed class GetAiImageStatusHandler(
    ICurrentUser currentUser,
    IAiImageProviderDiagnostics diagnostics)
{
    public async Task<AiImageStatusResponse> HandleAsync(CancellationToken cancellationToken)
    {
        _ = MediaSupport.GetCurrentUserId(currentUser);
        var result = await diagnostics.CheckAsync(cancellationToken);
        return new AiImageStatusResponse(
            result.Enabled,
            result.Configured,
            result.Provider,
            result.ConfiguredModel,
            ConnectionValue(result.ConnectionStatus),
            ModelValue(result.ModelStatus),
            GenerationValue(result.GenerationStatus),
            Message(result));
    }

    private static string ConnectionValue(AiImageConnectionStatus value) => value switch
    {
        AiImageConnectionStatus.NotConfigured => "notConfigured",
        AiImageConnectionStatus.InvalidCredential => "invalidCredential",
        AiImageConnectionStatus.RateLimited => "rateLimited",
        AiImageConnectionStatus.ProviderUnavailable => "providerUnavailable",
        _ => value.ToString().ToLowerInvariant(),
    };

    private static string ModelValue(AiImageModelStatus value) => value.ToString().ToLowerInvariant();

    private static string GenerationValue(AiImageGenerationStatus value) => value switch
    {
        AiImageGenerationStatus.NotVerified => "notVerified",
        AiImageGenerationStatus.QuotaUnavailable => "quotaUnavailable",
        AiImageGenerationStatus.VerificationRequired => "verificationRequired",
        AiImageGenerationStatus.RateLimited => "rateLimited",
        AiImageGenerationStatus.ProviderUnavailable => "providerUnavailable",
        _ => value.ToString().ToLowerInvariant(),
    };

    private static string Message(AiImageProviderDiagnosticResult result) => result switch
    {
        { ConnectionStatus: AiImageConnectionStatus.Disabled or AiImageConnectionStatus.NotConfigured } =>
            "AI image generation is not configured on the server.",
        { ConnectionStatus: AiImageConnectionStatus.InvalidCredential } =>
            "OpenAI authentication failed. Check the server configuration.",
        { ConnectionStatus: AiImageConnectionStatus.RateLimited } =>
            "OpenAI connection checking is temporarily rate limited.",
        { ConnectionStatus: AiImageConnectionStatus.ProviderUnavailable } =>
            "OpenAI is temporarily unavailable.",
        { ModelStatus: AiImageModelStatus.Unavailable } =>
            "OpenAI connection succeeded, but the configured image model is not available to this project.",
        { Detail: AiImageDiagnosticDetail.ModelLookupRateLimited } =>
            "OpenAI connection succeeded, but model visibility checking was rate limited.",
        { Detail: AiImageDiagnosticDetail.ModelLookupUnavailable } =>
            "OpenAI connection succeeded, but model visibility could not be checked.",
        _ => "OpenAI connection succeeded. Image generation has not been verified.",
    };
}
