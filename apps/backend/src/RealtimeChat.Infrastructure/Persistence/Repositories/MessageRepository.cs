using Microsoft.EntityFrameworkCore;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Chat;
using RealtimeChat.Infrastructure.Configuration;

namespace RealtimeChat.Infrastructure.Persistence.Repositories;

public sealed class MessageRepository(
    RealtimeChatDbContext dbContext,
    ChatAssistantOptions? chatAssistant = null) : IMessageRepository
{
    public Task<Message?> GetBySenderAndClientMessageIdAsync(
        Guid senderId,
        Guid clientMessageId,
        CancellationToken cancellationToken) =>
        dbContext.Messages.AsNoTracking().SingleOrDefaultAsync(
            x => x.SenderId == senderId && x.ClientMessageId == clientMessageId,
            cancellationToken);

    public Task<Message?> GetByIdAsync(Guid messageId, CancellationToken cancellationToken) =>
        dbContext.Messages.AsNoTracking().SingleOrDefaultAsync(x => x.Id == messageId, cancellationToken);

    public Task<Message?> GetTrackedAsync(Guid messageId, CancellationToken cancellationToken) =>
        dbContext.Messages.SingleOrDefaultAsync(x => x.Id == messageId, cancellationToken);

    public Task<MessageReadModel?> GetResponseAsync(Guid messageId, CancellationToken cancellationToken) =>
        BuildReadQuery(dbContext.Messages.AsNoTracking().Where(x => x.Id == messageId))
            .SingleOrDefaultAsync(cancellationToken);

    public async Task<MessagePageReadModel> ListAsync(
        Guid conversationId,
        MessageCursor? cursor,
        int limit,
        CancellationToken cancellationToken)
    {
        var timeline = dbContext.Messages.AsNoTracking().Where(x => x.ConversationId == conversationId);
        if (cursor is not null)
        {
            timeline = timeline.Where(x =>
                x.CreatedAt < cursor.CreatedAt
                || (x.CreatedAt == cursor.CreatedAt && x.Id.CompareTo(cursor.Id) < 0));
        }

        var selected = await timeline
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.Id)
            .Select(x => x.Id)
            .Take(limit + 1)
            .ToListAsync(cancellationToken);
        var hasMore = selected.Count > limit;
        var pageIds = selected.Take(limit).ToArray();
        if (pageIds.Length == 0) return new MessagePageReadModel([], false);

        var items = await BuildReadQuery(
                dbContext.Messages.AsNoTracking().Where(x => pageIds.Contains(x.Id)))
            .ToListAsync(cancellationToken);
        return new MessagePageReadModel(
            items.OrderBy(x => x.CreatedAt).ThenBy(x => x.Id).ToArray(), hasMore);
    }

    public async Task AddAsync(Message message, CancellationToken cancellationToken) =>
        await dbContext.Messages.AddAsync(message, cancellationToken);

    private IQueryable<MessageReadModel> BuildReadQuery(IQueryable<Message> source) =>
        from message in source
        join sender in dbContext.Users.AsNoTracking() on message.SenderId equals sender.Id
        from media in dbContext.MediaAssets.AsNoTracking()
            .Where(x => message.MediaAssetId != null && x.Id == message.MediaAssetId)
            .DefaultIfEmpty()
        from reply in dbContext.Messages.AsNoTracking()
            .Where(x => message.ReplyToMessageId != null && x.Id == message.ReplyToMessageId)
            .DefaultIfEmpty()
        from replySender in dbContext.Users.AsNoTracking()
            .Where(x => reply != null && x.Id == reply.SenderId)
            .DefaultIfEmpty()
        select new MessageReadModel(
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
            dbContext.ConversationMembers.Count(x =>
                x.ConversationId == message.ConversationId
                && x.LeftAt == null
                && x.UserId != message.SenderId),
            dbContext.MessageReceipts.Count(receipt =>
                receipt.MessageId == message.Id
                && receipt.DeliveredAt != null
                && receipt.UserId != message.SenderId
                && dbContext.ConversationMembers.Any(member =>
                    member.ConversationId == message.ConversationId
                    && member.UserId == receipt.UserId
                    && member.LeftAt == null)),
            dbContext.MessageReceipts.Count(receipt =>
                receipt.MessageId == message.Id
                && receipt.ReadAt != null
                && receipt.UserId != message.SenderId
                && dbContext.ConversationMembers.Any(member =>
                    member.ConversationId == message.ConversationId
                    && member.UserId == receipt.UserId
                    && member.LeftAt == null)))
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
        };
}
