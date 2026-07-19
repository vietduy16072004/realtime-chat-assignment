using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Options;
using RealtimeChat.Mcp.Configuration;

namespace RealtimeChat.Mcp.Authentication;

public sealed class McpAccessTokenValidator
{
    private readonly byte[]? _configuredHash;

    public McpAccessTokenValidator(IOptions<McpOptions> options)
    {
        var token = options.Value.Authentication.AccessToken;
        _configuredHash = string.IsNullOrWhiteSpace(token)
            ? null
            : SHA256.HashData(Encoding.UTF8.GetBytes(token));
    }

    public bool IsValid(string? token)
    {
        if (_configuredHash is null || string.IsNullOrEmpty(token)) return false;
        var presented = SHA256.HashData(Encoding.UTF8.GetBytes(token));
        return CryptographicOperations.FixedTimeEquals(_configuredHash, presented);
    }
}
