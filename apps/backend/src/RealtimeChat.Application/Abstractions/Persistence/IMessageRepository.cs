using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Application.Abstractions.Persistence;

public sealed record MessageCursor(DateTimeOffset CreatedAt, Guid Id);

public sealed record ReplyMessageReadModel(
    Guid Id,
    Guid SenderId,
    string SenderUsername,
    string? Text,
    bool IsDeleted)
{
    public MessageType Type { get; init; } = MessageType.Text;
}

public sealed record MessageMediaReadModel(
    Guid Id,
    string OriginalFileName,
    string ContentType,
    long SizeBytes,
    int Width,
    int Height,
    MediaOrigin Origin = MediaOrigin.UserUpload);

public sealed record MessageReadModel(
    Guid Id,
    Guid ConversationId,
    Guid ClientMessageId,
    MessageType Type,
    Guid SenderId,
    string SenderUsername,
    string SenderEmail,
    string? Text,
    ReplyMessageReadModel? ReplyTo,
    DateTimeOffset CreatedAt,
    DateTimeOffset? EditedAt,
    DateTimeOffset? DeletedAt,
    int RecipientCount,
    int DeliveredCount,
    int ReadCount)
{
    public MessageMediaReadModel? Media { get; init; }
    public bool IsAiAssistant { get; init; }
}

public sealed record MessagePageReadModel(IReadOnlyList<MessageReadModel> Items, bool HasMore);

public interface IMessageRepository
{
    Task<Message?> GetBySenderAndClientMessageIdAsync(Guid senderId, Guid clientMessageId, CancellationToken cancellationToken);
    Task<Message?> GetByIdAsync(Guid messageId, CancellationToken cancellationToken);
    Task<Message?> GetTrackedAsync(Guid messageId, CancellationToken cancellationToken);
    Task<MessageReadModel?> GetResponseAsync(Guid messageId, CancellationToken cancellationToken);
    Task<MessagePageReadModel> ListAsync(Guid conversationId, MessageCursor? cursor, int limit, CancellationToken cancellationToken);
    Task AddAsync(Message message, CancellationToken cancellationToken);
}
