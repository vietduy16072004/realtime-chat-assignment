namespace RealtimeChat.Contracts.Messages;

public sealed record MessagePageResponse(
    IReadOnlyList<MessageResponse> Items,
    string? NextCursor,
    bool HasMore);
