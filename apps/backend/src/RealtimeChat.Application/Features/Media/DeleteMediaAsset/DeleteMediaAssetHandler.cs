using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;

namespace RealtimeChat.Application.Features.Media.DeleteMediaAsset;

public sealed class DeleteMediaAssetHandler(
    ICurrentUser currentUser,
    IMediaAssetRepository assets,
    IMediaObjectStorage objectStorage,
    IUnitOfWork unitOfWork,
    IMediaCleanupReporter? cleanupReporter = null)
{
    public async Task HandleAsync(Guid mediaAssetId, CancellationToken cancellationToken)
    {
        var userId = MediaSupport.GetCurrentUserId(currentUser);
        var asset = await assets.GetTrackedAsync(mediaAssetId, cancellationToken)
            ?? throw new NotFoundException("Media was not found.");
        if (asset.OwnerUserId != userId) throw new NotFoundException("Media was not found.");
        if (asset.AttachedAt.HasValue) throw new ConflictException("Attached media cannot be deleted directly.");
        if (asset.DeletedAt.HasValue) return;

        asset.SoftDelete(DateTimeOffset.UtcNow);
        await unitOfWork.SaveChangesAsync(cancellationToken);
        try { await objectStorage.DeleteAsync(asset.ObjectKey, CancellationToken.None); }
        catch (Exception exception)
        {
            cleanupReporter?.ReportFailure(asset.Id, "unattached-delete", exception.GetType().Name);
        }
    }
}
