using RealtimeChat.Contracts.Integration;
using RealtimeChat.Mcp.Backend;

namespace RealtimeChat.IntegrationTests.Mcp;

internal sealed class FakeIntegrationApiClient : IIntegrationApiClient
{
    public IntegrationConversationPageResponse Conversations { get; set; } = new([], null, false);
    public IntegrationConversationDetailResponse? Conversation { get; set; }
    public IntegrationMessagePageResponse Messages { get; set; } = new([], null, false);
    public IntegrationJoinGroupResponse? JoinResult { get; set; }
    public IntegrationApiException? Failure { get; set; }
    public string? ReceivedCursor { get; private set; }
    public int ReceivedLimit { get; private set; }
    public string? ReceivedConversationType { get; private set; }
    public Guid ReceivedBotUserId { get; private set; }
    public CancellationToken ReceivedCancellationToken { get; private set; }

    public Task<IntegrationConversationPageResponse> ListConversationsAsync(
        string? cursor,
        int limit,
        string? conversationType,
        CancellationToken cancellationToken)
    {
        ThrowIfNeeded();
        ReceivedCursor = cursor;
        ReceivedLimit = limit;
        ReceivedConversationType = conversationType;
        ReceivedCancellationToken = cancellationToken;
        return Task.FromResult(Conversations);
    }

    public Task<IntegrationConversationDetailResponse> GetConversationAsync(
        Guid conversationId,
        CancellationToken cancellationToken)
    {
        ThrowIfNeeded();
        ReceivedCancellationToken = cancellationToken;
        return Task.FromResult(Conversation!);
    }

    public Task<IntegrationMessagePageResponse> GetMessagesAsync(
        Guid conversationId,
        string? cursor,
        int limit,
        CancellationToken cancellationToken)
    {
        ThrowIfNeeded();
        ReceivedCursor = cursor;
        ReceivedLimit = limit;
        ReceivedCancellationToken = cancellationToken;
        return Task.FromResult(Messages);
    }

    public Task<IntegrationJoinGroupResponse> JoinGroupAsync(
        Guid conversationId,
        Guid botUserId,
        CancellationToken cancellationToken)
    {
        ThrowIfNeeded();
        ReceivedBotUserId = botUserId;
        ReceivedCancellationToken = cancellationToken;
        return Task.FromResult(JoinResult!);
    }

    private void ThrowIfNeeded()
    {
        if (Failure is not null) throw Failure;
    }
}
