using RealtimeChat.Application.Abstractions.Realtime;

namespace RealtimeChat.Application.Tests.Realtime;

internal sealed record PublishedEvent(
    string EventName,
    object Payload,
    IReadOnlyCollection<Guid> UserIds,
    Guid? ConversationId,
    Guid? MessageId);

internal sealed class FakeRealtimePublisher : IRealtimeEventPublisher
{
    public List<PublishedEvent> Events { get; } = [];
    public bool ThrowOnPublish { get; set; }
    public Func<bool>? PersistenceCompleted { get; set; }
    public bool PublishedAfterPersistence { get; private set; } = true;

    public Task PublishToUsersAsync(
        string eventName,
        object payload,
        IReadOnlyCollection<Guid> userIds,
        Guid? conversationId,
        Guid? messageId,
        CancellationToken cancellationToken)
    {
        if (PersistenceCompleted is not null)
            PublishedAfterPersistence &= PersistenceCompleted();
        if (ThrowOnPublish) throw new InvalidOperationException("simulated realtime failure");
        Events.Add(new PublishedEvent(eventName, payload, userIds, conversationId, messageId));
        return Task.CompletedTask;
    }
}

internal sealed class FakeRealtimeAudience(params Guid[] userIds) : IRealtimeAudienceRepository
{
    public IReadOnlyList<Guid> UserIds { get; set; } = userIds;

    public Task<IReadOnlyList<Guid>> GetActiveConversationMemberUserIdsAsync(
        Guid conversationId, CancellationToken cancellationToken) => Task.FromResult(UserIds);

    public Task<IReadOnlyList<Guid>> GetConversationPeerUserIdsAsync(
        Guid userId, CancellationToken cancellationToken) => Task.FromResult(UserIds);
}
