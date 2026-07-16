using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;

namespace RealtimeChat.Application.Features.Media.GetImageContent;

public sealed record MediaContentResult(
    StoredMediaObject Object,
    string ContentType,
    string FileName,
    long SizeBytes);

public sealed class GetImageContentHandler(
    ICurrentUser currentUser,
    IMediaAssetRepository assets,
    IConversationRepository conversations,
    IMediaObjectStorage objectStorage)
{
    public async Task<MediaContentResult> HandleAsync(Guid mediaAssetId, CancellationToken cancellationToken)
    {
        var userId = MediaSupport.GetCurrentUserId(currentUser);
        var context = await assets.GetContentContextAsync(mediaAssetId, cancellationToken)
            ?? throw new NotFoundException("Media was not found.");
        if (context.Asset.DeletedAt.HasValue || context.IsMessageDeleted)
            throw new NotFoundException("Media was not found.");

        if (context.ConversationId is null)
        {
            if (context.Asset.OwnerUserId != userId) throw new NotFoundException("Media was not found.");
        }
        else
        {
            var membership = await conversations.GetMembershipTrackedAsync(
                context.ConversationId.Value, userId, cancellationToken);
            if (membership is null || !membership.IsActive) throw new NotFoundException("Media was not found.");
        }

        var stored = await objectStorage.OpenReadAsync(context.Asset.ObjectKey, cancellationToken);
        return new MediaContentResult(
            stored, context.Asset.ContentType, context.Asset.OriginalFileName, context.Asset.SizeBytes);
    }
}
