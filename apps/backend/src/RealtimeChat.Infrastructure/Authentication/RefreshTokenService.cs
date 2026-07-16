using System.Security.Cryptography;
using System.Text;
using Microsoft.IdentityModel.Tokens;
using RealtimeChat.Application.Abstractions.Authentication;

namespace RealtimeChat.Infrastructure.Authentication;

public sealed class RefreshTokenService(JwtOptions options) : IRefreshTokenService
{
    private const int RandomByteCount = 64;

    public TimeSpan Lifetime => TimeSpan.FromDays(options.RefreshTokenDays);

    public GeneratedRefreshToken Generate()
    {
        var rawToken = Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(RandomByteCount));
        return new GeneratedRefreshToken(rawToken, Hash(rawToken));
    }

    public string Hash(string rawToken)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(rawToken);
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(rawToken)));
    }
}
