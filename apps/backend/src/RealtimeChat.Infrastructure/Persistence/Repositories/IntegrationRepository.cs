using Microsoft.EntityFrameworkCore;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Infrastructure.Configuration;

namespace RealtimeChat.Infrastructure.Persistence.Repositories;

public sealed class IntegrationRepository(
    RealtimeChatDbContext dbContext,
    ChatAssistantOptions? chatAssistant = null) : IIntegrationRepository
{
    public async Task<IntegrationConversationPageReadModel> ListConversationsAsync(
        IntegrationConversationCursor? cursor,
        int limit,
        DateTimeOffset? updatedSince,
        ConversationType? conversationType,
        CancellationToken cancellationToken)
    {
        var query = dbContext.Conversations.AsNoTracking().AsQueryable();
        if (conversationType.HasValue)
            query = query.Where(x => x.Type == conversationType.Value);
        if (updatedSince.HasValue)
            query = query.Where(x => (x.LastMessageAt ?? x.CreatedAt) >= updatedSince.Value);
        if (cursor is not null)
        {
            if (cursor.LastMessageAt.HasValue)
            {
                query = query.Where(x =>
                    x.LastMessageAt == null
                    || x.LastMessageAt < cursor.LastMessageAt
                    || (x.LastMessageAt == cursor.LastMessageAt && x.CreatedAt < cursor.CreatedAt)
                    || (x.LastMessageAt == cursor.LastMessageAt
                        && x.CreatedAt == cursor.CreatedAt
                        && x.Id.CompareTo(cursor.Id) > 0));
            }
            else
            {
                query = query.Where(x => x.LastMessageAt == null
                    && (x.CreatedAt < cursor.CreatedAt
                        || (x.CreatedAt == cursor.CreatedAt && x.Id.CompareTo(cursor.Id) > 0)));
            }
        }

        var conversations = await query
            .OrderByDescending(x => x.LastMessageAt.HasValue)
            .ThenByDescending(x => x.LastMessageAt)
            .ThenByDescending(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .Take(limit + 1)
            .Select(x => new
            {
                x.Id,
                x.Type,
                x.Title,
                x.CreatedAt,
                x.LastMessageAt,
                LastMessage = dbContext.Messages.AsNoTracking()
                    .Where(message => message.ConversationId == x.Id)
                    .OrderByDescending(message => message.CreatedAt)
                    .ThenByDescending(message => message.Id)
                    .Select(message => new
                    {
                        message.Type,
                        message.Text,
                        message.DeletedAt,
                        IsAiGenerated = message.DeletedAt == null
                            && dbContext.MediaAssets.AsNoTracking().Any(media =>
                                message.MediaAssetId != null
                                && media.Id == message.MediaAssetId
                                && media.DeletedAt == null
                                && media.Origin == RealtimeChat.Domain.Media.MediaOrigin.AiGenerated),
                    })
                    .FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);
        var hasMore = conversations.Count > limit;
        var selected = conversations.Take(limit).ToArray();
        var selectedIds = selected.Select(x => x.Id).ToArray();
        var members = await GetMembersAsync(selectedIds, cancellationToken);
        return new(
            selected.Select(x =>
            {
                var last = x.LastMessage;
                return new IntegrationConversationReadModel(
                    x.Id, x.Type, x.Title, x.CreatedAt, x.LastMessageAt,
                    members.Where(member => member.ConversationId == x.Id)
                        .Select(member => member.Member).ToArray())
                {
                    LastMessage = last is null
                        ? null
                        : new(
                            last.Type,
                            last.DeletedAt.HasValue ? null : last.Text,
                            last.DeletedAt.HasValue,
                            last.IsAiGenerated),
                };
            }).ToArray(),
            hasMore);
    }

    public async Task<IntegrationConversationReadModel?> GetConversationAsync(
        Guid conversationId, CancellationToken cancellationToken)
    {
        var conversation = await dbContext.Conversations.AsNoTracking()
            .Where(x => x.Id == conversationId)
            .Select(x => new { x.Id, x.Type, x.Title, x.CreatedAt, x.LastMessageAt })
            .SingleOrDefaultAsync(cancellationToken);
        if (conversation is null) return null;
        var members = await GetMembersAsync([conversationId], cancellationToken);
        return new(
            conversation.Id, conversation.Type, conversation.Title,
            conversation.CreatedAt, conversation.LastMessageAt,
            members.Select(x => x.Member).ToArray());
    }

    public Task<IntegrationMessagePageReadModel> ListConversationMessagesAsync(
        Guid conversationId,
        IntegrationMessageCursor? cursor,
        int limit,
        DateTimeOffset? from,
        DateTimeOffset? to,
        CancellationToken cancellationToken) =>
        ListMessagesCoreAsync(
            dbContext.Messages.AsNoTracking().Where(x => x.ConversationId == conversationId),
            cursor, limit, from, to, cancellationToken);

    public Task<IntegrationMessagePageReadModel> ListMessagesAsync(
        IntegrationMessageCursor? cursor,
        int limit,
        DateTimeOffset from,
        DateTimeOffset to,
        CancellationToken cancellationToken) =>
        ListMessagesCoreAsync(
            dbContext.Messages.AsNoTracking(), cursor, limit, from, to, cancellationToken);

    private async Task<IntegrationMessagePageReadModel> ListMessagesCoreAsync(
        IQueryable<Message> source,
        IntegrationMessageCursor? cursor,
        int limit,
        DateTimeOffset? from,
        DateTimeOffset? to,
        CancellationToken cancellationToken)
    {
        if (from.HasValue) source = source.Where(x => x.CreatedAt >= from.Value);
        if (to.HasValue) source = source.Where(x => x.CreatedAt <= to.Value);
        if (cursor is not null)
            source = source.Where(x => x.CreatedAt > cursor.CreatedAt
                || (x.CreatedAt == cursor.CreatedAt && x.Id.CompareTo(cursor.Id) > 0));
        source = source.OrderBy(x => x.CreatedAt).ThenBy(x => x.Id).Take(limit + 1);
        var items = await BuildMessageQuery(source)
            .ToListAsync(cancellationToken);
        return new(items.Take(limit).ToArray(), items.Count > limit);
    }

    private IQueryable<IntegrationMessageReadModel> BuildMessageQuery(IQueryable<Message> source) =>
        from message in source
        join sender in dbContext.Users.AsNoTracking() on message.SenderId equals sender.Id
        join conversation in dbContext.Conversations.AsNoTracking() on message.ConversationId equals conversation.Id
        from media in dbContext.MediaAssets.AsNoTracking()
            .Where(x => message.MediaAssetId != null && x.Id == message.MediaAssetId)
            .DefaultIfEmpty()
        from reply in dbContext.Messages.AsNoTracking()
            .Where(x => message.ReplyToMessageId != null && x.Id == message.ReplyToMessageId)
            .DefaultIfEmpty()
        from replySender in dbContext.Users.AsNoTracking()
            .Where(x => reply != null && x.Id == reply.SenderId)
            .DefaultIfEmpty()
        select new IntegrationMessageReadModel(
            new MessageReadModel(
                message.Id,
                message.ConversationId,
                message.ClientMessageId,
                message.Type,
                message.SenderId,
                sender.Username,
                sender.Email,
                message.DeletedAt != null ? null : message.Text,
                reply == null
                    ? null
                    : new ReplyMessageReadModel(
                        reply.Id,
                        reply.SenderId,
                        replySender!.Username,
                        reply.DeletedAt != null ? null : reply.Text,
                        reply.DeletedAt != null)
                    { Type = reply.Type },
                message.CreatedAt,
                message.EditedAt,
                message.DeletedAt,
                0,
                0,
                0)
            {
                IsAiAssistant = chatAssistant != null
                    && chatAssistant.UserId.HasValue
                    && message.SenderId == chatAssistant.UserId.Value,
                Media = message.DeletedAt != null || media == null || media.DeletedAt != null
                    ? null
                    : new MessageMediaReadModel(
                        media.Id,
                        media.OriginalFileName,
                        media.ContentType,
                        media.SizeBytes,
                        media.Width,
                        media.Height,
                        media.Origin),
            },
            conversation.Type,
            conversation.Title);

    private async Task<IReadOnlyList<MemberWithConversation>> GetMembersAsync(
        IReadOnlyCollection<Guid> conversationIds, CancellationToken cancellationToken)
    {
        if (conversationIds.Count == 0) return [];
        return await (
            from membership in dbContext.ConversationMembers.AsNoTracking()
            join user in dbContext.Users.AsNoTracking() on membership.UserId equals user.Id
            where conversationIds.Contains(membership.ConversationId) && membership.LeftAt == null
            orderby membership.ConversationId, user.NormalizedUsername, user.Id
            select new MemberWithConversation(
                membership.ConversationId,
                new ConversationMemberReadModel(
                    user.Id, user.Username, user.Email, membership.Role, membership.JoinedAt)
                {
                    IsAiAssistant = chatAssistant != null
                        && chatAssistant.UserId.HasValue
                        && user.Id == chatAssistant.UserId.Value,
                }))
            .ToListAsync(cancellationToken);
    }

    private sealed record MemberWithConversation(
        Guid ConversationId, ConversationMemberReadModel Member);
}
