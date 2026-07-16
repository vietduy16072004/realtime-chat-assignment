namespace RealtimeChat.Application.Abstractions.Authentication;

public enum PasswordVerificationResult
{
    Failed,
    Success,
    SuccessRehashNeeded,
}
