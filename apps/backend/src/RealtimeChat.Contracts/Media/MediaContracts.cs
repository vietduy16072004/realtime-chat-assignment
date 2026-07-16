namespace RealtimeChat.Contracts.Media;

public sealed record MediaAssetResponse(
    Guid Id,
    string OriginalFileName,
    string ContentType,
    long SizeBytes,
    int Width,
    int Height,
    DateTimeOffset CreatedAt,
    string ContentUrl,
    bool IsAttached);
