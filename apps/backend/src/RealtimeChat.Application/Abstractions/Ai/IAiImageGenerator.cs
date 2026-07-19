namespace RealtimeChat.Application.Abstractions.Ai;

public sealed record AiImageGenerationRequest(string Prompt, string Size);

public sealed record GeneratedAiImage(
    byte[] Bytes,
    string ContentType,
    int? Width,
    int? Height,
    string Provider,
    string Model);

public interface IAiImageGenerator
{
    Task<GeneratedAiImage> GenerateAsync(
        AiImageGenerationRequest request,
        CancellationToken cancellationToken);
}
