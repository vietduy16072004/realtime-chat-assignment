namespace RealtimeChat.Contracts.Messages;

public sealed record MessageMediaResponse(
    Guid Id,
    string OriginalFileName,
    string ContentType,
    long SizeBytes,
    int Width,
    int Height,
    string ContentUrl);
