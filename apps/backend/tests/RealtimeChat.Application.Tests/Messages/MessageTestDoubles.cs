using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Tests.Conversations;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Tests.Messages;

internal sealed class FakeMessageRepository(FakeConversationRepository conversations) : IMessageRepository
{
    public List<Message> Messages { get; } = [];
    public List<MessageReceipt> Receipts { get; } = [];
    public Queue<Message?> LookupResults { get; } = [];
    public int AddCount { get; private set; }
    public Func<Guid, MessageMediaReadModel?>? MediaResolver { get; set; }

    public Task<Message?> GetBySenderAndClientMessageIdAsync(
        Guid senderId, Guid clientMessageId, CancellationToken cancellationToken)
    {
        if (LookupResults.Count > 0) return Task.FromResult(LookupResults.Dequeue());
        return Task.FromResult(Messages.SingleOrDefault(
            x => x.SenderId == senderId && x.ClientMessageId == clientMessageId));
    }

    public Task<Message?> GetByIdAsync(Guid messageId, CancellationToken cancellationToken) =>
        Task.FromResult(Messages.SingleOrDefault(x => x.Id == messageId));

    public Task<Message?> GetTrackedAsync(Guid messageId, CancellationToken cancellationToken) =>
        Task.FromResult(Messages.SingleOrDefault(x => x.Id == messageId));

    public Task<MessageReadModel?> GetResponseAsync(Guid messageId, CancellationToken cancellationToken) =>
        Task.FromResult(Build(Messages.SingleOrDefault(x => x.Id == messageId)));

    public Task<MessagePageReadModel> ListAsync(
        Guid conversationId, MessageCursor? cursor, int limit, CancellationToken cancellationToken)
    {
        var query = Messages.Where(x => x.ConversationId == conversationId);
        if (cursor is not null)
            query = query.Where(x => x.CreatedAt < cursor.CreatedAt
                || (x.CreatedAt == cursor.CreatedAt && x.Id.CompareTo(cursor.Id) < 0));
        var selected = query.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
            .Take(limit + 1).ToArray();
        var result = selected.Take(limit).Select(Build).Cast<MessageReadModel>()
            .OrderBy(x => x.CreatedAt).ThenBy(x => x.Id).ToArray();
        return Task.FromResult(new MessagePageReadModel(result, selected.Length > limit));
    }

    public Task AddAsync(Message message, CancellationToken cancellationToken)
    {
        AddCount++;
        if (!Messages.Contains(message)) Messages.Add(message);
        return Task.CompletedTask;
    }

    private MessageReadModel? Build(Message? message)
    {
        if (message is null) return null;
        var reply = Messages.SingleOrDefault(x => x.Id == message.ReplyToMessageId);
        var activeMembers = conversations.Memberships
            .Where(x => x.ConversationId == message.ConversationId && x.IsActive && x.UserId != message.SenderId)
            .ToArray();
        var activeIds = activeMembers.Select(x => x.UserId).ToHashSet();
        var receipts = Receipts.Where(x => x.MessageId == message.Id && activeIds.Contains(x.UserId)).ToArray();
        return new MessageReadModel(
            message.Id,
            message.ConversationId,
            message.ClientMessageId,
            message.Type,
            message.SenderId,
            $"user-{message.SenderId:N}",
            $"{message.SenderId:N}@example.test",
            message.DeletedAt.HasValue ? null : message.Text,
            reply is null
                ? null
                : new ReplyMessageReadModel(
                    reply.Id,
                    reply.SenderId,
                    $"user-{reply.SenderId:N}",
                    reply.DeletedAt.HasValue ? null : reply.Text,
                    reply.DeletedAt.HasValue),
            message.CreatedAt,
            message.EditedAt,
            message.DeletedAt,
            activeMembers.Length,
            receipts.Count(x => x.DeliveredAt.HasValue),
            receipts.Count(x => x.ReadAt.HasValue))
        {
            Media = message.MediaAssetId.HasValue && message.DeletedAt is null
                ? MediaResolver?.Invoke(message.MediaAssetId.Value)
                : null,
        };
    }
}

internal sealed class FakeMessageReceiptRepository(FakeMessageRepository messages) : IMessageReceiptRepository
{
    public int AddCount { get; private set; }

    public Task<MessageReceipt?> GetTrackedAsync(
        Guid messageId, Guid userId, CancellationToken cancellationToken) =>
        Task.FromResult(messages.Receipts.SingleOrDefault(
            x => x.MessageId == messageId && x.UserId == userId));

    public Task AddAsync(MessageReceipt receipt, CancellationToken cancellationToken)
    {
        AddCount++;
        if (!messages.Receipts.Contains(receipt)) messages.Receipts.Add(receipt);
        return Task.CompletedTask;
    }
}
