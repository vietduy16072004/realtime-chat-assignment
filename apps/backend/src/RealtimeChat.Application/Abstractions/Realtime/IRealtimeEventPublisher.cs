namespace RealtimeChat.Application.Abstractions.Realtime;

public interface IRealtimeEventPublisher
{
    Task PublishToUsersAsync(
        string eventName,
        object payload,
        IReadOnlyCollection<Guid> userIds,
        Guid? conversationId,
        Guid? messageId,
        CancellationToken cancellationToken);
}
