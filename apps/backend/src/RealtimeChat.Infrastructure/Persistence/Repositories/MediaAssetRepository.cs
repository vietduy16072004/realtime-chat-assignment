using Microsoft.EntityFrameworkCore;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Infrastructure.Persistence.Repositories;

public sealed class MediaAssetRepository(RealtimeChatDbContext dbContext) : IMediaAssetRepository
{
    public Task<MediaAsset?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
        dbContext.MediaAssets.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, cancellationToken);

    public Task<MediaAsset?> GetTrackedAsync(Guid id, CancellationToken cancellationToken) =>
        dbContext.MediaAssets.SingleOrDefaultAsync(x => x.Id == id, cancellationToken);

    public async Task<MediaContentReadModel?> GetContentContextAsync(Guid id, CancellationToken cancellationToken)
    {
        var asset = await dbContext.MediaAssets.AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (asset is null) return null;
        var attachment = await dbContext.Messages.AsNoTracking()
            .Where(x => x.MediaAssetId == id)
            .Select(x => new { x.ConversationId, IsDeleted = x.DeletedAt != null })
            .SingleOrDefaultAsync(cancellationToken);
        return new MediaContentReadModel(asset, attachment?.ConversationId, attachment?.IsDeleted ?? false);
    }

    public async Task AddAsync(MediaAsset asset, CancellationToken cancellationToken) =>
        await dbContext.MediaAssets.AddAsync(asset, cancellationToken);
}
