namespace RealtimeChat.Mcp.Configuration;

public sealed class McpOptions
{
    public const string SectionName = "Mcp";

    public string BackendBaseUrl { get; init; } = "http://localhost:5157";
    public string IntegrationKey { get; init; } = string.Empty;
    public string ChatGptBotUserId { get; init; } = string.Empty;
    public McpAuthenticationOptions Authentication { get; init; } = new();

    public bool TryGetBotUserId(out Guid id) =>
        Guid.TryParse(ChatGptBotUserId, out id) && id != Guid.Empty;

    public bool HasValidBackendUrl =>
        Uri.TryCreate(BackendBaseUrl, UriKind.Absolute, out var uri)
        && uri.Scheme is "http" or "https";

    public bool IsReady =>
        HasValidBackendUrl
        && !string.IsNullOrWhiteSpace(IntegrationKey)
        && TryGetBotUserId(out _)
        && Authentication.Enabled
        && !string.IsNullOrWhiteSpace(Authentication.AccessToken);
}

public sealed class McpAuthenticationOptions
{
    public bool Enabled { get; init; } = true;
    public string AccessToken { get; init; } = string.Empty;
    public bool AllowTestBypass { get; init; }
}
