namespace RealtimeChat.Contracts.Conversations;

public sealed record ConversationDetailResponse(
    Guid Id,
    string Type,
    string? Title,
    DateTimeOffset CreatedAt,
    DateTimeOffset? LastMessageAt,
    string CurrentUserRole,
    IReadOnlyList<ConversationMemberResponse> ActiveMembers);
