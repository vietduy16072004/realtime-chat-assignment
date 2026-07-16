namespace RealtimeChat.Contracts.Authentication;

public sealed record AuthTokenResponse(
    UserResponse User,
    string AccessToken,
    DateTimeOffset AccessTokenExpiresAt,
    string RefreshToken,
    DateTimeOffset RefreshTokenExpiresAt);
