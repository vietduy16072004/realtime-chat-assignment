using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Abstractions.Authentication;

public sealed record AccessTokenResult(string Token, DateTimeOffset ExpiresAt);

public interface ITokenService
{
    AccessTokenResult CreateAccessToken(User user);
}
