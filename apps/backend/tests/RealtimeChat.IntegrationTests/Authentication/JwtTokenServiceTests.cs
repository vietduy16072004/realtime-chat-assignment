using System.IdentityModel.Tokens.Jwt;
using RealtimeChat.Domain.Identity;
using RealtimeChat.Infrastructure.Authentication;

namespace RealtimeChat.IntegrationTests.Authentication;

public sealed class JwtTokenServiceTests
{
    [Fact]
    public void AccessTokenContainsRequiredClaimsAndExpirationWithoutPrivateHashes()
    {
        var options = TestJwtOptions.Create();
        var user = new User(
            Guid.NewGuid(), "user@example.test", "chat-user", "private-password-hash", DateTimeOffset.UtcNow);

        var result = new JwtTokenService(options).CreateAccessToken(user);
        var token = new JwtSecurityTokenHandler().ReadJwtToken(result.Token);

        Assert.Equal(user.Id.ToString(), token.Claims.Single(x => x.Type == JwtRegisteredClaimNames.Sub).Value);
        Assert.Equal(user.Username, token.Claims.Single(x => x.Type == JwtRegisteredClaimNames.Name).Value);
        Assert.Equal(user.Email, token.Claims.Single(x => x.Type == JwtRegisteredClaimNames.Email).Value);
        Assert.False(string.IsNullOrWhiteSpace(token.Claims.Single(x => x.Type == JwtRegisteredClaimNames.Jti).Value));
        Assert.True(result.ExpiresAt > DateTimeOffset.UtcNow);
        Assert.DoesNotContain(token.Claims, x => x.Value == user.PasswordHash);
        Assert.DoesNotContain(token.Claims, x => x.Type.Contains("refresh", StringComparison.OrdinalIgnoreCase));
    }
}

internal static class TestJwtOptions
{
    public static JwtOptions Create() => new()
    {
        Issuer = "test-issuer",
        Audience = "test-audience",
        SigningKey = "test-only-signing-key-with-32-plus-bytes",
        AccessTokenMinutes = 15,
        RefreshTokenDays = 7,
    };
}
