using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;
using RealtimeChat.Contracts.Integration;
using RealtimeChat.Mcp.Configuration;

namespace RealtimeChat.Mcp.Backend;

public sealed class IntegrationApiClient(
    HttpClient httpClient,
    IOptions<McpOptions> options) : IIntegrationApiClient
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly McpOptions _options = options.Value;

    public Task<IntegrationConversationPageResponse> ListConversationsAsync(
        string? cursor,
        int limit,
        string? conversationType,
        CancellationToken cancellationToken)
    {
        var query = new List<string> { $"limit={limit}" };
        if (!string.IsNullOrWhiteSpace(cursor))
            query.Add($"cursor={Uri.EscapeDataString(cursor)}");
        if (!string.IsNullOrWhiteSpace(conversationType))
            query.Add($"conversationType={Uri.EscapeDataString(conversationType)}");
        return SendAsync<IntegrationConversationPageResponse>(
            HttpMethod.Get,
            $"api/integration/conversations?{string.Join('&', query)}",
            null,
            cancellationToken);
    }

    public Task<IntegrationConversationDetailResponse> GetConversationAsync(
        Guid conversationId,
        CancellationToken cancellationToken) =>
        SendAsync<IntegrationConversationDetailResponse>(
            HttpMethod.Get,
            $"api/integration/conversations/{conversationId:D}",
            null,
            cancellationToken);

    public Task<IntegrationMessagePageResponse> GetMessagesAsync(
        Guid conversationId,
        string? cursor,
        int limit,
        CancellationToken cancellationToken)
    {
        var path = $"api/integration/conversations/{conversationId:D}/messages?limit={limit}";
        if (!string.IsNullOrWhiteSpace(cursor))
            path += $"&cursor={Uri.EscapeDataString(cursor)}";
        return SendAsync<IntegrationMessagePageResponse>(
            HttpMethod.Get,
            path,
            null,
            cancellationToken);
    }

    public Task<IntegrationJoinGroupResponse> JoinGroupAsync(
        Guid conversationId,
        Guid botUserId,
        CancellationToken cancellationToken) =>
        SendAsync<IntegrationJoinGroupResponse>(
            HttpMethod.Post,
            $"api/integration/conversations/{conversationId:D}/join",
            new IntegrationJoinGroupRequest(botUserId),
            cancellationToken);

    private async Task<T> SendAsync<T>(
        HttpMethod method,
        string path,
        object? body,
        CancellationToken cancellationToken)
    {
        EnsureConfigured();
        using var request = new HttpRequestMessage(method, path);
        request.Headers.TryAddWithoutValidation("X-Integration-Key", _options.IntegrationKey);
        request.Headers.UserAgent.ParseAdd("realtime-chat-mcp/1.0");
        var correlationId = Activity.Current?.TraceId.ToString() ?? Guid.NewGuid().ToString("N");
        request.Headers.TryAddWithoutValidation("X-Correlation-ID", correlationId);
        if (body is not null) request.Content = JsonContent.Create(body, options: JsonOptions);

        try
        {
            using var response = await httpClient.SendAsync(
                request,
                HttpCompletionOption.ResponseHeadersRead,
                cancellationToken);
            if (!response.IsSuccessStatusCode)
                throw await MapStatusAsync(response, cancellationToken);
            try
            {
                var value = await response.Content.ReadFromJsonAsync<T>(JsonOptions, cancellationToken);
                return value ?? throw Malformed();
            }
            catch (JsonException exception)
            {
                throw Malformed(exception);
            }
            catch (NotSupportedException exception)
            {
                throw Malformed(exception);
            }
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new IntegrationApiException(
                "integration_api_timeout",
                "The Backend Integration API timed out.");
        }
        catch (HttpRequestException exception)
        {
            throw new IntegrationApiException(
                "integration_api_unavailable",
                "The Backend Integration API is unavailable.",
                exception);
        }
    }

    private void EnsureConfigured()
    {
        if (!_options.HasValidBackendUrl || string.IsNullOrWhiteSpace(_options.IntegrationKey))
            throw new IntegrationApiException(
                "integration_api_not_configured",
                "The Backend Integration API is not configured.");
    }

    private static async Task<IntegrationApiException> MapStatusAsync(
        HttpResponseMessage response,
        CancellationToken cancellationToken)
    {
        var safeCode = await ReadSafeCodeAsync(response, cancellationToken);
        if (safeCode is "conversation_not_found" or "direct_conversation_cannot_be_joined"
            or "bot_user_not_found")
            return new(safeCode, safeCode switch
            {
                "conversation_not_found" => "The requested conversation was not found.",
                "direct_conversation_cannot_be_joined" => "Direct conversations cannot be joined.",
                _ => "The configured ChatGPT Assistant user was not found.",
            });
        return response.StatusCode switch
        {
            HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden => new(
            "integration_api_unauthorized",
            "The Backend Integration API rejected the server credentials."),
            HttpStatusCode.NotFound => new(
            "conversation_not_found",
            "The requested conversation was not found."),
            HttpStatusCode.BadRequest => new(
            "invalid_argument",
            "The Backend Integration API rejected the request."),
            _ => new(
            "integration_api_unavailable",
            "The Backend Integration API is unavailable."),
        };
    }

    private static async Task<string?> ReadSafeCodeAsync(
        HttpResponseMessage response,
        CancellationToken cancellationToken)
    {
        try
        {
            await using var stream = await response.Content.ReadAsStreamAsync(cancellationToken);
            using var document = await JsonDocument.ParseAsync(stream, cancellationToken: cancellationToken);
            return document.RootElement.TryGetProperty("code", out var code)
                ? code.GetString()
                : null;
        }
        catch (JsonException) { return null; }
        catch (NotSupportedException) { return null; }
    }

    private static IntegrationApiException Malformed(Exception? inner = null) => new(
        "malformed_backend_response",
        "The Backend Integration API returned an invalid response.",
        inner);
}
