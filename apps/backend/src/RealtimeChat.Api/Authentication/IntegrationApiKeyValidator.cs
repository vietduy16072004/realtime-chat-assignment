using System.Security.Cryptography;
using System.Text;

namespace RealtimeChat.Api.Authentication;

public interface IIntegrationApiKeyValidator
{
    bool IsConfigured { get; }
    bool IsValid(string? presentedKey);
}

public sealed class IntegrationApiKeyValidator(IConfiguration configuration) : IIntegrationApiKeyValidator
{
    private readonly byte[]? _configuredHash = HashConfigured(configuration);

    public bool IsConfigured => _configuredHash is not null;

    public bool IsValid(string? presentedKey)
    {
        if (_configuredHash is null || string.IsNullOrEmpty(presentedKey)) return false;
        var presentedHash = SHA256.HashData(Encoding.UTF8.GetBytes(presentedKey));
        return CryptographicOperations.FixedTimeEquals(_configuredHash, presentedHash);
    }

    private static byte[]? HashConfigured(IConfiguration configuration)
    {
        var configured = configuration[IntegrationAuthenticationDefaults.ConfigurationKey];
        return string.IsNullOrWhiteSpace(configured)
            ? null
            : SHA256.HashData(Encoding.UTF8.GetBytes(configured));
    }
}
