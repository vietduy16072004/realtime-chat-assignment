namespace RealtimeChat.Application.Abstractions.Authentication;

public sealed record GeneratedRefreshToken(string RawToken, string TokenHash);

public interface IRefreshTokenService
{
    TimeSpan Lifetime { get; }
    GeneratedRefreshToken Generate();
    string Hash(string rawToken);
}
