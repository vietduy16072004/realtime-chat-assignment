using RealtimeChat.Domain.Media;

namespace RealtimeChat.Application.Abstractions.Persistence;

public sealed record MediaContentReadModel(
    MediaAsset Asset,
    Guid? ConversationId,
    bool IsMessageDeleted);

public interface IMediaAssetRepository
{
    Task<MediaAsset?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<MediaAsset?> GetTrackedAsync(Guid id, CancellationToken cancellationToken);
    Task<MediaContentReadModel?> GetContentContextAsync(Guid id, CancellationToken cancellationToken);
    Task AddAsync(MediaAsset asset, CancellationToken cancellationToken);
}
