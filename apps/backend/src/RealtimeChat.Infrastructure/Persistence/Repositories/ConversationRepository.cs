using Microsoft.EntityFrameworkCore;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Infrastructure.Configuration;

namespace RealtimeChat.Infrastructure.Persistence.Repositories;

public sealed class ConversationRepository(
    RealtimeChatDbContext dbContext,
    ChatAssistantOptions? chatAssistant = null) : IConversationRepository
{
    public Task<Conversation?> GetDirectByKeyAsync(string directKey, CancellationToken cancellationToken) =>
        dbContext.Conversations.AsNoTracking()
            .SingleOrDefaultAsync(x => x.DirectKey == directKey, cancellationToken);

    public Task<Conversation?> GetTrackedAsync(Guid conversationId, CancellationToken cancellationToken) =>
        dbContext.Conversations.SingleOrDefaultAsync(x => x.Id == conversationId, cancellationToken);

    public Task<ConversationMember?> GetMembershipTrackedAsync(
        Guid conversationId,
        Guid userId,
        CancellationToken cancellationToken) =>
        dbContext.ConversationMembers.SingleOrDefaultAsync(
            x => x.ConversationId == conversationId && x.UserId == userId,
            cancellationToken);

    public async Task<IReadOnlyList<ConversationMember>> GetActiveMembershipsTrackedAsync(
        Guid conversationId,
        CancellationToken cancellationToken) =>
        await dbContext.ConversationMembers
            .Where(x => x.ConversationId == conversationId && x.LeftAt == null)
            .ToListAsync(cancellationToken);

    public async Task<ConversationReadModel?> GetDetailAsync(
        Guid conversationId,
        Guid currentUserId,
        CancellationToken cancellationToken)
    {
        var models = await BuildReadModelsAsync(new[] { conversationId }, currentUserId, cancellationToken);
        return models.SingleOrDefault();
    }

    public async Task<IReadOnlyList<ConversationReadModel>> ListAsync(
        Guid currentUserId,
        CancellationToken cancellationToken)
    {
        var ids = await dbContext.ConversationMembers.AsNoTracking()
            .Where(x => x.UserId == currentUserId && x.LeftAt == null)
            .Select(x => x.ConversationId)
            .ToListAsync(cancellationToken);
        return await BuildReadModelsAsync(ids, currentUserId, cancellationToken);
    }

    public async Task AddAsync(
        Conversation conversation,
        IReadOnlyCollection<ConversationMember> members,
        CancellationToken cancellationToken)
    {
        if (dbContext.Entry(conversation).State == EntityState.Detached)
            await dbContext.Conversations.AddAsync(conversation, cancellationToken);
        await dbContext.ConversationMembers.AddRangeAsync(members, cancellationToken);
    }

    private async Task<IReadOnlyList<ConversationReadModel>> BuildReadModelsAsync(
        IReadOnlyCollection<Guid> conversationIds,
        Guid currentUserId,
        CancellationToken cancellationToken)
    {
        if (conversationIds.Count == 0) return [];

        var conversations = await dbContext.Conversations.AsNoTracking()
            .Where(x => conversationIds.Contains(x.Id))
            .OrderByDescending(x => x.LastMessageAt.HasValue)
            .ThenByDescending(x => x.LastMessageAt)
            .ThenByDescending(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .ToListAsync(cancellationToken);

        var members = await (
            from membership in dbContext.ConversationMembers.AsNoTracking()
            join user in dbContext.Users.AsNoTracking() on membership.UserId equals user.Id
            where conversationIds.Contains(membership.ConversationId) && membership.LeftAt == null
            orderby membership.ConversationId, user.NormalizedUsername, user.Id
            select new
            {
                membership.ConversationId,
                membership.UserId,
                user.Username,
                user.Email,
                membership.Role,
                membership.JoinedAt,
            }).ToListAsync(cancellationToken);

        var latestMessageIds = dbContext.Messages.AsNoTracking()
            .Where(x => conversationIds.Contains(x.ConversationId))
            .GroupBy(x => x.ConversationId)
            .Select(group => group
                .OrderByDescending(x => x.CreatedAt)
                .ThenByDescending(x => x.Id)
                .Select(x => x.Id)
                .First());
        var lastMessages = await (
            from message in dbContext.Messages.AsNoTracking()
            join sender in dbContext.Users.AsNoTracking() on message.SenderId equals sender.Id
            where latestMessageIds.Contains(message.Id)
            select new
            {
                message.ConversationId,
                Value = new ConversationLastMessageReadModel(
                    message.Id,
                    message.SenderId,
                    sender.Username,
                    message.Type,
                    message.DeletedAt != null ? null : message.Text,
                    message.CreatedAt,
                    message.DeletedAt != null)
                {
                    IsAiAssistant = chatAssistant != null
                        && chatAssistant.UserId.HasValue
                        && message.SenderId == chatAssistant.UserId.Value,
                },
            }).ToListAsync(cancellationToken);

        var unreadCounts = await dbContext.Messages.AsNoTracking()
            .Where(message =>
                conversationIds.Contains(message.ConversationId)
                && message.SenderId != currentUserId
                && message.DeletedAt == null
                && !dbContext.MessageReceipts.Any(receipt =>
                    receipt.MessageId == message.Id
                    && receipt.UserId == currentUserId
                    && receipt.ReadAt != null))
            .GroupBy(message => message.ConversationId)
            .Select(group => new { ConversationId = group.Key, Count = group.Count() })
            .ToDictionaryAsync(x => x.ConversationId, x => x.Count, cancellationToken);

        return conversations.Select(conversation =>
        {
            var conversationMembers = members
                .Where(x => x.ConversationId == conversation.Id)
                .Select(x => new ConversationMemberReadModel(
                    x.UserId, x.Username, x.Email, x.Role, x.JoinedAt)
                {
                    IsAiAssistant = chatAssistant?.IsAssistant(x.UserId) == true,
                })
                .ToArray();
            var currentRole = conversationMembers.Single(x => x.UserId == currentUserId).Role;
            var lastMessage = lastMessages.SingleOrDefault(x => x.ConversationId == conversation.Id)?.Value;
            return new ConversationReadModel(
                conversation.Id,
                conversation.Type,
                conversation.Title,
                conversation.CreatedAt,
                conversation.LastMessageAt,
                currentRole,
                conversationMembers,
                lastMessage,
                unreadCounts.GetValueOrDefault(conversation.Id));
        }).ToArray();
    }
}
