using RealtimeChat.Contracts.Integration;

namespace RealtimeChat.Mcp.Backend;

public interface IIntegrationApiClient
{
    Task<IntegrationConversationPageResponse> ListConversationsAsync(
        string? cursor,
        int limit,
        string? conversationType,
        CancellationToken cancellationToken);

    Task<IntegrationConversationDetailResponse> GetConversationAsync(
        Guid conversationId,
        CancellationToken cancellationToken);

    Task<IntegrationMessagePageResponse> GetMessagesAsync(
        Guid conversationId,
        string? cursor,
        int limit,
        CancellationToken cancellationToken);

    Task<IntegrationJoinGroupResponse> JoinGroupAsync(
        Guid conversationId,
        Guid botUserId,
        CancellationToken cancellationToken);
}

public sealed class IntegrationApiException(string code, string safeMessage, Exception? inner = null)
    : Exception(safeMessage, inner)
{
    public string Code { get; } = code;
}
