using Microsoft.EntityFrameworkCore;
using RealtimeChat.Application.Abstractions.Realtime;

namespace RealtimeChat.Infrastructure.Persistence.Repositories;

public sealed class RealtimeAudienceRepository(RealtimeChatDbContext dbContext)
    : IRealtimeAudienceRepository
{
    public async Task<IReadOnlyList<Guid>> GetActiveConversationMemberUserIdsAsync(
        Guid conversationId,
        CancellationToken cancellationToken) =>
        await dbContext.ConversationMembers.AsNoTracking()
            .Where(x => x.ConversationId == conversationId && x.LeftAt == null)
            .Select(x => x.UserId)
            .Distinct()
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<Guid>> GetConversationPeerUserIdsAsync(
        Guid userId,
        CancellationToken cancellationToken)
    {
        var conversationIds = dbContext.ConversationMembers.AsNoTracking()
            .Where(x => x.UserId == userId && x.LeftAt == null)
            .Select(x => x.ConversationId);
        return await dbContext.ConversationMembers.AsNoTracking()
            .Where(x => conversationIds.Contains(x.ConversationId) && x.LeftAt == null)
            .Select(x => x.UserId)
            .Distinct()
            .ToListAsync(cancellationToken);
    }
}
