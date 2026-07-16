using RealtimeChat.Domain.Common;

namespace RealtimeChat.Domain.Chat;

public sealed class Message
{
    public const int MaxTextLength = 4_000;
    private Message() { }

    public Message(
        Guid id,
        Guid conversationId,
        Guid senderId,
        Guid clientMessageId,
        MessageType type,
        string? text,
        Guid? replyToMessageId,
        DateTimeOffset createdAt,
        Guid? mediaAssetId = null)
    {
        if (id == Guid.Empty || conversationId == Guid.Empty || senderId == Guid.Empty)
            throw new DomainException("Message, conversation, and sender ids are required.");
        if (clientMessageId == Guid.Empty) throw new DomainException("Client message id is required.");
        if (replyToMessageId == Guid.Empty) throw new DomainException("Reply message id is invalid.");
        if (mediaAssetId == Guid.Empty) throw new DomainException("Media asset id is invalid.");
        if (type != MessageType.Image && mediaAssetId.HasValue)
            throw new DomainException("Only image messages can contain media.");
        if (type == MessageType.Image && !mediaAssetId.HasValue)
            throw new DomainException("Image messages require a media asset.");

        Id = id;
        ConversationId = conversationId;
        SenderId = senderId;
        ClientMessageId = clientMessageId;
        Type = type;
        Text = NormalizeText(type, text);
        ReplyToMessageId = replyToMessageId;
        MediaAssetId = mediaAssetId;
        CreatedAt = createdAt.ToUniversalTime();
    }

    public Guid Id { get; private set; }
    public Guid ConversationId { get; private set; }
    public Guid SenderId { get; private set; }
    public Guid ClientMessageId { get; private set; }
    public MessageType Type { get; private set; }
    public string? Text { get; private set; }
    public Guid? ReplyToMessageId { get; private set; }
    public Guid? MediaAssetId { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset? EditedAt { get; private set; }
    public DateTimeOffset? DeletedAt { get; private set; }

    public void EditText(string text, DateTimeOffset editedAt)
    {
        if (Type != MessageType.Text) throw new DomainException("Only text messages can be edited as text.");
        if (DeletedAt.HasValue) throw new DomainException("A deleted message cannot be edited.");
        if (editedAt < CreatedAt) throw new DomainException("Edit time cannot predate message creation.");

        Text = NormalizeText(Type, text);
        EditedAt = editedAt.ToUniversalTime();
    }

    public void SoftDelete(DateTimeOffset deletedAt)
    {
        if (DeletedAt.HasValue) return;
        if (deletedAt < CreatedAt) throw new DomainException("Deletion time cannot predate message creation.");
        DeletedAt = deletedAt.ToUniversalTime();
    }

    public static string NormalizeTextContent(string? text)
    {
        var normalized = text?.Trim();
        if (string.IsNullOrWhiteSpace(normalized))
            throw new DomainException("Text messages require content.");
        if (normalized.Length > MaxTextLength)
            throw new DomainException($"Message text cannot exceed {MaxTextLength} characters.");
        return normalized;
    }

    private static string? NormalizeText(MessageType type, string? text)
    {
        if (type == MessageType.Text) return NormalizeTextContent(text);

        var normalized = string.IsNullOrWhiteSpace(text) ? null : text.Trim();
        if (normalized?.Length > MaxTextLength)
            throw new DomainException($"Message text cannot exceed {MaxTextLength} characters.");
        return normalized;
    }
}
