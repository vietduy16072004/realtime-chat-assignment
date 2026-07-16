using RealtimeChat.Application.Common.Exceptions;

namespace RealtimeChat.Application.Features.Authentication;

internal static class AuthenticationRules
{
    public const string InvalidCredentialsMessage = "Invalid login or password.";

    public static string RequireTrimmed(string? value, string fieldName)
    {
        var trimmed = value?.Trim();
        if (string.IsNullOrWhiteSpace(trimmed))
            throw new ValidationException($"{fieldName} is required.");
        return trimmed;
    }

    public static string Normalize(string value) => value.Trim().ToUpperInvariant();

    public static void ValidatePassword(string? password)
    {
        if (string.IsNullOrEmpty(password) || password.Length < 8 ||
            !password.Any(char.IsLower) || !password.Any(char.IsUpper) || !password.Any(char.IsDigit))
        {
            throw new ValidationException(
                "Password must be at least 8 characters and contain lowercase, uppercase, and a number.");
        }
    }
}
