using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Media;
using RealtimeChat.Domain.Common;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Application.Features.Media.UploadImage;

public sealed class UploadImageHandler(
    ICurrentUser currentUser,
    IImageProcessor imageProcessor,
    IMediaObjectStorage objectStorage,
    IMediaAssetRepository assets,
    IUnitOfWork unitOfWork,
    IMediaCleanupReporter? cleanupReporter = null)
{
    public async Task<MediaAssetResponse> HandleAsync(
        Stream content,
        string originalFileName,
        long length,
        CancellationToken cancellationToken)
    {
        var ownerId = MediaSupport.GetCurrentUserId(currentUser);
        if (length <= 0) throw new ValidationException("An image file is required.");

        await using var processed = await imageProcessor.ProcessAsync(
            new ImageProcessingRequest(content, originalFileName, length), cancellationToken);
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
                processed.Sha256, now);
            await assets.AddAsync(asset, cancellationToken);
            await unitOfWork.SaveChangesAsync(cancellationToken);
        }
        catch (Exception exception) when (exception is not OperationCanceledException)
        {
            try { await objectStorage.DeleteAsync(objectKey, CancellationToken.None); }
            catch (Exception cleanupException)
            {
                cleanupReporter?.ReportFailure(
                    Guid.Empty, "upload-compensation", cleanupException.GetType().Name);
            }
            if (exception is DomainException domain) throw new ValidationException(domain.Message);
            throw;
        }

        return MediaSupport.ToResponse(asset);
    }
}
