using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Abstractions.Persistence;

public sealed record ConversationMemberReadModel(
    Guid UserId,
    string Username,
    string Email,
    ConversationMemberRole Role,
    DateTimeOffset JoinedAt)
{
    public bool IsAiAssistant { get; init; }
}

public sealed record ConversationLastMessageReadModel(
    Guid Id,
    Guid SenderId,
    string SenderUsername,
    MessageType Type,
    string? Text,
    DateTimeOffset CreatedAt,
    bool IsDeleted)
{
    public bool IsAiAssistant { get; init; }
}

public sealed record ConversationReadModel(
    Guid Id,
    ConversationType Type,
    string? Title,
    DateTimeOffset CreatedAt,
    DateTimeOffset? LastMessageAt,
    ConversationMemberRole CurrentUserRole,
    IReadOnlyList<ConversationMemberReadModel> ActiveMembers,
    ConversationLastMessageReadModel? LastMessage,
    int UnreadCount);

public interface IConversationRepository
{
    Task<Conversation?> GetDirectByKeyAsync(string directKey, CancellationToken cancellationToken);
    Task<Conversation?> GetTrackedAsync(Guid conversationId, CancellationToken cancellationToken);
    Task<ConversationMember?> GetMembershipTrackedAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken);
    Task<IReadOnlyList<ConversationMember>> GetActiveMembershipsTrackedAsync(Guid conversationId, CancellationToken cancellationToken);
    Task<ConversationReadModel?> GetDetailAsync(Guid conversationId, Guid currentUserId, CancellationToken cancellationToken);
    Task<IReadOnlyList<ConversationReadModel>> ListAsync(Guid currentUserId, CancellationToken cancellationToken);
    Task AddAsync(Conversation conversation, IReadOnlyCollection<ConversationMember> members, CancellationToken cancellationToken);
}
