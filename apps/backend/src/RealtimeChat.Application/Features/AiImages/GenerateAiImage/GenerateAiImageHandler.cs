using RealtimeChat.Application.Abstractions.Ai;
using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Media;
using RealtimeChat.Contracts.Media;
using RealtimeChat.Domain.Common;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Application.Features.AiImages.GenerateAiImage;

public sealed class GenerateAiImageHandler(
    ICurrentUser currentUser,
    IAiImageGenerator generator,
    IImageProcessor imageProcessor,
    IMediaObjectStorage objectStorage,
    IMediaAssetRepository assets,
    IUnitOfWork unitOfWork,
    IMediaCleanupReporter? cleanupReporter = null)
{
    public const int MaximumPromptLength = 1000;
    public const string OutputSize = "1024x1024";

    public async Task<MediaAssetResponse> HandleAsync(
        string? prompt,
        CancellationToken cancellationToken)
    {
        var ownerId = MediaSupport.GetCurrentUserId(currentUser);
        var normalizedPrompt = prompt?.Trim() ?? string.Empty;
        if (normalizedPrompt.Length == 0)
            throw new ValidationException("An AI image prompt is required.");
        if (normalizedPrompt.Length > MaximumPromptLength)
            throw new ValidationException($"AI image prompts cannot exceed {MaximumPromptLength} characters.");

        var generated = await generator.GenerateAsync(
            new AiImageGenerationRequest(normalizedPrompt, OutputSize), cancellationToken);
        if (generated.Bytes.Length == 0)
            throw new AiImageGenerationException(
                AiImageErrorCode.InvalidResponse,
                "OpenAI returned an invalid image response.");

        await using var source = new MemoryStream(generated.Bytes, writable: false);
        await using var processed = await imageProcessor.ProcessAsync(
            new ImageProcessingRequest(source, "ai-generated.png", generated.Bytes.LongLength),
            cancellationToken);
        var now = DateTimeOffset.UtcNow;
        var objectKey = $"images/{now:yyyy}/{now:MM}/{Guid.NewGuid():N}.{processed.Extension}";
        await objectStorage.UploadAsync(
            objectKey, processed.Content, processed.SizeBytes, processed.ContentType, cancellationToken);

        MediaAsset asset;
        try
        {
            asset = new MediaAsset(
                Guid.NewGuid(), ownerId, objectKey, processed.OriginalFileName,
                processed.ContentType, processed.SizeBytes, processed.Width, processed.Height,
                processed.Sha256, now, MediaOrigin.AiGenerated,
                generated.Provider, generated.Model);
            await assets.AddAsync(asset, cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            try { await objectStorage.DeleteAsync(objectKey, CancellationToken.None); }
            catch (Exception cleanupException)
            {
                cleanupReporter?.ReportFailure(Guid.Empty, "ai-generation-compensation", cleanupException.GetType().Name);
            }
            if (exception is DomainException domain) throw new ValidationException(domain.Message);
            throw;
        }

        return MediaSupport.ToResponse(asset);
    }
}
