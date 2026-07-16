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

        if (type == ConversationType.Direct)
            throw new DomainException("Use CreateDirect to create a direct conversation.");
        if (type != ConversationType.Group)
            throw new DomainException("Conversation type is invalid.");

        var normalizedTitle = NormalizeGroupTitle(title);

        Id = id;
        Type = type;
        Title = normalizedTitle;
        CreatedByUserId = createdByUserId;
        CreatedAt = createdAt.ToUniversalTime();
        UpdatedAt = CreatedAt;
    }

    public static Conversation CreateDirect(
        Guid id,
        Guid firstUserId,
        Guid secondUserId,
        Guid createdByUserId,
        DateTimeOffset createdAt)
    {
        if (id == Guid.Empty || createdByUserId == Guid.Empty)
            throw new DomainException("Conversation and creator ids are required.");
        if (createdByUserId != firstUserId && createdByUserId != secondUserId)
            throw new DomainException("A direct conversation creator must be a participant.");

        var directKey = CreateDirectKey(firstUserId, secondUserId);
        return new Conversation
        {
            Id = id,
            Type = ConversationType.Direct,
            Title = null,
            DirectKey = directKey,
            CreatedByUserId = createdByUserId,
            CreatedAt = createdAt.ToUniversalTime(),
            UpdatedAt = createdAt.ToUniversalTime(),
        };
    }

    public static string CreateDirectKey(Guid firstUserId, Guid secondUserId)
    {
        if (firstUserId == Guid.Empty || secondUserId == Guid.Empty)
            throw new DomainException("Both direct-conversation user ids are required.");
        if (firstUserId == secondUserId)
            throw new DomainException("A direct conversation requires two different users.");

        var ids = new[] { firstUserId.ToString("N"), secondUserId.ToString("N") };
        Array.Sort(ids, StringComparer.Ordinal);
        return $"{ids[0]}:{ids[1]}";
    }

    public void UpdateGroupTitle(string title, DateTimeOffset updatedAt)
    {
        if (Type != ConversationType.Group)
            throw new DomainException("Only group conversations can change title.");

        Title = NormalizeGroupTitle(title);
        UpdatedAt = updatedAt.ToUniversalTime();
    }

    public void RecordMessageCreated(DateTimeOffset messageCreatedAt)
    {
        var normalized = messageCreatedAt.ToUniversalTime();
        if (normalized < CreatedAt)
            throw new DomainException("Message creation cannot predate its conversation.");
        if (!LastMessageAt.HasValue || normalized > LastMessageAt.Value)
            LastMessageAt = normalized;
    }

    public Guid Id { get; private set; }
    public ConversationType Type { get; private set; }
    public string? Title { get; private set; }
    public string? DirectKey { get; private set; }
    public Guid CreatedByUserId { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset UpdatedAt { get; private set; }
    public DateTimeOffset? LastMessageAt { get; private set; }

    private static string NormalizeGroupTitle(string? title)
    {
        var normalized = title?.Trim();
        if (string.IsNullOrWhiteSpace(normalized))
            throw new DomainException("Group conversations require a title.");
        if (normalized.Length > MaxTitleLength)
            throw new DomainException($"Conversation title cannot exceed {MaxTitleLength} characters.");
        return normalized;
    }
}
