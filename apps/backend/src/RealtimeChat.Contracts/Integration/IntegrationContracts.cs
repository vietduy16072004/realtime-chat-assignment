using RealtimeChat.Contracts.Messages;

namespace RealtimeChat.Contracts.Integration;

public sealed record IntegrationMemberResponse(
    Guid UserId,
    string Username,
    string Email,
    string Role,
    DateTimeOffset JoinedAt);

public sealed record IntegrationConversationSummaryResponse(
    Guid Id,
    string Type,
    string? Title,
    DateTimeOffset CreatedAt,
    DateTimeOffset? LastMessageAt,
    IReadOnlyList<IntegrationMemberResponse> ActiveMembers,
    int MemberCount)
{
    public string? LastMessagePreview { get; init; }
    public string? LastMessageType { get; init; }
    public bool LastMessageIsAiGenerated { get; init; }
}

public sealed record IntegrationConversationDetailResponse(
    Guid Id,
    string Type,
    string? Title,
    DateTimeOffset CreatedAt,
    DateTimeOffset? LastMessageAt,
    IReadOnlyList<IntegrationMemberResponse> ActiveMembers,
    int MemberCount);

public sealed record IntegrationConversationPageResponse(
    IReadOnlyList<IntegrationConversationSummaryResponse> Items,
    string? NextCursor,
    bool HasMore);

public sealed record IntegrationConversationContextResponse(
    Guid Id,
    string Type,
    string? Title);

public sealed record IntegrationMessageResponse(
    Guid Id,
    Guid ConversationId,
    string Type,
    MessageSenderResponse Sender,
    string? Text,
    MessageMediaResponse? Media,
    ReplyMessagePreviewResponse? ReplyTo,
    DateTimeOffset CreatedAt,
    DateTimeOffset? EditedAt,
    DateTimeOffset? DeletedAt,
    bool IsDeleted)
{
    public IntegrationConversationContextResponse? Conversation { get; init; }
}

public sealed record IntegrationMessagePageResponse(
    IReadOnlyList<IntegrationMessageResponse> Items,
    string? NextCursor,
    bool HasMore);

public sealed record IntegrationJoinGroupRequest(Guid ActorUserId);

public sealed record IntegrationJoinGroupResponse(
    Guid ConversationId,
    string ConversationTitle,
    Guid BotUserId,
    string BotDisplayName,
    string MembershipStatus,
    DateTimeOffset? JoinedAt,
    string Message);

public sealed record IntegrationSendMessageRequest(
    Guid ActorUserId,
    Guid ClientMessageId,
    string Text,
    Guid? ReplyToMessageId);

public sealed record IntegrationSendMessageResponse(MessageResponse Message, bool WasCreated);
