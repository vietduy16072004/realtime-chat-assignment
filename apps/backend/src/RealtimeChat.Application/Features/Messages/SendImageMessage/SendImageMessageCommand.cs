namespace RealtimeChat.Application.Features.Messages.SendImageMessage;

public sealed record SendImageMessageCommand(
    Guid ConversationId,
    Guid ClientMessageId,
    Guid MediaAssetId,
    string? Caption,
    Guid? ReplyToMessageId);
