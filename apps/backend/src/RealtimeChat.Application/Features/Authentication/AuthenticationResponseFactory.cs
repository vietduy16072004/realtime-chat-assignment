using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Contracts.Authentication;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Features.Authentication;

internal static class AuthenticationResponseFactory
{
    public static AuthTokenResponse Create(
        User user,
        AccessTokenResult accessToken,
        GeneratedRefreshToken refreshToken,
        DateTimeOffset refreshTokenExpiresAt) =>
        new(
            ToUserResponse(user),
            accessToken.Token,
            accessToken.ExpiresAt,
            refreshToken.RawToken,
            refreshTokenExpiresAt);

    public static UserResponse ToUserResponse(User user) =>
        new(user.Id, user.Email, user.Username, user.Status.ToString(), user.CreatedAt);
}
