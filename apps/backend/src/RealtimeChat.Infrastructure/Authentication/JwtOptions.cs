using System.Text;
using Microsoft.Extensions.Configuration;

namespace RealtimeChat.Infrastructure.Authentication;

public sealed class JwtOptions
{
    public required string Issuer { get; init; }
    public required string Audience { get; init; }
    public required string SigningKey { get; init; }
    public int AccessTokenMinutes { get; init; }
    public int RefreshTokenDays { get; init; }

    public static JwtOptions FromConfiguration(IConfiguration configuration)
    {
        var section = configuration.GetSection("Jwt");
        var options = new JwtOptions
        {
            Issuer = section["Issuer"]?.Trim() ?? string.Empty,
            Audience = section["Audience"]?.Trim() ?? string.Empty,
            SigningKey = section["SigningKey"] ?? string.Empty,
            AccessTokenMinutes = section.GetValue<int>("AccessTokenMinutes"),
            RefreshTokenDays = section.GetValue<int>("RefreshTokenDays"),
        };

        if (string.IsNullOrWhiteSpace(options.Issuer)) throw new InvalidOperationException("Jwt:Issuer is required.");
        if (string.IsNullOrWhiteSpace(options.Audience)) throw new InvalidOperationException("Jwt:Audience is required.");
        if (Encoding.UTF8.GetByteCount(options.SigningKey) < 32)
            throw new InvalidOperationException("Jwt:SigningKey must contain at least 32 UTF-8 bytes.");
        if (options.AccessTokenMinutes <= 0)
            throw new InvalidOperationException("Jwt:AccessTokenMinutes must be greater than zero.");
        if (options.RefreshTokenDays <= 0 ||
            TimeSpan.FromDays(options.RefreshTokenDays) <= TimeSpan.FromMinutes(options.AccessTokenMinutes))
            throw new InvalidOperationException("Jwt:RefreshTokenDays must exceed the access-token duration.");

        return options;
    }
}
