using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Abstractions.Persistence;

public sealed record IntegrationConversationCursor(
    DateTimeOffset? LastMessageAt,
    DateTimeOffset CreatedAt,
    Guid Id);

public sealed record IntegrationMessageCursor(DateTimeOffset CreatedAt, Guid Id);

public sealed record IntegrationLastMessageReadModel(
    MessageType Type,
    string? Text,
    bool IsDeleted,
    bool IsAiGenerated);

public sealed record IntegrationConversationReadModel(
    Guid Id,
    ConversationType Type,
    string? Title,
    DateTimeOffset CreatedAt,
    DateTimeOffset? LastMessageAt,
    IReadOnlyList<ConversationMemberReadModel> ActiveMembers)
{
    public IntegrationLastMessageReadModel? LastMessage { get; init; }
}

public sealed record IntegrationConversationPageReadModel(
    IReadOnlyList<IntegrationConversationReadModel> Items,
    bool HasMore);

public sealed record IntegrationMessageReadModel(
    MessageReadModel Message,
    ConversationType ConversationType,
    string? ConversationTitle);

public sealed record IntegrationMessagePageReadModel(
    IReadOnlyList<IntegrationMessageReadModel> Items,
    bool HasMore);

public interface IIntegrationRepository
{
    Task<IntegrationConversationPageReadModel> ListConversationsAsync(
        IntegrationConversationCursor? cursor,
        int limit,
        DateTimeOffset? updatedSince,
        ConversationType? conversationType,
        CancellationToken cancellationToken);

    Task<IntegrationConversationReadModel?> GetConversationAsync(
        Guid conversationId,
        CancellationToken cancellationToken);

    Task<IntegrationMessagePageReadModel> ListConversationMessagesAsync(
        Guid conversationId,
        IntegrationMessageCursor? cursor,
        int limit,
        DateTimeOffset? from,
        DateTimeOffset? to,
        CancellationToken cancellationToken);

    Task<IntegrationMessagePageReadModel> ListMessagesAsync(
        IntegrationMessageCursor? cursor,
        int limit,
        DateTimeOffset from,
        DateTimeOffset to,
        CancellationToken cancellationToken);
}
