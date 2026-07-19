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
    bool IsAttached)
{
    public string MediaOrigin { get; init; } = "UserUpload";
    public bool IsAiGenerated => MediaOrigin == "AiGenerated";
}

public sealed record GenerateAiImageRequest(string? Prompt);
