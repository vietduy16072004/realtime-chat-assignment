namespace RealtimeChat.Contracts.Conversations;

public sealed record ConversationSummaryResponse(
    Guid Id,
    string Type,
    string? Title,
    DateTimeOffset CreatedAt,
    DateTimeOffset? LastMessageAt,
    string CurrentUserRole,
    IReadOnlyList<ConversationMemberResponse> ActiveMembers,
    ConversationLastMessageResponse? LastMessage,
    int UnreadCount);
