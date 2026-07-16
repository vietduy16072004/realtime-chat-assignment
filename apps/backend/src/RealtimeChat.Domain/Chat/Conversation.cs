using RealtimeChat.Domain.Common;

namespace RealtimeChat.Domain.Chat;

public sealed class Conversation
{
    public const int MaxTitleLength = 200;
    private Conversation() { }

    public Conversation(Guid id, ConversationType type, string? title, Guid createdByUserId, DateTimeOffset createdAt)
    {
        if (id == Guid.Empty || createdByUserId == Guid.Empty)
            throw new DomainException("Conversation and creator ids are required.");

        var normalizedTitle = string.IsNullOrWhiteSpace(title) ? null : title.Trim();
        if (type == ConversationType.Group && normalizedTitle is null)
            throw new DomainException("Group conversations require a title.");
        if (normalizedTitle?.Length > MaxTitleLength)
            throw new DomainException($"Conversation title cannot exceed {MaxTitleLength} characters.");

        Id = id;
        Type = type;
        Title = normalizedTitle;
        CreatedByUserId = createdByUserId;
        CreatedAt = createdAt.ToUniversalTime();
        UpdatedAt = CreatedAt;
    }

    public Guid Id { get; private set; }
    public ConversationType Type { get; private set; }
    public string? Title { get; private set; }
    public Guid CreatedByUserId { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset UpdatedAt { get; private set; }
    public DateTimeOffset? LastMessageAt { get; private set; }
}
