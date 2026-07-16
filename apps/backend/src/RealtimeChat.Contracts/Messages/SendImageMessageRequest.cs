namespace RealtimeChat.Contracts.Messages;

public sealed record SendImageMessageRequest(
    Guid ClientMessageId,
    Guid MediaAssetId,
    string? Caption,
    Guid? ReplyToMessageId);
