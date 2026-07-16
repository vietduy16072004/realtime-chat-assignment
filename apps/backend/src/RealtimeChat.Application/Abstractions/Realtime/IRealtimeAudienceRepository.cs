namespace RealtimeChat.Application.Abstractions.Realtime;

public interface IRealtimeAudienceRepository
{
    Task<IReadOnlyList<Guid>> GetActiveConversationMemberUserIdsAsync(
        Guid conversationId,
        CancellationToken cancellationToken);

    Task<IReadOnlyList<Guid>> GetConversationPeerUserIdsAsync(
        Guid userId,
        CancellationToken cancellationToken);
}
