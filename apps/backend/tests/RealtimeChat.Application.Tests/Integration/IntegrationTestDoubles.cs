using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Tests.Integration;

internal sealed class FakeIntegrationRepository : IIntegrationRepository
{
    public IntegrationConversationPageReadModel ConversationPage { get; set; } = new([], false);
    public IntegrationConversationReadModel? Conversation { get; set; }
    public IntegrationMessagePageReadModel MessagePage { get; set; } = new([], false);
    public IntegrationConversationCursor? ReceivedConversationCursor { get; private set; }
    public IntegrationMessageCursor? ReceivedMessageCursor { get; private set; }
    public DateTimeOffset? ReceivedUpdatedSince { get; private set; }
    public ConversationType? ReceivedConversationType { get; private set; }
    public DateTimeOffset? ReceivedFrom { get; private set; }
    public DateTimeOffset? ReceivedTo { get; private set; }

    public Task<IntegrationConversationPageReadModel> ListConversationsAsync(
        IntegrationConversationCursor? cursor, int limit, DateTimeOffset? updatedSince,
        ConversationType? conversationType,
        CancellationToken cancellationToken)
    {
        ReceivedConversationCursor = cursor;
        ReceivedUpdatedSince = updatedSince;
        ReceivedConversationType = conversationType;
        return Task.FromResult(ConversationPage);
    }

    public Task<IntegrationConversationReadModel?> GetConversationAsync(
        Guid conversationId, CancellationToken cancellationToken) => Task.FromResult(Conversation);

    public Task<IntegrationMessagePageReadModel> ListConversationMessagesAsync(
        Guid conversationId, IntegrationMessageCursor? cursor, int limit,
        DateTimeOffset? from, DateTimeOffset? to, CancellationToken cancellationToken)
    {
        ReceivedMessageCursor = cursor;
        ReceivedFrom = from;
        ReceivedTo = to;
        return Task.FromResult(MessagePage);
    }

    public Task<IntegrationMessagePageReadModel> ListMessagesAsync(
        IntegrationMessageCursor? cursor, int limit, DateTimeOffset from, DateTimeOffset to,
        CancellationToken cancellationToken)
    {
        ReceivedMessageCursor = cursor;
        ReceivedFrom = from;
        ReceivedTo = to;
        return Task.FromResult(MessagePage);
    }
}
