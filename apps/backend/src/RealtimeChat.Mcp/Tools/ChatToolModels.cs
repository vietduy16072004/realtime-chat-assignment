namespace RealtimeChat.Mcp.Tools;

public sealed record ChatConversationItem(
    Guid ConversationId,
    string Title,
    string ConversationType,
    int MemberCount,
    DateTimeOffset LastActivityAt,
    string? LastMessagePreview,
    string? LastMessageType,
    bool LastImageIsAiGenerated);

public sealed record ChatConversationPage(
    IReadOnlyList<ChatConversationItem> Conversations,
    string? NextCursor,
    bool HasMore);

public sealed record ChatThreadMember(Guid UserId, string DisplayName, string Role);

public sealed record ChatReplySummary(
    Guid MessageId,
    string SenderDisplayName,
    string? Text,
    bool IsDeleted);

public sealed record ChatThreadMessage(
    Guid MessageId,
    string SenderDisplayName,
    string MessageType,
    string? Text,
    bool HasImage,
    bool IsAiGenerated,
    DateTimeOffset CreatedAt,
    DateTimeOffset? EditedAt,
    bool IsDeleted,
    ChatReplySummary? ReplyTo);

public sealed record ChatThreadTimeRange(DateTimeOffset From, DateTimeOffset To);

public sealed record ChatThreadPage(
    Guid ConversationId,
    string Title,
    string ConversationType,
    IReadOnlyList<ChatThreadMember> Members,
    ChatThreadTimeRange? PageTimeRange,
    IReadOnlyList<ChatThreadMessage> Messages,
    string? NextCursor,
    bool HasMore,
    string MessageOrder);

public sealed record JoinGroupChatResult(
    Guid ConversationId,
    string ConversationTitle,
    Guid BotUserId,
    string BotDisplayName,
    string MembershipStatus,
    DateTimeOffset? JoinedAt,
    string Message);
