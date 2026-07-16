using RealtimeChat.Application.Abstractions.Media;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Media;

namespace RealtimeChat.Application.Tests.Media;

internal sealed class FakeMediaAssetRepository : IMediaAssetRepository
{
    public List<MediaAsset> Assets { get; } = [];
    public Dictionary<Guid, (Guid? ConversationId, bool IsDeleted)> Attachments { get; } = [];

    public Task<MediaAsset?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
        Task.FromResult(Assets.SingleOrDefault(x => x.Id == id));

    public Task<MediaAsset?> GetTrackedAsync(Guid id, CancellationToken cancellationToken) =>
        Task.FromResult(Assets.SingleOrDefault(x => x.Id == id));

    public Task<MediaContentReadModel?> GetContentContextAsync(Guid id, CancellationToken cancellationToken)
    {
        var asset = Assets.SingleOrDefault(x => x.Id == id);
        if (asset is null) return Task.FromResult<MediaContentReadModel?>(null);
        var attachment = Attachments.GetValueOrDefault(id);
        return Task.FromResult<MediaContentReadModel?>(new(asset, attachment.ConversationId, attachment.IsDeleted));
    }

    public Task AddAsync(MediaAsset asset, CancellationToken cancellationToken)
    {
        Assets.Add(asset);
        return Task.CompletedTask;
    }
}

internal sealed class FakeMediaObjectStorage : IMediaObjectStorage
{
    public Dictionary<string, byte[]> Objects { get; } = [];
    public bool ThrowOnUpload { get; set; }
    public bool ThrowOnDelete { get; set; }
    public int DeleteCount { get; private set; }

    public async Task UploadAsync(
        string objectKey, Stream content, long length, string contentType, CancellationToken cancellationToken)
    {
        if (ThrowOnUpload) throw new InvalidOperationException("storage unavailable");
        using var buffer = new MemoryStream();
        await content.CopyToAsync(buffer, cancellationToken);
        Objects[objectKey] = buffer.ToArray();
    }

    public Task<StoredMediaObject> OpenReadAsync(string objectKey, CancellationToken cancellationToken)
    {
        if (!Objects.TryGetValue(objectKey, out var bytes)) throw new InvalidOperationException("missing");
        return Task.FromResult(new StoredMediaObject(new MemoryStream(bytes, writable: false), bytes.Length));
    }

    public Task DeleteAsync(string objectKey, CancellationToken cancellationToken)
    {
        DeleteCount++;
        if (ThrowOnDelete) throw new InvalidOperationException("delete unavailable");
        Objects.Remove(objectKey);
        return Task.CompletedTask;
    }
}

internal sealed class FakeImageProcessor : IImageProcessor
{
    public Exception? ExceptionToThrow { get; set; }

    public Task<ProcessedImage> ProcessAsync(ImageProcessingRequest request, CancellationToken cancellationToken)
    {
        if (ExceptionToThrow is not null) throw ExceptionToThrow;
        var bytes = new byte[] { 1, 2, 3 };
        return Task.FromResult(new ProcessedImage(
            new MemoryStream(bytes), MediaAsset.SanitizeFileName(request.OriginalFileName),
            "image/png", "png", bytes.Length, 1, 1, new string('a', 64)));
    }
}
