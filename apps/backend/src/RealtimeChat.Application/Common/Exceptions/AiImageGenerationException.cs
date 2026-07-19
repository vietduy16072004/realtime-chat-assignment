namespace RealtimeChat.Application.Common.Exceptions;

public enum AiImageFailureKind
{
    Disabled,
    Unavailable,
    RateLimited,
}

public enum AiImageErrorCode
{
    Disabled,
    InvalidCredential,
    VerificationRequired,
    ModelUnavailable,
    QuotaUnavailable,
    RateLimited,
    ProviderUnavailable,
    InvalidResponse,
}

public sealed class AiImageGenerationException(
    AiImageErrorCode code,
    string message) : Exception(message)
{
    public AiImageErrorCode Code { get; } = code;

    public AiImageFailureKind Kind => Code switch
    {
        AiImageErrorCode.Disabled or AiImageErrorCode.InvalidCredential => AiImageFailureKind.Disabled,
        AiImageErrorCode.RateLimited or AiImageErrorCode.QuotaUnavailable => AiImageFailureKind.RateLimited,
        _ => AiImageFailureKind.Unavailable,
    };

    public string SafeCode => Code switch
    {
        AiImageErrorCode.InvalidCredential => "ai_image_invalid_credential",
        AiImageErrorCode.VerificationRequired => "ai_image_verification_required",
        AiImageErrorCode.ModelUnavailable => "ai_image_model_unavailable",
        AiImageErrorCode.QuotaUnavailable => "ai_image_quota_unavailable",
        AiImageErrorCode.RateLimited => "ai_image_rate_limited",
        AiImageErrorCode.ProviderUnavailable => "ai_image_provider_unavailable",
        AiImageErrorCode.InvalidResponse => "ai_image_invalid_response",
        _ => "ai_image_disabled",
    };
}
