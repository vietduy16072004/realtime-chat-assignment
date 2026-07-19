using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Media;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Application.Features.Media;

internal static class MediaSupport
{
    public static Guid GetCurrentUserId(ICurrentUser currentUser)
    {
        if (!currentUser.IsAuthenticated || currentUser.UserId is null)
            throw new AuthenticationException("Authentication is required.");
        return currentUser.UserId.Value;
    }

    public static MediaAssetResponse ToResponse(MediaAsset asset) => new(
        asset.Id,
        asset.OriginalFileName,
        asset.ContentType,
        asset.SizeBytes,
        asset.Width,
        asset.Height,
        asset.CreatedAt,
        $"/api/media/images/{asset.Id}/content",
        asset.AttachedAt.HasValue)
    {
        MediaOrigin = asset.Origin.ToString(),
    };
}
