namespace RealtimeChat.Application.Abstractions.Media;

public sealed record ImageProcessingRequest(Stream Content, string OriginalFileName, long Length);

public sealed record ProcessedImage(
    Stream Content,
    string OriginalFileName,
    string ContentType,
    string Extension,
    long SizeBytes,
    int Width,
    int Height,
    string Sha256) : IAsyncDisposable
{
    public ValueTask DisposeAsync() => Content.DisposeAsync();
}

public sealed record StoredMediaObject(Stream Content, long? Length) : IAsyncDisposable
{
    public ValueTask DisposeAsync() => Content.DisposeAsync();
}

public interface IImageProcessor
{
    Task<ProcessedImage> ProcessAsync(ImageProcessingRequest request, CancellationToken cancellationToken);
}

public interface IMediaObjectStorage
{
    Task UploadAsync(string objectKey, Stream content, long length, string contentType, CancellationToken cancellationToken);
    Task<StoredMediaObject> OpenReadAsync(string objectKey, CancellationToken cancellationToken);
    Task DeleteAsync(string objectKey, CancellationToken cancellationToken);
}

public interface IMediaCleanupReporter
{
    void ReportFailure(Guid mediaAssetId, string operation, string exceptionType);
}
